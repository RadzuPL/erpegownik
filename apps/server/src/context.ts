import type { Config } from './config';
import type { DB } from './db';
import type { DiscordApi } from './discord';
import type { GoogleApi } from './google';
import { HttpError, type Ctx } from './http';
import type { Mailer } from './mailer';
import type { RateLimiter } from './security';

export interface App {
  config: Config;
  db: DB;
  mailer: Mailer;
  limiter: RateLimiter;
  /** Sign in with Google, or null when GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are not set. */
  google: GoogleApi | null;
  /** Sign in with Discord, or null when DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET are not set. */
  discord: DiscordApi | null;
  /** Sign-ins that are on their way to Google and back (see routes/google.ts). */
  oauth: import('./oauth-state').OAuthStates;
}

/** Throws 429 when the action was done too often within the window. */
export function limit(app: App, key: string, max: number, windowMs: number): void {
  if (!app.limiter.allow(key, max, windowMs)) throw new HttpError(429, 'rate_limited');
}

export const MIN = 60 * 1000;
export const HOUR = 60 * MIN;

export function bodyString(ctx: Ctx, key: string): string | undefined {
  const v = ctx.object()[key];
  return typeof v === 'string' ? v : undefined;
}
