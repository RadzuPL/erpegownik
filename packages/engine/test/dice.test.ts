import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createRng,
  canAct,
  canPush,
  canSpendLuck,
  parseDiceExpression,
  checkDiceExpression,
  withDamageBonus,
  rollDice,
  describeRoll,
  luckOptions,
  pushRoll,
  spendLuck,
  parseSettings,
  performRoll,
  rollPercentile,
  rollDevelopment,
  rollPool,
  rollRequestSchema,
  MAX_EXTRA_DICE,
  type PoolResult,
  RollError,
  successLevel,
  type PoolRequest,
  type Rng,
} from '../src';

/** An Rng that returns what it is told, and complains when a value is out of the range it was asked for. */
function scripted(values: number[]): Rng & { left(): number } {
  let i = 0;
  return {
    int(min, max) {
      const v = values[i++];
      assert.notEqual(v, undefined, 'the script ran out of values');
      assert.ok(v! >= min && v! <= max, `scripted value ${v} is outside ${min}..${max}`);
      return v!;
    },
    left: () => values.length - i,
  };
}

// ---- chi-square p-value (regularised upper incomplete gamma), so the statistical tests need no dependency ----
function gammaQ(a: number, x: number): number {
  const lg = (z: number): number => {
    const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    let y = z;
    let tmp = z + 5.5;
    tmp -= (z + 0.5) * Math.log(tmp);
    let ser = 1.000000000190015;
    for (const cj of c) ser += cj / ++y;
    return -tmp + Math.log((2.5066282746310005 * ser) / z);
  };
  if (x < a + 1) {
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for (let n = 0; n < 1000; n++) {
      ap++;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-14) break;
    }
    return 1 - sum * Math.exp(-x + a * Math.log(x) - lg(a));
  }
  let b = x + 1 - a;
  let c = 1 / 1e-300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 1000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-14) break;
  }
  return Math.exp(-x + a * Math.log(x) - lg(a)) * h;
}

function chiSquareP(observed: number[], expected: number[]): number {
  let chi = 0;
  observed.forEach((o, i) => (chi += (o - expected[i]!) ** 2 / expected[i]!));
  return gammaQ((observed.length - 1) / 2, chi / 2);
}

/**
 * The statistical tests use a real random source, so they could fail by chance. The threshold is set so that the
 * chance is about one in a million per check; a real fault (bias of even a fraction of a percent) is far below it.
 */
const P_MIN = 1e-6;

const uniform = (counts: number[]): number => chiSquareP(counts, counts.map(() => counts.reduce((a, b) => a + b, 0) / counts.length));

describe('rng', () => {
  it('rejects draws from the incomplete block instead of folding them (no modulo bias)', () => {
    // 2^32 mod 6 = 4, so 4294967292..4294967295 must be thrown away.
    const words = [4294967295, 4294967292, 4294967291];
    const rng = createRng({
      getRandomValues(a) {
        a.set(words.concat(new Array(a.length - words.length).fill(0)));
        return a;
      },
    });
    assert.equal(rng.int(1, 6), 1 + (4294967291 % 6));
  });

  it('handles a range of one, the widest range, and refuses nonsense', () => {
    const rng = createRng();
    assert.equal(rng.int(5, 5), 5);
    const v = rng.int(0, 4294967295);
    assert.ok(v >= 0 && v <= 4294967295);
    assert.throws(() => rng.int(0, 4294967296), RangeError);
    assert.throws(() => rng.int(3, 2), RangeError);
    assert.throws(() => rng.int(0.5, 2), RangeError);
  });

  it('stays inside the range and uses every value (d2 ... d1000)', () => {
    const rng = createRng();
    for (const sides of [2, 3, 4, 6, 8, 10, 12, 20, 100, 1000]) {
      const n = Math.max(200_000, sides * 400);
      const counts = new Array<number>(sides).fill(0);
      for (let i = 0; i < n; i++) counts[rng.int(1, sides) - 1]!++;
      assert.ok(chiSquareP(counts, counts.map(() => n / sides)) > P_MIN, `d${sides} is not uniform`);
    }
  });

  it('control: the same check does catch a generator that folds a byte with a modulo', () => {
    // 256 is not a multiple of 6: the values 0..3 come up slightly more often. The bias is small (43/256 against 42/256), so
    // the sample has to be big for the check to notice it every time: with 500 000 bytes it was missed in about one run in forty.
    const n = 6_000_000;
    const counts = new Array<number>(6).fill(0);
    const bytes = new Uint8Array(65_536);
    for (let done = 0; done < n; done += bytes.length) {
      globalThis.crypto.getRandomValues(bytes);
      for (const b of bytes) counts[b % 6]!++;
    }
    const total = counts.reduce((a, b) => a + b, 0);
    assert.ok(chiSquareP(counts, counts.map(() => total / 6)) < P_MIN, 'the bias was not noticed');
  });

  it('gives independent consecutive rolls (pairs of d6, 36 cells)', () => {
    const rng = createRng();
    const n = 720_000;
    const cells = new Array<number>(36).fill(0);
    let prev = rng.int(0, 5);
    for (let i = 0; i < n; i++) {
      const cur = rng.int(0, 5);
      cells[prev * 6 + cur]!++;
      prev = cur;
    }
    assert.ok(uniform(cells) > P_MIN);
  });

  it('is not predictable from the start: two generators do not agree', () => {
    const a = Array.from({ length: 20 }, () => createRng().int(1, 1000));
    assert.ok(new Set(a).size > 10);
  });
});

describe('percentile test (Keeper\'s Book pp. 101-102)', () => {
  it('names the six results', () => {
    assert.equal(successLevel(1, 40), 'critical');
    assert.equal(successLevel(8, 40), 'extreme'); // 1/5 of 40
    assert.equal(successLevel(9, 40), 'hard');
    assert.equal(successLevel(20, 40), 'hard'); // 1/2 of 40
    assert.equal(successLevel(21, 40), 'regular');
    assert.equal(successLevel(40, 40), 'regular');
    assert.equal(successLevel(41, 40), 'fail');
    assert.equal(successLevel(95, 40), 'fail');
    assert.equal(successLevel(96, 49), 'fumble'); // 96+ when success needed less than 50
    assert.equal(successLevel(96, 50), 'fail');
    assert.equal(successLevel(100, 99), 'fumble');
    assert.equal(successLevel(100, 120), 'fumble');
  });

  it('takes the half and the fifth rounded down, like the printed sheet', () => {
    assert.equal(successLevel(27, 55), 'hard'); // half of 55 = 27
    assert.equal(successLevel(28, 55), 'regular');
    assert.equal(successLevel(11, 55), 'extreme'); // fifth of 55 = 11
    assert.equal(successLevel(12, 55), 'hard');
  });

  it('makes the result from the tens and the units dice, 00 + 0 being 100', () => {
    const r = rollPercentile({ kind: 'percentile', label: 'x', target: 50, dice: 0 }, scripted([2, 7]));
    assert.equal(r.roll, 27);
    assert.equal(rollPercentile({ kind: 'percentile', label: 'x', target: 50, dice: 0 }, scripted([0, 0])).roll, 100);
    assert.equal(rollPercentile({ kind: 'percentile', label: 'x', target: 50, dice: 0 }, scripted([0, 1])).roll, 1);
  });

  it('a bonus die keeps the lower tens, a penalty die the higher (the book\'s own examples)', () => {
    // p. 102: units 4, tens 2 and 4 -> 24 with a bonus die
    assert.equal(rollPercentile({ kind: 'percentile', label: 'x', target: 55, dice: 1 }, scripted([2, 4, 4])).roll, 24);
    // p. 102: tens 2 and 4, units 1, penalty die -> 41
    const p = rollPercentile({ kind: 'percentile', label: 'x', target: 55, dice: -1 }, scripted([2, 4, 1]));
    assert.equal(p.roll, 41);
    assert.equal(p.level, 'regular');
    // two penalty dice take the worst of three
    assert.equal(rollPercentile({ kind: 'percentile', label: 'x', target: 55, dice: -2 }, scripted([1, 9, 3, 5])).roll, 95);
    // 00 on a bonus roll with units 0 is 100, which loses to 10
    assert.equal(rollPercentile({ kind: 'percentile', label: 'x', target: 55, dice: 1 }, scripted([0, 1, 0])).roll, 10);
  });

  it('every result 1..100 is equally likely, with and without bonus and penalty dice (only the shape changes)', () => {
    const rng = createRng();
    const n = 500_000;
    const flat = new Array<number>(100).fill(0);
    for (let i = 0; i < n; i++) flat[rollPercentile({ kind: 'percentile', label: 'x', target: 50, dice: 0 }, rng).roll - 1]!++;
    assert.ok(uniform(flat) > P_MIN);

    // with one bonus die the chance of a result <= 50 rises from 50% to 75%, with a penalty die it falls to 25%
    let bonus = 0;
    let penalty = 0;
    for (let i = 0; i < n; i++) {
      if (rollPercentile({ kind: 'percentile', label: 'x', target: 50, dice: 1 }, rng).roll <= 50) bonus++;
      if (rollPercentile({ kind: 'percentile', label: 'x', target: 50, dice: -1 }, rng).roll <= 50) penalty++;
    }
    assert.ok(Math.abs(bonus / n - 0.75) < 0.006, `bonus ${bonus / n}`);
    assert.ok(Math.abs(penalty / n - 0.25) < 0.006, `penalty ${penalty / n}`);
  });
});

const pool = (over: Partial<PoolRequest> & Pick<PoolRequest, 'parts'>): PoolRequest => ({ kind: 'pool', label: 'x', modifier: 0, difficulty: 6, ...over });

describe('dice pool (Mage handbook pp. 79-81, 88, 120)', () => {
  it('counts a success for every die at or above the difficulty', () => {
    // the book's own example (p. 80): difficulty 6, rolled 2, 3, 5, 6, 9 -> two successes
    const r = rollPool(pool({ parts: [{ label: 'a', dots: 3 }, { label: 'b', dots: 2 }] }), scripted([2, 3, 5, 6, 9]));
    assert.equal(r.successes, 2);
    assert.equal(r.outcome, 'success');
  });

  it('every 1 cancels one success', () => {
    const r = rollPool(pool({ parts: [{ label: 'a', dots: 4 }] }), scripted([1, 7, 8, 3]));
    assert.equal(r.hits, 2);
    assert.equal(r.ones, 1);
    assert.equal(r.successes, 1);
  });

  it('is a botch when ones are left over, a plain failure when nothing is left', () => {
    assert.equal(rollPool(pool({ parts: [{ label: 'a', dots: 3 }] }), scripted([1, 1, 7])).outcome, 'botch'); // 1 hit, 2 ones
    assert.equal(rollPool(pool({ parts: [{ label: 'a', dots: 4 }] }), scripted([1, 1, 7, 8])).outcome, 'failure'); // all cancelled
    assert.equal(rollPool(pool({ parts: [{ label: 'a', dots: 3 }] }), scripted([2, 3, 5])).outcome, 'failure');
    assert.equal(rollPool(pool({ parts: [{ label: 'a', dots: 1 }] }), scripted([1])).outcome, 'botch');
  });

  it('a 10 is always a success, whatever the difficulty', () => {
    assert.equal(rollPool(pool({ parts: [{ label: 'a', dots: 1 }], difficulty: 10 }), scripted([10])).successes, 1);
    assert.equal(rollPool(pool({ parts: [{ label: 'a', dots: 1 }], difficulty: 10 }), scripted([9])).successes, 0);
  });

  it('a modifier adds or removes dice (p. 79)', () => {
    assert.equal(rollPool(pool({ parts: [{ label: 'a', dots: 2 }], modifier: 2 }), scripted([6, 6, 6, 6])).successes, 4);
    assert.equal(rollPool(pool({ parts: [{ label: 'a', dots: 3 }], modifier: -1 }), scripted([6, 6])).successes, 2);
  });

  it('wounds take dice away and are shown apart from the modifier (p. 139)', () => {
    const r = rollPool(pool({ parts: [{ label: 'a', dots: 3 }], wounds: 2 }), scripted([6]));
    assert.equal(r.dice.length, 1);
    assert.equal(r.wounds, 2);
    assert.match(describeRoll(r, 'pl').detail, /rany −2/);
    assert.throws(() => rollPool(pool({ parts: [{ label: 'a', dots: 2 }], wounds: 2 }), scripted([])), /empty_pool|RollError/);
  });

  it('a point of Willpower adds one success that the ones do not take away (p. 81, see rules.md)', () => {
    const r = rollPool(pool({ parts: [{ label: 'a', dots: 3 }], willpower: true }), scripted([1, 1, 7]));
    assert.equal(r.successes, 1);
    assert.equal(r.outcome, 'success');
    assert.equal(r.willpower, true);
    // wounds may take the whole pool: the point of Willpower is still a success
    assert.equal(rollPool(pool({ parts: [{ label: 'a', dots: 1 }], wounds: 2, willpower: true }), scripted([])).successes, 1);
  });

  it('a magic roll carries what it was for the log and Discord', () => {
    const r = rollPool(
      pool({ parts: [{ label: 'Arete', dots: 3 }], difficulty: 5, magic: { vulgar: true, spheres: ['Siły', 'Materia'], quintessence: 2, noFocus: ['Materia'] } }),
      scripted([5, 2, 9]),
    );
    assert.equal(r.successes, 2);
    const d = describeRoll(r, 'pl').detail;
    assert.match(d, /magia wulgarna: Siły, Materia/);
    assert.match(d, /Kwintesencja −2/);
    assert.match(d, /bez rekwizytu: Materia/);
    assert.match(describeRoll(rollPool(pool({ parts: [{ label: 'Arete', dots: 1 }], magic: { vulgar: false, spheres: ['Life'], quintessence: 0 } }), scripted([6])), 'en').detail, /coincidental magic: Life/);
  });

  it('a specialty rerolls every 10 until it is not a 10, and the first successes stay (p. 120)', () => {
    const r = rollPool(pool({ parts: [{ label: 'a', dots: 4, specialty: true }] }), scripted([10, 10, 8, 3, 4, 5]));
    // dice: 10 -> 10 -> 8 (three dice, all hits), then 3, 4, 5
    assert.deepEqual(r.dice.map((d) => [d.value, d.reroll]), [[10, false], [10, true], [8, true], [3, false], [4, false], [5, false]]);
    assert.equal(r.successes, 3);
  });

  it('rerolls only the dice of the specialized trait', () => {
    const r = rollPool(
      pool({ parts: [{ label: 'a', dots: 1 }, { label: 'b', dots: 4, specialty: true }] }),
      scripted([10, 10, 2, 3, 4, 7]),
    );
    // the dice come in the order of the traits: a, then b; the 10 of trait a stays, the first 10 of trait b is rolled again (2)
    assert.deepEqual(r.dice.map((d) => [d.value, d.part, d.reroll]), [[10, 0, false], [10, 1, false], [2, 1, true], [3, 1, false], [4, 1, false], [7, 1, false]]);
  });

  it('needs four dots for a specialty, at least one die, and at most two traits', () => {
    assert.throws(() => rollPool(pool({ parts: [{ label: 'a', dots: 3, specialty: true }] }), scripted([])), (e) => e instanceof RollError && e.code === 'specialty_needs_4');
    assert.throws(() => rollPool(pool({ parts: [{ label: 'a', dots: 1 }], modifier: -1 }), scripted([])), (e) => e instanceof RollError && e.code === 'empty_pool');
    assert.equal(rollRequestSchema.safeParse(pool({ parts: [{ label: 'a', dots: 1 }, { label: 'b', dots: 1 }, { label: 'c', dots: 1 }] })).success, false);
  });

  it('each die is a fair d10: successes of a 5-dice pool at difficulty 6 are binomial(5, 1/2)', () => {
    const rng = createRng();
    const n = 300_000;
    const counts = new Array<number>(6).fill(0);
    for (let i = 0; i < n; i++) {
      const r = rollPool(pool({ parts: [{ label: 'a', dots: 5 }] }), rng);
      counts[r.hits]!++;
    }
    const choose = [1, 5, 10, 10, 5, 1];
    assert.ok(chiSquareP(counts, choose.map((c) => (c / 32) * n)) > P_MIN);
  });

  it('a specialty adds 1/0.9 times as many dice: mean hits per die is 0.5 / 0.9', () => {
    const rng = createRng();
    const n = 200_000;
    let hits = 0;
    for (let i = 0; i < n; i++) hits += rollPool(pool({ parts: [{ label: 'a', dots: 4, specialty: true }] }), rng).hits;
    const mean = hits / (n * 4);
    assert.ok(Math.abs(mean - 0.5 / 0.9) < 0.004, `mean ${mean}`);
  });
});

describe('investigator development (Keeper\'s Book pp. 105-106)', () => {
  it('the book\'s examples: Stealth 20% with 08 stays, Library Use 55% with 68 gets 1D10 = 3 and becomes 58%', () => {
    assert.deepEqual(rollDevelopment(20, scripted([8])), { value: 20, roll: 8, improved: false, gain: 0, after: 20 });
    assert.deepEqual(rollDevelopment(55, scripted([68, 3])), { value: 55, roll: 68, improved: true, gain: 3, after: 58 });
  });

  it('a roll equal to the skill does not improve it, one above does', () => {
    assert.equal(rollDevelopment(55, scripted([55])).improved, false);
    assert.equal(rollDevelopment(55, scripted([56, 1])).improved, true);
  });

  it('above 95 always improves, even a very high skill; at 95 or below only above the skill', () => {
    assert.equal(rollDevelopment(99, scripted([96, 4])).after, 103);
    assert.equal(rollDevelopment(99, scripted([95])).improved, false);
    assert.equal(rollDevelopment(10, scripted([96, 1])).improved, true);
  });

  it('a skill that gets to 90% earns 2D6 Sanity: the book\'s Sword 85% with 97 and +8 becomes 93% and earns it', () => {
    const r = rollDevelopment(85, scripted([97, 8, 3, 4]));
    assert.deepEqual(r, { value: 85, roll: 97, improved: true, gain: 8, after: 93, sanity: 7 });
  });

  it('no Sanity below 90%, and none for a skill that was already at 90% or more (the narrower reading, marked in docs/en/rules.md)', () => {
    assert.equal(rollDevelopment(80, scripted([99, 9])).sanity, undefined); // 89
    assert.equal(rollDevelopment(92, scripted([99, 5])).sanity, undefined);
    assert.equal(rollDevelopment(85, scripted([50])).sanity, undefined); // no growth
  });

  it('every roll 1..100 is equally likely and a skill improves with the expected chance', () => {
    const rng = createRng();
    const n = 400_000;
    let improved = 0;
    for (let i = 0; i < n; i++) if (rollDevelopment(55, rng).improved) improved++;
    assert.ok(Math.abs(improved / n - 0.45) < 0.006, `${improved / n}`); // rolls 56..100
  });
});

describe('after a failure (Keeper\'s Book pp. 95-96, 110)', () => {
  const req = { kind: 'percentile' as const, label: 'Ukrywanie', target: 25, dice: 0, test: 'skill' as const };
  const failed = (roll: number) => rollPercentile(req, scripted([Math.floor(roll / 10) % 10, roll % 10]));

  it('only a failure can be pushed or bought up, once, and not both', () => {
    assert.equal(canAct(failed(28)), true);
    assert.equal(canPush(failed(100)), true); // the book does not exclude pushing a fumble (marked as an assumption in docs/en/rules.md)
    assert.equal(canSpendLuck(failed(100)), false); // criticals and fumbles stay as rolled (p. 111)
    assert.equal(canPush(failed(25)), false); // a success is not pushed
    assert.equal(canAct(failed(1)), false);
    assert.equal(canAct(pushRoll(req, scripted([9, 9]))), false); // a pushed roll is the last try (p. 95)
    assert.equal(canAct(spendLuck(failed(28), 'regular')!), false); // Luck on a pushed roll, or a push after Luck: no (p. 110)
    assert.equal(canAct({ kind: 'pool', label: 'x', parts: [], modifier: 0, difficulty: 6, dice: [], hits: 0, ones: 0, successes: 0, outcome: 'failure' }), false);
  });

  it('what may be done depends on what is tested (pp. 96, 110, 111)', () => {
    const of = (test: 'skill' | 'combat' | 'luck' | 'sanity', roll = 28, extra: object = {}) =>
      rollPercentile({ ...req, test, ...extra }, scripted([Math.floor(roll / 10) % 10, roll % 10]));
    // skills and characteristics: both
    assert.deepEqual([canPush(of('skill')), canSpendLuck(of('skill'))], [true, true]);
    // a combat roll: no push (p. 96), Luck yes (p. 110 does not exclude it)
    assert.deepEqual([canPush(of('combat')), canSpendLuck(of('combat'))], [false, true]);
    // Luck and Sanity tests: neither (pp. 96, 110)
    assert.deepEqual([canPush(of('luck')), canSpendLuck(of('luck'))], [false, false]);
    assert.deepEqual([canPush(of('sanity')), canSpendLuck(of('sanity'))], [false, false]);
    assert.equal(canAct(of('sanity')), false);
    assert.deepEqual(luckOptions(of('sanity')), []);
    assert.equal(spendLuck(of('luck'), 'regular'), undefined);
    // a weapon malfunction stays (p. 111): at or above the number there is no buying up
    assert.equal(canSpendLuck(of('combat', 98, { target: 60, malfunction: 98 })), false);
    assert.equal(canSpendLuck(of('combat', 97, { target: 60, malfunction: 98 })), true);
  });

  it('a pushed roll is the same test rolled again, and is marked as pushed', () => {
    const r = pushRoll(req, scripted([1, 2]));
    assert.equal(r.roll, 12);
    assert.equal(r.pushed, true);
    assert.equal(r.target, 25);
    assert.equal(r.level, 'hard');
  });

  it('Luck lowers the roll one point for one point, to the level you pick (the 28 against 25 costs 3)', () => {
    assert.deepEqual(luckOptions(failed(28)), [
      { level: 'regular', threshold: 25, cost: 3 },
      { level: 'hard', threshold: 12, cost: 16 },
      { level: 'extreme', threshold: 5, cost: 23 },
    ]);
    const r = spendLuck(failed(28), 'regular')!;
    assert.deepEqual({ roll: r.roll, level: r.level, luck: r.luck }, { roll: 25, level: 'regular', luck: { spent: 3, from: 28 } });
    assert.equal(spendLuck(failed(28), 'hard')!.level, 'hard');
    assert.equal(spendLuck(failed(28), 'extreme')!.roll, 5);
  });

  it('a roll bought down to 1 counts as the level that was paid for, not as a natural critical', () => {
    const r = spendLuck({ ...failed(28), target: 5 }, 'extreme')!; // a fifth of 5 is 1
    assert.deepEqual({ roll: r.roll, level: r.level }, { roll: 1, level: 'extreme' });
  });

  it('raises a success one point for one point, but not a critical, an extreme success or a pushed roll (pp. 110, 111)', () => {
    const at = (roll: number, target = 50) => rollPercentile({ ...req, target }, scripted([Math.floor(roll / 10) % 10, roll % 10]));
    // a regular success (40 against 50) can go to hard (25, costs 15) or extreme (10, costs 30), but not "to regular"
    assert.equal(canSpendLuck(at(40)), true);
    assert.deepEqual(luckOptions(at(40)), [
      { level: 'hard', threshold: 25, cost: 15 },
      { level: 'extreme', threshold: 10, cost: 30 },
    ]);
    const hard = spendLuck(at(40), 'hard')!;
    assert.deepEqual({ roll: hard.roll, level: hard.level, luck: hard.luck }, { roll: 25, level: 'hard', luck: { spent: 15, from: 40 } });
    assert.equal(spendLuck(at(40), 'regular'), undefined);
    // a hard success (20) only to extreme (10, costs 10)
    assert.deepEqual(luckOptions(at(20)), [{ level: 'extreme', threshold: 10, cost: 10 }]);
    // an extreme success and a critical stay as rolled
    assert.equal(canSpendLuck(at(7)), false);
    assert.equal(canSpendLuck(at(1)), false);
    assert.equal(canAct(at(7)), false);
    // after Luck there is no more Luck (and no push), a success that was pushed cannot be changed
    assert.equal(canSpendLuck(spendLuck(at(40), 'hard')!), false);
    assert.equal(canSpendLuck(pushRoll({ ...req, target: 50 }, scripted([4, 0]))), false);
    // Luck and Sanity tests: not even on a success
    assert.equal(canSpendLuck(rollPercentile({ ...req, target: 50, test: 'luck' }, scripted([4, 0]))), false);
    assert.equal(canSpendLuck(rollPercentile({ ...req, target: 50, test: 'sanity' }, scripted([4, 0]))), false);
  });

  it('offers no level that cannot be reached', () => {
    assert.deepEqual(luckOptions({ ...failed(28), target: 3 }).map((o) => o.level), ['regular', 'hard']); // half of 3 is 1, a fifth is 0: no extreme
    assert.equal(spendLuck(failed(20), 'regular'), undefined);
    assert.equal(spendLuck(failed(28), 'critical' as never), undefined);
  });
});

describe('requests and text', () => {
  it('checks what comes in', () => {
    assert.equal(rollRequestSchema.safeParse({ kind: 'percentile', label: 'Spot Hidden', target: 60 }).success, true);
    assert.equal(rollRequestSchema.safeParse({ kind: 'percentile', label: 'x', target: 60, dice: 3 }).success, false);
    assert.equal(rollRequestSchema.safeParse({ kind: 'percentile', label: 'x', target: -1 }).success, false);
    assert.equal(rollRequestSchema.safeParse({ kind: 'percentile', label: '', target: 5 }).success, false);
    assert.equal(rollRequestSchema.safeParse({ kind: 'pool', label: 'x', parts: [{ label: 'a', dots: 2 }], difficulty: 1 }).success, false);
    assert.equal(rollRequestSchema.safeParse({ kind: 'pool', label: 'x', parts: [{ label: 'a', dots: 2 }], difficulty: 11 }).success, false);
    assert.equal(rollRequestSchema.safeParse({ kind: 'nonsense' }).success, false);
  });

  it('writes a result plainly: "28/25 – Porażka", and names both ways of saying hard and extreme', () => {
    const text = (roll: number, target = 60, lang: 'pl' | 'en' = 'pl') => {
      const tens = Math.floor(roll / 10) % 10;
      return describeRoll(performRoll({ kind: 'percentile', label: 'Spot Hidden', target, dice: 0, test: 'skill' }, scripted([tens, roll % 10])), lang);
    };
    assert.equal(text(23).headline, '23/60 – Trudny sukces (1/2)');
    assert.equal(text(23, 60, 'en').headline, '23/60 – Hard success (1/2)');
    assert.equal(text(11).headline, '11/60 – Ekstremalny sukces (1/5)');
    assert.equal(text(45).headline, '45/60 – Normalny sukces');
    assert.equal(text(28, 25).headline, '28/25 – Porażka');
    assert.equal(text(1).headline, '1/60 – Krytyczny sukces');
    assert.equal(text(100).headline, '100/60 – Krytyczna porażka');
    // nothing technical is left on a plain roll
    assert.equal(text(23).detail, '');
    assert.equal(text(28, 25).detail, '');
  });

  it('only says more when something was added to the roll: bonus or penalty dice, a pushed roll, Luck', () => {
    const base = { kind: 'percentile' as const, label: 'x', target: 55, test: 'skill' as const };
    const bonus = describeRoll(performRoll({ ...base, dice: 1 }, scripted([2, 4, 4])), 'pl');
    assert.equal(bonus.headline, '24/55 – Trudny sukces (1/2)');
    assert.equal(bonus.detail, 'Kość premiowa (dziesiątki 20, 40 → 20)');
    const penalty = describeRoll(performRoll({ ...base, dice: -1 }, scripted([2, 4, 1])), 'en');
    assert.equal(penalty.detail, 'Penalty die (tens 20, 40 → 40)');
    assert.equal(describeRoll(pushRoll({ ...base, dice: 0 }, scripted([9, 9])), 'pl').detail, 'Forsowany rzut');
    const failed = rollPercentile({ ...base, dice: 0 }, scripted([6, 8]));
    assert.equal(describeRoll(spendLuck(failed, 'regular')!, 'pl').detail, 'Szczęście −13 (wyrzucono 68)');
  });

  it('describes a pool and a development test', () => {
    const p = performRoll(pool({ parts: [{ label: 'a', dots: 3 }] }), scripted([1, 1, 7]));
    assert.equal(describeRoll(p, 'pl').headline, 'Pech');
    assert.equal(describeRoll(p, 'en').tone, 'fumble');
    const s = performRoll(pool({ parts: [{ label: 'a', dots: 2 }, { label: 'b', dots: 1 }], modifier: 1 }), scripted([6, 7, 8, 2]));
    assert.equal(describeRoll(s, 'pl').headline, '3 sukcesy – Pełny');
    assert.equal(describeRoll(s, 'pl').detail, 'ST 6 · kości +1 · [6, 7, 8, 2]');
    const dev = performRoll({ kind: 'development', label: 'Korzystanie z Bibliotek', value: 55 }, scripted([68, 3]));
    assert.deepEqual(describeRoll(dev, 'pl'), { headline: '68/55 – Rozwój +3 → 58%', detail: '', tone: 'good' });
    const none = performRoll({ kind: 'development', label: 'x', value: 20 }, scripted([8]));
    assert.deepEqual(describeRoll(none, 'en'), { headline: '8/20 – No improvement', detail: '', tone: 'neutral' });
    const sanity = performRoll({ kind: 'development', label: 'x', value: 85 }, scripted([97, 8, 3, 4]));
    assert.match(describeRoll(sanity, 'pl').detail, /Poczytalność \+7/);
  });

  it('a development test is a roll like the others: it can be asked for, and is checked', () => {
    assert.equal(rollRequestSchema.safeParse({ kind: 'development', label: 'x', value: 55 }).success, true);
    assert.equal(rollRequestSchema.safeParse({ kind: 'development', label: 'x', value: -1 }).success, false);
    assert.equal(rollRequestSchema.safeParse({ kind: 'development', label: 'x', value: 5.5 }).success, false);
  });

  it('keeps a card\'s settings small, valid and defaulted', () => {
    const rules = { spendLuck: true, maxDice: 1 as const, explodeTens: false };
    assert.deepEqual(parseSettings(undefined), { roll: { mode: 'local' }, logCampaign: null, rules });
    assert.deepEqual(parseSettings({ roll: { mode: 'discord', guildId: '123456789012345678', channelId: '234567890123456789', guildName: 'G', channelName: 'kostki', junk: 1 } }), {
      roll: { mode: 'discord', guildId: '123456789012345678', guildName: 'G', channelId: '234567890123456789', channelName: 'kostki' },
      logCampaign: null,
      rules,
    });
    // a channel without a server (or the other way round) is dropped, as is a malformed id
    assert.deepEqual(parseSettings({ roll: { mode: 'discord', channelId: '234567890123456789' } }), { roll: { mode: 'discord' }, logCampaign: null, rules });
    assert.deepEqual(parseSettings({ roll: { mode: 'nonsense' } }), { roll: { mode: 'local' }, logCampaign: null, rules });
    // the campaign a card logs to is an id or nothing
    assert.equal(parseSettings({ logCampaign: 'abc' }).logCampaign, 'abc');
    assert.equal(parseSettings({ logCampaign: 5 }).logCampaign, null);
  });

  it('optional rules: Luck can be switched off for a card, and an old card without settings plays with it', () => {
    assert.deepEqual(parseSettings({ rules: { spendLuck: false } }).rules, { spendLuck: false, maxDice: 1, explodeTens: false });
    assert.deepEqual(parseSettings({ roll: { mode: 'local' } }).rules, { spendLuck: true, maxDice: 1, explodeTens: false });
    assert.deepEqual(parseSettings({ rules: { spendLuck: 'yes' } }), { roll: { mode: 'local' }, logCampaign: null, rules: { spendLuck: true, maxDice: 1, explodeTens: false } });
    // one bonus or penalty die unless the card says two (Keeper's Book p. 102); nothing else is a number of dice
    assert.equal(parseSettings({ rules: { maxDice: 2 } }).rules.maxDice, 2);
    assert.equal(parseSettings({ rules: { maxDice: 3 } }).rules.maxDice, 1); // not understood: back to the default
  });
});

describe('free dice: damage and the like', () => {
  it('reads dice, numbers, plus and minus, with D or K', () => {
    assert.deepEqual(parseDiceExpression('1D6+2'), [{ sign: 1, count: 1, sides: 6 }, { sign: 1, value: 2 }]);
    assert.deepEqual(parseDiceExpression(' 2k6 − 1 '), [{ sign: 1, count: 2, sides: 6 }, { sign: -1, value: 1 }]);
    assert.deepEqual(parseDiceExpression('-1d4'), [{ sign: -1, count: 1, sides: 4 }]);
    assert.deepEqual(parseDiceExpression('7'), [{ sign: 1, value: 7 }]);
  });

  it('refuses everything else, and absurd sizes', () => {
    for (const bad of ['', 'abc', '1d', 'd6', '1d6+', '1d6++2', '1d0', '1d1', '1d6*2', '2d6/3', '(1d6)', '0d6', '1d1001', '1d6;', '10000', '1d6 and 2']) {
      assert.throws(() => parseDiceExpression(bad), RollError, bad);
    }
    assert.throws(() => parseDiceExpression('101d6'), RollError);
    assert.throws(() => parseDiceExpression(Array(21).fill('1').join('+')), RollError);
    assert.doesNotThrow(() => parseDiceExpression('100d6'));
  });

  it('rolls brackets and multiplication, and shows what was rolled', () => {
    const r = rollDice({ kind: 'dice', label: 'x', expr: '(2k6+6)*5' }, scripted([1, 4]));
    assert.equal(r.total, (1 + 4 + 6) * 5);
    assert.equal(describeRoll(r, 'pl').headline, 'Suma: 55');
    assert.equal(describeRoll(r, 'pl').detail, '(2K6 [1, 4] + 6) × 5');
    assert.equal(describeRoll(r, 'en').detail, '(2D6 [1, 4] + 6) × 5');
    // precedence, a sign in front, a unicode times and minus, nesting, spaces
    assert.equal(rollDice({ kind: 'dice', label: 'x', expr: '2+3*4' }, scripted([])).total, 14);
    assert.equal(rollDice({ kind: 'dice', label: 'x', expr: ' -(1d6 + 2) × 2 ' }, scripted([3])).total, -10);
    assert.equal(describeRoll(rollDice({ kind: 'dice', label: 'x', expr: '-(1d6+2)×2' }, scripted([3])), 'pl').detail, '−(1K6 [3] + 2) × 2');
    assert.equal(rollDice({ kind: 'dice', label: 'x', expr: '((1d4+1)*(1d4-1))' }, scripted([3, 2])).total, 4);
    assert.equal(rollDice({ kind: 'dice', label: 'x', expr: '1d6*1d6' }, scripted([2, 5])).total, 10);
    assert.equal(rollDice({ kind: 'dice', label: 'x', expr: '(3d6/2)*2' }, scripted([3, 3, 4])).total, 10);
    // the dice are drawn once each, left to right, and the list of terms carries what they showed
    assert.deepEqual(r.terms, [{ sign: 1, count: 2, sides: 6, rolls: [1, 4] }, { sign: 1, value: 6 }, { sign: 1, value: 5 }]);
    // a plain expression keeps its old shape: no layout
    assert.equal(rollDice({ kind: 'dice', label: 'x', expr: '1d6+2' }, scripted([3])).layout, undefined);
  });

  it('refuses a broken or too large expression with brackets', () => {
    for (const bad of ['(', ')', '()', '(1d6', '1d6)', '2*', '*2', '(2+)*3', '1d6**2', '(1d6)(2)', '2(3)', '1d0*2', '1d1001*2', '10000*2', '2^3', '(1d6)+']) {
      assert.throws(() => checkDiceExpression(bad), RollError, bad);
    }
    assert.throws(() => rollDice({ kind: 'dice', label: 'x', expr: '(101d6)*2' }, createRng()), (e: unknown) => e instanceof RollError && e.code === 'too_many_dice');
    assert.throws(() => rollDice({ kind: 'dice', label: 'x', expr: '9999*9999*9999' }, createRng()), (e: unknown) => e instanceof RollError && e.code === 'too_big');
    assert.throws(() => checkDiceExpression('('.repeat(12) + '1' + ')'.repeat(12)), RollError);
    assert.doesNotThrow(() => checkDiceExpression('(2k6+6)*5'));
    assert.doesNotThrow(() => checkDiceExpression('1d6+2'));
  });

  it('puts the damage modifier of the card into the damage of a weapon', () => {
    assert.equal(withDamageBonus('1K3 + MO', '+1D4'), '1K3+1D4');
    assert.equal(withDamageBonus('1d3+db', '-2'), '1d3-2');
    assert.equal(withDamageBonus('1K3 + MO', '0'), '1K3');
    assert.equal(withDamageBonus('1K3 - MO', '-1'), '1K3+1');
    assert.equal(withDamageBonus('MO', '+1D6'), '1D6');
    assert.equal(withDamageBonus('2K6+2', '+1D4'), '2K6+2'); // nothing to put in
    assert.equal(withDamageBonus('1K3 + MO', null), undefined); // the card has no Strength and Size yet
    assert.deepEqual(parseDiceExpression(withDamageBonus('1K3 + MO', '+2D6')!).length, 2);
    assert.equal(withDamageBonus('1K3+MOTOR', '+1D4'), '1K3+MOTOR'); // only the whole word
    // half the modifier, as the weapon tables write it (p. 452)
    assert.equal(withDamageBonus('1K6 +połowa MO', '+1D4'), '1K6+1D4/2');
    assert.equal(withDamageBonus('1K3+1/2MO', '+1D6'), '1K3+1D6/2');
    assert.equal(withDamageBonus('1K6+MO/2', '-2'), '1K6-1');
    assert.equal(withDamageBonus('1K6+½ MO', '-1'), '1K6');
    assert.equal(withDamageBonus('1K8 + 1/2 DB', '0'), '1K8');
    assert.equal(withDamageBonus('1K6 - 1/2 MO', '+1D4'), '1K6-1D4/2');
    assert.equal(withDamageBonus('1K6+MO/2', null), undefined);
  });

  it('halves the sum of the dice of a term written /2, rounded down', () => {
    assert.deepEqual(parseDiceExpression('1K6+1D4/2'), [{ sign: 1, count: 1, sides: 6 }, { sign: 1, count: 1, sides: 4, half: true }]);
    for (const bad of ['6/2', '1d4/3', '1d4//2', '/2']) assert.throws(() => parseDiceExpression(bad), RollError, bad);
    const r = rollDice({ kind: 'dice', label: 'Łuk', expr: '1K6+1D4/2', unit: 'damage' }, scripted([3, 3]));
    assert.equal(r.total, 4); // 3 + half of 3 (rounded down: 1)
    assert.equal(describeRoll(r, 'pl').detail, '1K6 [3] + 1K4 [3] ÷ 2');
    assert.equal(rollDice({ kind: 'dice', label: 'x', expr: '2D6/2-1' }, scripted([5, 4])).total, 3); // (5+4)/2 = 4, minus 1
  });

  it('takes the lowest die when asked (Farciarz of Iron Angels)', () => {
    const r = rollDice({ kind: 'dice', label: 'Farciarz', expr: '3K6', unit: 'lowest' }, scripted([5, 2, 4]));
    assert.equal(r.total, 2);
    assert.equal(describeRoll(r, 'pl').headline, 'Najniższa: 2');
    assert.equal(describeRoll(r, 'en').headline, 'Lowest: 2');
  });

  it('rolls the dice in order and adds them up', () => {
    const r = rollDice({ kind: 'dice', label: 'Pięść', expr: '1K3 + 1K4 - 2' }, scripted([2, 4]));
    assert.equal(r.total, 4);
    assert.deepEqual(r.terms, [{ sign: 1, count: 1, sides: 3, rolls: [2] }, { sign: 1, count: 1, sides: 4, rolls: [4] }, { sign: -1, value: 2 }]);
    assert.equal(describeRoll(r, 'pl').headline, 'Suma: 4');
    assert.equal(describeRoll(r, 'en').headline, 'Total: 4');
    const dmg = rollDice({ kind: 'dice', label: 'Glock', expr: '1K10', unit: 'damage' }, scripted([4]));
    assert.equal(describeRoll(dmg, 'pl').headline, '4 pkt obrażeń');
    assert.equal(describeRoll(dmg, 'en').headline, '4 damage');
    assert.equal(describeRoll(r, 'pl').detail, '1K3 [2] + 1K4 [4] − 2');
    assert.equal(describeRoll(r, 'en').detail, '1D3 [2] + 1D4 [4] − 2');
    assert.equal(performRoll({ kind: 'dice', label: 'x', expr: '3' }, scripted([])).kind, 'dice');
  });

  it('is a request the schema accepts, with a length limit', () => {
    assert.equal(rollRequestSchema.safeParse({ kind: 'dice', label: 'x', expr: '1d6' }).success, true);
    assert.equal(rollRequestSchema.safeParse({ kind: 'dice', label: 'x', expr: '' }).success, false);
    assert.equal(rollRequestSchema.safeParse({ kind: 'dice', label: 'x', expr: '1'.repeat(121) }).success, false);
  });

  it('draws fair dice: every face of a d6 comes up about equally often', () => {
    const rng = createRng();
    const n = 120_000;
    const counts = Array(6).fill(0);
    for (let i = 0; i < n; i++) counts[rollDice({ kind: 'dice', label: 'x', expr: '1d6' }, rng).total - 1]++;
    assert.ok(chiSquareP(counts, Array(6).fill(n / 6)) > 1e-6, `counts ${counts}`);
  });
});

describe('mage: exploding tens (an optional rule of the card)', () => {
  /** A generator that gives the numbers it is told to, in order. */
  const scriptedDice = (values: number[]): Rng => {
    let i = 0;
    return { int: () => values[i++]! } as unknown as Rng;
  };
  const request = (extra: Record<string, unknown> = {}) =>
    rollRequestSchema.parse({ kind: 'pool', label: 'Int + Med', parts: [{ label: 'Int', dots: 2 }, { label: 'Med', dots: 1 }], difficulty: 6, ...extra });

  it('rolls no extra die for a 10 unless the rule is on', () => {
    const r = performRoll(request(), scriptedDice([10, 3, 10])) as PoolResult;
    assert.equal(r.dice.length, 3);
    assert.equal(r.exploding, undefined);
    assert.equal(r.successes, 2);
  });

  it('adds one die after every 10 and goes on while it shows 10 (to the end), whichever trait the die came from', () => {
    // first die: 10, then 10, 10, 2 (the chain stops at the 2); second die: 4; third die: 10, then 7
    const r = performRoll(request({ explode: true }), scriptedDice([10, 10, 10, 2, 4, 10, 7])) as PoolResult;
    assert.deepEqual(r.dice.map((d) => [d.value, d.reroll]), [[10, false], [10, true], [10, true], [2, true], [4, false], [10, false], [7, true]]);
    assert.equal(r.exploding, true);
    assert.equal(r.hits, 5); // 10, 10, 10, 10, 7
    assert.equal(r.ones, 0);
    assert.equal(r.successes, 5);
  });

  it('lets a 1 among the extra dice take a success away, as any 1 does', () => {
    const r = performRoll(request({ explode: true }), scriptedDice([10, 1, 5, 5])) as PoolResult;
    assert.deepEqual(r.dice.map((d) => d.value), [10, 1, 5, 5]);
    assert.equal(r.hits, 1);
    assert.equal(r.ones, 1);
    assert.equal(r.successes, 0);
    assert.equal(r.outcome, 'failure');
  });

  it('does not add a second explosion for a die whose trait has a specialty', () => {
    const r = performRoll(
      rollRequestSchema.parse({ kind: 'pool', label: 'x', parts: [{ label: 'Int', dots: 4, specialty: true }], difficulty: 6, explode: true }),
      scriptedDice([10, 3, 5, 5, 5]),
    ) as PoolResult;
    // the first die is 10 and is followed by one more (3); the other three dice are single
    assert.deepEqual(r.dice.map((d) => [d.value, d.reroll]), [[10, false], [3, true], [5, false], [5, false], [5, false]]);
  });

  it('stops at a safety limit if the dice keep showing 10', () => {
    const r = performRoll(request({ explode: true }), { int: () => 10 } as unknown as Rng) as PoolResult;
    assert.ok(r.dice.length <= 3 + MAX_EXTRA_DICE);
    assert.ok(r.dice.length > 3);
  });

  it('says in the text of the result that the tens explode, and marks the extra dice', () => {
    const r = performRoll(request({ explode: true }), scriptedDice([10, 8, 2, 4])) as PoolResult;
    const text = describeRoll(r, 'pl');
    assert.match(text.detail, /dziesiątki wybuchają/);
    assert.match(text.detail, /\[10, ↻8, 2, 4\]/);
    assert.match(describeRoll(r, 'en').detail, /tens explode/);
  });
});
