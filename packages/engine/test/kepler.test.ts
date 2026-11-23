import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buyKepler, canActKepler, canBuyKepler, canRerollKepler, createRng, describeRoll, keplerDie, performRoll, readKepler, rerollKepler, rollKepler, rollRequestSchema, type Rng } from '../src';

/** An Rng that returns what it is told, and complains when a value is out of the range it was asked for. */
function scripted(values: number[]): Rng {
  let i = 0;
  return {
    int(min, max) {
      const v = values[i++];
      assert.notEqual(v, undefined, 'the script ran out of values');
      assert.ok(v! >= min && v! <= max, `scripted value ${v} is outside ${min}..${max}`);
      return v!;
    },
  };
}

describe('Kepler: the dice of the author\'s sheet (Skrót Mechaniczny)', () => {
  it('a die at or below the level is a success; a 1 on an ordinary die counts twice', () => {
    assert.deepEqual([1, 2, 3, 4, 5, 10].map((v) => keplerDie(v, 4, 'normal')), [2, 1, 1, 1, 0, 0]);
    assert.equal(keplerDie(1, 0, 'normal'), 0, 'a skill of level 0 never succeeds');
    assert.equal(keplerDie(10, 6, 'normal'), 0, 'the face "0" is never a success');
  });

  it('on a strong die a 1 and a 2 count twice, but only when they are successes', () => {
    assert.deepEqual([1, 2, 3, 4].map((v) => keplerDie(v, 4, 'strong')), [2, 2, 1, 1]);
    assert.equal(keplerDie(2, 1, 'strong'), 0, 'a 2 is above a skill of 1');
    assert.equal(keplerDie(1, 1, 'strong'), 2);
  });

  it('a weak die gives at most one success', () => {
    assert.deepEqual([1, 2, 3, 4].map((v) => keplerDie(v, 4, 'weak')), [1, 1, 1, 1]);
  });

  it('reads a pool of six: successes of the dice, then what Willpower bought', () => {
    const r = readKepler([1, 3, 4, 5, 10, 2], 4, 'normal');
    assert.deepEqual(r.each, [2, 1, 1, 0, 0, 1]);
    assert.equal(r.successes, 5);
    assert.equal(r.total, 5);
    assert.equal(readKepler([1, 3, 4, 5, 10, 2], 4, 'strong').successes, 6);
    assert.equal(readKepler([1, 3, 4, 5, 10, 2], 4, 'weak').successes, 4);
    assert.equal(readKepler([1, 3, 4, 5, 10, 2], 4, 'normal', 2).total, 7);
  });

  it('rolls the number of dice it is asked for, from the source it is given', () => {
    const r = rollKepler({ level: 3, dice: 5, dieKind: 'normal' }, scripted([1, 2, 3, 4, 10]));
    assert.deepEqual(r.dice, [1, 2, 3, 4, 10]);
    assert.equal(r.total, 2 + 1 + 1);
  });

  it('a die is rerolled once, and never a "0"', () => {
    const r = readKepler([1, 3, 4, 5, 10, 2], 4, 'normal');
    assert.equal(rerollKepler(r, 4, scripted([1])), undefined, 'the face "0" cannot be rerolled');
    assert.equal(rerollKepler(r, 6, scripted([1])), undefined, 'there is no such die');
    assert.equal(rerollKepler(r, -1, scripted([1])), undefined);
    const again = rerollKepler(r, 3, scripted([1]))!;
    assert.deepEqual(again.dice, [1, 3, 4, 1, 10, 2]);
    assert.deepEqual(again.rerolled, { index: 3, was: 5 });
    assert.equal(again.total, 7);
    assert.equal(rerollKepler(again, 0, scripted([4])), undefined, 'one reroll in a test');
    assert.equal(canRerollKepler(r), true);
    assert.equal(canRerollKepler(again), false);
    assert.equal(canRerollKepler(readKepler([10, 10, 10, 10, 10, 10], 4, 'normal')), false, 'nothing but zeros');
  });

  it('Willpower buys one success a point, two at most, and a reroll keeps what was bought', () => {
    const r = readKepler([5, 5, 5, 5, 5, 5], 4, 'normal');
    const one = buyKepler(r)!;
    assert.equal(one.bought, 1);
    assert.equal(one.total, 1);
    const two = buyKepler(one)!;
    assert.equal(two.total, 2);
    assert.equal(buyKepler(two), undefined, 'two in a test');
    assert.equal(canBuyKepler(two), false);
    const rerolled = rerollKepler(one, 0, scripted([2]))!;
    assert.equal(rerolled.bought, 1);
    assert.equal(rerolled.total, 2);
  });

  it('a roll can be acted on while a die can be rerolled or a success bought', () => {
    const r = readKepler([5, 5, 5, 5, 5, 5], 4, 'normal');
    assert.equal(canActKepler(r), true);
    const spent = buyKepler(buyKepler(rerollKepler(r, 0, scripted([5]))!)!)!;
    assert.equal(canActKepler(spent), false);
  });

  it('the request has six ordinary dice by default and limits of its own', () => {
    const ok = rollRequestSchema.parse({ kind: 'kepler', label: 'Siła', level: 3 });
    assert.equal(ok.kind === 'kepler' && ok.dice, 6);
    assert.equal(ok.kind === 'kepler' && ok.dieKind, 'normal');
    assert.equal(rollRequestSchema.safeParse({ kind: 'kepler', label: 'x', level: 7 }).success, false);
    assert.equal(rollRequestSchema.safeParse({ kind: 'kepler', label: 'x', level: 3, dice: 0 }).success, false);
    assert.equal(rollRequestSchema.safeParse({ kind: 'kepler', label: 'x', level: 3, dice: 11 }).success, false);
    assert.equal(rollRequestSchema.safeParse({ kind: 'kepler', label: 'x', level: 3, dieKind: 'huge' }).success, false);
  });

  it('is written plainly in both languages, the face "0" as 0', () => {
    const r = performRoll(rollRequestSchema.parse({ kind: 'kepler', label: 'Siła', level: 4 }), scripted([1, 3, 4, 5, 10, 2]));
    const pl = describeRoll(r, 'pl');
    assert.equal(pl.headline, '5 sukcesów');
    assert.match(pl.detail, /Poziom 4 · \[1, 3, 4, 5, 0, 2\]/);
    assert.equal(describeRoll(r, 'en').headline, '5 successes');
    const none = performRoll(rollRequestSchema.parse({ kind: 'kepler', label: 'x', level: 1 }), scripted([5, 5, 5, 5, 5, 5]));
    assert.equal(describeRoll(none, 'pl').headline, 'Porażka');
    assert.equal(describeRoll(none, 'pl').tone, 'fumble');
    const after = buyKepler(rerollKepler(performRoll(rollRequestSchema.parse({ kind: 'kepler', label: 'x', level: 3 }), scripted([5, 5, 5, 5, 5, 5])) as never, 0, scripted([2]))!)!;
    const text = describeRoll({ ...after, label: 'x' }, 'pl');
    assert.equal(text.headline, '2 sukcesy');
    assert.match(text.detail, /Przerzut: 5 → 2/);
    assert.match(text.detail, /Siła Woli: \+1/);
  });
});

describe('Kepler: the real generator', () => {
  const TIMES = 60000;
  const mean = (kind: 'normal' | 'strong' | 'weak', level: number): number => {
    const rng = createRng();
    let total = 0;
    for (let i = 0; i < TIMES / 6; i++) total += rollKepler({ level, dice: 6, dieKind: kind }, rng).successes;
    return total / TIMES;
  };

  // A die is worth (level + 1) / 10 successes on an ordinary die, (level + 2) / 10 on a strong one (for level 2 and up) and level / 10 on a weak one.
  // The tolerance is about seven standard deviations of the mean of this many dice, so a false alarm is out of the question and a wrong rule is not.
  it('the average of a die follows the rules for ordinary, strong and weak dice', () => {
    assert.ok(Math.abs(mean('normal', 4) - 0.5) < 0.03, 'ordinary dice');
    assert.ok(Math.abs(mean('strong', 4) - 0.6) < 0.03, 'strong dice');
    assert.ok(Math.abs(mean('weak', 4) - 0.4) < 0.03, 'weak dice');
  });

  it('every face of the d10 comes up as often as any other', () => {
    const rng = createRng();
    const n = 100000;
    const counts = Array(10).fill(0) as number[];
    for (let i = 0; i < n / 6; i++) for (const d of rollKepler({ level: 4, dice: 6, dieKind: 'normal' }, rng).dice) counts[d - 1]!++;
    const dice = counts.reduce((a, b) => a + b, 0);
    for (const c of counts) assert.ok(Math.abs(c / dice - 0.1) < 0.01, `a face came up ${(c / dice).toFixed(3)} of the time`);
  });
});
