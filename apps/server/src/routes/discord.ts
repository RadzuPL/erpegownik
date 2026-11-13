import { createHash, randomBytes } from 'node:crypto';
import { resolveUser, type Outcome } from '../accounts-oauth';
import { limit, MIN, type App } from '../context';
import { DiscordError, type DiscordProfile } from '../discord';
import { nowIso, run } from '../db';
import { HttpError, type Ctx, type Router } from '../http';
import { newToken } from '../security';
import { startSession } from '../session';

/** Holds `state` between the start and the return from Discord. Only the callback path ever sees it. */
const OAUTH_COOKIE = 'chr_oauth';
const CALLBACK_PATH = '/api/auth/discord/callback';

const oauthCookie = (app: App, value: string, maxAgeSec: number): string =>
  // Lax, not Strict: the browser comes back from another site, and a Strict cookie would not be sent then
  `${OAUTH_COOKIE}=${value}; Path=/api/auth/discord; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${app.config.secureCookies ? '; Secure' : ''}`;

/** Sends the browser back to the login page, which shows what `code` means (`err.<code>` in the web app). */
function fail(app: App, ctx: Ctx, code: string): void {
  ctx.setCookie(oauthCookie(app, '', 0));
  ctx.redirect(`/login?error=${encodeURIComponent(code)}`);
}

export function registerDiscordRoutes(r: Router, app: App) {
  const redirectUri = `${app.config.baseUrl}${CALLBACK_PATH}`;

  r.add('GET', '/api/auth/discord/start', (ctx) => {
    const discord = app.discord;
    if (!discord) throw new HttpError(404, 'not_found');
    try {
      limit(app, `discord:start:ip:${ctx.ip}`, 30, 15 * MIN);
    } catch {
      return fail(app, ctx, 'rate_limited');
    }
    const locale = ctx.url.searchParams.get('lang') === 'en' ? 'en' : 'pl';
    const codeVerifier = randomBytes(32).toString('base64url');
    // Discord sends no nonce back (there is no id_token); the pair of the cookie and `state` is what ties the answer to this browser
    const state = app.oauth.begin({ provider: 'discord', nonce: newToken(), codeVerifier, locale });
    ctx.setCookie(oauthCookie(app, state, 10 * 60));
    ctx.redirect(discord.authUrl({ state, codeChallenge: createHash('sha256').update(codeVerifier).digest('base64url'), redirectUri }));
  });

  r.add('GET', CALLBACK_PATH, async (ctx) => {
    const discord = app.discord;
    if (!discord) throw new HttpError(404, 'not_found');
    try {
      limit(app, `discord:callback:ip:${ctx.ip}`, 30, 15 * MIN);
    } catch {
      return fail(app, ctx, 'rate_limited');
    }

    // The state Discord sends back must be the one this very browser was given (see the Google route)
    const q = ctx.url.searchParams;
    const state = q.get('state');
    const cookieState = ctx.cookies[OAUTH_COOKIE];
    const pending = state && cookieState && state === cookieState ? app.oauth.take(state, 'discord') : null;
    if (!pending) return fail(app, ctx, 'discord_state');

    if (q.get('error')) return fail(app, ctx, q.get('error') === 'access_denied' ? 'discord_denied' : 'discord_failed');
    const code = q.get('code');
    if (!code || code.length > 2048) return fail(app, ctx, 'discord_failed');

    let profile: DiscordProfile;
    try {
      profile = await discord.exchange(code, pending.codeVerifier, redirectUri);
    } catch (e) {
      // `reason` is a short code or Discord's own `error` text, never a token or the secret
      console.warn(`[discord] sign-in failed: ${e instanceof DiscordError ? e.reason : 'unexpected error'}`);
      return fail(app, ctx, 'discord_failed');
    }
    if (!profile.emailVerified) return fail(app, ctx, 'discord_unverified');

    let outcome: Outcome;
    try {
      outcome = resolveUser(app, 'discord', profile, pending.locale, ctx.ip);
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
