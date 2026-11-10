import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { limit, MIN, HOUR, type App } from '../context';
import { nowIso, one, run, tx, type UserRow } from '../db';
import { GoogleError, type GoogleProfile } from '../google';
import { HttpError, type Ctx, type Router } from '../http';
import { NO_PASSWORD, newToken } from '../security';
import { startSession } from '../session';

/** Holds `state` between the start and the return from Google. Only the callback path ever sees it. */
const OAUTH_COOKIE = 'chr_oauth';
const CALLBACK_PATH = '/api/auth/google/callback';

const oauthCookie = (app: App, value: string, maxAgeSec: number): string =>
  // Lax, not Strict: the browser comes back from another site, and a Strict cookie would not be sent then
  `${OAUTH_COOKIE}=${value}; Path=/api/auth/google; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${app.config.secureCookies ? '; Secure' : ''}`;

/** Sends the browser back to the login page, which shows what `code` means (`err.<code>` in the web app). */
function fail(app: App, ctx: Ctx, code: string): void {
  ctx.setCookie(oauthCookie(app, '', 0));
  ctx.redirect(`/login?error=${encodeURIComponent(code)}`);
}

type Outcome = { user: UserRow } | { error: string };

const byId = (app: App, id: string): UserRow => one<UserRow>(app.db, 'SELECT * FROM users WHERE id = ?', id)!;

function gate(user: UserRow): Outcome {
  if (user.status === 'blocked') return { error: 'blocked' };
  if (user.status !== 'active') return { error: 'not_active' };
  return { user };
}

/**
 * Finds the account for a Google profile, links one, or creates one. The key is Google's `sub`, never the e-mail:
 * an address can change hands, the id cannot.
 */
function resolveUser(app: App, p: GoogleProfile, locale: 'pl' | 'en', ip: string): Outcome {
  return tx(app.db, () => {
    const linked = one<UserRow>(
      app.db,
      "SELECT u.* FROM identities i JOIN users u ON u.id = i.user_id WHERE i.provider = 'google' AND i.subject = ?",
      p.sub,
    );
    if (linked) return gate(linked);

    const link = (userId: string) =>
      run(
        app.db,
        "INSERT INTO identities (provider, subject, user_id, email, created_at) VALUES ('google', ?, ?, ?, ?)",
        p.sub,
        userId,
        p.email,
        nowIso(),
      );

    const existing = one<UserRow>(app.db, 'SELECT * FROM users WHERE email = ?', p.email);
    if (existing) {
      if (existing.status === 'blocked') return { error: 'blocked' };
      // An account that already belongs to one Google account is not handed to another that now has the same address
      if (one(app.db, "SELECT 1 AS x FROM identities WHERE provider = 'google' AND user_id = ?", existing.id)) {
        return { error: 'google_other_account' };
      }
      if (existing.status === 'pending') {
        // Whoever registered this address with a password never proved it was theirs; Google has just proved it for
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
    limit(app, `google:new:ip:${ip}`, 10, HOUR);
    const id = randomUUID();
    run(
      app.db,
      "INSERT INTO users (id, email, password_hash, role, status, locale, created_at, activated_at) VALUES (?, ?, ?, 'user', 'active', ?, ?, ?)",
      id,
      p.email,
      NO_PASSWORD,
      locale,
      nowIso(),
      nowIso(),
    );
    link(id);
    return gate(byId(app, id));
  });
}

export function registerGoogleRoutes(r: Router, app: App) {
  const redirectUri = `${app.config.baseUrl}${CALLBACK_PATH}`;

  r.add('GET', '/api/auth/google/start', (ctx) => {
    const google = app.google;
    if (!google) throw new HttpError(404, 'not_found');
    try {
      limit(app, `google:start:ip:${ctx.ip}`, 30, 15 * MIN);
    } catch {
      return fail(app, ctx, 'rate_limited');
    }
    const locale = ctx.url.searchParams.get('lang') === 'en' ? 'en' : 'pl';
    const codeVerifier = randomBytes(32).toString('base64url');
    const nonce = newToken();
    const state = app.oauth.begin({ nonce, codeVerifier, locale });
    ctx.setCookie(oauthCookie(app, state, 10 * 60));
    ctx.redirect(
      google.authUrl({
        state,
        nonce,
        codeChallenge: createHash('sha256').update(codeVerifier).digest('base64url'),
        redirectUri,
        lang: locale,
      }),
    );
  });

  r.add('GET', CALLBACK_PATH, async (ctx) => {
    const google = app.google;
    if (!google) throw new HttpError(404, 'not_found');
    try {
      limit(app, `google:callback:ip:${ctx.ip}`, 30, 15 * MIN);
    } catch {
      return fail(app, ctx, 'rate_limited');
    }

    // The state Google sends back must be the one this very browser was given. A sign-in that someone else started
    // (and then tricked this browser into finishing) has no cookie here and stops.
    const q = ctx.url.searchParams;
    const state = q.get('state');
    const cookieState = ctx.cookies[OAUTH_COOKIE];
    const pending = state && cookieState && state === cookieState ? app.oauth.take(state) : null;
    if (!pending) return fail(app, ctx, 'google_state');

    if (q.get('error')) return fail(app, ctx, q.get('error') === 'access_denied' ? 'google_denied' : 'google_failed');
    const code = q.get('code');
    if (!code || code.length > 2048) return fail(app, ctx, 'google_failed');

    let profile: GoogleProfile;
    try {
      profile = await google.exchange(code, pending.codeVerifier, redirectUri, pending.nonce);
    } catch (e) {
      // `reason` is a short code or Google's own `error` text, never a token or the secret
      console.warn(`[google] sign-in failed: ${e instanceof GoogleError ? e.reason : 'unexpected error'}`);
      return fail(app, ctx, 'google_failed');
    }
    if (!profile.emailVerified) return fail(app, ctx, 'google_unverified');

    let outcome: Outcome;
    try {
      outcome = resolveUser(app, profile, pending.locale, ctx.ip);
    } catch (e) {
      if (e instanceof HttpError) return fail(app, ctx, e.code);
      throw e;
    }
    if ('error' in outcome) return fail(app, ctx, outcome.error);

    ctx.setCookie(oauthCookie(app, '', 0));
    startSession(app, ctx, outcome.user.id);
    run(app.db, 'UPDATE users SET last_login_at = ? WHERE id = ?', nowIso(), outcome.user.id);
    ctx.redirect('/');
  });
}
