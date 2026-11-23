import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { Rng } from '@chronomancer/engine';
import type { DiceBotApi, DiscordEmbed, GuildAccess, NamedId } from '../src/dicebot';
import { linkDiscord, startApp, type Client, type TestApp } from './helpers';

const GUILD = '111111111111111111';
const CHANNEL = '222222222222222222';

/** Returns the values it is told; the app draws from it instead of from the operating system. */
class Script implements Rng {
  private i = 0;
  constructor(public values: number[] = []) {}
  set(values: number[]): void {
    this.values = values;
    this.i = 0;
  }
  int(min: number, max: number): number {
    const v = this.values[this.i++];
    assert.notEqual(v, undefined, 'the script ran out of values');
    assert.ok(v! >= min && v! <= max, `scripted ${v} is outside ${min}..${max}`);
    return v!;
  }
}

class Bot implements DiceBotApi {
  sent: Array<{ channelId: string; embed: DiscordEmbed }> = [];
  async me(): Promise<NamedId> {
    return { id: '999999999999999999', name: 'Dice' };
  }
  async guilds(): Promise<NamedId[]> {
    return [{ id: GUILD, name: 'Ekipa' }];
  }
  async channels(): Promise<NamedId[]> {
    return [{ id: CHANNEL, name: 'kostki' }];
  }
  async guildsFor(): Promise<NamedId[]> {
    return [{ id: GUILD, name: 'Ekipa' }];
  }
  async access(): Promise<GuildAccess | null> {
    return { channels: [{ id: CHANNEL, name: 'kostki' }], author: { name: 'Gracz' } };
  }
  async send(channelId: string, embed: DiscordEmbed): Promise<void> {
    this.sent.push({ channelId, embed });
  }
}

const target = { mode: 'discord', guildId: GUILD, channelId: CHANNEL };
const test = (level: number, extra: Record<string, unknown> = {}) => ({ kind: 'kepler', label: 'Siła', level, ...extra });

describe('Kepler rolls', () => {
  let app: TestApp;
  let bot: Bot;
  let rng: Script;
  let admin: Client;
  let card: string;

  before(async () => {
    bot = new Bot();
    rng = new Script();
    app = await startApp({ dicebot: bot, rng, deliveryWaitMs: 150 });
    admin = await app.admin();
    linkDiscord(app, 'admin@example.com');
    card = (await admin.post('/api/characters', { templateId: 'kepler-character' })).json.character.id as string;
    await admin.put(`/api/characters/${card}`, { values: { name: 'Rafael' } });
    assert.equal((await admin.put(`/api/characters/${card}/settings`, { settings: { roll: target } })).status, 200);
  });
  after(() => app.close());

  const roll = (request: unknown) => admin.post(`/api/characters/${card}/roll`, { request, lang: 'pl' });
  const act = (rollId: string, body: Record<string, unknown>) => admin.post(`/api/characters/${card}/roll/${rollId}/kepler`, { lang: 'pl', ...body });

  it('the system is in the catalog and its sheet rolls Kepler dice', async () => {
    const systems = (await admin.get('/api/catalog/systems')).json.systems as Array<{ id: string }>;
    assert.ok(systems.some((x) => x.id === 'kepler'));
    const template = (await admin.get('/api/templates/kepler-character')).json.template;
    assert.equal(template.roll, 'kepler');
  });

  it('a roll is made by the server and posted plainly', async () => {
    bot.sent.length = 0;
    rng.set([1, 3, 4, 5, 10, 2]);
    const r = await roll(test(4));
    assert.equal(r.status, 200);
    assert.equal(r.json.result.kind, 'kepler');
    assert.deepEqual(r.json.result.dice, [1, 3, 4, 5, 10, 2]);
    assert.equal(r.json.result.total, 5);
    assert.equal(typeof r.json.rollId, 'string');
    assert.equal(bot.sent.length, 1);
    assert.match(bot.sent[0]!.embed.description ?? '', /5 sukcesów/);
  });

  it('a request with too many dice or too high a level is refused', async () => {
    assert.equal((await roll(test(7))).status, 400);
    assert.equal((await roll(test(3, { dice: 11 }))).status, 400);
    assert.equal((await roll(test(3, { dice: 0 }))).status, 400);
  });

  it('a die is rerolled once, from the roll the server kept', async () => {
    rng.set([1, 3, 4, 5, 10, 2]);
    const { rollId } = (await roll(test(4))).json;
    bot.sent.length = 0;
    rng.set([1]);
    const r = await act(rollId, { action: 'reroll', index: 3 });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.result.dice, [1, 3, 4, 1, 10, 2]);
    assert.deepEqual(r.json.result.rerolled, { index: 3, was: 5 });
    assert.equal(r.json.result.total, 7);
    assert.equal(r.json.result.label, 'Siła');
    assert.match(bot.sent[0]!.embed.description ?? '', /Przerzut: 5 → 1/);
    assert.equal((await act(rollId, { action: 'reroll', index: 0 })).json.error, 'not_available', 'one reroll in a test');
  });

  it('a zero is never rerolled, and a die that is not there is refused', async () => {
    rng.set([10, 10, 10, 10, 10, 10]);
    const { rollId } = (await roll(test(3))).json;
    assert.equal(typeof rollId, 'string', 'a success can still be bought');
    assert.equal((await act(rollId, { action: 'reroll', index: 2 })).json.error, 'not_available');
    assert.equal((await act(rollId, { action: 'reroll', index: 9 })).json.error, 'not_available');
    assert.equal((await act(rollId, { action: 'reroll' })).json.error, 'not_available');
    assert.equal((await act(rollId, { action: 'dance' })).json.error, 'invalid_roll');
  });

  it('Willpower buys a success, two at most; the roll is gone when nothing is left to do', async () => {
    rng.set([5, 5, 5, 5, 5, 5]);
    const { rollId } = (await roll(test(4))).json;
    bot.sent.length = 0;
    const one = await act(rollId, { action: 'buy' });
    assert.equal(one.json.result.bought, 1);
    assert.equal(one.json.result.total, 1);
    assert.equal(one.json.rollId, rollId, 'a die can still be rerolled');
    assert.match(bot.sent[0]!.embed.description ?? '', /Siła Woli: \+1/);
    rng.set([2]);
    const rerolled = await act(rollId, { action: 'reroll', index: 0 });
    assert.equal(rerolled.json.result.total, 2);
    assert.equal(rerolled.json.result.bought, 1, 'a reroll keeps what was bought');
    const two = await act(rollId, { action: 'buy' });
    assert.equal(two.json.result.bought, 2);
    assert.equal(two.json.rollId, undefined, 'nothing is left to do');
    assert.equal((await act(rollId, { action: 'buy' })).status, 404);
  });

  it('only the owner can follow a roll up, and an unknown roll has expired', async () => {
    assert.equal((await act('nonsense', { action: 'buy' })).status, 404);
    const stranger = await app.user('stranger@example.com');
    rng.set([5, 5, 5, 5, 5, 5]);
    const { rollId } = (await roll(test(4))).json;
    assert.equal((await stranger.post(`/api/characters/${card}/roll/${rollId}/kepler`, { action: 'buy' })).status, 404);
  });

  it('strong and weak dice are read by the server too', async () => {
    rng.set([1, 2, 3, 5, 5, 5]);
    assert.equal((await roll(test(4, { dieKind: 'strong' }))).json.result.total, 2 + 2 + 1);
    rng.set([1, 2, 3, 5, 5, 5]);
    assert.equal((await roll(test(4, { dieKind: 'weak' }))).json.result.total, 3);
    rng.set([1, 2, 3]);
    assert.equal((await roll(test(4, { dice: 3 }))).json.result.total, 2 + 1 + 1, 'a quick attack rolls one die less');
  });
});
