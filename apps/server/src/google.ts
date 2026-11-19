/**
 * Sign in with Google: the OpenID Connect "authorization code" flow with PKCE, done by hand with `fetch` (no library).
 * The id_token is taken straight from Google's token endpoint over TLS, which is the case where OpenID Connect
 * (Core 3.1.3.7) lets a client skip checking the signature; everything else in it is checked below.
 *
 * Secrets: the client secret, the authorization code and the tokens never reach a log, an error message or a response.
 */

import { googlePictureUrl } from './picture-import';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);

/** What we keep of a Google account. `sub` is the stable id; the e-mail can change. */
export interface GoogleProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  /** The name Google shows; only used to know who signed in, never stored. */
  name: string;
  /** The address of the picture of the account (Google's own hosts only, checked again before it is fetched); '' when none. */
  picture?: string;
}

export interface GoogleAuthRequest {
  state: string;
  nonce: string;
  codeChallenge: string;
  redirectUri: string;
  /** Language of Google's own screens. */
  lang: 'pl' | 'en';
}

export interface GoogleApi {
  /** The address the browser is sent to. */
  authUrl(req: GoogleAuthRequest): string;
  /** Trades the code for the profile; throws a GoogleError. */
  exchange(code: string, codeVerifier: string, redirectUri: string, nonce: string): Promise<GoogleProfile>;
}

/** `reason` is safe to log: a short code, or the `error` Google answered with (e.g. redirect_uri_mismatch). */
export class GoogleError extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}

type Fetch = typeof fetch;

const safeReason = (v: unknown): string => (typeof v === 'string' && /^[\w .:,'/-]{1,120}$/.test(v) ? v : 'unknown');

function decodePayload(jwt: string): Record<string, unknown> {
  const parts = jwt.split('.');
  if (parts.length !== 3 || !parts[1]) throw new GoogleError('malformed id_token');
  try {
    const json = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as unknown;
    if (typeof json !== 'object' || json === null || Array.isArray(json)) throw new Error('not an object');
    return json as Record<string, unknown>;
  } catch {
    throw new GoogleError('malformed id_token');
  }
}

/** The checks of OpenID Connect Core 3.1.3.7 that apply when the token comes directly from the token endpoint. */
export function readIdToken(idToken: string, clientId: string, nonce: string, nowSec = Math.floor(Date.now() / 1000)): GoogleProfile {
  const c = decodePayload(idToken);
  if (typeof c['iss'] !== 'string' || !ISSUERS.has(c['iss'])) throw new GoogleError('wrong issuer');
  const aud = c['aud'];
  if (!(aud === clientId || (Array.isArray(aud) && aud.includes(clientId)))) throw new GoogleError('wrong audience');
  if (typeof c['exp'] !== 'number' || c['exp'] <= nowSec) throw new GoogleError('id_token expired');
  if (c['nonce'] !== nonce) throw new GoogleError('wrong nonce');
  const sub = c['sub'];
  const email = c['email'];
  if (typeof sub !== 'string' || !sub || sub.length > 255) throw new GoogleError('no subject');
  if (typeof email !== 'string' || !email || email.length > 254) throw new GoogleError('no e-mail');
  return {
    sub,
    email: email.trim().toLowerCase(),
    emailVerified: c['email_verified'] === true || c['email_verified'] === 'true',
    name: typeof c['name'] === 'string' ? c['name'] : '',
    picture: googlePictureUrl(c['picture']),
  };
}

export function createGoogle(
  clientId: string,
  clientSecret: string,
  fetchImpl: Fetch = fetch,
  endpoints: { auth: string; token: string } = { auth: AUTH_URL, token: TOKEN_URL },
): GoogleApi {
  return {
    authUrl(req) {
      const u = new URL(endpoints.auth);
      u.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: req.redirectUri,
        response_type: 'code',
        scope: 'openid email profile',
        state: req.state,
        nonce: req.nonce,
        code_challenge: req.codeChallenge,
        code_challenge_method: 'S256',
        hl: req.lang,
        // Always show the account chooser: someone with two Google accounts must be able to pick the right one
        prompt: 'select_account',
      }).toString();
      return u.toString();
    },

    async exchange(code, codeVerifier, redirectUri, nonce) {
      let res: Response;
      try {
        res = await fetchImpl(endpoints.token, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
          body: new URLSearchParams({
            code,
            client_id: clientId,
            client_secret: clientSecret,
            code_verifier: codeVerifier,
            redirect_uri: redirectUri,
            grant_type: 'authorization_code',
          }).toString(),
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        // The message of a network error can name the host, never the body; still, keep it to a fixed text
        throw new GoogleError('Google did not answer');
      }
      let body: Record<string, unknown> = {};
      try {
        const parsed = (await res.json()) as unknown;
        if (typeof parsed === 'object' && parsed !== null) body = parsed as Record<string, unknown>;
      } catch {
        /* not JSON */
      }
      if (!res.ok) {
        const desc = body['error_description'] ? `: ${safeReason(body['error_description'])}` : '';
        throw new GoogleError(`${safeReason(body['error'])}${desc} (HTTP ${res.status})`);
      }
      const idToken = body['id_token'];
      if (typeof idToken !== 'string') throw new GoogleError('no id_token in the answer');
      return readIdToken(idToken, clientId, nonce);
    },
  };
}
