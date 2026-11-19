import type { Rng } from '@chronomancer/engine';
import type { Catalog } from './catalog';
import type { Config } from './config';
import type { DB } from './db';
import type { DiceBotApi } from './dicebot';
import type { DiscordApi } from './discord';
import type { GoogleApi } from './google';
import { HttpError, type Ctx } from './http';
import type { Mailer } from './mailer';
import type { PictureFetcher } from './picture-import';
import type { RollBook } from './rollbook';
import type { Rooms } from './teamdice';
import type { RateLimiter } from './security';
import type { LoadMonitor } from './sysload';
import type { UpdateChecker } from './updates';

export interface App {
  config: Config;
  db: DB;
  /** The sheet templates of every game system (read once at the start). */
  catalog: Catalog;
  mailer: Mailer;
  limiter: RateLimiter;
  /** Sign in with Google, or null when GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are not set. */
  google: GoogleApi | null;
  /** Sign in with Discord, or null when DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET are not set. */
  discord: DiscordApi | null;
  /** The dice bot, or null when DISCORD_BOT_TOKEN is not set. It is the same Discord application as the sign-in above, but another credential. */
  dicebot: DiceBotApi | null;
  /** Fetches the picture of a Google or Discord account (a fixed list of hosts, a size limit, the first bytes checked). */
  fetchPicture: PictureFetcher;
  /** Looks for a newer release (admin Settings page). */
  updates: Pick<UpdateChecker, 'status' | 'checkNow'>;
  /** CPU and memory samples for the admin page. */
  load: Pick<LoadMonitor, 'snapshot'>;
  /** Failed rolls that can still be pushed or bought up. */
  rolls: RollBook;
  /** Team dice rooms (in memory). */
  rooms: Rooms;
  /** The source of every die the server rolls (tests put a scripted one here). */
  rng: Rng;
  /** How long a roll waits for Discord before the answer says "queued". */
  deliveryWaitMs: number;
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
