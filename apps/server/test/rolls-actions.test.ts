import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { Rng } from '@chronomancer/engine';
import { DiceBotError, type DiceBotApi, type DiscordEmbed, type GuildAccess, type NamedId } from '../src/dicebot';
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
/** A percentile roll draws the tens first, then the units. */
const pct = (n: number): number[] => [Math.floor(n / 10) % 10, n % 10];

class Bot implements DiceBotApi {
  sent: Array<{ channelId: string; embed: DiscordEmbed }> = [];
  hang = false;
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
    if (this.hang) return new Promise<void>(() => {});
    this.sent.push({ channelId, embed });
  }
}

const target = { mode: 'discord', guildId: GUILD, channelId: CHANNEL };
const hide = { kind: 'percentile', label: 'Ukrywanie', target: 25 };

describe('pushing a failed roll and spending Luck (Keeper\'s Book pp. 95-96, 110)', () => {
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
  });
  after(() => app.close());

  async function newCard(settings: Record<string, unknown> = { roll: target }, who: Client = admin): Promise<string> {
    const id = (await who.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id as string;
    await who.put(`/api/characters/${id}`, { values: { name: 'Henryk' } });
    assert.equal((await who.put(`/api/characters/${id}/settings`, { settings })).status, 200);
    return id;
  }
  const roll = (id: string, request: unknown = hide, who: Client = admin) => who.post(`/api/characters/${id}/roll`, { request, lang: 'pl' });
  /** Rolling is limited per user (30 a minute): a test that rolls a lot gets a user of its own. */
  let extra = 0;
  async function freshAdmin(): Promise<Client> {
    const email = `roller${++extra}@example.com`;
    assert.equal((await admin.post('/api/admin/users', { email, password: 'a-long-enough-password', role: 'admin' })).status, 201);
    linkDiscord(app, email, `7100000000${String(extra).padStart(8, '0')}`);
    const c = app.client();
    assert.equal((await c.post('/api/auth/login', { email, password: 'a-long-enough-password' })).status, 200);
    return c;
  }

  before(async () => {
    card = await newCard();
  });

  it('a failed roll comes back with an id to act on, and so does a regular or hard success; an extreme success does not', async () => {
    rng.set(pct(28));
    const failed = await roll(card);
    assert.equal(failed.json.result.roll, 28);
    assert.equal(failed.json.result.level, 'fail');
    assert.equal(typeof failed.json.rollId, 'string');
    rng.set(pct(20));
    assert.equal(typeof (await roll(card)).json.rollId, 'string'); // a regular success can still be raised with Luck (p. 110)
  });

  it('Luck raises a success: 20 against 25 can become a hard success for 8, the server works out the price; an extreme success stays', async () => {
    const me = await freshAdmin(); // its own limit of rolls
    const mine = await newCard({ roll: target }, me);
    rng.set(pct(4));
    assert.equal((await roll(mine, hide, me)).json.rollId, undefined); // an extreme success and a critical stay as rolled (p. 111)
    rng.set(pct(1));
    assert.equal((await roll(mine, hide, me)).json.rollId, undefined);
    rng.set(pct(20));
    const first = await roll(mine, hide, me);
    assert.equal(first.json.result.level, 'regular');
    bot.sent.length = 0;
    assert.equal((await me.post(`/api/characters/${mine}/roll/${first.json.rollId}/luck`, { level: 'regular' })).json.error, 'level_unreachable'); // it is a regular success already
    const r = await me.post(`/api/characters/${mine}/roll/${first.json.rollId}/luck`, { level: 'hard', lang: 'pl' });
    assert.equal(r.status, 200);
    assert.equal(r.json.cost, 8);
    assert.deepEqual({ roll: r.json.result.roll, level: r.json.result.level, luck: r.json.result.luck }, { roll: 12, level: 'hard', luck: { spent: 8, from: 20 } });
    assert.equal(bot.sent[0]!.embed.description, '**12/25 – Trudny sukces (1/2)**\nSzczęście −8 (wyrzucono 20)');
    assert.equal(r.json.rollId, undefined, 'no more Luck after Luck (p. 110)');
  });

  it('the message says it plainly: "28/25 – Porażka", nothing technical', async () => {
    bot.sent.length = 0;
    rng.set(pct(28));
    await roll(card);
    assert.equal(bot.sent[0]!.embed.title, 'Henryk · Ukrywanie');
    assert.equal(bot.sent[0]!.embed.description, '**28/25 – Porażka**');
    rng.set(pct(12));
    await roll(card);
    assert.equal(bot.sent[1]!.embed.description, '**12/25 – Trudny sukces (1/2)**');
  });

  it('a push is the same test rolled again, is posted as pushed, and only once', async () => {
    rng.set(pct(28));
    const { rollId } = (await roll(card)).json;
    bot.sent.length = 0;
    rng.set(pct(4));
    const pushed = await admin.post(`/api/characters/${card}/roll/${rollId}/push`, { lang: 'pl' });
    assert.equal(pushed.status, 200);
    assert.equal(pushed.json.result.roll, 4);
    assert.equal(pushed.json.result.pushed, true);
    assert.equal(pushed.json.result.target, 25);
    assert.equal(pushed.json.posted, true);
    assert.equal(bot.sent[0]!.embed.description, '**4/25 – Ekstremalny sukces (1/5)**\nForsowany rzut');
    assert.equal(pushed.json.rollId, undefined, 'a pushed roll is the last try');
    assert.equal((await admin.post(`/api/characters/${card}/roll/${rollId}/push`, {})).json.error, 'roll_expired');
  });

  it('Luck lowers the roll to the level you pick, the server works out the price, the message says what was paid', async () => {
    rng.set(pct(28));
    const { rollId } = (await roll(card)).json;
    bot.sent.length = 0;
    const r = await admin.post(`/api/characters/${card}/roll/${rollId}/luck`, { level: 'regular', lang: 'pl' });
    assert.equal(r.status, 200);
    assert.equal(r.json.cost, 3);
    assert.equal(r.json.result.roll, 25);
    assert.equal(r.json.result.level, 'regular');
    assert.deepEqual(r.json.result.luck, { spent: 3, from: 28 });
    assert.equal(bot.sent[0]!.embed.description, '**25/25 – Normalny sukces**\nSzczęście −3 (wyrzucono 28)');
    // either one or the other (p. 110): neither a push nor more Luck after that
    assert.equal((await admin.post(`/api/characters/${card}/roll/${rollId}/push`, {})).json.error, 'roll_expired');
    assert.equal((await admin.post(`/api/characters/${card}/roll/${rollId}/luck`, { level: 'hard' })).json.error, 'roll_expired');
  });

  it('after a push there is no Luck for the new roll (p. 110), and after Luck no push', async () => {
    rng.set(pct(28));
    const first = (await roll(card)).json.rollId;
    rng.set(pct(70));
    const pushed = await admin.post(`/api/characters/${card}/roll/${first}/push`, {});
    assert.equal(pushed.json.result.level, 'fail');
    assert.equal(pushed.json.rollId, undefined);
  });

  it('an unreachable or unknown level is refused without using the roll up', async () => {
    rng.set(pct(28));
    const { rollId } = (await roll(card)).json;
    assert.equal((await admin.post(`/api/characters/${card}/roll/${rollId}/luck`, { level: 'critical' })).json.error, 'invalid_roll');
    assert.equal((await admin.post(`/api/characters/${card}/roll/${rollId}/luck`, {})).json.error, 'invalid_roll');
    // a roll of 12 against 25 is no failure: nothing to be bought, so no id was handed out at all
    assert.equal((await admin.post(`/api/characters/${card}/roll/nope/luck`, { level: 'hard' })).json.error, 'roll_expired');
    assert.equal((await admin.post(`/api/characters/${card}/roll/${rollId}/luck`, { level: 'extreme', lang: 'en' })).json.cost, 23); // the roll is still there
  });

  it('a fumble can be pushed, but Luck does not take it back (p. 111)', async () => {
    rng.set(pct(100));
    const { result, rollId } = (await roll(card)).json;
    assert.equal(result.level, 'fumble');
    assert.equal(typeof rollId, 'string');
    const luck = await admin.post(`/api/characters/${card}/roll/${rollId}/luck`, { level: 'regular' });
    assert.equal(luck.json.error, 'level_unreachable');
    rng.set(pct(10));
    assert.equal((await admin.post(`/api/characters/${card}/roll/${rollId}/push`, {})).status, 200); // the roll was not used up
  });

  it('what can be done after a failure depends on the test: combat only Luck, Luck and Sanity tests nothing (pp. 96, 110, 111)', async () => {
    const me = await freshAdmin();
    const mine = await newCard({ roll: target }, me);
    const test = (kind: string, extra: object = {}) => ({ ...hide, test: kind, ...extra });
    rng.set(pct(60));
    const combat = (await roll(mine, test('combat'), me)).json;
    assert.equal(combat.result.test, 'combat');
    assert.equal(typeof combat.rollId, 'string');
    assert.equal((await me.post(`/api/characters/${mine}/roll/${combat.rollId}/push`, {})).json.error, 'not_pushable');
    assert.equal((await me.post(`/api/characters/${mine}/roll/${combat.rollId}/luck`, { level: 'regular' })).status, 200);
    for (const kind of ['luck', 'sanity']) {
      rng.set(pct(60));
      const r = (await roll(mine, test(kind), me)).json;
      assert.equal(r.result.level, 'fail');
      assert.equal(r.rollId, undefined, `nothing to act on after a ${kind} test`);
    }
    // a weapon that malfunctions at 98 stays malfunctioned
    rng.set(pct(98));
    const jam = (await roll(mine, { ...test('combat', { target: 60, malfunction: 98 }) }, me)).json;
    assert.equal(jam.rollId, undefined);
    assert.equal((await roll(mine, { ...hide, test: 'tarot' }, me)).json.error, 'invalid_roll');
  });

  it('free dice are rolled by the server, posted plainly, and checked', async () => {
    const me = await freshAdmin();
    const mine = await newCard({ roll: target }, me);
    bot.sent.length = 0;
    rng.set([2, 5]);
    const r = await roll(mine, { kind: 'dice', label: 'Obrażenia: Pięść', expr: '1K3 + 1K6 - 1' }, me);
    assert.equal(r.status, 200);
    assert.equal(r.json.result.total, 6);
    assert.equal(r.json.rollId, undefined);
    assert.equal(bot.sent[0]!.embed.title, 'Henryk · Obrażenia: Pięść');
    assert.equal(bot.sent[0]!.embed.description, '**Suma: 6**\n1K3 [2] + 1K6 [5] − 1');
    for (const expr of ['abc', '1d6*', '1d1', '101d6', '(1d6']) {
      assert.equal((await roll(mine, { kind: 'dice', label: 'x', expr }, me)).status, 400, expr);
    }
    assert.equal((await roll(mine, { kind: 'dice', label: 'x', expr: '1d6 +' }, me)).json.error, 'bad_expression');
    // brackets and multiplication are rolled by the server too
    rng.set([3, 2]);
    const bracket = await roll(mine, { kind: 'dice', label: 'x', expr: '(2d6+6)*5' }, me);
    assert.equal(bracket.status, 200);
    assert.equal(bracket.json.result.total, (3 + 2 + 6) * 5);
    assert.equal(bracket.json.result.layout.length, 7);
    assert.equal((await roll(mine, { kind: 'dice', label: 'x', expr: '9999*9999*9999' }, me)).json.error, 'too_big');
    assert.equal((await roll(mine, { kind: 'dice', label: 'x', expr: '200d6' }, me)).json.error, 'too_many_dice');
  });

  it('only the owner of the card can use the id, and only on that card', async () => {
    rng.set(pct(28));
    const { rollId } = (await roll(card)).json;
    const other = await app.user('other-roller@example.com');
    const otherCard = (await other.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id;
    assert.equal((await other.post(`/api/characters/${card}/roll/${rollId}/push`, {})).status, 404);
    assert.equal((await other.post(`/api/characters/${otherCard}/roll/${rollId}/push`, {})).json.error, 'roll_expired');
    const second = await newCard();
    assert.equal((await admin.post(`/api/characters/${second}/roll/${rollId}/push`, {})).json.error, 'roll_expired');
    rng.set(pct(60));
    assert.equal((await admin.post(`/api/characters/${card}/roll/${rollId}/push`, {})).status, 200); // still works for its owner
  });

  it('Luck is an optional rule of the card: switched off, it is refused; the roll can still be pushed', async () => {
    const off = await newCard({ roll: target, rules: { spendLuck: false } });
    rng.set(pct(28));
    const { rollId } = (await roll(off)).json;
    assert.equal((await admin.post(`/api/characters/${off}/roll/${rollId}/luck`, { level: 'regular' })).json.error, 'rule_off');
    rng.set(pct(5));
    assert.equal((await admin.post(`/api/characters/${off}/roll/${rollId}/push`, {})).status, 200);
    assert.deepEqual((await admin.get(`/api/characters/${off}`)).json.character.settings.rules, { spendLuck: false, maxDice: 1, explodeTens: false });
    assert.deepEqual((await admin.get(`/api/characters/${card}`)).json.character.settings.rules, { spendLuck: true, maxDice: 1, explodeTens: false });
  });

  it('one bonus or penalty die by default, two when the card says so (Keeper\'s Book p. 102)', async () => {
    const me = await freshAdmin();
    const one = await newCard({ roll: target }, me);
    rng.set([2, 4, 1]);
    assert.equal((await roll(one, { ...hide, dice: 1 }, me)).status, 200);
    assert.equal((await roll(one, { ...hide, dice: 2 }, me)).json.error, 'dice_limit');
    assert.equal((await roll(one, { ...hide, dice: -2 }, me)).json.error, 'dice_limit');
    const two = await newCard({ roll: target, rules: { spendLuck: true, maxDice: 2 } }, me);
    rng.set([2, 4, 6, 1]);
    const r = await roll(two, { ...hide, dice: 2 }, me);
    assert.equal(r.status, 200);
    assert.equal(r.json.result.dice, 2);
    assert.equal((await me.put(`/api/characters/${two}/settings`, { settings: { roll: target, rules: { maxDice: 3 } } })).json.error, 'invalid_settings');
  });

  it('works without Discord: the browser rolls on its own, but the server can be asked too', async () => {
    const local = await newCard({ roll: { mode: 'local' } });
    rng.set(pct(28));
    const r = await roll(local);
    assert.equal(r.json.posted, false);
    rng.set(pct(3));
    const pushed = await admin.post(`/api/characters/${local}/roll/${r.json.rollId}/push`, {});
    assert.equal(pushed.json.posted, false);
    assert.equal(pushed.json.result.level, 'extreme');
  });

  it('a development test is rolled by the server and posted like any other roll', async () => {
    const me = await freshAdmin();
    const mine = await newCard({ roll: target }, me);
    bot.sent.length = 0;
    rng.set([68, 3]); // 1D100 = 68, 1D10 = 3
    const r = await roll(mine, { kind: 'development', label: 'Korzystanie z Bibliotek', value: 55 }, me);
    assert.equal(r.status, 200);
    assert.deepEqual({ roll: r.json.result.roll, gain: r.json.result.gain, after: r.json.result.after }, { roll: 68, gain: 3, after: 58 });
    assert.equal(r.json.rollId, undefined);
    assert.equal(bot.sent[0]!.embed.title, 'Henryk · Korzystanie z Bibliotek');
    assert.equal(bot.sent[0]!.embed.description, '**68/55 – Rozwój +3 → 58%**');
    rng.set([8]);
    await roll(mine, { kind: 'development', label: 'Ukrywanie', value: 20 }, me);
    assert.equal(bot.sent[1]!.embed.description, '**8/20 – Bez rozwoju**');
    assert.equal((await roll(mine, { kind: 'development', label: 'x', value: -3 }, me)).json.error, 'invalid_roll');
  });

  it('a roll waits a few seconds for Discord, then says "queued" and the message still goes out', async () => {
    const me = await freshAdmin();
    const slow = await newCard({ roll: target }, me);
    let release: () => void = () => {};
    const sentLate: string[] = [];
    bot.hang = false;
    const original = bot.send.bind(bot);
    bot.send = (channelId, embed) =>
      new Promise<void>((resolve) => {
        release = () => {
          sentLate.push(embed.title);
          resolve();
        };
      });
    try {
      rng.set(pct(40));
      const r = await roll(slow, hide, me);
      assert.equal(r.status, 200);
      assert.equal(r.json.posted, false);
      assert.equal(r.json.queued, true);
      assert.ok(r.json.result.roll === 40);
      release();
      assert.deepEqual(sentLate, ['Henryk · Ukrywanie']);
    } finally {
      bot.send = original;
    }
  });

  it('a message that is refused is reported with the reason, and the roll stays', async () => {
    const me = await freshAdmin();
    const mine = await newCard({ roll: target }, me);
    const original = bot.send.bind(bot);
    bot.send = async () => {
      throw new DiceBotError('discord_rate_limited', 3, 3000);
    };
    try {
      rng.set(pct(28));
      const r = await roll(mine, hide, me);
      assert.equal(r.json.error, 'discord_rate_limited');
      assert.equal(r.json.posted, false);
      assert.equal(r.json.result.roll, 28);
      assert.equal(typeof r.json.rollId, 'string'); // still pushable
    } finally {
      bot.send = original;
    }
  });
});

describe('exploding tens of a Mage sheet', () => {
  let app: TestApp;
  let rng: Script;
  let user: Client;
  let card: string;
  const pool = (extra: Record<string, unknown> = {}) => ({
    kind: 'pool',
    label: 'Int + Med',
    parts: [{ label: 'Int', dots: 1 }, { label: 'Med', dots: 1 }],
    difficulty: 6,
    ...extra,
  });

  before(async () => {
    rng = new Script();
    app = await startApp({ rng });
    user = await app.user('explode@example.com');
    card = (await user.post('/api/characters', { templateId: 'mage-handbook' })).json.character.id;
  });
  after(() => app.close());

  it('does not explode tens on a card that has not asked for it, even if the request says so', async () => {
    rng.set([10, 3]);
    const r = await user.post(`/api/characters/${card}/roll`, { request: pool({ explode: true }) });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.result.dice.map((d: { value: number; reroll: boolean }) => [d.value, d.reroll]), [[10, false], [3, false]]);
    assert.equal(r.json.result.exploding, undefined);
  });

  it('explodes them when the card says so, whatever the request says', async () => {
    const saved = await user.put(`/api/characters/${card}/settings`, { settings: { roll: { mode: 'local' }, rules: { spendLuck: true, maxDice: 1, explodeTens: true } } });
    assert.equal(saved.status, 200);
    assert.equal(saved.json.settings.rules.explodeTens, true);
    rng.set([10, 10, 4, 3]);
    const r = await user.post(`/api/characters/${card}/roll`, { request: pool() });
    assert.deepEqual(r.json.result.dice.map((d: { value: number; reroll: boolean }) => [d.value, d.reroll]), [[10, false], [10, true], [4, true], [3, false]]);
    assert.equal(r.json.result.exploding, true);
    assert.equal(r.json.result.successes, 2);
    rng.set([10, 4, 3]);
    const off = await user.post(`/api/characters/${card}/roll`, { request: pool({ explode: false }) });
    assert.equal(off.json.result.dice.length, 3, 'a request cannot switch the rule off either');
  });
});
