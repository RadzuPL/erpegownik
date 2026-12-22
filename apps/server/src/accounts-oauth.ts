import { randomUUID } from 'node:crypto';
import { limit, HOUR, type App } from './context';
import { nowIso, one, run, tx, type UserRow } from './db';
import { welcome } from './notify';
import { NO_PASSWORD } from './security';
import { NEW_ACCOUNT_UI } from './ui-prefs';

/** What an OAuth provider tells us about the person who signed in. `sub` is the provider's stable id; the e-mail can change hands. */
export interface OAuthProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
}

export type OAuthProvider = 'google' | 'discord';

/** `created` is true when this very sign-in made the account (the first one with a provider is when its picture is taken). */
export type Outcome = { user: UserRow; created?: boolean } | { error: string };

/** The Discord id (a snowflake) linked to an account, or null. It is all that is kept of the link: no token of the person is ever stored. */
export function discordIdOf(app: App, userId: string): string | null {
  return one<{ subject: string }>(app.db, "SELECT subject FROM identities WHERE provider = 'discord' AND user_id = ?", userId)?.subject ?? null;
}

const byId = (app: App, id: string): UserRow => one<UserRow>(app.db, 'SELECT * FROM users WHERE id = ?', id)!;

export function gate(user: UserRow): Outcome {
  if (user.status === 'blocked') return { error: 'blocked' };
  if (user.status !== 'active') return { error: 'not_active' };
  return { user };
}

/**
 * Finds the account for a profile from an OAuth provider, links one, or creates one. The key is the provider's `sub`,
 * never the e-mail: an address can change hands, the id cannot. The rules are the same for every provider (see
 * docs/*\/deployment.md); only the error code of "this account already belongs to another one" carries the provider's name.
 */
export function resolveUser(app: App, provider: OAuthProvider, p: OAuthProfile, locale: 'pl' | 'en', ip: string): Outcome {
  return tx(app.db, () => {
    const linked = one<UserRow>(
      app.db,
      'SELECT u.* FROM identities i JOIN users u ON u.id = i.user_id WHERE i.provider = ? AND i.subject = ?',
      provider,
      p.sub,
    );
    if (linked) return gate(linked);

    const link = (userId: string) =>
      run(app.db, 'INSERT INTO identities (provider, subject, user_id, email, created_at) VALUES (?, ?, ?, ?, ?)', provider, p.sub, userId, p.email, nowIso());

    const existing = one<UserRow>(app.db, 'SELECT * FROM users WHERE email = ?', p.email);
    if (existing) {
      if (existing.status === 'blocked') return { error: 'blocked' };
      // An account that already belongs to one account of this provider is not handed to another that now has the same address
      if (one(app.db, 'SELECT 1 AS x FROM identities WHERE provider = ? AND user_id = ?', provider, existing.id)) {
        return { error: `${provider}_other_account` };
      }
      if (existing.status === 'pending') {
        // Whoever registered this address with a password never proved it was theirs; the provider has just proved it for
        // the person signing in. The password set at registration goes, or its author could still log in.
        run(
          app.db,
          "UPDATE users SET status = 'active', activated_at = COALESCE(activated_at, ?), password_hash = ? WHERE id = ?",
          nowIso(),
          NO_PASSWORD,
          existing.id,
        );
        run(app.db, 'DELETE FROM tokens WHERE user_id = ?', existing.id);
      }
      link(existing.id);
      return gate(byId(app, existing.id));
    }

    if (!app.config.registrationEnabled) return { error: 'registration_disabled' };
    limit(app, `${provider}:new:ip:${ip}`, 10, HOUR);
    const id = randomUUID();
    run(
      app.db,
      "INSERT INTO users (id, email, password_hash, role, status, locale, created_at, activated_at, ui) VALUES (?, ?, ?, 'user', 'active', ?, ?, ?, ?)",
      id,
      p.email,
      NO_PASSWORD,
      locale,
      nowIso(),
      nowIso(),
      NEW_ACCOUNT_UI,
    );
    welcome(app, id);
    link(id);
    const made = gate(byId(app, id));
    return 'user' in made ? { ...made, created: true } : made;
  });
}

