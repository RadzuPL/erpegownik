import { discordIdOf } from '../accounts-oauth';
import { limit, MIN, type App } from '../context';
import type { UserRow } from '../db';
import { DiceBotError, inviteUrl, type DiceBotApi, type GuildAccess } from '../dicebot';
import { HttpError, type Router } from '../http';
import { canUseDiscord, requireUser } from '../session';

/** Turns what Discord answered into what the browser gets: our own error code, and 502 for "Discord is the problem". */
export async function viaDiceBot<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof DiceBotError) {
      if (e.code === 'discord_rate_limited') throw new HttpError(429, e.code, { retryAfter: e.retryAfterSec });
      throw new HttpError(502, e.code);
    }
    throw e;
  }
}

/** The bot, for a user who may use it. */
export function diceBotFor(app: App, user: UserRow): DiceBotApi {
  if (!app.dicebot) throw new HttpError(409, 'discord_disabled');
  if (!canUseDiscord(user)) throw new HttpError(403, 'discord_not_allowed');
  return app.dicebot;
}

const SNOWFLAKE = /^\d{15,22}$/;

/** The person's Discord id. Choosing or using a channel needs it, because the bot asks Discord what *this* person may do there. */
export function linkedDiscordId(app: App, user: UserRow): string {
  const id = discordIdOf(app, user.id);
  if (!id) throw new HttpError(409, 'discord_not_linked');
  return id;
}

/** What the person may do in one server (`null`: he is not in it, or the bot is not). */
export async function accessIn(app: App, user: UserRow, guildId: string, refresh = false): Promise<GuildAccess | null> {
  const discord = diceBotFor(app, user);
  const discordId = linkedDiscordId(app, user);
  // Only servers the bot is in: otherwise any id could be probed
  if (!(await viaDiceBot(() => discord.guilds())).some((g) => g.id === guildId)) return null;
  return viaDiceBot(() => discord.access(guildId, discordId, refresh));
}

/**
 * The link that adds the bot to a server. The Application ID from DISCORD_CLIENT_ID is enough, so the link also shows
 * while the token is missing or Discord cannot be reached; without it the id is asked from Discord through the token.
 */
export async function inviteFor(app: App): Promise<string | null> {
  if (app.config.discordClientId) return inviteUrl(app.config.discordClientId);
  if (!app.dicebot) return null;
  try {
    return inviteUrl((await app.dicebot.me()).id);
  } catch {
    return null;
  }
}

export function registerDiceBotRoutes(r: Router, app: App) {
  /** What the settings screen needs to know before it offers anything. */
  r.add('GET', '/api/discord', async (ctx) => {
    const user = requireUser(app, ctx);
    const allowed = canUseDiscord(user);
    // `linked`: the account is connected to a Discord account; `canLink`: this server can do the connecting (it has the OAuth2 client)
    const link = { linked: discordIdOf(app, user.id) !== null, canLink: app.discord !== null };
    if (!app.dicebot) return ctx.json(200, { enabled: false, allowed, ...link });
    if (!allowed) return ctx.json(200, { enabled: true, allowed, ...link });
    const invite = (await inviteFor(app)) ?? undefined;
    try {
      const bot = await app.dicebot.me();
      ctx.json(200, { enabled: true, allowed, ...link, bot: bot.name, inviteUrl: invite });
    } catch (e) {
      // The token is set but Discord does not take it: say so, the screen shows it.
      ctx.json(200, { enabled: true, allowed, ...link, inviteUrl: invite, error: e instanceof DiceBotError ? e.code : 'discord_unavailable' });
    }
  });

  r.add('GET', '/api/discord/guilds', async (ctx) => {
    const user = requireUser(app, ctx);
    const discord = diceBotFor(app, user);
    const discordId = linkedDiscordId(app, user);
    limit(app, `discord-list:${user.id}`, 30, MIN);
    const refresh = ctx.url.searchParams.get('refresh') === '1';
    // Only the servers this person is in, and in which he has a channel to write to
    ctx.json(200, { guilds: await viaDiceBot(() => discord.guildsFor(discordId, refresh)) });
  });

  r.add('GET', '/api/discord/guilds/:id/channels', async (ctx) => {
    const user = requireUser(app, ctx);
    diceBotFor(app, user);
    limit(app, `discord-list:${user.id}`, 30, MIN);
    const id = ctx.params['id'] ?? '';
    const refresh = ctx.url.searchParams.get('refresh') === '1';
    if (!SNOWFLAKE.test(id)) throw new HttpError(400, 'invalid_target');
    const access = await accessIn(app, user, id, refresh);
    if (!access) throw new HttpError(404, 'not_found');
    ctx.json(200, { channels: access.channels });
  });
}
