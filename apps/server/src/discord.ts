/**
 * Sign in with Discord: the OAuth2 "authorization code" flow with PKCE, done by hand with `fetch` (no library), like Google's.
 * Discord has no id_token, so the person is read from `GET /users/@me` with the access token we have just been given over TLS.
 * The scopes are `identify` and `email` for signing in, and `identify` alone for linking Discord to an account that is already
 * signed in (that only needs the person's id). The access token is thrown away after one call (and revoked, best effort).
 *
 * Secrets: the client secret, the authorization code and the tokens never reach a log, an error message or a response.
 */

import { discordPictureUrl } from './picture-import';

const AUTH_URL = 'https://discord.com/oauth2/authorize';
const TOKEN_URL = 'https://discord.com/api/oauth2/token';
const REVOKE_URL = 'https://discord.com/api/oauth2/token/revoke';
const USER_URL = 'https://discord.com/api/users/@me';

/** What we keep of a Discord account. `sub` is the user's id (a snowflake); the e-mail can change. */
export interface DiscordProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  /** The address of the picture of the account on Discord's CDN, built from the avatar hash; '' when the person has none of their own. */
  picture?: string;
}

export interface DiscordAuthRequest {
  /** What is asked from the person: `signin` wants the address as well, `link` only who they are. */
  purpose?: 'signin' | 'link';
  state: string;
  codeChallenge: string;
  redirectUri: string;
}

export interface DiscordApi {
  /** The address the browser is sent to. */
  authUrl(req: DiscordAuthRequest): string;
  /** Trades the code for the profile; throws a DiscordError. For `link` the profile has no address (it was not asked for). */
  exchange(code: string, codeVerifier: string, redirectUri: string, purpose?: 'signin' | 'link'): Promise<DiscordProfile>;
}

/** `reason` is safe to log: a short code, or the `error` Discord answered with (e.g. invalid_grant). */
export class DiscordError extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}

type Fetch = typeof fetch;

const safeReason = (v: unknown): string => (typeof v === 'string' && /^[\w .:,'/-]{1,120}$/.test(v) ? v : 'unknown');

async function readJson(res: Response): Promise<Record<string, unknown>> {
  try {
    const parsed = (await res.json()) as unknown;
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch {
    /* not JSON */
  }
  return {};
}

/** The person from the body of `GET /users/@me`. Anything missing or of the wrong type stops the sign-in. */
export function readUser(body: Record<string, unknown>, purpose: 'signin' | 'link' = 'signin'): DiscordProfile {
  const id = body['id'];
  const email = body['email'];
  if (typeof id !== 'string' || !/^\d{1,25}$/.test(id)) throw new DiscordError('no user id');
  // Linking asks for `identify` only, so there is no address to read; the id is all that is kept
  const picture = discordPictureUrl(id, body['avatar']);
  if (purpose === 'link') return { sub: id, email: '', emailVerified: false, picture };
  if (typeof email !== 'string' || !email || email.length > 254) throw new DiscordError('no e-mail');
  return { sub: id, email: email.trim().toLowerCase(), emailVerified: body['verified'] === true, picture };
}

export function createDiscord(
  clientId: string,
  clientSecret: string,
  fetchImpl: Fetch = fetch,
  endpoints: { auth: string; token: string; revoke: string; user: string } = { auth: AUTH_URL, token: TOKEN_URL, revoke: REVOKE_URL, user: USER_URL },
): DiscordApi {
  const headers = { Accept: 'application/json', 'User-Agent': 'Erpegownik (self-hosted RPG diary)' };
  return {
    authUrl(req) {
      const u = new URL(endpoints.auth);
      u.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: req.redirectUri,
        response_type: 'code',
        scope: req.purpose === 'link' ? 'identify' : 'identify email',
        state: req.state,
        code_challenge: req.codeChallenge,
        code_challenge_method: 'S256',
      }).toString();
      return u.toString();
    },

    async exchange(code, codeVerifier, redirectUri, purpose = 'signin') {
      let token: string;
      try {
        const res = await fetchImpl(endpoints.token, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            grant_type: 'authorization_code',
            code,
            code_verifier: codeVerifier,
            redirect_uri: redirectUri,
          }).toString(),
          signal: AbortSignal.timeout(10_000),
        });
        const body = await readJson(res);
        if (!res.ok) {
          const desc = body['error_description'] ? `: ${safeReason(body['error_description'])}` : '';
          throw new DiscordError(`${safeReason(body['error'])}${desc} (HTTP ${res.status})`);
        }
        const t = body['access_token'];
        if (typeof t !== 'string' || !t) throw new DiscordError('no access_token in the answer');
        token = t;
      } catch (e) {
        if (e instanceof DiscordError) throw e;
        // The message of a network error can name the host, never the body; still, keep it to a fixed text
        throw new DiscordError('Discord did not answer');
      }

      try {
        let res: Response;
        try {
          res = await fetchImpl(endpoints.user, { headers: { ...headers, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });
        } catch {
          throw new DiscordError('Discord did not answer');
        }
        const body = await readJson(res);
        if (!res.ok) throw new DiscordError(`${safeReason(body['message'])} (HTTP ${res.status})`);
        return readUser(body, purpose);
      } finally {
        // We keep no Discord token: it has done its one job. Revoking is courtesy, so a failure changes nothing.
        void fetchImpl(endpoints.revoke, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, token, token_type_hint: 'access_token' }).toString(),
          signal: AbortSignal.timeout(5_000),
        }).catch(() => undefined);
      }
    },
  };
}
