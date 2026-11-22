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

describe('OBSCURE rolls', () => {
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
    card = (await admin.post('/api/characters', { templateId: 'obscure-character' })).json.character.id as string;
    await admin.put(`/api/characters/${card}`, { values: { name: 'Mira', pe: 8, pl: 2 } });
    assert.equal((await admin.put(`/api/characters/${card}/settings`, { settings: { roll: target } })).status, 200);
  });
  after(() => app.close());

  const roll = (request: unknown) => admin.post(`/api/characters/${card}/roll`, { request, lang: 'pl' });

  it('the system is in the catalog', async () => {
    const systems = (await admin.get('/api/catalog/systems')).json.systems as Array<{ id: string; variants: Array<{ templateId: string }> }>;
    assert.deepEqual(systems.find((x) => x.id === 'obscure')?.variants.map((v) => v.templateId), ['obscure-character']);
  });

  it('an Effort Test is made by the server and posted with its dice, the Difficulty and the verdict', async () => {
    bot.sent.length = 0;
    rng.set([4, 6, 3, 5, 2]); // the test, one Energy Die, then two Fear Dice
    const r = await roll({ kind: 'obscure', label: 'Test Wysiłku', energy: 1, fear: 2, modifier: 1, difficulty: 8 });
    assert.equal(r.status, 200);
    assert.equal(r.json.result.kind, 'obscure');
    assert.equal(r.json.result.total, 4 + 6 + 3 + 2 + 1);
    assert.equal(r.json.result.passed, true);
    assert.equal(r.json.rollId, undefined, 'nothing is pushed or bought up in this system');
    assert.equal(bot.sent.length, 1);
    assert.match(bot.sent[0]!.embed.description ?? '', /16\/8 – Sukces/);
  });

  it('a panic is in the message', async () => {
    bot.sent.length = 0;
    rng.set([3, 3, 1]);
    const r = await roll({ kind: 'obscure', label: 'Test Wysiłku', fear: 1, modifier: 0 });
    assert.equal(r.json.result.panic, true);
    assert.match(bot.sent[0]!.embed.description ?? '', /PANIKA/);
  });

  it('a request that is not a test is refused', async () => {
    assert.equal((await roll({ kind: 'obscure', label: 'x', energy: 13 })).status, 400);
    assert.equal((await roll({ kind: 'obscure', label: 'x', difficulty: 0 })).status, 400);
    assert.equal((await roll({ kind: 'obscure', label: 'x', modifier: 99 })).status, 400);
  });

  it('the roll after death goes out as a number and nothing else, for every result of the die', async () => {
    for (const die of [1, 2, 3, 4, 5, 6]) {
      bot.sent.length = 0;
      rng.set([die]);
      const r = await roll({ kind: 'dice', label: 'Rzut po śmierci', expr: '1d6' });
      assert.equal(r.status, 200);
      assert.equal(r.json.result.total, die);
      assert.equal(bot.sent.length, 1);
      const text = `${bot.sent[0]!.embed.title} ${bot.sent[0]!.embed.description}`;
      assert.match(text, new RegExp(`Suma: ${die}`));
      assert.doesNotMatch(text, /duch|ghost|zły|pomocny|bad|helpful/i, 'the kind of ghost is not told');
    }
  });

  it('a dead character is saved with its ghost, the ticks of the kind that is active, and read back', async () => {
    const values = { name: 'Mira', dead: true, ghost: 'bad', ghost_bad_1: true, ghost_helpful_2: true };
    assert.equal((await admin.put(`/api/characters/${card}`, { values })).status, 200);
    const got = (await admin.get(`/api/characters/${card}`)).json.character.values;
    assert.equal(got.dead, true);
    assert.equal(got.ghost, 'bad');
    assert.equal(got.ghost_bad_1, true);
    assert.equal(got.ghost_helpful_2, true, 'the ticks of the other kind are kept, only not editable');
  });

  it('a sheet that is saved with a kind of ghost that does not exist is refused', async () => {
    const r = await admin.put(`/api/characters/${card}`, { values: { name: 'Mira', ghost: 'evil' } });
    assert.equal(r.status, 400);
  });
});
