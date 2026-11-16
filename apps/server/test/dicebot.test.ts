import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDiceBot, DiceBotError, memoryWebhooks, type DiceBotApi, type DiscordAuthor, type DiscordEmbed, type GuildAccess, type SendInfo, type NamedId } from '../src/dicebot';
import { openDb, webhookStore } from '../src/db';
import { linkDiscord, startApp, type Client, type TestApp } from './helpers';

const GUILD = '111111111111111111';
const OTHER_GUILD = '333333333333333333';
const CHANNEL = '222222222222222222';

/**
 * The Discord side: by default every person is a member of the one server and may write in its one channel; `people` says
 * otherwise for a Discord id (null = not a member of that server).
 */
class FakeDiscord implements DiceBotApi {
  sent: Array<{ channelId: string; embed: DiscordEmbed; as?: DiscordAuthor }> = [];
  fail: DiceBotError | null = null;
  people = new Map<string, GuildAccess | null>();
  async me(): Promise<NamedId> {
    return { id: '999999999999999999', name: 'Erpegownik Dice' };
  }
  async guilds(): Promise<NamedId[]> {
    return [{ id: GUILD, name: 'Ekipa' }];
  }
  async channels(guildId: string): Promise<NamedId[]> {
    return guildId === GUILD ? [{ id: CHANNEL, name: 'kostki' }] : [];
  }
  async access(guildId: string, userId: string): Promise<GuildAccess | null> {
    if (guildId !== GUILD) return null;
    if (this.people.has(userId)) return this.people.get(userId)!;
    return { channels: [{ id: CHANNEL, name: 'kostki' }], author: { name: `Gracz ${userId.slice(-4)}`, iconUrl: 'https://cdn.discordapp.com/avatars/1/a.png?size=64' } };
  }
  async guildsFor(userId: string): Promise<NamedId[]> {
    const a = await this.access(GUILD, userId);
    return a && a.channels.length > 0 ? [{ id: GUILD, name: 'Ekipa' }] : [];
  }
  /** What `send` reports about how the message went out (the real bot says whether it was a webhook, and why not). */
  info: SendInfo | undefined;
  async send(channelId: string, embed: DiscordEmbed, _file?: unknown, as?: DiscordAuthor): Promise<SendInfo | void> {
    if (this.fail) throw this.fail;
    this.sent.push({ channelId, embed, as });
    return this.info;
  }
}

const target = { mode: 'discord', guildId: GUILD, channelId: CHANNEL };
const spotHidden = { kind: 'percentile', label: 'Nasłuchiwanie', target: 55 };

async function newCard(c: Client, templateId = 'coc7-modern', name = 'Harvey Walters') {
  const id = (await c.post('/api/characters', { templateId })).json.character.id as string;
  await c.put(`/api/characters/${id}`, { values: { name } });
  return id;
}

describe('without a bot token', () => {
  let app: TestApp;
  before(async () => (app = await startApp()));
  after(() => app.close());

  it('says so, and rolls stay local', async () => {
    const u = await app.user('nobot@example.com');
    assert.deepEqual((await u.get('/api/discord')).json, { enabled: false, allowed: false, linked: false, canLink: false });
    const id = await newCard(u);
    assert.equal((await u.put(`/api/characters/${id}/settings`, { settings: { roll: target } })).json.error, 'discord_disabled');
    // the server can still roll for a card in local mode (the browser normally rolls itself)
    const r = await u.post(`/api/characters/${id}/roll`, { request: spotHidden });
    assert.equal(r.status, 200);
    assert.equal(r.json.posted, false);
    assert.ok(r.json.result.roll >= 1 && r.json.result.roll <= 100);
  });

  it('gives a new card local settings', async () => {
    const u = await app.user('defaults@example.com');
    const id = await newCard(u);
    assert.deepEqual((await u.get(`/api/characters/${id}`)).json.character.settings, { roll: { mode: 'local' }, rules: { spendLuck: true, maxDice: 1, explodeTens: false } });
  });
});

describe('with the bot', () => {
  let app: TestApp;
  let bot: FakeDiscord;
  let admin: Client; // one login: logging in is rate-limited per account
  before(async () => {
    bot = new FakeDiscord();
    app = await startApp({ dicebot: bot });
    admin = await app.admin();
  });
  after(() => app.close());

  let discordIds = 0;
  /** Switches Discord rolls on or off for a user. Switching them on also connects a Discord account of its own, unless `link` is false. */
  async function allow(email: string, allowed: boolean, link = true) {
    if (allowed && link) {
      try {
        linkDiscord(app, email, `70000000000${String(++discordIds).padStart(7, '0')}`);
      } catch {
        /* already linked */
      }
    }
    const user = (await admin.get('/api/admin/users')).json.users.find((x: any) => x.email === email);
    const r = await admin.post(`/api/admin/users/${user.id}/discord`, { allowed });
    assert.equal(r.status, 200);
    return r.json.user;
  }

  it('is for users an admin switched on; admins always may', async () => {
    const u = await app.user('player@example.com');
    assert.deepEqual((await u.get('/api/discord')).json, { enabled: true, allowed: false, linked: false, canLink: false });
    assert.equal((await u.get('/api/discord/guilds')).json.error, 'discord_not_allowed');
    const id = await newCard(u);
    assert.equal((await u.put(`/api/characters/${id}/settings`, { settings: { roll: target } })).status, 403);

    assert.equal((await allow('player@example.com', true)).discord_allowed, 1);
    const status = (await u.get('/api/discord')).json;
    assert.equal(status.allowed, true);
    assert.equal(status.bot, 'Erpegownik Dice');
    assert.match(status.inviteUrl, /^https:\/\/discord\.com\/oauth2\/authorize\?client_id=999999999999999999&scope=bot&permissions=536923136$/);

    assert.equal((await admin.get('/api/discord')).json.allowed, true);
    assert.equal((await admin.post(`/api/admin/users/x/discord`, { allowed: true })).status, 404);
    assert.equal((await admin.post(`/api/admin/users/${(await admin.get('/api/admin/users')).json.users[0].id}/discord`, { allowed: 'yes' })).status, 400);
    // a normal user cannot switch it on for themselves
    const me = (await admin.get('/api/admin/users')).json.users.find((x: any) => x.email === 'player@example.com');
    assert.equal((await u.post(`/api/admin/users/${me.id}/discord`, { allowed: true })).status, 403);
  });

  it('lists servers and channels, but only of servers the bot is in', async () => {
    const u = await app.user('lists@example.com');
    await allow('lists@example.com', true);
    assert.deepEqual((await u.get('/api/discord/guilds')).json.guilds, [{ id: GUILD, name: 'Ekipa' }]);
    assert.deepEqual((await u.get(`/api/discord/guilds/${GUILD}/channels`)).json.channels, [{ id: CHANNEL, name: 'kostki' }]);
    assert.equal((await u.get(`/api/discord/guilds/${OTHER_GUILD}/channels`)).status, 404);
    assert.equal((await u.get('/api/discord/guilds/abc/channels')).json.error, 'invalid_target');
  });

  it('saves the target with the card, takes the names from Discord, and keeps it when switching back to local', async () => {
    const u = await app.user('chooser@example.com');
    await allow('chooser@example.com', true);
    const id = await newCard(u);
    const saved = await u.put(`/api/characters/${id}/settings`, {
      settings: { roll: { ...target, guildName: 'Podrobiona nazwa', channelName: '<b>x</b>' } },
    });
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.json.settings.roll, { mode: 'discord', guildId: GUILD, guildName: 'Ekipa', channelId: CHANNEL, channelName: 'kostki' });
    assert.deepEqual((await u.get(`/api/characters/${id}`)).json.character.settings.roll, saved.json.settings.roll);

    const local = await u.put(`/api/characters/${id}/settings`, { settings: { roll: { ...target, mode: 'local' } } });
    assert.equal(local.json.settings.roll.mode, 'local');
    assert.equal(local.json.settings.roll.channelId, CHANNEL);
  });

  it('refuses channels the bot does not know, and nonsense', async () => {
    const u = await app.user('picky@example.com');
    await allow('picky@example.com', true);
    const id = await newCard(u);
    const put = (roll: unknown) => u.put(`/api/characters/${id}/settings`, { settings: { roll } });
    assert.equal((await put({ mode: 'discord', guildId: GUILD, channelId: '444444444444444444' })).json.error, 'invalid_target');
    assert.equal((await put({ mode: 'discord', guildId: OTHER_GUILD, channelId: CHANNEL })).json.error, 'invalid_target');
    assert.equal((await put({ mode: 'discord' })).json.error, 'no_target');
    assert.equal((await put({ mode: 'discord', guildId: 'abc', channelId: CHANNEL })).json.error, 'invalid_settings');
    assert.equal((await u.put(`/api/characters/${id}/settings`, { settings: 'x' })).json.error, 'invalid_settings');
    assert.equal((await put({ mode: 'carrier-pigeon' })).json.error, 'invalid_settings');
  });

  it('posts a roll to the chosen channel, as an embed with the same text the sheet shows', async () => {
    const u = await app.user('roller@example.com');
    await allow('roller@example.com', true);
    const id = await newCard(u, 'coc7-modern', 'Harvey Walters');
    await u.put(`/api/characters/${id}/settings`, { settings: { roll: target } });
    bot.sent.length = 0;

    const r = await u.post(`/api/characters/${id}/roll`, { request: spotHidden, lang: 'pl' });
    assert.equal(r.status, 200);
    assert.equal(r.json.posted, true);
    assert.equal(bot.sent.length, 1);
    const { channelId, embed } = bot.sent[0]!;
    assert.equal(channelId, CHANNEL);
    assert.equal(embed.title, 'Harvey Walters · Nasłuchiwanie');
    assert.ok(embed.description.startsWith(`**${r.json.result.roll}/55 – `), embed.description);
    assert.ok(!/1k100|≤/.test(embed.description), 'no technical line on a plain roll');
    assert.equal(embed.footer.text, 'Erpegownik');

    // English on request, a Mage pool, bonus and penalty dice
    bot.sent.length = 0;
    await u.post(`/api/characters/${id}/roll`, { request: { ...spotHidden, dice: -1 }, lang: 'en' });
    assert.match(bot.sent[0]!.embed.description, /Penalty die/);
  });

  it('rolls a Mage pool on the server', async () => {
    const u = await app.user('mage@example.com');
    await allow('mage@example.com', true);
    const id = await newCard(u, 'mage-handbook', 'Rayan');
    await u.put(`/api/characters/${id}/settings`, { settings: { roll: target } });
    bot.sent.length = 0;
    const r = await u.post(`/api/characters/${id}/roll`, {
      request: { kind: 'pool', label: 'Percepcja + Czujność', parts: [{ label: 'Percepcja', dots: 3 }, { label: 'Czujność', dots: 2 }], difficulty: 6 },
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.result.dice.length, 5);
    assert.ok(r.json.result.dice.every((d: any) => d.value >= 1 && d.value <= 10));
    assert.equal(bot.sent.length, 1);
    assert.equal(bot.sent[0]!.embed.title, 'Rayan · Percepcja + Czujność');
  });

  it('rolls a Mroczny Graal test on the server and posts it with the same words as the sheet', async () => {
    const u = await app.user('graal@example.com');
    await allow('graal@example.com', true);
    const id = await newCard(u, 'graal-sheet', 'Ysolda');
    await u.put(`/api/characters/${id}/settings`, { settings: { roll: target } });
    bot.sent.length = 0;
    const r = await u.post(`/api/characters/${id}/roll`, { request: { kind: 'graal', label: 'Rycerz', archetype: 3, graal: 2, windSix: true }, lang: 'pl' });
    assert.equal(r.status, 200);
    assert.equal(r.json.result.kind, 'graal');
    assert.equal(r.json.result.dice.length, 6); // the Test die, 3 of the Archetype, 2 Graal
    assert.equal(r.json.result.dice.filter((d: any) => d.graal).length, 2);
    assert.equal(r.json.result.windSix, true);
    assert.equal(r.json.rollId, undefined, 'a Graal test cannot be pushed');
    assert.equal(bot.sent.length, 1);
    assert.equal(bot.sent[0]!.embed.title, 'Ysolda · Rycerz');
    assert.ok(bot.sent[0]!.embed.description.startsWith(`**${r.json.result.value} – `), bot.sent[0]!.embed.description);
    // nonsense is refused before anything is rolled
    const bad = (request: unknown) => u.post(`/api/characters/${id}/roll`, { request });
    assert.equal((await bad({ kind: 'graal', label: 'x', archetype: 11 })).json.error, 'invalid_roll');
    assert.equal((await bad({ kind: 'graal', label: 'x', archetype: 1, graal: -1 })).json.error, 'invalid_roll');
    assert.equal((await bad({ kind: 'graal', label: 'x', archetype: 1.5 })).json.error, 'invalid_roll');
  });

  it('keeps the roll when the message does not get through, and says why', async () => {
    const u = await app.user('unlucky@example.com');
    await allow('unlucky@example.com', true);
    const id = await newCard(u);
    await u.put(`/api/characters/${id}/settings`, { settings: { roll: target } });
    for (const code of ['discord_forbidden', 'discord_rate_limited', 'discord_unavailable'] as const) {
      bot.fail = new DiceBotError(code, 2);
      const r = await u.post(`/api/characters/${id}/roll`, { request: spotHidden });
      assert.equal(r.status, 200, code);
      assert.equal(r.json.posted, false);
      assert.equal(r.json.error, code);
      assert.ok(r.json.result.roll >= 1);
    }
    bot.fail = null;
    // a user who lost the right in the meantime keeps the target but cannot post
    await allow('unlucky@example.com', false);
    const r = await u.post(`/api/characters/${id}/roll`, { request: spotHidden });
    assert.equal(r.json.error, 'discord_not_allowed');
    assert.equal(r.json.posted, false);
  });

  it('needs a connected Discord account before it lists or accepts anything', async () => {
    const u = await app.user('notlinked@example.com');
    await allow('notlinked@example.com', true, false);
    assert.equal((await u.get('/api/discord')).json.linked, false);
    for (const path of ['/api/discord/guilds', `/api/discord/guilds/${GUILD}/channels`]) {
      const r = await u.get(path);
      assert.equal(r.status, 409, path);
      assert.equal(r.json.error, 'discord_not_linked');
    }
    const id = await newCard(u);
    assert.equal((await u.put(`/api/characters/${id}/settings`, { settings: { roll: target } })).json.error, 'discord_not_linked');
    assert.equal((await u.post(`/api/characters/${id}/discord-test`, {})).json.error, 'no_target');

    linkDiscord(app, 'notlinked@example.com', '700000000990000001');
    assert.equal((await u.get('/api/discord')).json.linked, true);
    assert.deepEqual((await u.get('/api/discord/guilds')).json.guilds, [{ id: GUILD, name: 'Ekipa' }]);
  });

  it('shows each person only the servers and channels that are open to them', async () => {
    const u = await app.user('outsider@example.com');
    const DISCORD_ID = '700000000990000002';
    await allow('outsider@example.com', true, false);
    linkDiscord(app, 'outsider@example.com', DISCORD_ID);
    const id = await newCard(u);

    // not a member of the server: it is not offered, its channels answer like a missing page, and nothing can be saved
    bot.people.set(DISCORD_ID, null);
    assert.deepEqual((await u.get('/api/discord/guilds')).json.guilds, []);
    assert.equal((await u.get(`/api/discord/guilds/${GUILD}/channels`)).status, 404);
    assert.equal((await u.put(`/api/characters/${id}/settings`, { settings: { roll: target } })).json.error, 'invalid_target');

    // a member with no channel to write in: the server is hidden as well
    bot.people.set(DISCORD_ID, { channels: [], author: { name: 'Outsider' } });
    assert.deepEqual((await u.get('/api/discord/guilds')).json.guilds, []);
    assert.deepEqual((await u.get(`/api/discord/guilds/${GUILD}/channels`)).json.channels, []);
    assert.equal((await u.put(`/api/characters/${id}/settings`, { settings: { roll: target } })).json.error, 'invalid_target');

    // a member with one channel: only that one is offered and accepted
    bot.people.set(DISCORD_ID, { channels: [{ id: '555555555555555555', name: 'inna-ekipa' }], author: { name: 'Outsider' } });
    assert.deepEqual((await u.get(`/api/discord/guilds/${GUILD}/channels`)).json.channels, [{ id: '555555555555555555', name: 'inna-ekipa' }]);
    assert.equal((await u.put(`/api/characters/${id}/settings`, { settings: { roll: target } })).json.error, 'invalid_target');
    bot.people.delete(DISCORD_ID);
    assert.equal((await u.put(`/api/characters/${id}/settings`, { settings: { roll: target } })).status, 200);
  });

  it('signs every message with the person who rolled, as Discord knows them', async () => {
    const u = await app.user('signed@example.com');
    await allow('signed@example.com', true, false);
    linkDiscord(app, 'signed@example.com', '700000000990000003');
    const id = await newCard(u, 'coc7-modern', 'Harvey Walters');
    await u.put(`/api/characters/${id}/settings`, { settings: { roll: target } });
    bot.sent.length = 0;
    await u.post(`/api/characters/${id}/roll`, { request: spotHidden, lang: 'pl' });
    assert.deepEqual(bot.sent[0]!.embed.author, { name: 'Gracz 0003', icon_url: 'https://cdn.discordapp.com/avatars/1/a.png?size=64' });
    // the same person is handed to the bot as the one to post as (a webhook, where the bot may make one)
    assert.deepEqual(bot.sent[0]!.as, { name: 'Gracz 0003', iconUrl: 'https://cdn.discordapp.com/avatars/1/a.png?size=64' });
    assert.equal(bot.sent[0]!.embed.title, 'Harvey Walters · Nasłuchiwanie');
    // how the message went out comes back to the browser: nothing to add for a webhook, the reason when the bot had to post itself
    bot.info = { via: 'webhook' };
    let r = await u.post(`/api/characters/${id}/roll`, { request: spotHidden, lang: 'pl' });
    assert.equal(r.json.posted, true);
    assert.equal(r.json.via, 'webhook');
    assert.equal(r.json.hook, undefined);
    bot.info = { via: 'bot', hook: 'no_permission', hookDetail: 'listing webhooks: HTTP 403, Discord 50013: Missing Permissions' };
    r = await u.post(`/api/characters/${id}/roll`, { request: spotHidden, lang: 'pl' });
    assert.deepEqual([r.json.via, r.json.hook, r.json.hookDetail], ['bot', 'no_permission', 'listing webhooks: HTTP 403, Discord 50013: Missing Permissions']);
    r = await u.post(`/api/characters/${id}/discord-test`, {});
    assert.deepEqual([r.json.ok, r.json.via, r.json.hook], [true, 'bot', 'no_permission']);
    bot.info = undefined;
    // the test message carries the same signature
    bot.sent.length = 0;
    await u.post(`/api/characters/${id}/discord-test`, {});
    assert.equal(bot.sent[0]!.embed.author?.name, 'Gracz 0003');
    // and what the browser sends is not consulted: a roll body cannot name the author
    bot.sent.length = 0;
    await u.post(`/api/characters/${id}/roll`, { request: spotHidden, author: { name: 'Ktoś inny' } });
    assert.equal(bot.sent[0]!.embed.author?.name, 'Gracz 0003');
  });

  it('asks again at every roll: a person who lost the channel keeps the roll but cannot post it', async () => {
    const u = await app.user('evicted@example.com');
    const DISCORD_ID = '700000000990000004';
    await allow('evicted@example.com', true, false);
    linkDiscord(app, 'evicted@example.com', DISCORD_ID);
    const id = await newCard(u);
    await u.put(`/api/characters/${id}/settings`, { settings: { roll: target } });
    bot.sent.length = 0;
    assert.equal((await u.post(`/api/characters/${id}/roll`, { request: spotHidden })).json.posted, true);

    // the role that opened the channel is taken away
    bot.people.set(DISCORD_ID, { channels: [], author: { name: 'Evicted' } });
    const lost = await u.post(`/api/characters/${id}/roll`, { request: spotHidden });
    assert.equal(lost.status, 200);
    assert.equal(lost.json.posted, false);
    assert.equal(lost.json.error, 'discord_no_access');
    assert.ok(lost.json.result.roll >= 1, 'the roll itself counts');
    assert.equal(bot.sent.length, 1, 'nothing more was posted');
    assert.equal((await u.post(`/api/characters/${id}/discord-test`, {})).json.error, 'discord_no_access');

    // he left the server altogether
    bot.people.set(DISCORD_ID, null);
    assert.equal((await u.post(`/api/characters/${id}/roll`, { request: spotHidden })).json.error, 'discord_no_access');

    // back in: posting works again, and the target was never lost
    bot.people.delete(DISCORD_ID);
    assert.equal((await u.post(`/api/characters/${id}/roll`, { request: spotHidden })).json.posted, true);

    // disconnecting Discord from the account stops it as well
    assert.equal((await u.post('/api/account/discord/unlink', {})).status, 200);
    assert.equal((await u.post(`/api/characters/${id}/roll`, { request: spotHidden })).json.error, 'discord_not_linked');
    assert.equal((await u.get('/api/discord')).json.linked, false);
  });

  it('checks the request before rolling', async () => {
    const u = await app.user('badrequest@example.com');
    const id = await newCard(u);
    const roll = (request: unknown) => u.post(`/api/characters/${id}/roll`, { request });
    assert.equal((await roll({ kind: 'percentile', label: 'x', target: 5000 })).json.error, 'invalid_roll');
    assert.equal((await roll({ kind: 'percentile', label: 'x', target: 50, dice: 3 })).json.error, 'invalid_roll');
    assert.equal((await roll({ kind: 'nope' })).json.error, 'invalid_roll');
    assert.equal((await roll(undefined)).json.error, 'invalid_roll');
    assert.equal((await roll({ kind: 'pool', label: 'x', parts: [{ label: 'a', dots: 3, specialty: true }] })).json.error, 'specialty_needs_4');
    assert.equal((await roll({ kind: 'pool', label: 'x', parts: [{ label: 'a', dots: 1 }], modifier: -1 })).json.error, 'empty_pool');
  });

  it("nobody rolls for, tests, or configures another user's card", async () => {
    const owner = await app.user('owner@example.com');
    const other = await app.user('other@example.com');
    await allow('other@example.com', true);
    const id = await newCard(owner);
    assert.equal((await other.post(`/api/characters/${id}/roll`, { request: spotHidden })).status, 404);
    assert.equal((await other.put(`/api/characters/${id}/settings`, { settings: { roll: { mode: 'local' } } })).status, 404);
    assert.equal((await other.post(`/api/characters/${id}/discord-test`, {})).status, 404);
    assert.equal((await app.client().post(`/api/characters/${id}/roll`, { request: spotHidden })).status, 401);
  });

  it('sends a test message to the chosen channel, and wants a channel first', async () => {
    const u = await app.user('tester@example.com');
    await allow('tester@example.com', true);
    const id = await newCard(u);
    assert.equal((await u.post(`/api/characters/${id}/discord-test`, {})).json.error, 'no_target');
    await u.put(`/api/characters/${id}/settings`, { settings: { roll: target } });
    bot.sent.length = 0;
    assert.equal((await u.post(`/api/characters/${id}/discord-test`, { lang: 'en' })).status, 200);
    assert.equal(bot.sent.length, 1);
    bot.fail = new DiceBotError('discord_forbidden');
    const denied = await u.post(`/api/characters/${id}/discord-test`, {});
    assert.equal(denied.status, 502);
    assert.equal(denied.json.error, 'discord_forbidden');
    bot.fail = null;
  });

  it('limits rolls per user', async () => {
    const u = await app.user('spammer@example.com');
    const id = await newCard(u);
    for (let i = 0; i < 30; i++) assert.equal((await u.post(`/api/characters/${id}/roll`, { request: spotHidden })).status, 200);
    assert.equal((await u.post(`/api/characters/${id}/roll`, { request: spotHidden })).status, 429);
  });
});

describe('the Discord client', () => {
  const TOKEN = 'MTIzNDU2.secret-token-value';
  const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  it('sends the token as a bot, never pings anyone, and caches the lists', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const d = createDiceBot(TOKEN, (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (url.endsWith('/users/@me/guilds?limit=200')) return reply(200, [{ id: '2', name: 'B' }, { id: '1', name: 'A' }]);
      if (url.includes('/guilds/1/channels')) {
        return reply(200, [
          { id: '12', name: 'voice', type: 2, position: 0 },
          { id: '11', name: 'b', type: 0, position: 2 },
          { id: '10', name: 'a', type: 0, position: 1 },
          { id: '13', name: 'news', type: 5, position: 3 },
        ]);
      }
      return reply(200, {});
    }) as unknown as typeof fetch, 'https://discord.test/api');

    assert.deepEqual(await d.guilds(), [{ id: '1', name: 'A' }, { id: '2', name: 'B' }]);
    await d.guilds();
    assert.equal(calls.length, 1, 'the second call is served from the cache');
    assert.deepEqual((await d.channels('1')).map((c) => c.name), ['a', 'b', 'news']);

    await d.send('222', { title: 't', description: 'd', color: 1, footer: { text: 'f' } });
    const post = calls.at(-1)!;
    assert.equal(post.url, 'https://discord.test/api/channels/222/messages');
    assert.equal(post.init.method, 'POST');
    assert.equal((post.init.headers as Record<string, string>)['Authorization'], `Bot ${TOKEN}`);
    const body = JSON.parse(post.init.body as string);
    assert.deepEqual(body.allowed_mentions, { parse: [] });
    assert.equal(body.embeds.length, 1);
  });

  it('turns every kind of failure into a code, and the token appears in none of them', async () => {
    const cases: Array<[Response | Error, string]> = [
      [reply(401), 'discord_unauthorized'],
      [reply(403), 'discord_forbidden'],
      [reply(404), 'discord_not_found'],
      [reply(429, { retry_after: 1.2 }), 'discord_rate_limited'],
      [reply(500), 'discord_unavailable'],
      [new Error(`connect ECONNREFUSED while sending ${TOKEN}`), 'discord_unavailable'],
    ];
    for (const [answer, code] of cases) {
      const d = createDiceBot(TOKEN, (async () => {
        if (answer instanceof Error) throw answer;
        return answer.clone();
      }) as unknown as typeof fetch);
      await assert.rejects(
        d.send('1', { title: 't', description: 'd', color: 1, footer: { text: 'f' } }),
        (e: unknown) => {
          assert.ok(e instanceof DiceBotError);
          assert.equal(e.code, code);
          assert.ok(!JSON.stringify(e).includes(TOKEN) && !String(e.stack).includes(TOKEN) && !e.message.includes(TOKEN));
          return true;
        },
      );
    }
    const limited = createDiceBot(TOKEN, (async () => reply(429, { retry_after: 1.2 })) as unknown as typeof fetch);
    await assert.rejects(limited.send('1', { title: 't', description: 'd', color: 1, footer: { text: 'f' } }), (e: unknown) => e instanceof DiceBotError && e.retryAfterSec === 2);
  });

  it('works out from the roles and overwrites where a person may write, asking only for single members', async () => {
    const G = '800000000000000001';
    const BOT = '999999999999999999';
    const OWNER = '800000000000000010';
    const R1 = '800000000000000021'; // the players
    const RB = '800000000000000022'; // the bot's role
    const RA = '800000000000000023'; // administrators
    const people: Record<string, { roles: string[]; nick?: string; global_name?: string; username: string; avatar?: string; timeout?: string }> = {
      '800000000000000101': { roles: [R1], nick: 'Radzu z Ekipy', global_name: 'Radzu', username: 'radzu', avatar: 'abc123' },
      '800000000000000102': { roles: [], global_name: 'Gość', username: 'gosc' },
      '800000000000000103': { roles: [R1], username: 'wyciszony', timeout: new Date(Date.now() + 3_600_000).toISOString() },
      '800000000000000104': { roles: [RA], username: 'admin' },
      [OWNER]: { roles: [], username: 'wlasciciel' },
      [BOT]: { roles: [RB], username: 'bot' },
    };
    const VIEW = '1024';
    const SEND = '2048';
    const calls: string[] = [];
    const d = createDiceBot('t', (async (url: string) => {
      const path = url.replace('https://discord.test/api', '');
      calls.push(path);
      if (path === '/users/@me') return reply(200, { id: BOT, username: 'bot' });
      if (path === '/users/@me/guilds?limit=200') return reply(200, [{ id: G, name: 'Ekipa' }]);
      if (path === `/guilds/${G}`) {
        return reply(200, {
          id: G,
          owner_id: OWNER,
          roles: [
            { id: G, permissions: String(1024 + 2048) }, // @everyone: see and write
            { id: R1, permissions: '0' },
            { id: RB, permissions: String(1024 + 2048 + 16384) }, // the bot also embeds
            { id: RA, permissions: '8' }, // Administrator
          ],
        });
      }
      if (path === `/guilds/${G}/channels`) {
        return reply(200, [
          { id: 'c1', name: 'ogolny', type: 0, position: 1, permission_overwrites: [] },
          // only the players see it (the bot too)
          { id: 'c2', name: 'ekipa-a', type: 0, position: 2, permission_overwrites: [{ id: G, type: 0, allow: '0', deny: VIEW }, { id: R1, type: 0, allow: VIEW, deny: '0' }, { id: RB, type: 0, allow: VIEW, deny: '0' }] },
          // nobody writes there, except the one person with an overwrite of his own: but the bot may not post there either
          { id: 'c3', name: 'ogloszenia', type: 0, position: 3, permission_overwrites: [{ id: G, type: 0, allow: '0', deny: SEND }, { id: '800000000000000101', type: 1, allow: SEND, deny: '0' }] },
          // the bot cannot see it
          { id: 'c4', name: 'prywatny', type: 0, position: 4, permission_overwrites: [{ id: BOT, type: 1, allow: '0', deny: VIEW }] },
          { id: 'c5', name: 'glosowy', type: 2, position: 5, permission_overwrites: [] },
        ]);
      }
      const m = path.match(new RegExp(`^/guilds/${G}/members/(\\d+)$`));
      if (m) {
        const p = people[m[1]!];
        if (!p) return reply(404, { message: 'Unknown Member', code: 10007 });
        return reply(200, {
          roles: p.roles,
          nick: p.nick ?? null,
          communication_disabled_until: p.timeout ?? null,
          user: { id: m[1], username: p.username, global_name: p.global_name ?? null, avatar: p.avatar ?? null },
        });
      }
      return reply(404, {});
    }) as unknown as typeof fetch, 'https://discord.test/api');
    const names = async (user: string) => (await d.access(G, user))?.channels.map((c) => c.name);

    assert.deepEqual(await names('800000000000000101'), ['ogolny', 'ekipa-a']); // a player: the voice channel is no place for a roll, the bot cannot post in the rest
    assert.deepEqual(await names('800000000000000102'), ['ogolny']); // without the role the private channel is hidden
    assert.deepEqual(await names('800000000000000103'), [], 'a person who is timed out writes nowhere');
    assert.deepEqual(await names('800000000000000104'), ['ogolny', 'ekipa-a'], 'an administrator is limited by the bot, not by the overwrites');
    assert.deepEqual(await names(OWNER), ['ogolny', 'ekipa-a']);
    assert.equal(await d.access(G, '800000000000000199'), null, 'not a member of the server');

    // who rolled: the nickname in that server first, then his Discord name, then the account name; the picture is his own
    assert.deepEqual((await d.access(G, '800000000000000101'))!.author, { name: 'Radzu z Ekipy', iconUrl: 'https://cdn.discordapp.com/avatars/800000000000000101/abc123.png?size=64' });
    assert.deepEqual((await d.access(G, '800000000000000102'))!.author, { name: 'Gość', iconUrl: undefined });
    assert.equal((await d.access(G, '800000000000000103'))!.author.name, 'wyciszony');

    // the list of servers has only those where the person has a channel
    assert.deepEqual(await d.guildsFor('800000000000000101'), [{ id: G, name: 'Ekipa' }]);
    assert.deepEqual(await d.guildsFor('800000000000000103'), []);
    assert.deepEqual(await d.guildsFor('800000000000000199'), []);

    // only single members are asked for (that works without the "Server Members" intent), never the whole list
    assert.ok(calls.every((c) => !/\/members(\?|$)/.test(c)), calls.join('\n'));
    // and a repeated question is answered from memory
    const before = calls.length;
    await d.access(G, '800000000000000101');
    assert.equal(calls.length, before);
    await d.access(G, '800000000000000101', true);
    assert.ok(calls.length > before, 'a refresh asks Discord again');
  });
});

describe('posting as the player, through a webhook', () => {
  const BOT = '999999999999999999';
  const CH = '222222222222222222';
  const HOOK = { id: '900000000000000001', token: 'tok-' + 'a'.repeat(40) };
  const reply = (status: number, body: unknown = {}) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const embed: DiscordEmbed = { title: 'Harvey · Nasłuchiwanie', description: '**12/55 – Normalny sukces**', color: 1, footer: { text: 'Erpegownik' }, author: { name: 'Radzu z Ekipy' } };
  const as: DiscordAuthor = { name: 'Radzu z Ekipy', iconUrl: 'https://cdn.discordapp.com/avatars/1/a.png?size=64' };

  interface Call { method: string; path: string; headers: Record<string, string>; body: unknown }
  /** A Discord that knows the routes the webhook code uses; `on` overrides an answer by "METHOD path". */
  function pretend(on: Record<string, () => Response | Promise<Response>> = {}) {
    const calls: Call[] = [];
    const impl = (async (url: string, init: RequestInit) => {
      const path = url.replace('https://discord.test/api', '');
      const call = { method: init.method ?? 'GET', path, headers: init.headers as Record<string, string>, body: init.body instanceof FormData ? init.body : init.body ? JSON.parse(init.body as string) : undefined };
      calls.push(call);
      const key = `${call.method} ${path}`;
      if (on[key]) return on[key]!();
      if (key === 'GET /users/@me') return reply(200, { id: BOT, username: 'bot' });
      if (key === `GET /channels/${CH}/webhooks`) return reply(200, []);
      if (key === `POST /channels/${CH}/webhooks`) return reply(200, { id: HOOK.id, token: HOOK.token });
      if (key === `POST /webhooks/${HOOK.id}/${HOOK.token}`) return reply(204);
      if (key === `POST /channels/${CH}/messages`) return reply(200, {});
      return reply(404, {});
    }) as unknown as typeof fetch;
    return { calls, impl };
  }
  const posted = (calls: Call[], path: string) => calls.filter((c) => c.method === 'POST' && c.path === path);

  it('makes a webhook once, posts under the name and picture of the person, and keeps the webhook', async () => {
    const store = memoryWebhooks();
    const { calls, impl } = pretend();
    const d = createDiceBot('bot-token-xyz', impl, 'https://discord.test/api', store);
    assert.deepEqual(await d.send(CH, embed, undefined, as), { via: 'webhook' });

    const made = posted(calls, `/channels/${CH}/webhooks`)[0]!;
    assert.equal(made.headers['Authorization'], 'Bot bot-token-xyz', 'the bot makes it');
    assert.deepEqual(made.body, { name: 'Erpegownik' });
    const post = posted(calls, `/webhooks/${HOOK.id}/${HOOK.token}`)[0]!;
    assert.equal(post.headers['Authorization'], undefined, 'a webhook is addressed by its own token, the bot token is not sent');
    const body = post.body as any;
    assert.equal(body.username, 'Radzu z Ekipy');
    assert.equal(body.avatar_url, as.iconUrl);
    assert.equal(body.embeds[0].title, 'Harvey · Nasłuchiwanie');
    assert.equal(body.embeds[0].author, undefined, 'the sender is the person, no second line naming him');
    assert.deepEqual(body.allowed_mentions, { parse: [] });
    assert.equal(posted(calls, `/channels/${CH}/messages`).length, 0, 'the bot said nothing itself');
    assert.deepEqual(store.get(CH), HOOK);

    // the next roll, and a restart with the same store, ask for nothing: they post
    for (const bot of [d, createDiceBot('bot-token-xyz', impl, 'https://discord.test/api', store)]) {
      const before = calls.length;
      await bot.send(CH, embed, undefined, as);
      assert.deepEqual(calls.slice(before).map((c) => `${c.method} ${c.path}`), [`POST /webhooks/${HOOK.id}/${HOOK.token}`]);
    }
  });

  it('uses a webhook the bot made earlier instead of making another', async () => {
    const { calls, impl } = pretend({
      [`GET /channels/${CH}/webhooks`]: () =>
        reply(200, [
          { id: '900000000000000009', token: 'x'.repeat(30), application_id: '123456789012345678' },
          { id: HOOK.id, token: HOOK.token, application_id: BOT },
        ]),
    });
    const store = memoryWebhooks();
    await createDiceBot('t', impl, 'https://discord.test/api', store).send(CH, embed, undefined, as);
    assert.equal(posted(calls, `/channels/${CH}/webhooks`).length, 0);
    assert.deepEqual(store.get(CH), HOOK);
  });

  it('falls back to its own message, with the name above the title, where it may not make webhooks, and does not keep asking', async () => {
    const { calls, impl } = pretend({ [`GET /channels/${CH}/webhooks`]: () => reply(403, { code: 50013 }) });
    const d = createDiceBot('t', impl, 'https://discord.test/api');
    const warnings: string[] = [];
    const warn = console.warn;
    console.warn = (m: unknown) => void warnings.push(String(m));
    let first, second;
    try {
      first = await d.send(CH, embed, undefined, as);
      second = await d.send(CH, embed, undefined, as);
    } finally {
      console.warn = warn;
    }
    // the reason is handed back (and put in the log once): what Discord itself said, so that "no permission" is not a guess
    assert.equal(first!.via, 'bot');
    assert.equal(first!.hook, 'no_permission');
    assert.match(first!.hookDetail!, /listing webhooks: HTTP 403, Discord 50013/);
    assert.deepEqual(second, first);
    assert.equal(warnings.length, 1, 'a channel that keeps failing the same way is logged once');
    assert.match(warnings[0]!, /not as the player \(no_permission;/);
    const msgs = posted(calls, `/channels/${CH}/messages`);
    assert.equal(msgs.length, 2);
    assert.deepEqual((msgs[0]!.body as any).embeds[0].author, { name: 'Radzu z Ekipy' });
    assert.equal(calls.filter((c) => c.path === `/channels/${CH}/webhooks`).length, 1, 'asked once, then left alone for a while');
  });

  it('asks again within half a minute, so that a permission just given works at once', async () => {
    let allowed = false;
    const { calls, impl } = pretend({ [`GET /channels/${CH}/webhooks`]: () => (allowed ? reply(200, []) : reply(403, { code: 50013, message: 'Missing Permissions' })) });
    const warn = console.warn;
    console.warn = () => undefined;
    const real = Date.now;
    let now = real();
    Date.now = () => now;
    try {
      const d = createDiceBot('t', impl, 'https://discord.test/api');
      assert.equal((await d.send(CH, embed, undefined, as))!.via, 'bot');
      allowed = true;
      assert.equal((await d.send(CH, embed, undefined, as))!.via, 'bot', 'still inside the pause');
      now += 31_000;
      assert.equal((await d.send(CH, embed, undefined, as))!.via, 'webhook');
      assert.equal(posted(calls, `/webhooks/${HOOK.id}/${HOOK.token}`).length, 1);
    } finally {
      Date.now = real;
      console.warn = warn;
    }
  });

  it('forgets a webhook somebody deleted and makes a new one', async () => {
    const store = memoryWebhooks();
    store.put(CH, { id: '900000000000000099', token: 'old-' + 'b'.repeat(40) });
    const { calls, impl } = pretend({ [`POST /webhooks/900000000000000099/old-${'b'.repeat(40)}`]: () => reply(404, { code: 10015 }) });
    await createDiceBot('t', impl, 'https://discord.test/api', store).send(CH, embed, undefined, as);
    assert.equal(posted(calls, `/webhooks/${HOOK.id}/${HOOK.token}`).length, 1);
    assert.deepEqual(store.get(CH), HOOK);
    assert.equal(posted(calls, `/channels/${CH}/messages`).length, 0);
  });

  it('posts by itself under a name Discord refuses for a webhook, or one that is too long, or empty', async () => {
    for (const name of ['Discord Fan', 'xClydex', 'x'.repeat(81), '   ']) {
      const { calls, impl } = pretend();
      const info = await createDiceBot('t', impl, 'https://discord.test/api').send(CH, { ...embed, author: { name } }, undefined, { name });
      assert.equal(info!.hook, 'name', name);
      assert.equal(calls.filter((c) => c.path.startsWith('/webhooks') || c.path.endsWith('/webhooks')).length, 0, name);
      assert.equal(posted(calls, `/channels/${CH}/messages`).length, 1, name);
    }
  });

  it('posts by itself when Discord does not accept the webhook message, but never twice when it did not answer', async () => {
    const rejected = pretend({ [`POST /webhooks/${HOOK.id}/${HOOK.token}`]: () => reply(400, { message: 'Invalid Form Body' }) });
    const info = await createDiceBot('t', rejected.impl, 'https://discord.test/api').send(CH, embed, undefined, as);
    assert.equal(info!.hook, 'rejected');
    assert.match(info!.hookDetail!, /HTTP 400.*Invalid Form Body/);
    assert.equal(posted(rejected.calls, `/channels/${CH}/messages`).length, 1);

    // the answer never came: the message may have been posted, so nothing more is sent, and the token is nowhere in the error
    const silent = pretend({
      [`POST /webhooks/${HOOK.id}/${HOOK.token}`]: () => {
        throw new Error(`connect ETIMEDOUT discord.test/api/webhooks/${HOOK.id}/${HOOK.token}`);
      },
    });
    await assert.rejects(createDiceBot('t', silent.impl, 'https://discord.test/api').send(CH, embed, undefined, as), (e: unknown) => {
      assert.ok(e instanceof DiceBotError && e.code === 'discord_unavailable');
      assert.ok(!String(e.stack).includes(HOOK.token) && !e.message.includes(HOOK.token));
      return true;
    });
    assert.equal(posted(silent.calls, `/channels/${CH}/messages`).length, 0);
  });

  it('waits out a rate limit on the webhook, and sends the picture along as a file', async () => {
    let first = true;
    const { calls, impl } = pretend({
      [`POST /webhooks/${HOOK.id}/${HOOK.token}`]: () => {
        if (first) {
          first = false;
          return reply(429, { retry_after: 0.05 });
        }
        return reply(204);
      },
    });
    const file = { name: 'avatar.png', mime: 'image/png', data: new Uint8Array([1, 2, 3]) };
    await createDiceBot('t', impl, 'https://discord.test/api').send(CH, { ...embed, thumbnail: { url: 'attachment://avatar.png' } }, file, as);
    const tries = posted(calls, `/webhooks/${HOOK.id}/${HOOK.token}`);
    assert.equal(tries.length, 2);
    const form = tries[1]!.body as FormData;
    assert.ok(form instanceof FormData);
    const payload = JSON.parse(form.get('payload_json') as string);
    assert.equal(payload.username, 'Radzu z Ekipy');
    assert.equal(payload.embeds[0].thumbnail.url, 'attachment://avatar.png');
    assert.equal((form.get('files[0]') as File).name, 'avatar.png');
  });

  it('keeps the webhooks in the database, one per channel', () => {
    const dir = mkdtempSync(join(tmpdir(), 'chronomancer-hooks-'));
    const db = openDb(join(dir, 'db.sqlite'));
    try {
      const store = webhookStore(db);
      assert.equal(store.get(CH), undefined);
      store.put(CH, HOOK);
      assert.deepEqual(store.get(CH), HOOK);
      store.put(CH, { id: '900000000000000002', token: 'n'.repeat(30) });
      assert.equal(store.get(CH)!.id, '900000000000000002', 'a channel has one');
      store.drop(CH);
      assert.equal(store.get(CH), undefined);
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
