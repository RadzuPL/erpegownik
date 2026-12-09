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
const test = (extra: Record<string, unknown> = {}) => ({ kind: 'ironangels', label: 'Celność', d6: 3, power: [10], strain: 'physical', ...extra });

describe('Iron Angels rolls', () => {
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
    card = (await admin.post('/api/characters', { templateId: 'ironangels-character' })).json.character.id as string;
    await admin.put(`/api/characters/${card}`, { values: { name: 'Kaja' } });
    assert.equal((await admin.put(`/api/characters/${card}/settings`, { settings: { roll: target } })).status, 200);
  });
  after(() => app.close());

  const roll = (request: unknown) => admin.post(`/api/characters/${card}/roll`, { request, lang: 'pl' });
  const push = (rollId: string, body: Record<string, unknown> = { action: 'push' }) => admin.post(`/api/characters/${card}/roll/${rollId}/ironangels`, { lang: 'pl', ...body });

  it('the system is in the catalog and its sheet rolls Iron Angels dice', async () => {
    const systems = (await admin.get('/api/catalog/systems')).json.systems as Array<{ id: string }>;
    assert.ok(systems.some((x) => x.id === 'ironangels'));
    const template = (await admin.get('/api/templates/ironangels-character')).json.template;
    assert.equal(template.roll, 'ironangels');
    assert.ok(template.creation && template.creation.kind === 'ironangels');
  });

  it('a roll is made by the server, posted, and kept for a push', async () => {
    bot.sent.length = 0;
    rng.set([6, 2, 3, 8]);
    const r = await roll(test());
    assert.equal(r.status, 200);
    assert.equal(r.json.result.kind, 'ironangels');
    assert.equal(r.json.result.successes, 3);
    assert.equal(typeof r.json.rollId, 'string');
    assert.equal(bot.sent.length, 1);
    assert.match(bot.sent[0]!.embed.description ?? '', /3 sukcesy/);
  });

  it('a push rolls the whole pool once more, and then it is gone', async () => {
    rng.set([1, 1, 1, 2]);
    const r = await roll(test());
    rng.set([6, 6, 1, 10]);
    const p = await push(r.json.rollId);
    assert.equal(p.status, 200);
    assert.equal(p.json.result.successes, 5);
    assert.equal(p.json.result.pushes, 1);
    assert.equal(p.json.rollId, undefined, 'one push only');
    assert.equal((await push(r.json.rollId)).status, 404);
  });

  it('a talent allows a second push; a Defence Roll is not kept at all', async () => {
    rng.set([1, 1, 1, 2]);
    const r = await roll(test({ maxPushes: 2 }));
    rng.set([1, 1, 1, 2]);
    const p = await push(r.json.rollId);
    assert.equal(typeof p.json.rollId, 'string');
    rng.set([1, 1, 1, 2]);
    assert.equal((await push(p.json.rollId)).json.result.pushes, 2);
    rng.set([6, 6, 6, 6, 6, 6, 6, 10]);
    const d = await roll({ kind: 'ironangels', label: 'Rzut Obrony', d6: 7, power: [10], strain: 'none' });
    assert.equal(d.json.rollId, undefined);
  });

  it('refuses a bad action, an empty pool and a Power Die that is not one', async () => {
    rng.set([1, 1, 1, 2]);
    const r = await roll(test());
    assert.equal((await push(r.json.rollId, { action: 'reroll' })).status, 400);
    assert.equal((await roll({ kind: 'ironangels', label: 'x', d6: 0 })).status, 400);
    assert.equal((await roll(test({ power: [6] }))).status, 400);
  });
});
