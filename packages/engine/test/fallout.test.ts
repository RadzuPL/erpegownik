import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  canRerollFallout,
  combatAmount,
  describeRoll,
  falloutDiceCost,
  falloutLocation,
  performRoll,
  readFallout,
  readFalloutDamage,
  rerollFallout,
  rollRequestSchema,
  type Rng,
} from '../src';

/** Dice that fall as written. */
const script = (...values: number[]): Rng => ({ int: () => values.shift() ?? 1 }) as unknown as Rng;
const req = { target: 9, focus: 1, difficulty: 2, complication: 1 };

describe('a Fallout 2D20 test (pp. 13-16)', () => {
  it('counts a die at or below the target number as a success, a 1 as two, and a 20 as a complication', () => {
    const r = readFallout(req, [9, 10, 1, 20]);
    assert.deepEqual(r.each, [1, 0, 2, 0]);
    assert.equal(r.successes, 3);
    assert.equal(r.complications, 1);
    assert.equal(r.passed, true);
    assert.equal(r.ap, 1, 'the success above the difficulty is an Action Point');
  });

  it('counts two for every die at or below a specialised skill, never above the target number', () => {
    assert.deepEqual(readFallout({ ...req, focus: 4 }, [4, 5]).each, [2, 1]);
    assert.deepEqual(readFallout({ ...req, target: 2, focus: 4 }, [3, 2]).each, [0, 2]);
  });

  it('widens the range of complications and fails below the difficulty, without Action Points', () => {
    const r = readFallout({ ...req, complication: 2 }, [19, 3]);
    assert.equal(r.complications, 1);
    assert.equal(r.passed, false);
    assert.equal(r.ap, 0);
  });

  it('at difficulty 0 always passes and turns every success into an Action Point', () => {
    const r = readFallout({ ...req, difficulty: 0 }, [15, 15]);
    assert.deepEqual([r.passed, r.ap], [true, 0]);
    assert.equal(readFallout({ ...req, difficulty: 0 }, [1, 2]).ap, 3);
  });

  it('reads a single die as help for somebody else', () => {
    const r = readFallout({ ...req, difficulty: 5 }, [3]);
    assert.deepEqual([r.assist, r.passed, r.ap], [true, true, 0]);
  });

  it('asks 1, 3 and 6 Action Points for the extra dice (p. 17)', () => {
    assert.deepEqual([1, 2, 3, 4, 5].map(falloutDiceCost), [0, 0, 1, 3, 6]);
  });
});

describe('Combat Dice (p. 29) and hit locations (pp. 28, 56)', () => {
  it('reads 1, 2, blank, blank, Effect, Effect', () => {
    const r = readFalloutDamage([1, 2, 3, 4, 5, 6]);
    assert.deepEqual([r.damage, r.effects], [5, 2]);
    assert.equal(combatAmount(10, [2, 3, 6]), 13);
  });

  it('finds the location', () => {
    assert.deepEqual([1, 3, 9, 12, 15, 20].map(falloutLocation), ['head', 'torso', 'arm1', 'arm2', 'leg1', 'leg2']);
  });
});

describe('rerolls (p. 21)', () => {
  it('rerolls one d20 once, and up to three Combat Dice', () => {
    const r = readFallout(req, [15, 20]);
    const next = rerollFallout(r, [1], script(1))!;
    assert.deepEqual(next.dice, [15, 1]);
    assert.deepEqual([next.passed, next.complications, next.rerolled, next.was], [true, 0, [1], [20]]);
    assert.equal(rerollFallout(next, [1], script(1)), undefined, 'a die is rerolled only once');
    assert.equal(rerollFallout(r, [0, 1], script(1, 1)), undefined, 'one d20 at a time');
    const d = readFalloutDamage([3, 3, 4, 4], { roll: 5, table: 'human' });
    const better = rerollFallout(d, [0, 1, 2], script(2, 2, 6))!;
    assert.deepEqual([better.damage, better.effects, better.location?.roll], [5, 1, 5]);
    assert.equal(rerollFallout(d, [0, 1, 2, 3], script()), undefined);
    assert.equal(rerollFallout(d, [7], script()), undefined);
    assert.equal(canRerollFallout(rerollFallout(better, [3], script(1))!), false);
  });
});

describe('the requests and what the log says', () => {
  it('checks the limits', () => {
    const ok = { kind: 'fallout', label: 'x', target: 9, focus: 2, difficulty: 1, complication: 1, dice: 2 };
    assert.equal(rollRequestSchema.safeParse(ok).success, true);
    assert.equal(rollRequestSchema.safeParse({ ...ok, dice: 6 }).success, false);
    assert.equal(rollRequestSchema.safeParse({ ...ok, complication: 0 }).success, false);
    assert.equal(rollRequestSchema.safeParse({ kind: 'falloutdamage', label: 'x', dice: 0 }).success, false);
  });

  it('says the result in both languages', () => {
    const test = performRoll(rollRequestSchema.parse({ kind: 'fallout', label: 'Broń palna', target: 9, focus: 2, difficulty: 1, complication: 1, dice: 2 }), script(2, 20));
    for (const lang of ['pl', 'en'] as const) {
      const d = describeRoll(test, lang);
      assert.ok(d.headline.length > 0 && d.detail.length > 0);
    }
    const hit = performRoll(rollRequestSchema.parse({ kind: 'falloutdamage', label: 'Pistolet', dice: 3, location: 'robot', damageType: 'physical', effects: 'Seria' }), script(5, 2, 3, 19));
    assert.match(describeRoll(hit, 'pl').detail, /silnik/);
    assert.match(describeRoll(hit, 'en').detail, /thruster/);
  });
});
