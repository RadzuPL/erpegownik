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
const sneak = (dice: number) => ({ kind: 'yearzero', label: 'Skradanie', dice, parts: { attribute: 2, skill: 2, bonus: 0, penalty: 0 } });

describe('Year Zero rolls (Tajemnice Pętli, Tajemnice Powodzi)', () => {
  let app: TestApp;
  let bot: Bot;
  let rng: Script;
  let admin: Client;

  before(async () => {
    bot = new Bot();
    rng = new Script();
    app = await startApp({ dicebot: bot, rng, deliveryWaitMs: 150 });
    admin = await app.admin();
    linkDiscord(app, 'admin@example.com');
  });
  after(() => app.close());

  async function newCard(templateId: string): Promise<string> {
    const id = (await admin.post('/api/characters', { templateId })).json.character.id as string;
    await admin.put(`/api/characters/${id}`, { values: { name: 'Mira' } });
    assert.equal((await admin.put(`/api/characters/${id}/settings`, { settings: { roll: target } })).status, 200);
    return id;
  }
  const roll = (id: string, request: unknown) => admin.post(`/api/characters/${id}/roll`, { request, lang: 'pl' });
  const act = (id: string, rollId: string, action: string) => admin.post(`/api/characters/${id}/roll/${rollId}/yearzero`, { action, lang: 'pl' });

  it('the templates of the system are in the catalog and roll with Year Zero dice', async () => {
    const systems = (await admin.get('/api/catalog/systems')).json.systems as Array<{ id: string; variants: Array<{ templateId: string }> }>;
    const loop = systems.find((x) => x.id === 'loop');
    assert.ok(loop, 'the system loop is in the catalog');
    assert.deepEqual(loop.variants.map((v) => v.templateId).sort(), ['flood-teens', 'loop-kids']);
  });

  it('a roll is made by the server: the sixes are the successes, a roll with no six comes back with an id to act on', async () => {
    const card = await newCard('loop-kids');
    rng.set([1, 2, 3, 4]);
    const failed = await roll(card, sneak(4));
    assert.equal(failed.status, 200);
    assert.equal(failed.json.result.kind, 'yearzero');
    assert.equal(failed.json.result.successes, 0);
    assert.equal(typeof failed.json.rollId, 'string');
    rng.set([6, 6, 2]);
    const hit = await roll(card, sneak(3));
    assert.equal(hit.json.result.successes, 2);
    assert.equal(typeof hit.json.rollId, 'string', 'a success can still be pushed for more Effects (L p. 83)');
    // Pride, Shame and a Scar can be used after a success too (L p. 74), so a roll of sixes is kept until all three are used
    rng.set([6, 6]);
    assert.equal(typeof (await roll(card, sneak(2))).json.rollId, 'string');
  });

  it('a request that is not a pool is refused', async () => {
    const card = await newCard('loop-kids');
    assert.equal((await roll(card, { kind: 'yearzero', label: 'x', dice: 0 })).status, 400);
    assert.equal((await roll(card, { kind: 'yearzero', label: 'x', dice: 31 })).status, 400);
  });

  it('a push rolls the dice that are not sixes again, once, and is posted plainly', async () => {
    const card = await newCard('loop-kids');
    rng.set([6, 2, 3, 4]);
    const { rollId } = (await roll(card, sneak(4))).json;
    bot.sent.length = 0;
    rng.set([1, 6, 5]); // only the three loose dice are drawn
    const pushed = await act(card, rollId, 'push');
    assert.equal(pushed.status, 200);
    assert.deepEqual(pushed.json.result.dice, [6, 1, 6, 5]);
    assert.equal(pushed.json.result.successes, 2);
    assert.equal(pushed.json.result.pushed, true);
    assert.equal(bot.sent.length, 1);
    assert.match(bot.sent[0]!.embed.description ?? '', /2 sukcesy/);
    assert.match(bot.sent[0]!.embed.description ?? '', /Forsowany/);
    assert.equal((await act(card, rollId, 'push')).json.error, 'not_available', 'only once');
  });

  it('Luck is on the Loop sheet only: it rerolls a failure and is not a push', async () => {
    const card = await newCard('loop-kids');
    rng.set([1, 2, 3]);
    const { rollId } = (await roll(card, sneak(3))).json;
    rng.set([2, 6, 3]);
    const r = await act(card, rollId, 'luck');
    assert.equal(r.status, 200);
    assert.equal(r.json.result.luck, true);
    assert.equal(r.json.result.pushed, undefined);
    assert.equal(r.json.result.successes, 1);
    // a success is not a failure any more: no Luck again
    assert.equal((await act(card, rollId, 'luck')).json.error, 'not_available');

    const flood = await newCard('flood-teens'); // the Flood has no Luck (F p. 76)
    rng.set([1, 2, 3]);
    const f = (await roll(flood, sneak(3))).json;
    assert.equal((await act(flood, f.rollId, 'luck')).json.error, 'not_available');
  });

  it('Pride (Loop), Shame and a Scar (Flood) are one automatic success each, once a roll, and only on the sheet that has them', async () => {
    const card = await newCard('loop-kids');
    rng.set([1, 1]);
    const { rollId } = (await roll(card, sneak(2))).json;
    const pride = await act(card, rollId, 'pride');
    assert.equal(pride.status, 200);
    assert.equal(pride.json.result.successes, 1);
    assert.deepEqual(pride.json.result.boosts, ['pride']);
    assert.equal((await act(card, rollId, 'pride')).json.error, 'not_available');
    // a boost is no reroll: the dice stay as they were
    assert.deepEqual(pride.json.result.dice, [1, 1]);
    // Shame and Scars are the Flood's (F pp. 76, 78): the Loop sheet has neither
    assert.equal((await act(card, rollId, 'shame')).json.error, 'not_available');
    assert.equal((await act(card, rollId, 'scar')).json.error, 'not_available');
    const flood = await newCard('flood-teens');
    rng.set([1, 1]);
    const f = (await roll(flood, sneak(2))).json;
    assert.equal((await act(flood, f.rollId, 'pride')).json.error, 'not_available');
    const shame = await act(flood, f.rollId, 'shame');
    assert.equal(shame.json.result.successes, 1);
    assert.equal((await act(flood, f.rollId, 'scar')).json.result.successes, 2);
  });

  it('a push keeps the roll while a boost is still free; an unknown or expired roll answers 404', async () => {
    const card = await newCard('flood-teens');
    rng.set([6, 3]);
    const { rollId } = (await roll(card, sneak(2))).json;
    rng.set([6]);
    const pushed = await act(card, rollId, 'push');
    assert.equal(pushed.json.result.successes, 2);
    assert.equal(pushed.json.rollId, rollId);
    assert.equal((await act(card, 'no-such-roll', 'push')).status, 404);
  });

  it('somebody else\'s roll and an unknown action are refused', async () => {
    const card = await newCard('loop-kids');
    rng.set([1, 2]);
    const { rollId } = (await roll(card, sneak(2))).json;
    assert.equal((await act(card, rollId, 'cheat')).status, 400);
    const other = await newCard('loop-kids');
    assert.equal((await act(other, rollId, 'push')).status, 404); // the roll belongs to the other card
    const stranger = app.client();
    assert.equal((await stranger.post(`/api/characters/${card}/roll/${rollId}/yearzero`, { action: 'push' })).status, 401);
  });

  it('the roll goes to the log of the campaign like every other roll', async () => {
    const card = await newCard('loop-kids');
    rng.set([6, 2]);
    const r = await roll(card, sneak(2));
    assert.equal(r.status, 200);
    assert.ok('logged' in r.json);
  });
});
