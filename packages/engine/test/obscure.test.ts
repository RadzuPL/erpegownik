import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  GHOST_ACTIONS,
  GHOST_KINDS,
  createRng,
  describeRoll,
  ghostFor,
  ghostKey,
  ghostKeys,
  OBSCURE_MAX_SUPPLY,
  parseSupplyDice,
  rollSupply,
  performRoll,
  readObscure,
  rollObscure,
  rollRequestSchema,
  type Rng,
} from '../src';

const scripted = (...v: number[]): Rng => {
  let i = 0;
  return { int: () => v[i++]! };
};

describe('OBSCURE: reading an Effort Test (Polish edition, pp. 6-9)', () => {
  it('is two six-sided dice added up, nothing else', () => {
    const r = readObscure([4, 3], [], [], false, 0);
    assert.equal(r.total, 7);
    assert.equal(r.panic, false);
    assert.equal(r.passed, undefined, 'without a Difficulty the roll only says the result');
  });

  it('example p. 7: 4 + 6 on the test and 2, 5 on the Fear Dice is 12 (the lowest Fear Die counts), a pass against ST 8', () => {
    const r = readObscure([4, 6], [], [2, 5], false, 0, 8);
    assert.equal(r.fearAdded, 2);
    assert.equal(r.total, 12);
    assert.equal(r.passed, true);
    assert.equal(r.panic, false);
  });

  it('a 1 on any Fear Die is a panic, and the 1 is what is added (it is the lowest)', () => {
    const r = readObscure([3, 3], [], [5, 1, 6], false, 0);
    assert.equal(r.panic, true);
    assert.equal(r.fearAdded, 1);
    assert.equal(r.total, 7);
  });

  it('only the highest Energy Die is added (p. 6)', () => {
    const r = readObscure([2, 2], [3, 6, 1], [], false, 0);
    assert.equal(r.energyAdded, 6);
    assert.equal(r.total, 10);
  });

  it('example p. 9: an Advantage rolls a third die and the lowest of the three goes (2, 6, 4 -> 10), fitting equipment adds 1 -> 11', () => {
    const r = readObscure([2, 6, 4], [], [], true, 1);
    assert.equal(r.dropped, 0);
    assert.equal(r.total, 11);
  });

  it('a modifier can be negative (a hip flask is -2)', () => {
    assert.equal(readObscure([5, 5], [], [], false, -2).total, 8);
  });

  it('the test has to beat the Difficulty: a result equal to it is a tie, nothing happens and nothing is lost (a note in the maintainer\'s copy of the book)', () => {
    const equal = readObscure([4, 4], [], [], false, 0, 8);
    assert.equal(equal.passed, false);
    assert.equal(equal.tie, true);
    assert.equal(equal.shortfall, 0);
    const above = readObscure([4, 5], [], [], false, 0, 8);
    assert.equal(above.passed, true);
    assert.equal(above.tie, false);
    assert.equal(above.shortfall, 0);
    assert.equal(readObscure([2, 3], [], [], false, 0, 8).tie, false);
  });

  it('falling short costs as many Energy Points as the difference (p. 6)', () => {
    const r = readObscure([2, 3], [], [], false, 0, 8);
    assert.equal(r.passed, false);
    assert.equal(r.shortfall, 3);
  });

  it('with Energy, Fear and an Advantage together everything counts once', () => {
    const r = readObscure([1, 5, 3], [4, 2], [6, 3], true, 2, 10);
    // test: 5 + 3 (the 1 goes), energy 4, fear 3, modifier 2
    assert.equal(r.total, 5 + 3 + 4 + 3 + 2);
    assert.equal(r.passed, true);
  });
});

describe('OBSCURE: rolling a test', () => {
  it('takes the dice in order: the test, the Energy Dice, the Fear Dice', () => {
    const r = rollObscure({ energy: 2, fear: 1, advantage: false, modifier: 0 }, scripted(1, 2, 6, 3, 4));
    assert.deepEqual(r.dice, [1, 2]);
    assert.deepEqual(r.energyDice, [6, 3]);
    assert.deepEqual(r.fearDice, [4]);
    assert.equal(r.total, 1 + 2 + 6 + 4);
  });

  it('an Advantage rolls three dice for the test', () => {
    assert.equal(rollObscure({ energy: 0, fear: 0, advantage: true, modifier: 0 }, scripted(1, 6, 6)).dice.length, 3);
  });

  it('through performRoll, with the label, and the request is checked', () => {
    const req = rollRequestSchema.parse({ kind: 'obscure', label: 'Test Wysiłku', energy: 1, fear: 2, modifier: 1, difficulty: 9 });
    assert.equal(req.kind, 'obscure');
    const r = performRoll(req, createRng());
    assert.equal(r.kind, 'obscure');
    assert.equal(r.label, 'Test Wysiłku');
    assert.equal(rollRequestSchema.safeParse({ kind: 'obscure', label: 'x', energy: 13 }).success, false);
    assert.equal(rollRequestSchema.safeParse({ kind: 'obscure', label: 'x', difficulty: 0 }).success, false);
    assert.equal(rollRequestSchema.safeParse({ kind: 'obscure', label: 'x', modifier: 11 }).success, false);
  });

  it('with real randomness every die is 1..6 and the total is within what the dice allow', () => {
    const rng = createRng();
    for (let i = 0; i < 2000; i++) {
      const r = rollObscure({ energy: 3, fear: 2, advantage: i % 2 === 0, modifier: 1 }, rng);
      for (const d of [...r.dice, ...r.energyDice, ...r.fearDice]) assert.ok(Number.isInteger(d) && d >= 1 && d <= 6);
      assert.ok(r.total >= 2 + 1 + 1 + 1 && r.total <= 12 + 6 + 6 + 1);
      assert.equal(r.panic, r.fearDice.includes(1));
    }
  });
});

describe('OBSCURE: how a roll is told', () => {
  const roll = (dice: number[], energy: number[], fear: number[], difficulty?: number) => ({ ...readObscure(dice, energy, fear, false, 0, difficulty), label: 'Test Wysiłku' });

  it('without a Difficulty it is the plain result', () => {
    const t = describeRoll(roll([3, 4], [], []), 'pl');
    assert.equal(t.headline, '7');
    assert.equal(t.tone, 'neutral');
  });

  it('with a Difficulty it says the pass or the failure and what is short', () => {
    assert.equal(describeRoll(roll([6, 6], [], [], 8), 'pl').headline, '12/8 – Sukces');
    const fail = describeRoll(roll([2, 2], [], [], 8), 'en');
    assert.equal(fail.headline, '4/8 – Failure');
    assert.match(fail.detail, /Short by 4/);
    assert.equal(fail.tone, 'bad');
  });

  it('a tie is told as a tie, in both languages, with a neutral tone and nothing short', () => {
    const pl = describeRoll(roll([4, 4], [], [], 8), 'pl');
    assert.equal(pl.headline, '8/8 – Remis');
    assert.equal(pl.tone, 'neutral');
    assert.doesNotMatch(pl.detail, /Brakuje/);
    assert.equal(describeRoll(roll([4, 4], [], [], 8), 'en').headline, '8/8 – Tie');
  });

  it('a panic is said in the text that goes to the chat and wins the tone', () => {
    const t = describeRoll(roll([6, 6], [], [1], 5), 'pl');
    assert.match(t.detail, /PANIKA/);
    assert.equal(t.tone, 'fumble');
  });
});

describe('OBSCURE: the die after death (p. 21)', () => {
  it('1-3 make a bad ghost, 4-6 a helpful one', () => {
    assert.deepEqual([1, 2, 3, 4, 5, 6].map(ghostFor), ['bad', 'bad', 'bad', 'helpful', 'helpful', 'helpful']);
  });

  it('a ghost has three actions of each kind, each with a key of its own', () => {
    assert.deepEqual(GHOST_KINDS, ['bad', 'helpful']);
    assert.equal(GHOST_ACTIONS, 3);
    assert.equal(ghostKey('ghost', 'bad', 2), 'ghost_bad_2');
    assert.equal(ghostKeys('ghost').length, 6);
    assert.equal(new Set(ghostKeys('ghost')).size, 6);
  });

  it('the roll after death is a plain die, so what is posted is a number and never the kind of ghost', () => {
    const req = rollRequestSchema.parse({ kind: 'dice', label: 'Rzut po śmierci', expr: '1d6' });
    const r = performRoll(req, scripted(2));
    assert.equal(r.kind, 'dice');
    const text = describeRoll(r, 'pl');
    assert.equal(text.headline, 'Suma: 2');
    assert.doesNotMatch(`${text.headline} ${text.detail} ${r.label}`, /duch|ghost|zły|pomocny|bad|helpful/i);
  });
});

describe('OBSCURE: the supplies of the equipment (p. 16)', () => {
  it('reads dice like 2d6 and nothing else', () => {
    assert.deepEqual(parseSupplyDice('2d6'), { count: 2, sides: 6 });
    assert.deepEqual(parseSupplyDice('1D3'), { count: 1, sides: 3 });
    for (const bad of ['', 'd6', '5d6', '2d1', '2d21', '2d6+1', 'abc']) assert.equal(parseSupplyDice(bad), undefined, bad);
  });

  it('adds up the dice in order and never goes over twelve boxes', () => {
    assert.equal(rollSupply('2d6', scripted(3, 4)), 7);
    assert.equal(rollSupply('4d6', scripted(6, 6, 6, 6)), OBSCURE_MAX_SUPPLY);
    assert.throws(() => rollSupply('nope', scripted(1)));
  });

  it('with real randomness 2d6 is 2..12 and 1d3 is 1..3', () => {
    const rng = createRng();
    for (let i = 0; i < 300; i++) {
      const a = rollSupply('2d6', rng);
      const b = rollSupply('1d3', rng);
      assert.ok(a >= 2 && a <= 12 && b >= 1 && b <= 3);
    }
  });
});
