import { createHash, randomBytes } from 'node:crypto';
import { importProviderPicture } from '../account-avatar';
import { discordIdOf, resolveUser, type Outcome } from '../accounts-oauth';
import { limit, MIN, type App } from '../context';
import { DiscordError, type DiscordProfile } from '../discord';
import { all, nowIso, one, run } from '../db';
import { HttpError, type Ctx, type Router } from '../http';
import { newToken, NO_PASSWORD } from '../security';
import { requireUser, sessionUser, startSession } from '../session';

/** Holds `state` between the start and the return from Discord. Only the callback path ever sees it. */
const OAUTH_COOKIE = 'erp_oauth';
const CALLBACK_PATH = '/api/auth/discord/callback';

const oauthCookie = (app: App, value: string, maxAgeSec: number): string =>
  // Lax, not Strict: the browser comes back from another site, and a Strict cookie would not be sent then
  `${OAUTH_COOKIE}=${value}; Path=/api/auth/discord; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${app.config.secureCookies ? '; Secure' : ''}`;

/** Sends the browser back to the login page, which shows what `code` means (`err.<code>` in the web app). */
function fail(app: App, ctx: Ctx, code: string): void {
  ctx.setCookie(oauthCookie(app, '', 0));
  ctx.redirect(`/login?error=${encodeURIComponent(code)}`);
}

/** A failed link goes back to the account page, which says why (`err.<code>` in the web app). */
function failLink(app: App, ctx: Ctx, code: string): void {
  ctx.setCookie(oauthCookie(app, '', 0));
  ctx.redirect(`/account?discord_error=${encodeURIComponent(code)}`);
}

/** A picture asked for on the account page goes back there, with the result in the address (`avatar=ok` or `avatar_error=<code>`). */
function backToAccount(app: App, ctx: Ctx, error: string | null): void {
  ctx.setCookie(oauthCookie(app, '', 0));
  ctx.redirect(error ? `/account?avatar_error=${encodeURIComponent(error)}` : '/account?avatar=ok');
}

/** Where a successful link returns to: the account page, or the card whose settings asked for it. Nothing else is accepted. */
function returnPath(next: string | null): string {
  const card = next?.match(/^c:([0-9a-f-]{36})$/);
  return card ? `/c/${card[1]}` : '/account';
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

  /**
   * Links Discord to the account the person is signed in with. Only `identify` is asked for: the id is kept (it is what
   * the bot needs to ask Discord what this person may do in a channel) and the token is thrown away like at sign-in.
   * It comes back to the same callback as a sign-in, which is the one address registered with Discord.
   */
  r.add('GET', '/api/account/discord/link', (ctx) => {
    const user = requireUser(app, ctx);
    const discord = app.discord;
    if (!discord) throw new HttpError(404, 'not_found');
    try {
      limit(app, `discord:link:user:${user.id}`, 20, 15 * MIN);
    } catch {
      return failLink(app, ctx, 'rate_limited');
    }
    const codeVerifier = randomBytes(32).toString('base64url');
    const state = app.oauth.begin({ provider: 'discord', nonce: newToken(), codeVerifier, locale: user.locale, link: user.id, returnTo: returnPath(ctx.url.searchParams.get('next')) });
    ctx.setCookie(oauthCookie(app, state, 10 * 60));
    ctx.redirect(discord.authUrl({ purpose: 'link', state, codeChallenge: createHash('sha256').update(codeVerifier).digest('base64url'), redirectUri }));
  });

  /** The person asks for their Discord picture on the account page: `identify` only, nothing is linked, the token is thrown away. */
  r.add('GET', '/api/account/discord/avatar', (ctx) => {
    const user = requireUser(app, ctx);
    const discord = app.discord;
    if (!discord) throw new HttpError(404, 'not_found');
    try {
      limit(app, `discord:avatar:user:${user.id}`, 20, 15 * MIN);
    } catch {
      return backToAccount(app, ctx, 'rate_limited');
    }
    const codeVerifier = randomBytes(32).toString('base64url');
    const state = app.oauth.begin({ provider: 'discord', nonce: newToken(), codeVerifier, locale: user.locale, link: user.id, avatar: true, returnTo: '/account' });
    ctx.setCookie(oauthCookie(app, state, 10 * 60));
    ctx.redirect(discord.authUrl({ purpose: 'link', state, codeChallenge: createHash('sha256').update(codeVerifier).digest('base64url'), redirectUri }));
  });

  r.add('POST', '/api/account/discord/unlink', (ctx) => {
    const user = requireUser(app, ctx);
    const mine = all<{ provider: string }>(app.db, 'SELECT provider FROM identities WHERE user_id = ?', user.id);
    if (!mine.some((i) => i.provider === 'discord')) throw new HttpError(404, 'not_found');
    // An account that only knows how to sign in with Discord would lock its owner out
    if (user.password_hash === NO_PASSWORD && !mine.some((i) => i.provider !== 'discord')) throw new HttpError(409, 'last_sign_in');
    run(app.db, "DELETE FROM identities WHERE provider = 'discord' AND user_id = ?", user.id);
    ctx.json(200, { ok: true });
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

    // A picture asked for by a signed-in person: finished by the same person, and nothing is linked
    if (pending.avatar === true) {
      const me = sessionUser(app, ctx);
      if (!me || me.id !== pending.link) return backToAccount(app, ctx, 'unauthorized');
      if (q.get('error')) return backToAccount(app, ctx, q.get('error') === 'access_denied' ? 'discord_denied' : 'discord_failed');
      const authCode = q.get('code');
      if (!authCode || authCode.length > 2048) return backToAccount(app, ctx, 'discord_failed');
      try {
        const asked = await discord.exchange(authCode, pending.codeVerifier, redirectUri, 'link');
        return backToAccount(app, ctx, await importProviderPicture(app, me.id, asked.picture ?? ''));
      } catch (e) {
        console.warn(`[discord] picture failed: ${e instanceof DiscordError ? e.reason : 'unexpected error'}`);
        return backToAccount(app, ctx, 'discord_failed');
      }
    }

    // A link was started by a signed-in person and must be finished by the same one
    const linking = pending.link !== undefined;
    const bail = (code: string) => (linking ? failLink(app, ctx, code) : fail(app, ctx, code));
    const me = linking ? sessionUser(app, ctx) : null;
    if (linking && (!me || me.id !== pending.link)) return bail('unauthorized');

    if (q.get('error')) return bail(q.get('error') === 'access_denied' ? 'discord_denied' : 'discord_failed');
    const code = q.get('code');
    if (!code || code.length > 2048) return bail('discord_failed');

    let profile: DiscordProfile;
    try {
      profile = await discord.exchange(code, pending.codeVerifier, redirectUri, linking ? 'link' : 'signin');
    } catch (e) {
      // `reason` is a short code or Discord's own `error` text, never a token or the secret
      console.warn(`[discord] ${linking ? 'link' : 'sign-in'} failed: ${e instanceof DiscordError ? e.reason : 'unexpected error'}`);
      return bail('discord_failed');
    }

    if (linking && me) {
      const owner = one<{ user_id: string }>(app.db, "SELECT user_id FROM identities WHERE provider = 'discord' AND subject = ?", profile.sub);
      // This Discord account is somebody else's already, or this account has a different one: neither is replaced silently
      if (owner && owner.user_id !== me.id) return failLink(app, ctx, 'discord_taken');
      if (!owner && discordIdOf(app, me.id)) return failLink(app, ctx, 'discord_already_linked');
      if (!owner) {
        run(app.db, "INSERT INTO identities (provider, subject, user_id, email, created_at) VALUES ('discord', ?, ?, '', ?)", profile.sub, me.id, nowIso());
      }
      ctx.setCookie(oauthCookie(app, '', 0));
      return ctx.redirect(pending.returnTo ?? '/account');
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

    // The first sign-in that made the account takes the picture along (a failure changes nothing: it can be asked for later)
    if (outcome.created) await importProviderPicture(app, outcome.user.id, profile.picture ?? '');

    ctx.setCookie(oauthCookie(app, '', 0));
    startSession(app, ctx, outcome.user.id);
    run(app.db, 'UPDATE users SET last_login_at = ? WHERE id = ?', nowIso(), outcome.user.id);
    ctx.redirect('/');
  });
}
