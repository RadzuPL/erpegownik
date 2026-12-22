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
const test = (extra: Record<string, unknown> = {}) => ({ kind: 'fallout', label: 'Broń palna (Zwinność)', target: 9, focus: 3, dice: 2, difficulty: 1, ...extra });

describe('Fallout 2D20 rolls', () => {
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
    card = (await admin.post('/api/characters', { templateId: 'fallout-human' })).json.character.id as string;
    await admin.put(`/api/characters/${card}`, { values: { name: 'Raul' } });
    assert.equal((await admin.put(`/api/characters/${card}/settings`, { settings: { roll: target } })).status, 200);
  });
  after(() => app.close());

  const roll = (request: unknown) => admin.post(`/api/characters/${card}/roll`, { request, lang: 'pl' });
  const act = (rollId: string, body: Record<string, unknown>) => admin.post(`/api/characters/${card}/roll/${rollId}/fallout`, { lang: 'pl', ...body });

  it('both sheets are in the catalog and roll Fallout dice', async () => {
    const systems = (await admin.get('/api/catalog/systems')).json.systems as Array<{ id: string }>;
    assert.ok(systems.some((x) => x.id === 'fallout'));
    for (const id of ['fallout-human', 'fallout-robot']) assert.equal((await admin.get(`/api/templates/${id}`)).json.template.roll, 'fallout');
  });

  it('a test is made by the server and posted plainly', async () => {
    bot.sent.length = 0;
    rng.set([3, 20]);
    const r = await roll(test());
    assert.equal(r.status, 200);
    assert.deepEqual([r.json.result.successes, r.json.result.ap, r.json.result.complications], [2, 1, 1]);
    assert.equal(typeof r.json.rollId, 'string');
    assert.match(bot.sent[0]!.embed.description ?? '', /Punkty Akcji: \+1/);
  });

  it('a request outside the limits is refused', async () => {
    assert.equal((await roll(test({ dice: 6 }))).status, 400);
    assert.equal((await roll(test({ target: 21 }))).status, 400);
    assert.equal((await roll({ kind: 'falloutdamage', label: 'x', dice: 41 })).status, 400);
  });

  it('every d20 is rerolled once, from the roll the server kept', async () => {
    rng.set([15, 18]);
    const { rollId } = (await roll(test())).json;
    bot.sent.length = 0;
    rng.set([2]);
    const r = await act(rollId, { action: 'reroll', indices: [1] });
    assert.equal(r.status, 200);
    assert.deepEqual([r.json.result.dice, r.json.result.passed, r.json.result.label], [[15, 2], true, 'Broń palna (Zwinność)']);
    assert.match(bot.sent[0]!.embed.description ?? '', /Przerzut: 18 → 2/);
    assert.equal((await act(rollId, { action: 'reroll', indices: [1] })).json.error, 'not_available');
    assert.equal((await act(rollId, { action: 'reroll', indices: [0, 1] })).json.error, 'not_available');
    rng.set([9]);
    const last = await act(rollId, { action: 'reroll', indices: [0] });
    assert.equal(last.json.rollId, undefined, 'nothing is left to reroll');
    assert.equal((await act(rollId, { action: 'reroll', indices: [0] })).status, 404);
  });

  it('damage: up to three Combat Dice at a time; the location and the words of the weapon stay', async () => {
    rng.set([3, 4, 3, 1, 19]);
    const first = await roll({ kind: 'falloutdamage', label: 'Pistolet 10 mm', dice: 4, location: 'human', damageType: 'physical', effects: 'Seria' });
    assert.deepEqual([first.json.result.damage, first.json.result.location.roll], [1, 19]);
    assert.equal((await act(first.json.rollId, { action: 'reroll', indices: [0, 1, 2, 3] })).json.error, 'not_available');
    rng.set([2, 5, 6]);
    const r = await act(first.json.rollId, { action: 'reroll', indices: [0, 1, 2] });
    assert.deepEqual([r.json.result.damage, r.json.result.effects, r.json.result.location.roll, r.json.result.effectText, r.json.result.damageType], [5, 2, 19, 'Seria', 'physical']);
  });

  it('refuses nonsense, and a roll of somebody else', async () => {
    rng.set([5, 5]);
    const { rollId } = (await roll(test())).json;
    assert.equal((await act(rollId, { action: 'dance', indices: [0] })).json.error, 'invalid_roll');
    assert.equal((await act(rollId, { action: 'reroll' })).json.error, 'invalid_roll');
    assert.equal((await act(rollId, { action: 'reroll', indices: ['0'] })).json.error, 'invalid_roll');
    assert.equal((await act(rollId, { action: 'reroll', indices: [7] })).json.error, 'not_available');
    assert.equal((await act('nonsense', { action: 'reroll', indices: [0] })).status, 404);
    const stranger = await app.user('stranger@example.com');
    assert.equal((await stranger.post(`/api/characters/${card}/roll/${rollId}/fallout`, { action: 'reroll', indices: [0] })).status, 404);
  });
});
