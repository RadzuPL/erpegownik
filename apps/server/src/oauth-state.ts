import { newToken, sha256 } from './security';

export interface OAuthPending {
  /** A state issued for one provider is refused at the callback of another. */
  provider: 'google' | 'discord';
  nonce: string;
  codeVerifier: string;
  locale: 'pl' | 'en';
  /** Set when a signed-in person links Discord to the account they are using: that account's id. Never set for a sign-in. */
  link?: string;
  /** Where the browser goes after a successful link (a path inside the app, checked when the flow starts). */
  returnTo?: string;
  /** With `link`: the person asked for the picture of this provider (the account page), nothing is linked. */
  avatar?: boolean;
}

const TTL_MS = 10 * 60 * 1000;
/** Anyone can open /api/auth/google/start, so what waits for an answer from Google is capped. */
const MAX_PENDING = 2000;

/**
 * Sign-ins that left for Google and have not come back. Kept in memory (like the rate limits): a restart in the middle
 * of a sign-in only means pressing the button again. The key is the hash of `state`; the browser holds `state` in a
 * cookie and Google sends it back, and both must match (that is what stops someone else's sign-in being slipped in).
 */
export class OAuthStates {
  private readonly pending = new Map<string, OAuthPending & { expires: number }>();

  /** Returns the `state` to send to Google and to put in the cookie. */
  begin(data: OAuthPending, now = Date.now()): string {
    this.sweep(now);
    if (this.pending.size >= MAX_PENDING) {
      // Drop the oldest one instead of refusing: the map keeps its insertion order
      const oldest = this.pending.keys().next().value;
      if (oldest !== undefined) this.pending.delete(oldest);
    }
    const state = newToken();
    this.pending.set(sha256(state), { ...data, expires: now + TTL_MS });
    return state;
  }

  /** One use only: a state that was taken is gone, so a repeated callback fails. */
  take(state: string, provider: OAuthPending['provider'], now = Date.now()): OAuthPending | null {
    const key = sha256(state);
    const found = this.pending.get(key);
    this.pending.delete(key);
    if (!found || found.expires <= now || found.provider !== provider) return null;
    return { provider: found.provider, nonce: found.nonce, codeVerifier: found.codeVerifier, locale: found.locale, link: found.link, returnTo: found.returnTo, avatar: found.avatar };
  }

  get size(): number {
    return this.pending.size;
  }

  private sweep(now: number) {
    for (const [k, v] of this.pending) if (v.expires <= now) this.pending.delete(k);
  }
}
