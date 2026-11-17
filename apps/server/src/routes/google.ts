import { createHash, randomBytes } from 'node:crypto';
import { resolveUser, type Outcome } from '../accounts-oauth';
import { limit, MIN, type App } from '../context';
import { nowIso, run } from '../db';
import { GoogleError, type GoogleProfile } from '../google';
import { HttpError, type Ctx, type Router } from '../http';
import { newToken } from '../security';
import { startSession } from '../session';

/** Holds `state` between the start and the return from Google. Only the callback path ever sees it. */
const OAUTH_COOKIE = 'erp_oauth';
const CALLBACK_PATH = '/api/auth/google/callback';

const oauthCookie = (app: App, value: string, maxAgeSec: number): string =>
  // Lax, not Strict: the browser comes back from another site, and a Strict cookie would not be sent then
  `${OAUTH_COOKIE}=${value}; Path=/api/auth/google; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${app.config.secureCookies ? '; Secure' : ''}`;

/** Sends the browser back to the login page, which shows what `code` means (`err.<code>` in the web app). */
function fail(app: App, ctx: Ctx, code: string): void {
  ctx.setCookie(oauthCookie(app, '', 0));
  ctx.redirect(`/login?error=${encodeURIComponent(code)}`);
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
    const state = app.oauth.begin({ provider: 'google', nonce, codeVerifier, locale });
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
    const pending = state && cookieState && state === cookieState ? app.oauth.take(state, 'google') : null;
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
      outcome = resolveUser(app, 'google', profile, pending.locale, ctx.ip);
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
