import { describeRoll, type RollResult, type Tone } from '@chronomancer/engine';
import { botMayPost, mayWrite, parseMask, type GuildInfo, type MemberInfo, type OverwriteInfo } from './discord-perms';

/**
 * The dice bot. It only ever *sends* messages, so it needs the REST API and nothing else: no gateway connection, no
 * intents, no library. The token comes from DISCORD_BOT_TOKEN and never leaves this file (not in logs, not in errors).
 */

const API = 'https://discord.com/api/v10';
const TIMEOUT_MS = 8000;
const CACHE_MS = 60_000;
/** What a person may do in a server is looked up again after this long: a lost role shows within half a minute, and a burst of rolls costs nothing. */
const ACCESS_MS = 30_000;
const LOOKUP_PARALLEL = 4;
const READ_RETRY_MAX_MS = 3000;
const SEND_ATTEMPTS = 5;
const SEND_MAX_WAIT_MS = 30_000;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * View Channel (1 << 10) + Send Messages (1 << 11) + Embed Links (1 << 14) + Attach Files (1 << 15, for the picture of a card)
 * + Manage Webhooks (1 << 29, so that a roll can be posted under the name and picture of the player; without it the roll
 * is posted by the bot itself with the player's name above the title).
 */
export const BOT_PERMISSIONS = (1 << 10) | (1 << 11) | (1 << 14) | (1 << 15) | (1 << 29);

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
    /** The HTTP status behind `discord_unavailable`, when Discord answered at all (a 400 says "that message is not acceptable"). */
    readonly status?: number,
    /** What Discord itself said about a refusal (its error `code` and `message`; never a token): for the log and for the person who sets the bot up. */
    readonly detail?: string,
  ) {
    super(code);
  }
}

/** The way a roll was posted. `hook` says why it did not go out as the player when it could have: a short code, with Discord's words in `hookDetail`. */
export interface SendInfo {
  via: 'webhook' | 'bot';
  hook?: 'no_permission' | 'name' | 'rejected' | 'unavailable';
  hookDetail?: string;
}

export interface NamedId {
  id: string;
  name: string;
}

/** Who rolled: the name the person goes by in that server, and his picture there. Both come from Discord, never from the browser. */
export interface DiscordAuthor {
  name: string;
  iconUrl?: string;
}

export interface DiscordEmbed {
  title: string;
  description: string;
  color: number;
  footer: { text: string };
  /** `attachment://<file name>` of the picture that goes with the message. */
  thumbnail?: { url: string };
  /** The line above the title: the person who rolled. */
  author?: { name: string; icon_url?: string };
}

/** What a Discord user may do in one server, as far as the bot can tell. */
export interface GuildAccess {
  /** Text channels in which the person may write and the bot may post. */
  channels: NamedId[];
  author: DiscordAuthor;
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
  /**
   * The servers where this Discord user is a member and has at least one channel to roll in. The bot asks Discord itself
   * (the member lookup works without the "Server Members" intent), so no token of the person is ever needed.
   */
  guildsFor(userId: string, refresh?: boolean): Promise<NamedId[]>;
  /** What the user may do in one server; `null` when he is not a member of it. Answers are kept for half a minute. */
  access(guildId: string, userId: string, refresh?: boolean): Promise<GuildAccess | null>;
  /**
   * Posts a message. With `as` the bot tries to post it under that person's name and picture (through a webhook it makes in
   * the channel, which needs *Manage Webhooks*); where that is not possible it posts the message itself, and `embed.author`
   * says who rolled.
   */
  send(channelId: string, embed: DiscordEmbed, file?: DiscordFile, as?: DiscordAuthor): Promise<SendInfo | void>;
}

/** Where the webhooks the bot made are kept between restarts. The token is a secret. */
export interface WebhookStore {
  get(channelId: string): { id: string; token: string } | undefined;
  put(channelId: string, hook: { id: string; token: string }): void;
  drop(channelId: string): void;
}

export function memoryWebhooks(): WebhookStore {
  const hooks = new Map<string, { id: string; token: string }>();
  return { get: (c) => hooks.get(c), put: (c, h) => void hooks.set(c, h), drop: (c) => void hooks.delete(c) };
}

type Fetch = typeof fetch;

/** Discord refuses a webhook name that contains one of these. */
const REFUSED_NAMES = /clyde|discord/i;
const HOOK_NAME = 'Erpegownik';
const HOOK_TOKEN = /^[\w-]{20,200}$/;
/** A channel where the bot could not get a webhook is not asked again for this long (short: the permission may have just been given). */
const NO_HOOK_MS = 30_000;

export function createDiceBot(token: string, fetchImpl: Fetch = fetch, base: string = API, hooks: WebhookStore = memoryWebhooks()): DiceBotApi {
  const cache = new Map<string, { at: number; value: unknown }>();

  /** One request. Throws a DiceBotError; `onHeaders` sees the headers of any answer that has them. */
  async function request(method: string, path: string, body?: unknown, onHeaders?: (h: Headers) => void, asBot = true): Promise<unknown> {
    let res: Response;
    try {
      res = await fetchImpl(`${base}${path}`, {
        method,
        headers: {
          // A webhook is addressed by its own token, which sits in the path: the bot's token has no business there
          ...(asBot ? { Authorization: `Bot ${token}` } : {}),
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
    // Discord says why in the body of a refusal ({"code": 50013, "message": "Missing Permissions"}); keep that, it is what tells
    // "the bot may not make webhooks here" from "Discord did not like the message"
    const said = async (): Promise<string> => {
      const d = (await res.clone().json().catch(() => ({}))) as { code?: unknown; message?: unknown };
      const text = typeof d.message === 'string' ? d.message.slice(0, 120) : '';
      return `HTTP ${res.status}${typeof d.code === 'number' ? `, Discord ${d.code}` : ''}${text ? `: ${text}` : ''}`;
    };
    if (res.status === 401) throw new DiceBotError('discord_unauthorized', undefined, undefined, 401, await said());
    if (res.status === 403) throw new DiceBotError('discord_forbidden', undefined, undefined, 403, await said());
    if (res.status === 404) throw new DiceBotError('discord_not_found', undefined, undefined, 404, await said());
    if (res.status === 429) {
      const data = (await res.json().catch(() => ({}))) as { retry_after?: number };
      const seconds = typeof data.retry_after === 'number' && data.retry_after >= 0 ? data.retry_after : 1;
      throw new DiceBotError('discord_rate_limited', Math.ceil(seconds), Math.ceil(seconds * 1000));
    }
    throw new DiceBotError('discord_unavailable', undefined, undefined, res.status, await said());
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

  interface TextChannel {
    id: string;
    name: string;
    overwrites: OverwriteInfo[];
  }

  /** The text (0) and announcement (5) channels of a server, with who may do what in each. */
  const textChannels = (guildId: string, refresh?: boolean): Promise<TextChannel[]> =>
    cached(
      `channels:${guildId}`,
      async () => {
        const list = (await call('GET', `/guilds/${encodeURIComponent(guildId)}/channels`)) as Array<{
          id: string;
          name: string;
          type: number;
          position?: number;
          permission_overwrites?: Array<{ id?: unknown; type?: unknown; allow?: unknown; deny?: unknown }>;
        }>;
        return list
          .filter((c) => c.type === 0 || c.type === 5)
          .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
          .map((c) => ({
            id: c.id,
            name: c.name,
            overwrites: (c.permission_overwrites ?? []).flatMap((o): OverwriteInfo[] =>
              typeof o.id === 'string' && (o.type === 0 || o.type === 1) ? [{ id: o.id, type: o.type, allow: parseMask(o.allow), deny: parseMask(o.deny) }] : [],
            ),
          }));
      },
      ACCESS_MS,
      refresh,
    );

  /** The owner and the roles of a server: what the permissions are computed from. */
  const guildInfo = (guildId: string, refresh?: boolean): Promise<GuildInfo> =>
    cached(
      `guild:${guildId}`,
      async () => {
        const g = (await call('GET', `/guilds/${encodeURIComponent(guildId)}`)) as {
          id: string;
          owner_id?: string;
          roles?: Array<{ id?: unknown; permissions?: unknown }>;
        };
        return {
          id: g.id,
          ownerId: typeof g.owner_id === 'string' ? g.owner_id : '',
          roles: (g.roles ?? []).flatMap((r): GuildInfo['roles'] => (typeof r.id === 'string' ? [{ id: r.id, permissions: parseMask(r.permissions) }] : [])),
        };
      },
      ACCESS_MS,
      refresh,
    );

  /** One member of a server, or null when he is not in it (the lookup of a single member needs no privileged intent). */
  const memberOf = (guildId: string, userId: string, refresh?: boolean): Promise<{ info: MemberInfo; author: DiscordAuthor } | null> =>
    cached(
      `member:${guildId}:${userId}`,
      async () => {
        let m: {
          roles?: unknown;
          nick?: string | null;
          avatar?: string | null;
          communication_disabled_until?: string | null;
          user?: { id?: string; username?: string; global_name?: string | null; avatar?: string | null };
        };
        try {
          m = (await call('GET', `/guilds/${encodeURIComponent(guildId)}/members/${encodeURIComponent(userId)}`)) as typeof m;
        } catch (e) {
          if (e instanceof DiceBotError && e.code === 'discord_not_found') return null;
          throw e;
        }
        const until = m.communication_disabled_until ? Date.parse(m.communication_disabled_until) : NaN;
        const name = clip((m.nick || m.user?.global_name || m.user?.username || '').trim(), 80);
        return {
          info: {
            id: userId,
            roles: Array.isArray(m.roles) ? m.roles.filter((r): r is string => typeof r === 'string') : [],
            timedOut: Number.isFinite(until) && until > Date.now(),
          },
          author: { name: name || userId, iconUrl: avatarUrl(guildId, userId, m.avatar, m.user?.avatar) },
        };
      },
      ACCESS_MS,
      refresh,
    );

  /** The webhook of a channel: the one we know, one the bot made earlier, or a new one. `null` when the bot may not make one. */
  const noHook = new Map<string, { until: number; issue: HookIssue }>();
  /** The last reason put in the log for a channel, so that a channel that keeps failing the same way says so once. */
  const told = new Map<string, string>();
  type HookIssue = { hook: NonNullable<SendInfo['hook']>; detail: string };
  const issueOf = (step: string, e: unknown): HookIssue => {
    if (e instanceof DiceBotError) {
      const detail = `${step}: ${e.detail ?? e.code}`;
      if (e.code === 'discord_forbidden') return { hook: 'no_permission', detail };
      if (e.code === 'discord_unavailable' && e.status === 400) return { hook: 'rejected', detail };
      return { hook: 'unavailable', detail };
    }
    return { hook: 'unavailable', detail: `${step}: ${e instanceof Error ? e.name : 'error'}` };
  };
  const tell = (channelId: string, issue: HookIssue) => {
    if (told.get(channelId) === issue.detail) return;
    told.set(channelId, issue.detail);
    console.warn(`[erpegownik] dice bot: a roll in channel ${channelId} was posted by the bot itself, not as the player (${issue.hook}; ${issue.detail})`);
  };
  async function hookFor(channelId: string, fresh = false): Promise<{ id: string; token: string } | { issue: HookIssue }> {
    if (!fresh) {
      const known = hooks.get(channelId);
      if (known) return known;
    }
    const skipped = noHook.get(channelId);
    if (skipped && skipped.until > Date.now()) return { issue: skipped.issue };
    const ch = encodeURIComponent(channelId);
    let step = 'listing webhooks';
    try {
      const botId = (await api.me()).id;
      type Hook = { id?: unknown; token?: unknown; application_id?: unknown };
      const mine = ((await call('GET', `/channels/${ch}/webhooks`)) as Hook[]).find((w) => w.application_id === botId && typeof w.token === 'string');
      step = 'making a webhook';
      const hook = mine ?? ((await call('POST', `/channels/${ch}/webhooks`, { name: HOOK_NAME })) as Hook);
      if (typeof hook.id !== 'string' || !/^\d{15,22}$/.test(hook.id) || typeof hook.token !== 'string' || !HOOK_TOKEN.test(hook.token)) throw new DiceBotError('discord_unavailable');
      const found = { id: hook.id, token: hook.token };
      hooks.put(channelId, found);
      told.delete(channelId);
      return found;
    } catch (e) {
      // No permission to make one here, or Discord is not answering: the roll goes out by the bot's own message, and the
      // question is not asked again for a moment
      const issue = issueOf(step, e);
      noHook.set(channelId, { until: Date.now() + NO_HOOK_MS, issue });
      return { issue };
    }
  }

  /**
   * Posts as the person, through the channel's webhook. Returns why not when that is not possible (no webhook, a name Discord
   * refuses, a message it does not accept) so that the caller posts the message itself. A network failure is not "not possible":
   * the message may have gone out, so it is thrown rather than sent twice.
   */
  async function viaWebhook(
    channelId: string,
    embed: DiscordEmbed,
    file: DiscordFile | undefined,
    as: DiscordAuthor,
    l: { notBefore: number },
  ): Promise<true | HookIssue> {
    const username = as.name.trim();
    if (!username || username.length > 80 || REFUSED_NAMES.test(username)) {
      return { hook: 'name', detail: 'the name cannot be used for a webhook (empty, over 80 characters, or it contains "clyde" or "discord")' };
    }
    let found = await hookFor(channelId);
    let issue: HookIssue | undefined;
    let remade = false;
    let patience = 1000;
    for (let attempt = 0; attempt < SEND_ATTEMPTS; attempt++) {
      if ('issue' in found) return found.issue;
      const hook = found;
      const wait = l.notBefore - Date.now();
      if (wait > 0) await sleep(Math.min(wait, SEND_MAX_WAIT_MS));
      const message = {
        username,
        ...(as.iconUrl ? { avatar_url: as.iconUrl } : {}),
        // The sender is the person now: the line that named him inside the message is not needed
        embeds: [{ ...embed, author: undefined }],
        allowed_mentions: { parse: [] },
      };
      let body: unknown = message;
      if (file) {
        const form = new FormData();
        form.append('payload_json', JSON.stringify({ ...message, attachments: [{ id: 0, filename: file.name }] }));
        form.append('files[0]', new Blob([file.data as unknown as ArrayBuffer], { type: file.mime }), file.name);
        body = form;
      }
      try {
        await request('POST', `/webhooks/${encodeURIComponent(hook.id)}/${encodeURIComponent(hook.token)}`, body, (h) => {
          if (h.get('x-ratelimit-remaining') === '0') {
            const after = Number(h.get('x-ratelimit-reset-after'));
            if (Number.isFinite(after) && after > 0) l.notBefore = Math.max(l.notBefore, Date.now() + Math.ceil(after * 1000) + 20);
          }
        }, false);
        return true;
      } catch (e) {
        if (!(e instanceof DiceBotError)) throw e;
        if (e.code === 'discord_rate_limited') {
          patience = e.retryAfterMs ?? 1000;
          l.notBefore = Math.max(l.notBefore, Date.now() + patience + 50);
          continue;
        }
        // Somebody deleted the webhook (or its token no longer fits): forget it and make one more, once
        if (e.code === 'discord_not_found' || e.code === 'discord_unauthorized') {
          hooks.drop(channelId);
          issue = issueOf('posting through the webhook', e);
          if (remade) return issue;
          remade = true;
          found = await hookFor(channelId, true);
          continue;
        }
        // Discord did not accept this message as a webhook post (a 400): the bot posts it itself
        if (e.code === 'discord_forbidden' || (e.code === 'discord_unavailable' && e.status === 400)) return issueOf('posting through the webhook', e);
        throw e;
      }
    }
    return issue ?? { hook: 'unavailable', detail: 'posting through the webhook: still rate limited' };
  }

  const api: DiceBotApi = {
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

    channels: async (guildId, refresh) => (await textChannels(guildId, refresh)).map((c) => ({ id: c.id, name: c.name })),

    async guildsFor(userId, refresh) {
      const all = await api.guilds(refresh);
      const found: NamedId[] = [];
      // A few at a time: every server is up to four lookups the first time and none for the next half minute
      for (let i = 0; i < all.length; i += LOOKUP_PARALLEL) {
        const batch = await Promise.all(
          all.slice(i, i + LOOKUP_PARALLEL).map(async (g) => {
            try {
              const a = await api.access(g.id, userId, refresh);
              return a && a.channels.length > 0 ? g : null;
            } catch (e) {
              // A server the bot cannot read right now is left out of the list; a wrong token or an outage is not
              if (e instanceof DiceBotError && (e.code === 'discord_forbidden' || e.code === 'discord_not_found')) return null;
              throw e;
            }
          }),
        );
        for (const g of batch) if (g) found.push(g);
      }
      return found;
    },

    access: (guildId, userId, refresh) =>
      cached(
        `access:${guildId}:${userId}`,
        async () => {
          const botId = (await api.me()).id;
          const [guild, channels, person, bot] = await Promise.all([
            guildInfo(guildId, refresh),
            textChannels(guildId, refresh),
            memberOf(guildId, userId, refresh),
            memberOf(guildId, botId, refresh),
          ]);
          if (!person) return null;
          // The bot is not in the server any more (or lost its role): nothing can be posted there
          if (!bot) return { channels: [], author: person.author };
          const allowed = channels.filter((c) => mayWrite(guild, person.info, c.overwrites) && botMayPost(guild, bot.info, c.overwrites));
          return { channels: allowed.map((c) => ({ id: c.id, name: c.name })), author: person.author };
        },
        ACCESS_MS,
        refresh,
      ),

    send(channelId, embed, file, as) {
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
      const job = async (): Promise<SendInfo> => {
        let info: SendInfo = { via: 'bot' };
        if (as) {
          const tried = await viaWebhook(channelId, embed, file, as, l);
          if (tried === true) return { via: 'webhook' };
          tell(channelId, tried);
          info = { via: 'bot', hook: tried.hook, hookDetail: tried.detail };
        }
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
            return info;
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
  return api;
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

const AVATAR_HASH = /^[A-Za-z0-9_]{1,64}$/;

/** The picture of a person in a server: the one he set for that server, else his own. A hash that looks odd is ignored. */
function avatarUrl(guildId: string, userId: string, guildHash?: string | null, userHash?: string | null): string | undefined {
  if (guildHash && AVATAR_HASH.test(guildHash)) return `https://cdn.discordapp.com/guilds/${guildId}/users/${userId}/avatars/${guildHash}.png?size=64`;
  if (userHash && AVATAR_HASH.test(userHash)) return `https://cdn.discordapp.com/avatars/${userId}/${userHash}.png?size=64`;
  return undefined;
}

const embedAuthor = (a?: DiscordAuthor): { author?: DiscordEmbed['author'] } =>
  a ? { author: { name: clip(a.name, 256), ...(a.iconUrl ? { icon_url: a.iconUrl } : {}) } } : {};

/** One roll as a Discord message. The text is the same one the sheet shows. */
export function rollEmbed(result: RollResult, lang: 'pl' | 'en', characterName: string, avatarFile?: string, author?: DiscordAuthor): DiscordEmbed {
  const text = describeRoll(result, lang);
  return {
    title: clip(`${characterName || (lang === 'pl' ? 'Postać bez imienia' : 'Unnamed character')} · ${result.label}`, 256),
    description: clip(text.detail ? `**${text.headline}**\n${text.detail}` : `**${text.headline}**`, 4096),
    color: TONE_COLOR[text.tone],
    footer: { text: 'Erpegownik' },
    ...embedAuthor(author),
    ...(avatarFile ? { thumbnail: { url: `attachment://${avatarFile}` } } : {}),
  };
}

export function testEmbed(lang: 'pl' | 'en', characterName: string, author?: DiscordAuthor): DiscordEmbed {
  return {
    title: clip(characterName || (lang === 'pl' ? 'Postać bez imienia' : 'Unnamed character'), 256),
    description:
      lang === 'pl'
        ? 'Test: rzuty tej karty będą trafiać na ten kanał.'
        : 'Test: the rolls of this card will be posted in this channel.',
    color: 0x2b2b2b,
    footer: { text: 'Erpegownik' },
    ...embedAuthor(author),
  };
}
