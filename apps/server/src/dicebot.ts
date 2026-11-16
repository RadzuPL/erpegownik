import { describeRoll, type RollResult, type Tone } from '@chronomancer/engine';

/**
 * The dice bot. It only ever *sends* messages, so it needs the REST API and nothing else: no gateway connection, no
 * intents, no library. The token comes from DISCORD_BOT_TOKEN and never leaves this file (not in logs, not in errors).
 */

const API = 'https://discord.com/api/v10';
const TIMEOUT_MS = 8000;
const CACHE_MS = 60_000;
const READ_RETRY_MAX_MS = 3000;
const SEND_ATTEMPTS = 5;
const SEND_MAX_WAIT_MS = 30_000;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** View Channel (1 << 10) + Send Messages (1 << 11) + Embed Links (1 << 14) + Attach Files (1 << 15, for the picture of a card). */
export const BOT_PERMISSIONS = 52224;

export type DiceBotErrorCode =
  | 'discord_unauthorized' // the token is wrong or was reset
  | 'discord_forbidden' // the bot is not in that server, or may not write in that channel
  | 'discord_not_found'
  | 'discord_rate_limited'
  | 'discord_unavailable';

export class DiceBotError extends Error {
  constructor(
    readonly code: DiceBotErrorCode,
    readonly retryAfterSec?: number,
    /** The same, in milliseconds and not rounded up: what Discord actually asked for. */
    readonly retryAfterMs?: number,
  ) {
    super(code);
  }
}

export interface NamedId {
  id: string;
  name: string;
}

export interface DiscordEmbed {
  title: string;
  description: string;
  color: number;
  footer: { text: string };
  /** `attachment://<file name>` of the picture that goes with the message. */
  thumbnail?: { url: string };
}

/** A picture to attach to a message (the card's avatar, shown as the thumbnail of the embed). */
export interface DiscordFile {
  name: string;
  mime: string;
  data: Uint8Array;
}

export interface DiceBotApi {
  /** The bot's own id (which is also the application id, used for the invite link) and name. */
  me(): Promise<NamedId>;
  /** Servers the bot is in. `refresh` skips the one-minute cache (after the bot was added to a server). */
  guilds(refresh?: boolean): Promise<NamedId[]>;
  /** Text channels of one server. */
  channels(guildId: string, refresh?: boolean): Promise<NamedId[]>;
  send(channelId: string, embed: DiscordEmbed, file?: DiscordFile): Promise<void>;
}

type Fetch = typeof fetch;

export function createDiceBot(token: string, fetchImpl: Fetch = fetch, base: string = API): DiceBotApi {
  const cache = new Map<string, { at: number; value: unknown }>();

  /** One request. Throws a DiceBotError; `onHeaders` sees the headers of any answer that has them. */
  async function request(method: string, path: string, body?: unknown, onHeaders?: (h: Headers) => void): Promise<unknown> {
    let res: Response;
    try {
      res = await fetchImpl(`${base}${path}`, {
        method,
        headers: {
          Authorization: `Bot ${token}`,
          // A form carries its own type (with the boundary): fetch sets it
          ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
          'User-Agent': 'DiscordBot (https://github.com/RadzuPL/chronomancer, 1)',
        },
        body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new DiceBotError('discord_unavailable');
    }
    onHeaders?.(res.headers);
    if (res.ok) return res.status === 204 ? null : ((await res.json()) as unknown);
    if (res.status === 401) throw new DiceBotError('discord_unauthorized');
    if (res.status === 403) throw new DiceBotError('discord_forbidden');
    if (res.status === 404) throw new DiceBotError('discord_not_found');
    if (res.status === 429) {
      const data = (await res.json().catch(() => ({}))) as { retry_after?: number };
      const seconds = typeof data.retry_after === 'number' && data.retry_after >= 0 ? data.retry_after : 1;
      throw new DiceBotError('discord_rate_limited', Math.ceil(seconds), Math.ceil(seconds * 1000));
    }
    throw new DiceBotError('discord_unavailable');
  }

  /** Reads ask again once when Discord says "a moment" (a short moment); sending has its own, longer patience. */
  async function call(method: string, path: string, body?: unknown, onHeaders?: (h: Headers) => void): Promise<unknown> {
    try {
      return await request(method, path, body, onHeaders);
    } catch (e) {
      if (method === 'GET' && e instanceof DiceBotError && e.code === 'discord_rate_limited' && (e.retryAfterMs ?? 0) <= READ_RETRY_MAX_MS) {
        await sleep((e.retryAfterMs ?? 0) + 50);
        return request(method, path, body, onHeaders);
      }
      throw e;
    }
  }

  /**
   * Messages go out one after another per channel, never faster than Discord allows (5 per 5 seconds in a channel):
   * the headers of every answer say how many are left and when the window opens again, and a 429 is waited out and
   * tried again. A burst of rolls therefore arrives in order and a little later instead of failing.
   */
  const lanes = new Map<string, { chain: Promise<void>; notBefore: number }>();
  const lane = (channelId: string) => {
    let l = lanes.get(channelId);
    if (!l) lanes.set(channelId, (l = { chain: Promise.resolve(), notBefore: 0 }));
    return l;
  };

  async function cached<T>(key: string, load: () => Promise<T>, ttl = CACHE_MS, refresh = false): Promise<T> {
    const hit = cache.get(key);
    if (!refresh && hit && Date.now() - hit.at < ttl) return hit.value as T;
    const value = await load();
    cache.set(key, { at: Date.now(), value });
    return value;
  }

  return {
    me: () =>
      cached(
        'me',
        async () => {
          const u = (await call('GET', '/users/@me')) as { id: string; username: string };
          return { id: u.id, name: u.username };
        },
        60 * 60_000,
      ),

    guilds: (refresh) =>
      cached('guilds', async () => {
        const list = (await call('GET', '/users/@me/guilds?limit=200')) as Array<{ id: string; name: string }>;
        return list.map((g) => ({ id: g.id, name: g.name })).sort((a, b) => a.name.localeCompare(b.name));
      }, CACHE_MS, refresh),

    channels: (guildId, refresh) =>
      cached(`channels:${guildId}`, async () => {
        const list = (await call('GET', `/guilds/${encodeURIComponent(guildId)}/channels`)) as Array<{
          id: string;
          name: string;
          type: number;
          position?: number;
        }>;
        // 0 = text channel, 5 = announcement channel
        return list
          .filter((c) => c.type === 0 || c.type === 5)
          .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
          .map((c) => ({ id: c.id, name: c.name }));
      }, CACHE_MS, refresh),

    send(channelId, embed, file) {
      const l = lane(channelId);
      const message = {
        embeds: [embed],
        // A character called "@everyone" must not ping anyone.
        allowed_mentions: { parse: [] },
      };
      const plain = { ...message, embeds: [{ ...embed, thumbnail: undefined }] };
      // With a picture the message is a form: the JSON, and the file it points to as attachment://<name>
      const form = (): FormData => {
        const f = new FormData();
        f.append('payload_json', JSON.stringify({ ...message, attachments: [{ id: 0, filename: file!.name }] }));
        f.append('files[0]', new Blob([file!.data as unknown as ArrayBuffer], { type: file!.mime }), file!.name);
        return f;
      };
      const job = async (): Promise<void> => {
        let patience = 1000;
        // A bot that was invited before pictures existed may not attach files: then the message goes out without the picture
        let withFile = file !== undefined;
        for (let attempt = 0; attempt < SEND_ATTEMPTS; attempt++) {
          const wait = l.notBefore - Date.now();
          if (wait > 0) await sleep(Math.min(wait, SEND_MAX_WAIT_MS));
          try {
            await request('POST', `/channels/${encodeURIComponent(channelId)}/messages`, withFile ? form() : plain, (h) => {
              // "remaining 0, reset after 1.2": the next message waits for the window to open
              if (h.get('x-ratelimit-remaining') === '0') {
                const after = Number(h.get('x-ratelimit-reset-after'));
                if (Number.isFinite(after) && after > 0) l.notBefore = Math.max(l.notBefore, Date.now() + Math.ceil(after * 1000) + 20);
              }
            });
            return;
          } catch (e) {
            if (withFile && e instanceof DiceBotError && e.code === 'discord_forbidden') {
              withFile = false;
              attempt--;
              continue;
            }
            if (!(e instanceof DiceBotError) || e.code !== 'discord_rate_limited') throw e;
            patience = e.retryAfterMs ?? 1000;
            l.notBefore = Math.max(l.notBefore, Date.now() + patience + 50);
          }
        }
        throw new DiceBotError('discord_rate_limited', Math.ceil(patience / 1000), patience);
      };
      const run = l.chain.then(job, job);
      l.chain = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
  };
}

export const inviteUrl = (botId: string): string =>
  `https://discord.com/oauth2/authorize?client_id=${encodeURIComponent(botId)}&scope=bot&permissions=${BOT_PERMISSIONS}`;

const TONE_COLOR: Record<Tone, number> = {
  critical: 0xf2c94c,
  good: 0x72d345,
  bad: 0xa81818,
  fumble: 0x6b0f0f,
  neutral: 0x2b2b2b,
};

const clip = (s: string, n: number): string => (s.length <= n ? s : `${s.slice(0, n - 1)}…`);

/** One roll as a Discord message. The text is the same one the sheet shows. */
export function rollEmbed(result: RollResult, lang: 'pl' | 'en', characterName: string, avatarFile?: string): DiscordEmbed {
  const text = describeRoll(result, lang);
  return {
    title: clip(`${characterName || (lang === 'pl' ? 'Postać bez imienia' : 'Unnamed character')} · ${result.label}`, 256),
    description: clip(text.detail ? `**${text.headline}**\n${text.detail}` : `**${text.headline}**`, 4096),
    color: TONE_COLOR[text.tone],
    footer: { text: 'Erpegownik' },
    ...(avatarFile ? { thumbnail: { url: `attachment://${avatarFile}` } } : {}),
  };
}

export function testEmbed(lang: 'pl' | 'en', characterName: string): DiscordEmbed {
  return {
    title: clip(characterName || (lang === 'pl' ? 'Postać bez imienia' : 'Unnamed character'), 256),
    description:
      lang === 'pl'
        ? 'Test: rzuty tej karty będą trafiać na ten kanał.'
        : 'Test: the rolls of this card will be posted in this channel.',
    color: 0x2b2b2b,
    footer: { text: 'Erpegownik' },
  };
}
