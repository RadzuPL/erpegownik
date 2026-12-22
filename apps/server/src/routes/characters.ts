import { randomUUID } from 'node:crypto';
import {
  canAct,
  canPush,
  boostYearZero,
  buyKepler,
  canActKepler,
  canPushIronAngels,
  canRerollFallout,
  falloutRolled,
  pushIronAngels,
  canActYearZero,
  rerollFallout,
  rerollKepler,
  cardSettingsSchema,
  characterName,
  makeCardFile,
  parseCardFile,
  upgradeCard,
  parseSettings,
  luckYearZero,
  performRoll,
  pushRoll,
  pushYearZero,
  rollRequestSchema,
  RollError,
  sanitizeValues,
  spendLuck,
  type CardSettings,
  type YearZeroResult,
} from '@chronomancer/engine';
import { discordIdOf } from '../accounts-oauth';
import { accessTo, AVATAR_AT, mayEditCard, mayReadCard, shareCampaign } from '../access';
import { avatarFileName, decodeBase64, MAX_AVATAR_BYTES, sniffImage, type AvatarMime } from '../avatar';
import { limit, MIN, type App } from '../context';
import { all, nowIso, one, run, tx, type CharacterRow, type UserRow } from '../db';
import { DiceBotError, rollEmbed, testEmbed, type GuildAccess, type SendInfo } from '../dicebot';
import { HttpError, type Ctx, type Router } from '../http';
import { requireUser } from '../session';
import { areFriends } from './friends';
import { accessIn, diceBotFor, linkedDiscordId, viaDiceBot } from './dicebot';
import { recordRoll, validTarget } from './roll-log';
import { campaignsByCard, tagsByCard, tagsOf } from './card-tags';

export const MAX_CHARACTERS_PER_USER = 200;

/**
 * The number of a revision the sender last saw (`rev` in a body or in the query), or undefined for a change that does not
 * ask: the last one wins, as before. Anything else than a whole number from 0 up is refused.
 */
const revOf = (raw: unknown): number | undefined => {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw < 0) throw new HttpError(400, 'invalid_revision');
  return raw;
};

const storedSettings = (c: Pick<CharacterRow, 'settings'>): CardSettings => {
  try {
    return parseSettings(JSON.parse(c.settings) as unknown);
  } catch {
    return parseSettings(undefined);
  }
};

const summary = (c: Omit<CharacterRow, 'data'>) => ({
  id: c.id,
  name: c.name,
  templateId: c.template_id,
  templateVersion: c.template_version,
  createdAt: c.created_at,
  updatedAt: c.updated_at,
  /** When the picture was set (the browser asks for the picture with this in the address, so a new one is not hidden by the cache), or null. */
  avatarVersion: c.avatar_at ?? null,
  receivedFrom: c.received_from,
});


export function registerCharacterRoutes(r: Router, app: App) {
  /** May `user` hand a copy to `to` by id: a friend, somebody from a shared campaign, or a person who agreed to be found. */
  const canReceiveFrom = (user: UserRow, to: UserRow): boolean =>
    areFriends(app, user.id, to.id) || shareCampaign(app, user.id, to.id) || (to.searchable === 1 && to.display_name !== '');

  const owned = (ctx: Ctx): CharacterRow => {
    const user = requireUser(app, ctx);
    const c = one<CharacterRow>(
      app.db,
      `SELECT *, ${AVATAR_AT} FROM characters WHERE id = ? AND owner_id = ?`,
      ctx.params['id'] ?? '',
      user.id,
    );
    // Someone else's card looks exactly like a missing one.
    if (!c) throw new HttpError(404, 'not_found');
    return c;
  };

  /**
   * The card whose values `ctx`'s user may change: their own, or the shared card of a campaign they are a member of (`campaign_shared_cards`).
   * Only the values go through here; the notes, the settings, the picture, the links and everything else still need `owned`.
   */
  const editable = (ctx: Ctx): CharacterRow => {
    const user = requireUser(app, ctx);
    const found = accessTo(app, user, ctx.params['id'] ?? '');
    if (!found || !mayEditCard(found.access)) throw new HttpError(404, 'not_found');
    return found.card;
  };

  r.add('GET', '/api/characters', (ctx) => {
    const user = requireUser(app, ctx);
    const rows = all<Omit<CharacterRow, 'data'>>(
      app.db,
      `SELECT id, owner_id, template_id, template_version, name, created_at, updated_at, received_from, ${AVATAR_AT} FROM characters WHERE owner_id = ? ORDER BY updated_at DESC`,
      user.id,
    );
    // The person's own tags and, on each sheet, the ids of its tags and the campaigns it is put into: the list filters by them.
    const tags = tagsByCard(app.db, user.id);
    const campaigns = campaignsByCard(app.db, user.id);
    ctx.json(200, {
      characters: rows.map((c) => ({ ...summary(c), tags: tags.get(c.id) ?? [], campaigns: campaigns.get(c.id) ?? [] })),
      tags: tagsOf(app.db, user.id),
    });
  });

  r.add('POST', '/api/characters', (ctx) => {
    const user = requireUser(app, ctx);
    const templateId = ctx.object()['templateId'];
    const loaded = typeof templateId === 'string' ? app.catalog.templates.get(templateId) : undefined;
    if (!loaded) throw new HttpError(400, 'unknown_template');
    const count = one<{ n: number }>(app.db, 'SELECT COUNT(*) AS n FROM characters WHERE owner_id = ?', user.id)?.n ?? 0;
    if (count >= MAX_CHARACTERS_PER_USER) throw new HttpError(409, 'character_limit');
    const id = randomUUID();
    const now = nowIso();
    run(
      app.db,
      "INSERT INTO characters (id, owner_id, template_id, template_version, name, data, created_at, updated_at) VALUES (?, ?, ?, ?, '', '{}', ?, ?)",
      id,
      user.id,
      loaded.template.id,
      loaded.template.version,
      now,
      now,
    );
    ctx.json(201, { character: { ...summary(one<CharacterRow>(app.db, 'SELECT * FROM characters WHERE id = ?', id)!), values: {}, settings: parseSettings(undefined) } });
  });

  /** A card as its owner, an administrator or a GM sees it: the same card, but only the owner may change it. */
  /**
   * Who a copy of a card can be sent to, for the picker on *My sheets*: friends first, then people from the sender's campaigns.
   * Only names and ids (the same a friend list or a campaign shows). Anybody else is found through the search of people who
   * agreed to be found (`GET /api/friends/search`) or by an exact e-mail address.
   */
  r.add('GET', '/api/characters/recipients', (ctx) => {
    const user = requireUser(app, ctx);
    const friends = all<{ id: string; display_name: string }>(
      app.db,
      `SELECT u.id, u.display_name FROM friendships f
       JOIN users u ON u.id = CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END
       WHERE f.status = 'accepted' AND (f.requester_id = ? OR f.addressee_id = ?) AND u.status = 'active' AND u.display_name <> ''
       ORDER BY u.display_name COLLATE NOCASE, u.id`,
      user.id,
      user.id,
      user.id,
    );
    const friendIds = new Set(friends.map((f) => f.id));
    const mates = all<{ id: string; display_name: string }>(
      app.db,
      `SELECT DISTINCT u.id, u.display_name FROM campaign_members y
       JOIN campaign_members x ON x.campaign_id = y.campaign_id
       JOIN users u ON u.id = y.user_id
       WHERE x.user_id = ? AND y.user_id <> ? AND u.status = 'active' AND u.display_name <> ''
       ORDER BY u.display_name COLLATE NOCASE, u.id`,
      user.id,
      user.id,
    ).filter((m) => !friendIds.has(m.id));
    ctx.json(200, {
      friends: friends.map((p) => ({ id: p.id, name: p.display_name })),
      campaigns: mates.map((p) => ({ id: p.id, name: p.display_name })),
    });
  });

  r.add('GET', '/api/characters/:id', (ctx) => {
    const user = requireUser(app, ctx);
    const found = accessTo(app, user, ctx.params['id'] ?? '');
    // A card of someone else that this user has no business with looks exactly like a missing one.
    if (!found) throw new HttpError(404, 'not_found');
    const { card: c, access } = found;
    // The people of the campaign or the session read the basics only: the sections the template marks `public`, and nothing when it marks none.
    let values = JSON.parse(c.data) as Record<string, unknown>;
    if (!mayReadCard(access)) {
      const template = app.catalog.templates.get(c.template_id)?.template;
      const open = new Set((template?.sections ?? []).filter((sec) => sec.public).flatMap((sec) => sec.fields.map((f) => f.id)));
      if (open.size === 0) throw new HttpError(404, 'not_found');
      values = Object.fromEntries(Object.entries(values).filter(([k]) => open.has(k)));
    }
    const owner = one<UserRow>(app.db, 'SELECT * FROM users WHERE id = ?', c.owner_id);
    // the owner is told when their card is the shared card of a campaign: everybody in it changes its values
    const sharedIn =
      access === 'owner'
        ? all<{ name: string }>(app.db, 'SELECT ca.name FROM campaign_shared_cards s JOIN campaigns ca ON ca.id = s.campaign_id WHERE s.character_id = ? ORDER BY ca.name COLLATE NOCASE', c.id).map((x) => x.name)
        : [];
    ctx.json(200, {
      character: {
        ...summary(c),
        sharedIn,
        values,
        rev: c.rev,
        // the same for what is kept apart from the values: the settings and the picture (see PUT .../settings and .../avatar)
        settingsRev: c.settings_rev,
        avatarRev: c.avatar_rev,
        // where the rolls of a card go is its owner's business
        settings: access === 'owner' ? storedSettings(c) : parseSettings(undefined),
        access,
        owner: { displayName: owner?.display_name ?? '', ...(access === 'admin' ? { email: owner?.email ?? '' } : {}) },
      },
    });
  });

  /**
   * Saves the values of a card. The body may carry `rev`, the number the sender last saw (from GET or from its own last
   * save): when the card has been saved since, from another window or device, nothing is written and the answer is
   * 409 `card_changed`, so that an out-of-date window cannot silently overwrite newer values. Without `rev` the save is
   * unconditional (the last one wins), which keeps older clients and scripts working.
   */
  r.add('PUT', '/api/characters/:id', (ctx) => {
    const c = editable(ctx);
    const loaded = app.catalog.templates.get(c.template_id);
    if (!loaded) throw new HttpError(409, 'template_missing');
    const body = ctx.object();
    const base = revOf(body['rev']);
    const { values, errors } = sanitizeValues(loaded.template, body['values']);
    if (errors.length) throw new HttpError(400, 'invalid_values', { details: errors });
    const name = characterName(values);
    const updatedAt = nowIso();
    // The check and the write are one statement, so two saves cannot both pass it.
    const { changes } = run(
      app.db,
      'UPDATE characters SET data = ?, name = ?, template_version = ?, updated_at = ?, rev = rev + 1 WHERE id = ? AND (? IS NULL OR rev = ?)',
      JSON.stringify(values),
      name,
      loaded.template.version,
      updatedAt,
      c.id,
      base ?? null,
      base ?? null,
    );
    if (changes === 0) throw new HttpError(409, 'card_changed');
    const rev = one<{ rev: number }>(app.db, 'SELECT rev FROM characters WHERE id = ?', c.id)?.rev ?? 0;
    ctx.json(200, { name, updatedAt, rev });
  });

  /**
   * Settings of the card: where its rolls go and its optional rules. Separate from the values, which autosave. Like the
   * values they carry a counter: a body with `rev` that is not the current `settings_rev` gets 409 `settings_changed`
   * and nothing is written (the settings are one block, so a stale window would otherwise bring back the old Discord
   * channel while changing a rule). Without `rev` the last one wins.
   */
  r.add('PUT', '/api/characters/:id/settings', async (ctx) => {
    const c = owned(ctx);
    const user = requireUser(app, ctx);
    const base = revOf(ctx.object()['rev']);
    const parsed = cardSettingsSchema.safeParse(ctx.object()['settings']);
    if (!parsed.success) throw new HttpError(400, 'invalid_settings');
    const settings = parsed.data;
    // the log of a campaign: only one the card is put in
    if (settings.logCampaign !== null && validTarget(app, user.id, c.id, settings.logCampaign) === null) throw new HttpError(400, 'invalid_target');
    if (settings.roll.mode === 'discord') {
      const discord = diceBotFor(app);
      const { guildId, channelId } = settings.roll;
      if (!guildId || !channelId) throw new HttpError(400, 'no_target');
      linkedDiscordId(app, user);
      // The target must be a channel of a server the bot is in where this very person may write (and the bot may post);
      // the names come from Discord, not from the browser.
      const guild = (await viaDiceBot(() => discord.guilds())).find((g) => g.id === guildId);
      const channel = guild ? (await accessIn(app, user, guildId))?.channels.find((ch) => ch.id === channelId) : undefined;
      if (!guild || !channel) throw new HttpError(400, 'invalid_target');
      settings.roll = { mode: 'discord', guildId, guildName: guild.name, channelId, channelName: channel.name };
    }
    // The check and the write are one statement (the target above was checked while the answer from Discord was awaited).
    const { changes } = run(
      app.db,
      'UPDATE characters SET settings = ?, settings_rev = settings_rev + 1 WHERE id = ? AND (? IS NULL OR settings_rev = ?)',
      JSON.stringify(settings),
      c.id,
      base ?? null,
      base ?? null,
    );
    if (changes === 0) throw new HttpError(409, 'settings_changed');
    ctx.json(200, { settings, rev: one<{ r: number }>(app.db, 'SELECT settings_rev AS r FROM characters WHERE id = ?', c.id)?.r ?? 0 });
  });

  /**
   * Sends one result to the card's channel. The message waits its turn in the channel's queue (Discord allows a few a
   * second); if it is still waiting after a few seconds the answer says "queued" and the queue carries on in the
   * background. The roll itself counts either way.
   */
  /** How a message went out, for the browser: through the player's webhook, or by the bot, and why not as the player. */
  const howOf = (info?: SendInfo) => (info ? { via: info.via, ...(info.hook ? { hook: info.hook, hookDetail: info.hookDetail } : {}) } : {});

  async function deliver(
    user: UserRow,
    card: CharacterRow,
    result: Parameters<typeof rollEmbed>[0],
    lang: 'pl' | 'en',
  ): Promise<{ posted: boolean; queued?: boolean; error?: string; via?: 'webhook' | 'bot'; hook?: string; hookDetail?: string }> {
    const target = storedSettings(card).roll;
    if (target.mode !== 'discord') return { posted: false };
    if (!app.dicebot) return { posted: false, error: 'discord_disabled' };
    if (!target.channelId || !target.guildId) return { posted: false, error: 'no_target' };
    // Every roll asks again whether this person may still write in that channel: a role taken away, a channel closed to
    // him or the bot being removed stops the message (the roll itself still counts). Answers are kept for half a minute.
    const discordId = discordIdOf(app, user.id);
    if (!discordId) return { posted: false, error: 'discord_not_linked' };
    let access: GuildAccess | null;
    try {
      access = await app.dicebot.access(target.guildId, discordId);
    } catch (e) {
      return { posted: false, error: e instanceof DiceBotError ? e.code : 'discord_unavailable' };
    }
    if (!access?.channels.some((ch) => ch.id === target.channelId)) return { posted: false, error: 'discord_no_access' };
    const pic = one<{ mime: AvatarMime; data: Uint8Array }>(app.db, 'SELECT mime, data FROM character_avatars WHERE character_id = ?', card.id);
    const file = pic ? { name: avatarFileName(pic.mime), mime: pic.mime, data: pic.data } : undefined;
    const sending = app.dicebot.send(target.channelId, rollEmbed(result, lang, card.name, file?.name, access.author), file, access.author);
    let timer: NodeJS.Timeout | undefined;
    const waited = new Promise<'queued'>((resolve) => {
      timer = setTimeout(() => resolve('queued'), app.deliveryWaitMs);
      timer.unref();
    });
    const done: { info?: SendInfo } = {};
    const outcome = await Promise.race([
      sending.then(
        (info) => {
          done.info = (info ?? undefined) as SendInfo | undefined;
          return 'sent' as const;
        },
        (e: unknown) => e,
      ),
      waited,
    ]);
    clearTimeout(timer);
    if (outcome === 'sent') return { posted: true, ...howOf(done.info) };
    if (outcome === 'queued') {
      sending.catch(() => undefined); // nobody is waiting for it any more
      return { posted: false, queued: true };
    }
    return { posted: false, error: outcome instanceof DiceBotError ? outcome.code : 'discord_unavailable' };
  }

  const langOf = (body: Record<string, unknown>, user: UserRow): 'pl' | 'en' =>
    body['lang'] === 'en' || body['lang'] === 'pl' ? body['lang'] : user.locale;

  /**
   * One roll. The result is made here, from the server's source of randomness, so that what the bot posts cannot be
   * written by the browser. In "local" mode the browser rolls for itself and never calls this.
   */
  r.add('POST', '/api/characters/:id/roll', async (ctx) => {
    const c = owned(ctx);
    const user = requireUser(app, ctx);
    limit(app, `roll:${user.id}`, 30, MIN);
    const body = ctx.object();
    const request = rollRequestSchema.safeParse(body['request']);
    if (!request.success) throw new HttpError(400, 'invalid_roll');
    // The card's own limit on bonus and penalty dice (one, unless the card says two)
    if (request.data.kind === 'percentile' && Math.abs(request.data.dice) > storedSettings(c).rules.maxDice) throw new HttpError(400, 'dice_limit');
    // Whether tens explode is the card's rule, whatever the request says
    if (request.data.kind === 'pool') request.data.explode = storedSettings(c).rules.explodeTens;

    let result;
    try {
      result = performRoll(request.data, app.rng);
    } catch (e) {
      if (e instanceof RollError) throw new HttpError(400, e.code);
      throw e;
    }

    // A percentile roll that can still be pushed or changed with Luck (a failure, a regular or a hard success): keep it, so that what follows is checked against it.
    const rollId =
      request.data.kind === 'percentile' && result.kind === 'percentile' && canAct(result)
        ? app.rolls.add(user.id, c.id, request.data, result)
        : request.data.kind === 'yearzero' && result.kind === 'yearzero' && canActYearZero(result)
          ? app.rolls.addYearZero(user.id, c.id, request.data, result)
          : request.data.kind === 'kepler' && result.kind === 'kepler' && canActKepler(result)
            ? app.rolls.addKepler(user.id, c.id, request.data, result)
            : request.data.kind === 'ironangels' && result.kind === 'ironangels' && canPushIronAngels(result)
              ? app.rolls.addIronAngels(user.id, c.id, request.data, result)
              : (request.data.kind === 'fallout' && result.kind === 'fallout') || (request.data.kind === 'falloutdamage' && result.kind === 'falloutdamage')
                ? app.rolls.addFallout(user.id, c.id, request.data, result)
                : undefined;
    // The roll counts even when the message does not get through; the answer says what happened to the message.
    const logged = recordRoll(app, user, c, request.data, result, body['today']);
    ctx.json(200, { result, rollId, logged, ...(await deliver(user, c, result, langOf(body, user))) });
  });

  /** The second and last try of a roll that failed (Keeper's Book pp. 95-96). */
  r.add('POST', '/api/characters/:id/roll/:rollId/push', async (ctx) => {
    const c = owned(ctx);
    const user = requireUser(app, ctx);
    limit(app, `roll:${user.id}`, 30, MIN);
    const held = app.rolls.peek(ctx.params['rollId'] ?? '', user.id, c.id);
    if (!held) throw new HttpError(404, 'roll_expired');
    if (held.kind !== 'percentile' || !canPush(held.result)) throw new HttpError(409, 'not_pushable'); // Luck tests, combat and so on (p. 96)
    app.rolls.drop(ctx.params['rollId'] ?? '');
    const result = pushRoll(held.request, app.rng);
    const logged = recordRoll(app, user, c, held.request, result, ctx.object()['today']);
    ctx.json(200, { result, logged, ...(await deliver(user, c, result, langOf(ctx.object(), user))) });
  });

  /** Luck changes a roll one point for one point: a failure up to a success, a success to a higher level (Keeper's Book p. 110, an optional rule of the card). */
  r.add('POST', '/api/characters/:id/roll/:rollId/luck', async (ctx) => {
    const c = owned(ctx);
    const user = requireUser(app, ctx);
    limit(app, `roll:${user.id}`, 30, MIN);
    if (!storedSettings(c).rules.spendLuck) throw new HttpError(403, 'rule_off');
    const body = ctx.object();
    const level = body['level'];
    if (level !== 'regular' && level !== 'hard' && level !== 'extreme') throw new HttpError(400, 'invalid_roll');
    const held = app.rolls.peek(ctx.params['rollId'] ?? '', user.id, c.id);
    if (!held || held.kind !== 'percentile') throw new HttpError(404, 'roll_expired');
    const result = spendLuck(held.result, level);
    if (!result) throw new HttpError(409, 'level_unreachable');
    app.rolls.drop(ctx.params['rollId'] ?? '');
    const logged = recordRoll(app, user, c, held.request, result, body['today']);
    ctx.json(200, { result, cost: result.luck!.spent, logged, ...(await deliver(user, c, result, langOf(body, user))) });
  });

  /**
   * What can be done with a Year Zero roll after it was made (Tajemnice Pętli, Tajemnice Powodzi): `push` (L p. 83, F p. 86), `luck` (the
   * Loop only: a sheet that has a `luck` field, L p. 81) and the automatic success of `pride`, `shame` or `scar`. The server keeps the
   * roll and works on it, so what is posted follows from a roll it made. The roll stays after an action while something can still be done
   * with it (the next one may be wanted); the answer carries `rollId` only then. The card's own counters (Conditions, Luck, Pride...) are the player's to tick, as on paper.
   */
  r.add('POST', '/api/characters/:id/roll/:rollId/yearzero', async (ctx) => {
    const c = owned(ctx);
    const user = requireUser(app, ctx);
    limit(app, `roll:${user.id}`, 30, MIN);
    const body = ctx.object();
    const action = body['action'];
    if (action !== 'push' && action !== 'luck' && action !== 'pride' && action !== 'shame' && action !== 'scar') throw new HttpError(400, 'invalid_roll');
    const id = ctx.params['rollId'] ?? '';
    const held = app.rolls.peek(id, user.id, c.id);
    if (!held || held.kind !== 'yearzero') throw new HttpError(404, 'roll_expired');
    // What the sheet does not have cannot be used: Luck and Pride are the Loop's, Shame and Scars the Flood's
    const has = (field: string): boolean => Boolean(app.catalog.templates.get(c.template_id)?.template.sections.some((s) => s.fields.some((f) => f.id === field)));
    const needs = { push: null, luck: 'luck', pride: 'pride', shame: 'shame', scar: 'scars' }[action];
    if (needs && !has(needs)) throw new HttpError(409, 'not_available');
    let result: YearZeroResult | undefined;
    if (action === 'push') result = pushYearZero(held.result, app.rng);
    else if (action === 'luck') result = luckYearZero(held.result, app.rng);
    else result = boostYearZero(held.result, action);
    if (!result) throw new HttpError(409, 'not_available');
    if (canActYearZero(result)) app.rolls.update(id, result);
    else app.rolls.drop(id);
    const logged = recordRoll(app, user, c, held.request, result, body['today']);
    ctx.json(200, { result, rollId: canActYearZero(result) ? id : undefined, logged, ...(await deliver(user, c, result, langOf(body, user))) });
  });

  /**
   * What can be done with a Kepler roll after it was made: `reroll` one die (once, never a "0") and `buy` a success with a point of Willpower (two at
   * most). The server keeps the roll and works on it, so what is posted follows from a roll it made; the point of Willpower is the player's to
   * cross out, as on paper. The roll stays while something can still be done with it.
   */
  r.add('POST', '/api/characters/:id/roll/:rollId/kepler', async (ctx) => {
    const c = owned(ctx);
    const user = requireUser(app, ctx);
    limit(app, `roll:${user.id}`, 30, MIN);
    const body = ctx.object();
    const action = body['action'];
    if (action !== 'reroll' && action !== 'buy') throw new HttpError(400, 'invalid_roll');
    const id = ctx.params['rollId'] ?? '';
    const held = app.rolls.peek(id, user.id, c.id);
    if (!held || held.kind !== 'kepler') throw new HttpError(404, 'roll_expired');
    const result = action === 'reroll' ? rerollKepler(held.result, typeof body['index'] === 'number' ? body['index'] : -1, app.rng) : buyKepler(held.result);
    if (!result) throw new HttpError(409, 'not_available');
    if (canActKepler(result)) app.rolls.update(id, result);
    else app.rolls.drop(id);
    const shown = { ...result, label: held.request.label };
    const logged = recordRoll(app, user, c, held.request, shown, body['today']);
    ctx.json(200, { result: shown, rollId: canActKepler(result) ? id : undefined, logged, ...(await deliver(user, c, shown, langOf(body, user))) });
  });

  /**
   * Iron Angels: a push of a roll after it was made (handbook p. 37): the whole pool again, as many times as the player wants (each one numbered). The server
   * keeps the roll and works on it; the damage a push costs is the player's to tick, as on paper (the sheet offers it).
   */
  r.add('POST', '/api/characters/:id/roll/:rollId/ironangels', async (ctx) => {
    const c = owned(ctx);
    const user = requireUser(app, ctx);
    limit(app, `roll:${user.id}`, 30, MIN);
    const body = ctx.object();
    if (body['action'] !== 'push') throw new HttpError(400, 'invalid_roll');
    const id = ctx.params['rollId'] ?? '';
    const held = app.rolls.peek(id, user.id, c.id);
    if (!held || held.kind !== 'ironangels') throw new HttpError(404, 'roll_expired');
    const result = pushIronAngels(held.result, app.rng);
    if (!result) throw new HttpError(409, 'not_available');
    if (canPushIronAngels(result)) app.rolls.update(id, result);
    else app.rolls.drop(id);
    const shown = { ...result, label: held.request.label, ...(held.request.parts ? { parts: held.request.parts } : {}) };
    const logged = recordRoll(app, user, c, held.request, shown, body['today']);
    ctx.json(200, { result: shown, rollId: canPushIronAngels(result) ? id : undefined, logged, ...(await deliver(user, c, shown, langOf(body, user))) });
  });

  /**
   * Fallout 2D20: a reroll of dice of a test or of a roll of damage after it was made (p. 21): one d20 or up to three Combat Dice at a time, each die once.
   * The server keeps the roll and works on it; the point of Luck is the player's to take off, as on paper (the sheet does it), because some perks reroll for free.
   */
  r.add('POST', '/api/characters/:id/roll/:rollId/fallout', async (ctx) => {
    const c = owned(ctx);
    const user = requireUser(app, ctx);
    limit(app, `roll:${user.id}`, 30, MIN);
    const body = ctx.object();
    const indices = body['indices'];
    if (body['action'] !== 'reroll' || !Array.isArray(indices) || !indices.every((i): i is number => typeof i === 'number')) throw new HttpError(400, 'invalid_roll');
    const id = ctx.params['rollId'] ?? '';
    const held = app.rolls.peek(id, user.id, c.id);
    if (!held || held.kind !== 'fallout') throw new HttpError(404, 'roll_expired');
    const result = rerollFallout(held.result, indices, app.rng);
    if (!result) throw new HttpError(409, 'not_available');
    const more = canRerollFallout(result);
    if (more) app.rolls.update(id, result);
    else app.rolls.drop(id);
    const shown = falloutRolled(held.request, result);
    const logged = recordRoll(app, user, c, held.request, shown, body['today']);
    ctx.json(200, { result: shown, rollId: more ? id : undefined, logged, ...(await deliver(user, c, shown, langOf(body, user))) });
  });

  // ---- the picture of the card: only its owner sees it (someone else's card answers 404 like a missing one)
  r.add('GET', '/api/characters/:id/avatar', (ctx) => {
    const user = requireUser(app, ctx);
    // the picture is part of what a fellow player sees, too
    const found = accessTo(app, user, ctx.params['id'] ?? '');
    if (!found) throw new HttpError(404, 'not_found');
    const c = found.card;
    const pic = one<{ mime: string; data: Uint8Array; updated_at: string }>(app.db, 'SELECT mime, data, updated_at FROM character_avatars WHERE character_id = ?', c.id);
    if (!pic) throw new HttpError(404, 'not_found');
    const etag = `"${pic.updated_at}"`;
    const headers = { ETag: etag, 'Cache-Control': 'private, no-cache' };
    if (ctx.req.headers['if-none-match'] === etag) return ctx.bytes(304, new Uint8Array(), pic.mime, headers);
    ctx.bytes(200, pic.data, pic.mime, headers);
  });

  /**
   * The picture is set or removed with the number last seen (`rev` in the body, `?rev=` for the removal; `avatar_rev` on
   * the card): a stale one gets 409 `avatar_changed` and the picture stays as it is. Without it the last one wins.
   */
  const bumpAvatar = (cardId: string, base: number | undefined): number => {
    const { changes } = run(
      app.db,
      'UPDATE characters SET avatar_rev = avatar_rev + 1 WHERE id = ? AND (? IS NULL OR avatar_rev = ?)',
      cardId,
      base ?? null,
      base ?? null,
    );
    if (changes === 0) throw new HttpError(409, 'avatar_changed');
    return one<{ r: number }>(app.db, 'SELECT avatar_rev AS r FROM characters WHERE id = ?', cardId)?.r ?? 0;
  };

  r.add('PUT', '/api/characters/:id/avatar', (ctx) => {
    const c = owned(ctx);
    const user = requireUser(app, ctx);
    limit(app, `avatar:${user.id}`, 20, MIN);
    const base = revOf(ctx.object()['rev']);
    const bytes = decodeBase64(ctx.object()['data']);
    if (!bytes) throw new HttpError(400, 'invalid_avatar');
    if (bytes.length > MAX_AVATAR_BYTES) throw new HttpError(413, 'avatar_too_large');
    const mime = sniffImage(bytes);
    if (!mime) throw new HttpError(415, 'avatar_type');
    const at = nowIso();
    const rev = bumpAvatar(c.id, base);
    run(
      app.db,
      'INSERT INTO character_avatars (character_id, mime, data, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(character_id) DO UPDATE SET mime = excluded.mime, data = excluded.data, updated_at = excluded.updated_at',
      c.id,
      mime,
      bytes,
      at,
    );
    ctx.json(200, { avatarVersion: at, rev });
  });

  r.add('DELETE', '/api/characters/:id/avatar', (ctx) => {
    const c = owned(ctx);
    const q = ctx.url.searchParams.get('rev');
    const base = q === null ? undefined : revOf(/^\d{1,15}$/.test(q) ? Number(q) : -1);
    const rev = bumpAvatar(c.id, base);
    run(app.db, 'DELETE FROM character_avatars WHERE character_id = ?', c.id);
    ctx.json(200, { rev });
  });

  /**
   * A copy of the card for somebody else (a GM hands a finished character to a player): a new card in their list, with the
   * values and the picture, and nothing of where the rolls of this card go. The "Player" field is left empty, so it
   * shows the name of the new owner. Found by the exact e-mail address, or by id for a friend, someone in one of the sender's
   * campaigns, or a person who agreed to be found (`searchable`, with a name): what the picker on *My sheets* offers.
   */
  r.add('POST', '/api/characters/:id/send', (ctx) => {
    const c = owned(ctx);
    const user = requireUser(app, ctx);
    limit(app, `send:${user.id}`, 10, MIN);
    const body = ctx.object();
    let to: UserRow | undefined;
    if (typeof body['userId'] === 'string') {
      to = one<UserRow>(app.db, "SELECT * FROM users WHERE id = ? AND status = 'active'", body['userId']);
      if (to && to.id !== user.id && user.role !== 'admin' && !canReceiveFrom(user, to)) to = undefined;
    } else if (typeof body['email'] === 'string') {
      to = one<UserRow>(app.db, "SELECT * FROM users WHERE email = ? AND status = 'active'", body['email'].trim().toLowerCase());
    } else throw new HttpError(400, 'invalid_body');
    if (!to) throw new HttpError(404, 'user_not_found');
    const count = one<{ n: number }>(app.db, 'SELECT COUNT(*) AS n FROM characters WHERE owner_id = ?', to.id)?.n ?? 0;
    if (count >= MAX_CHARACTERS_PER_USER) throw new HttpError(409, 'recipient_full');
    const loaded = app.catalog.templates.get(c.template_id);
    if (!loaded) throw new HttpError(409, 'template_missing');
    const { values } = sanitizeValues(loaded.template, JSON.parse(c.data) as unknown);
    for (const s of loaded.template.sections) for (const f of s.fields) if (f.type === 'text' && f.defaultFrom) delete values[f.id];
    const id = randomUUID();
    const now = nowIso();
    run(
      app.db,
      "INSERT INTO characters (id, owner_id, template_id, template_version, name, data, settings, created_at, updated_at, received_from) VALUES (?, ?, ?, ?, ?, ?, '{}', ?, ?, ?)",
      id,
      to.id,
      c.template_id,
      c.template_version,
      c.name,
      JSON.stringify(values),
      now,
      now,
      user.display_name || user.email,
    );
    run(
      app.db,
      'INSERT INTO character_avatars (character_id, mime, data, updated_at) SELECT ?, mime, data, ? FROM character_avatars WHERE character_id = ?',
      id,
      now,
      c.id,
    );
    ctx.json(200, { ok: true, name: to.display_name || to.email });
  });

  // ---- notes of the card: only the owner reads or writes them (an administrator and a GM do not see them)
  interface NoteRow {
    id: string;
    title: string;
    body: string;
    created_at: string;
    updated_at: string;
    /** How many times the note was changed; a change that names an older number is refused (migration 11). */
    rev: number;
  }
  const noteView = (n: NoteRow) => ({ id: n.id, title: n.title, body: n.body, createdAt: n.created_at, updatedAt: n.updated_at, rev: n.rev });
  const NOTE_TITLE = 100;
  const NOTE_BODY = 50_000;
  const MAX_NOTES = 300;
  const noteText = (raw: unknown, max: number): string => {
    if (typeof raw !== 'string' || raw.length > max) throw new HttpError(400, 'invalid_note');
    return raw;
  };
  const noteOf = (ctx: Ctx, cardId: string): NoteRow => {
    const n = one<NoteRow>(app.db, 'SELECT * FROM character_notes WHERE id = ? AND character_id = ?', ctx.params['noteId'] ?? '', cardId);
    if (!n) throw new HttpError(404, 'not_found');
    return n;
  };

  r.add('GET', '/api/characters/:id/notes', (ctx) => {
    const c = owned(ctx);
    const rows = all<NoteRow>(app.db, 'SELECT * FROM character_notes WHERE character_id = ? ORDER BY created_at DESC, rowid DESC', c.id);
    ctx.json(200, { notes: rows.map(noteView) });
  });

  r.add('GET', '/api/characters/:id/notes/:noteId', (ctx) => {
    const c = owned(ctx);
    ctx.json(200, { note: noteView(noteOf(ctx, c.id)) });
  });

  r.add('POST', '/api/characters/:id/notes', (ctx) => {
    const c = owned(ctx);
    const body = ctx.object();
    const title = noteText(body['title'] ?? '', NOTE_TITLE);
    const text = noteText(body['body'] ?? '', NOTE_BODY);
    if ((one<{ n: number }>(app.db, 'SELECT COUNT(*) AS n FROM character_notes WHERE character_id = ?', c.id)?.n ?? 0) >= MAX_NOTES) throw new HttpError(409, 'note_limit');
    const id = randomUUID();
    const now = nowIso();
    run(app.db, 'INSERT INTO character_notes (id, character_id, title, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', id, c.id, title, text, now, now);
    ctx.json(201, { note: noteView(one<NoteRow>(app.db, 'SELECT * FROM character_notes WHERE id = ?', id)!) });
  });

  /**
   * Changes a note. The body may carry `rev`, the number the sender last saw: when the note has been changed since (from
   * another window or device) nothing is written and the answer is 409 `note_changed`. Without `rev` the last one wins.
   */
  r.add('PUT', '/api/characters/:id/notes/:noteId', (ctx) => {
    const c = owned(ctx);
    const n = noteOf(ctx, c.id);
    const body = ctx.object();
    const base = revOf(body['rev']);
    const title = body['title'] === undefined ? n.title : noteText(body['title'], NOTE_TITLE);
    const text = body['body'] === undefined ? n.body : noteText(body['body'], NOTE_BODY);
    const now = nowIso();
    const { changes } = run(
      app.db,
      'UPDATE character_notes SET title = ?, body = ?, updated_at = ?, rev = rev + 1 WHERE id = ? AND (? IS NULL OR rev = ?)',
      title,
      text,
      now,
      n.id,
      base ?? null,
      base ?? null,
    );
    if (changes === 0) throw new HttpError(409, 'note_changed');
    ctx.json(200, { updatedAt: now, rev: n.rev + 1 });
  });

  r.add('DELETE', '/api/characters/:id/notes/:noteId', (ctx) => {
    const c = owned(ctx);
    run(app.db, 'DELETE FROM character_notes WHERE id = ?', noteOf(ctx, c.id).id);
    ctx.empty();
  });

  r.add('POST', '/api/characters/:id/discord-test', async (ctx) => {
    const c = owned(ctx);
    const user = requireUser(app, ctx);
    limit(app, `discord-test:${user.id}`, 5, MIN);
    const discord = diceBotFor(app);
    const target = storedSettings(c).roll;
    if (!target.channelId || !target.guildId) throw new HttpError(409, 'no_target');
    const discordId = linkedDiscordId(app, user);
    const access = await viaDiceBot(() => discord.access(target.guildId!, discordId));
    if (!access?.channels.some((ch) => ch.id === target.channelId)) throw new HttpError(403, 'discord_no_access');
    const lang = ctx.object()['lang'] === 'en' ? 'en' : user.locale;
    const how = (await viaDiceBot(() => discord.send(target.channelId!, testEmbed(lang, c.name, access.author), undefined, access.author))) as SendInfo | undefined;
    ctx.json(200, { ok: true, ...howOf(how) });
  });

  // ---- export and import of a card as a file (docs/en/export.md): the owner only, because the notes are the owner's alone

  /**
   * A file name made of what the card is called, in plain ASCII (letters, digits, spaces, dashes and underscores): accents
   * are taken off (Zażółć becomes Zazolc), because not every browser and system keeps a non-ASCII name that arrives in a
   * header. A name with no such characters at all becomes "card".
   */
  const exportFileName = (name: string): string => {
    const base = name
      .replace(/[łŁđĐøØ]/g, (ch) => ({ ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', ø: 'o', Ø: 'O' })[ch] ?? '')
      .normalize('NFKD')
      .replace(/\p{M}+/gu, '')
      .replace(/[^A-Za-z0-9 _-]+/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60);
    return `${base || 'card'}.erpegownik.json`;
  };
  /** A time from a file as an ISO string, or `fallback` when it is not a time. */
  const isoOr = (text: string | undefined, fallback: string): string => {
    const t = text === undefined ? NaN : Date.parse(text);
    return Number.isFinite(t) ? new Date(t).toISOString() : fallback;
  };

  r.add('GET', '/api/characters/:id/export', (ctx) => {
    const c = owned(ctx);
    const loaded = app.catalog.templates.get(c.template_id);
    if (!loaded) throw new HttpError(409, 'template_missing');
    const { values } = sanitizeValues(loaded.template, JSON.parse(c.data) as unknown);
    const pic = one<{ mime: string; data: Uint8Array }>(app.db, 'SELECT mime, data FROM character_avatars WHERE character_id = ?', c.id);
    const notes =
      ctx.url.searchParams.get('notes') === '1'
        ? all<NoteRow>(app.db, 'SELECT * FROM character_notes WHERE character_id = ? ORDER BY created_at DESC, rowid DESC', c.id).map((n) => ({
            title: n.title,
            body: n.body,
            createdAt: n.created_at,
            updatedAt: n.updated_at,
          }))
        : undefined;
    const file = makeCardFile({
      appVersion: app.config.version,
      template: { id: c.template_id, version: c.template_version },
      name: c.name,
      values,
      rules: storedSettings(c).rules,
      picture: pic ? { mime: pic.mime, data: Buffer.from(pic.data).toString('base64') } : undefined,
      notes,
    });
    ctx.bytes(200, Buffer.from(JSON.stringify(file, null, 2), 'utf8'), 'application/json; charset=utf-8', {
      'Content-Disposition': `attachment; filename="${exportFileName(c.name)}"`,
    });
  });

  /**
   * Makes a NEW card of the owner from an exported file; it never overwrites a card. What is checked is what is checked for
   * a save (the values go through `sanitizeValues` and a bad one refuses the whole file), the picture like an uploaded
   * one, and the notes by length and number. Where the rolls go is not in the file: the new card rolls in the browser.
   */
  r.add('POST', '/api/characters/import', (ctx) => {
    const user = requireUser(app, ctx);
    limit(app, `import:${user.id}`, 30, MIN);
    const parsed = parseCardFile(ctx.body);
    if (!parsed.ok) throw new HttpError(400, parsed.error);
    const file = parsed.file;
    const loaded = app.catalog.templates.get(file.template.id);
    if (!loaded) throw new HttpError(400, 'unknown_template');
    // A file from a newer sheet layout could hold fields that this server would silently drop.
    if (file.template.version > loaded.template.version) throw new HttpError(409, 'template_newer');
    // a file written for an older version of the sheet is brought to this one first (the database was moved by a migration)
    const upgraded = upgradeCard(loaded.template.id, file.template.version, file.values);
    const { values, errors } = sanitizeValues(loaded.template, upgraded.values);
    if (errors.length) throw new HttpError(400, 'invalid_values', { details: errors });
    let picture: { mime: AvatarMime; bytes: Buffer } | undefined;
    if (file.picture) {
      const bytes = decodeBase64(file.picture.data);
      if (!bytes) throw new HttpError(400, 'invalid_avatar');
      if (bytes.length > MAX_AVATAR_BYTES) throw new HttpError(413, 'avatar_too_large');
      const mime = sniffImage(bytes);
      if (!mime) throw new HttpError(415, 'avatar_type');
      picture = { mime, bytes };
    }
    if ((one<{ n: number }>(app.db, 'SELECT COUNT(*) AS n FROM characters WHERE owner_id = ?', user.id)?.n ?? 0) >= MAX_CHARACTERS_PER_USER) {
      throw new HttpError(409, 'character_limit');
    }
    const id = randomUUID();
    const now = nowIso();
    const settings = parseSettings({ roll: { mode: 'local' }, rules: file.rules });
    tx(app.db, () => {
      run(
        app.db,
        'INSERT INTO characters (id, owner_id, template_id, template_version, name, data, settings, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        id,
        user.id,
        loaded.template.id,
        loaded.template.version,
        characterName(values),
        JSON.stringify(values),
        JSON.stringify(settings),
        now,
        now,
      );
      if (picture) {
        run(app.db, 'INSERT INTO character_avatars (character_id, mime, data, updated_at) VALUES (?, ?, ?, ?)', id, picture.mime, picture.bytes, now);
      }
      // The file lists the newest note first; the oldest goes in first so that the order of rows follows the order of time.
      // a text the newer layout has no box for became a note (upgradeCard); it goes in first, as the oldest
      for (const n of upgraded.notes) {
        run(app.db, 'INSERT INTO character_notes (id, character_id, title, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', randomUUID(), id, n.title, n.body, now, now);
      }
      for (const n of [...(file.notes ?? [])].reverse()) {
        const created = isoOr(n.createdAt, now);
        run(
          app.db,
          'INSERT INTO character_notes (id, character_id, title, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
          randomUUID(),
          id,
          n.title,
          n.body,
          created,
          isoOr(n.updatedAt, created),
        );
      }
    });
    const row = one<CharacterRow>(app.db, `SELECT *, ${AVATAR_AT} FROM characters WHERE id = ?`, id)!;
    ctx.json(201, { character: summary(row), notes: (file.notes?.length ?? 0) + upgraded.notes.length });
  });

  r.add('DELETE', '/api/characters/:id', (ctx) => {
    const c = owned(ctx);
    run(app.db, 'DELETE FROM characters WHERE id = ?', c.id);
    ctx.empty();
  });
}
