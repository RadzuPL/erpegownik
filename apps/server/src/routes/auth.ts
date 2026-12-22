import { randomUUID } from 'node:crypto';
import { bodyString, HOUR, limit, MIN, type App } from '../context';
import { nowIso, one, run, tx, type Locale, type UserRow } from '../db';
import { HttpError, type Router } from '../http';
import { activationMail, resetMail, type MailMessage } from '../mailer';
import { accountNameTaken } from '../names';
import { welcome } from '../notify';
import { hashPassword, newToken, NO_PASSWORD, sha256, verifyDummy, verifyPassword } from '../security';
import { COOKIE, endSession, publicUser, requireUser, sessionUser, startSession } from '../session';
import { applyUiPatch, NEW_ACCOUNT_UI, parseUi } from '../ui-prefs';
import { leaveAll } from './signups';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const asLocale = (v: unknown): Locale => (v === 'en' ? 'en' : 'pl');

export function readEmail(ctx: Parameters<typeof bodyString>[0]): string {
  const email = bodyString(ctx, 'email')?.trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) throw new HttpError(400, 'invalid_email');
  return email;
}

export function readPassword(ctx: Parameters<typeof bodyString>[0], key = 'password'): string {
  const pw = bodyString(ctx, key);
  if (!pw || pw.length < 10 || pw.length > 200) throw new HttpError(400, 'weak_password');
  return pw;
}

export type TokenKind = 'activation' | 'reset';

/** Creates a single-use token; older unused tokens of the same kind stop working. Returns the raw token. */
export function issueToken(app: App, userId: string, kind: TokenKind, ttlMs: number): string {
  run(app.db, 'DELETE FROM tokens WHERE user_id = ? AND kind = ? AND used_at IS NULL', userId, kind);
  const token = newToken();
  run(
    app.db,
    'INSERT INTO tokens (token_hash, user_id, kind, created_at, expires_at) VALUES (?, ?, ?, ?, ?)',
    sha256(token),
    userId,
    kind,
    nowIso(),
    new Date(Date.now() + ttlMs).toISOString(),
  );
  return token;
}

function consumeToken(app: App, token: string, kind: TokenKind): string | null {
  const hash = sha256(token);
  return tx(app.db, () => {
    const row = one<{ user_id: string }>(
      app.db,
      'SELECT user_id FROM tokens WHERE token_hash = ? AND kind = ? AND used_at IS NULL AND expires_at > ?',
      hash,
      kind,
      nowIso(),
    );
    if (!row) return null;
    run(app.db, 'UPDATE tokens SET used_at = ? WHERE token_hash = ?', nowIso(), hash);
    return row.user_id;
  });
}

/**
 * The page a new person was going to when they met the sign-up form: an invitation to a campaign, a sign-up link, a friend link or a
 * poll, nothing else (this ends up in an e-mail). Anything that is not one of these is dropped, never refused.
 */
export const landingPath = (value: unknown): string | null =>
  typeof value === 'string' && value.length <= 200 && /^\/(join|s|f|p)\/[A-Za-z0-9_-]+$/.test(value) ? value : null;

export const activationLink = (app: App, token: string, next: string | null = null) =>
  `${app.config.baseUrl}/activate?token=${encodeURIComponent(token)}${next ? `&next=${encodeURIComponent(next)}` : ''}`;
export const resetLink = (app: App, token: string) => `${app.config.baseUrl}/reset?token=${encodeURIComponent(token)}`;

async function sendSafely(app: App, msg: MailMessage): Promise<void> {
  try {
    await app.mailer.send(msg);
  } catch (e) {
    console.error('[mail] sending failed:', (e as Error).message);
  }
}

export async function sendActivation(app: App, user: UserRow, locale: Locale = user.locale, next: string | null = null): Promise<void> {
  const token = issueToken(app, user.id, 'activation', 24 * HOUR);
  await sendSafely(app, activationMail(locale, user.email, activationLink(app, token, next)));
}

function activateUser(app: App, userId: string) {
  run(
    app.db,
    "UPDATE users SET status = 'active', activated_at = COALESCE(activated_at, ?) WHERE id = ? AND status = 'pending'",
    nowIso(),
    userId,
  );
}

export function registerAuthRoutes(r: Router, app: App) {
  r.add('POST', '/api/auth/register', async (ctx) => {
    if (!app.config.registrationEnabled) throw new HttpError(403, 'registration_disabled');
    const email = readEmail(ctx);
    const password = readPassword(ctx);
    const locale = asLocale(ctx.object()['locale']);
    const next = landingPath(ctx.object()['next']);
    limit(app, `register:ip:${ctx.ip}`, 10, HOUR);
    limit(app, `register:email:${email}`, 3, HOUR);

    const existing = one<UserRow>(app.db, 'SELECT * FROM users WHERE email = ?', email);
    if (!existing) {
      const id = randomUUID();
      run(
        app.db,
        "INSERT INTO users (id, email, password_hash, role, status, locale, created_at, ui) VALUES (?, ?, ?, 'user', 'pending', ?, ?, ?)",
        id,
        email,
        await hashPassword(password),
        locale,
        nowIso(),
        NEW_ACCOUNT_UI,
      );
      welcome(app, id);
      await sendActivation(app, one<UserRow>(app.db, 'SELECT * FROM users WHERE id = ?', id)!, locale, next);
    } else if (existing.status === 'pending') {
      await sendActivation(app, existing, locale, next);
    }
    // Same answer whether or not the address was already known.
    ctx.json(200, { ok: true, mailEnabled: app.mailer.enabled });
  });

  r.add('POST', '/api/auth/activate', (ctx) => {
    limit(app, `activate:ip:${ctx.ip}`, 30, 15 * MIN);
    const token = bodyString(ctx, 'token');
    const userId = token ? consumeToken(app, token, 'activation') : null;
    if (!userId) throw new HttpError(400, 'invalid_token');
    const user = one<UserRow>(app.db, 'SELECT * FROM users WHERE id = ?', userId);
    if (!user) throw new HttpError(400, 'invalid_token');
    if (user.status === 'blocked') throw new HttpError(403, 'blocked');
    activateUser(app, user.id);
    ctx.json(200, { ok: true });
  });

  r.add('POST', '/api/auth/resend-activation', async (ctx) => {
    const email = readEmail(ctx);
    limit(app, `resend:ip:${ctx.ip}`, 10, HOUR);
    limit(app, `resend:email:${email}`, 3, HOUR);
    const user = one<UserRow>(app.db, 'SELECT * FROM users WHERE email = ?', email);
    if (user && user.status === 'pending') await sendActivation(app, user, asLocale(ctx.object()['locale']), landingPath(ctx.object()['next']));
    ctx.json(200, { ok: true, mailEnabled: app.mailer.enabled });
  });

  r.add('POST', '/api/auth/login', async (ctx) => {
    const email = readEmail(ctx);
    const password = bodyString(ctx, 'password') ?? '';
    limit(app, `login:ip:${ctx.ip}`, 40, 15 * MIN);
    limit(app, `login:email:${email}`, 10, 15 * MIN);

    const user = one<UserRow>(app.db, 'SELECT * FROM users WHERE email = ?', email);
    // An account that signs in with Google only has no password; it answers like an unknown address, in the same time
    if (!user || user.password_hash === NO_PASSWORD) {
      await verifyDummy(password);
      throw new HttpError(401, 'invalid_credentials');
    }
    if (!(await verifyPassword(password, user.password_hash))) throw new HttpError(401, 'invalid_credentials');
    if (user.status === 'pending') throw new HttpError(403, 'not_active', { mailEnabled: app.mailer.enabled });
    if (user.status === 'blocked') throw new HttpError(403, 'blocked');

    startSession(app, ctx, user.id);
    run(app.db, 'UPDATE users SET last_login_at = ? WHERE id = ?', nowIso(), user.id);
    ctx.json(200, { user: publicUser(user) });
  });

  r.add('POST', '/api/auth/logout', (ctx) => {
    endSession(app, ctx);
    ctx.empty();
  });

  r.add('GET', '/api/auth/me', (ctx) => {
    const user = sessionUser(app, ctx);
    ctx.json(200, { user: user ? publicUser(user) : null });
  });

  r.add('PATCH', '/api/auth/me', (ctx) => {
    const user = requireUser(app, ctx);
    const body = ctx.object();
    let next = user;
    if (body['locale'] !== undefined) {
      const locale = body['locale'];
      if (locale !== 'pl' && locale !== 'en') throw new HttpError(400, 'invalid_locale');
      run(app.db, 'UPDATE users SET locale = ? WHERE id = ?', locale, user.id);
      next = { ...next, locale };
    }
    // The name other people will see (in a campaign, in a poll); never the e-mail address
    if (body['displayName'] !== undefined) {
      const name = typeof body['displayName'] === 'string' ? body['displayName'].trim().replace(/\s+/g, ' ') : null;
      // eslint-disable-next-line no-control-regex
      if (name === null || name.length > 40 || /[\u0000-\u001f\u007f<>]/.test(name)) throw new HttpError(400, 'invalid_name');
      // one name belongs to one account (team dice and the campaigns show it): no two accounts with the same, whatever the capitals
      if (name !== '' && accountNameTaken(app.db, name, { exceptUserId: user.id })) throw new HttpError(409, 'display_name_taken');
      run(app.db, 'UPDATE users SET display_name = ? WHERE id = ?', name, user.id);
      next = { ...next, display_name: name };
      // a profile without a name has nothing to be found by
      if (name === '') {
        run(app.db, 'UPDATE users SET searchable = 0 WHERE id = ?', user.id);
        next = { ...next, searchable: 0 };
      }
    }
    // Whether others may find the account by its name. It needs a name to be found by: the e-mail address is never shown.
    if (body['searchable'] !== undefined) {
      if (typeof body['searchable'] !== 'boolean') throw new HttpError(400, 'invalid_body');
      if (body['searchable'] && next.display_name === '') throw new HttpError(400, 'profile_name_required');
      run(app.db, 'UPDATE users SET searchable = ? WHERE id = ?', body['searchable'] ? 1 : 0, user.id);
      next = { ...next, searchable: body['searchable'] ? 1 : 0 };
    }
    // How tall the text areas are: a change is merged into what is stored (a browser saves one area at a time)
    if (body['ui'] !== undefined) {
      limit(app, `ui:${user.id}`, 600, HOUR);
      const ui = JSON.stringify(applyUiPatch(parseUi(user.ui), body['ui']));
      run(app.db, 'UPDATE users SET ui = ? WHERE id = ?', ui, user.id);
      next = { ...next, ui };
    }
    ctx.json(200, { user: publicUser(next) });
  });

  // The signed-in user sets a new password. The old one must be given (a stolen session alone is not enough), and every
  // other session of the account ends. An account that only signs in with Google has no password to give: it sets one
  // through "forgot password", which proves the mailbox.
  r.add('POST', '/api/auth/password', async (ctx) => {
    const user = requireUser(app, ctx);
    limit(app, `password:user:${user.id}`, 10, HOUR);
    const current = bodyString(ctx, 'currentPassword') ?? '';
    const password = readPassword(ctx);
    if (user.password_hash === NO_PASSWORD) throw new HttpError(400, 'no_password');
    if (!(await verifyPassword(current, user.password_hash))) throw new HttpError(400, 'wrong_password');
    const hash = await hashPassword(password);
    const token = ctx.cookies[COOKIE];
    tx(app.db, () => {
      run(app.db, 'UPDATE users SET password_hash = ? WHERE id = ?', hash, user.id);
      // The session that made the change stays; the others (a lost phone, a shared computer) end here.
      run(app.db, 'DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?', user.id, token ? sha256(token) : '');
    });
    ctx.json(200, { ok: true });
  });

  // Deletes the account and, with it, everything that belongs only to it. The user confirms with the password; an account
  // that signs in with Google only (no password) confirms by typing its own e-mail address. Rows in other people's data
  // that point at the account stay as anonymous entries (the name is replaced, the link to the account is cut by the database).
  r.add('POST', '/api/auth/delete-account', async (ctx) => {
    const user = requireUser(app, ctx);
    limit(app, `delete-account:user:${user.id}`, 10, HOUR);
    if (user.role === 'admin') {
      const others = one<{ n: number }>(app.db, "SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND status = 'active' AND id != ?", user.id)?.n ?? 0;
      if (others === 0) throw new HttpError(409, 'last_admin');
    }
    if (user.password_hash === NO_PASSWORD) {
      if ((bodyString(ctx, 'confirmEmail') ?? '').trim().toLowerCase() !== user.email) throw new HttpError(400, 'wrong_confirmation');
    } else if (!(await verifyPassword(bodyString(ctx, 'password') ?? '', user.password_hash))) {
      throw new HttpError(400, 'wrong_password');
    }
    tx(app.db, () => {
      leaveAll(app, user.id);
      run(app.db, "UPDATE session_participants SET name = 'deleted user' WHERE user_id = ?", user.id);
      run(app.db, "UPDATE campaign_members SET name = 'deleted user' WHERE user_id = ?", user.id);
      run(app.db, "UPDATE poll_votes SET guest_name = 'deleted user' WHERE user_id = ?", user.id);
      run(app.db, "UPDATE roll_log SET user_name = 'deleted user' WHERE user_id = ?", user.id);
      run(app.db, 'DELETE FROM users WHERE id = ?', user.id);
    });
    endSession(app, ctx);
    ctx.empty();
  });

  r.add('POST', '/api/auth/forgot', async (ctx) => {
    const email = readEmail(ctx);
    limit(app, `forgot:ip:${ctx.ip}`, 10, HOUR);
    limit(app, `forgot:email:${email}`, 3, HOUR);
    const user = one<UserRow>(app.db, 'SELECT * FROM users WHERE email = ?', email);
    if (user && user.status !== 'blocked' && app.mailer.enabled) {
      const token = issueToken(app, user.id, 'reset', HOUR);
      await sendSafely(app, resetMail(asLocale(ctx.object()['locale'] ?? user.locale), user.email, resetLink(app, token)));
    }
    ctx.json(200, { ok: true, mailEnabled: app.mailer.enabled });
  });

  r.add('POST', '/api/auth/reset', async (ctx) => {
    limit(app, `reset:ip:${ctx.ip}`, 20, HOUR);
    const password = readPassword(ctx);
    const token = bodyString(ctx, 'token');
    const userId = token ? consumeToken(app, token, 'reset') : null;
    if (!userId) throw new HttpError(400, 'invalid_token');
    const user = one<UserRow>(app.db, 'SELECT * FROM users WHERE id = ?', userId);
    if (!user || user.status === 'blocked') throw new HttpError(400, 'invalid_token');
    run(app.db, 'UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(password), user.id);
    run(app.db, 'DELETE FROM sessions WHERE user_id = ?', user.id);
    // Receiving the link proves control of the mailbox, so a pending account can be activated this way too.
    activateUser(app, user.id);
    ctx.json(200, { ok: true });
  });
}

/** Removes expired sessions and tokens. */
/** An account whose address was never confirmed is thrown away after this many days (it holds nothing: it could not sign in). */
export const PENDING_DAYS = 7;

export function purgeExpired(app: App, nowMs = Date.now()): { pending: number } {
  const now = new Date(nowMs).toISOString();
  run(app.db, 'DELETE FROM sessions WHERE expires_at <= ?', now);
  run(app.db, 'DELETE FROM tokens WHERE expires_at <= ? OR used_at IS NOT NULL', now);
  // Without e-mail an administrator is the one who activates accounts, so a waiting account is not "forgotten" there.
  if (!app.mailer.enabled) return { pending: 0 };
  const cutoff = new Date(nowMs - PENDING_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const pending = run(app.db, "DELETE FROM users WHERE status = 'pending' AND created_at <= ?", cutoff).changes;
  return { pending: Number(pending) };
}
