import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  boostYearZero,
  canActYearZero,
  canBoostYearZero,
  canLuckYearZero,
  canPushYearZero,
  createRng,
  describeRoll,
  luckYearZero,
  performRoll,
  pushYearZero,
  rollRequestSchema,
  rollYearZero,
  YEARZERO_MAX_DICE,
  type Rng,
} from '../src';

const scripted = (...v: number[]): Rng => {
  let i = 0;
  return { int: () => v[i++]! };
};
const make = (...dice: number[]) => rollYearZero({ label: 'Test', dice: dice.length }, scripted(...dice));

describe('Tajemnice Pętli / Powodzi: the roll (Loop pp. 80, 83; Flood pp. 84, 86)', () => {
  it('every 6 is a success; no 6 is a failure', () => {
    assert.equal(make(6, 2, 6, 1).successes, 2);
    assert.equal(make(5, 4, 3, 1).successes, 0);
  });

  it('rolls as many dice as asked, from 1 to 6', () => {
    const r = rollYearZero({ label: 'x', dice: 12 }, createRng());
    assert.equal(r.dice.length, 12);
    assert.ok(r.dice.every((d) => d >= 1 && d <= 6));
  });

  it('a push rolls again every die that is not a 6 and keeps the sixes', () => {
    const r = make(6, 2, 3);
    const p = pushYearZero(r, scripted(6, 1))!;
    assert.deepEqual(p.dice, [6, 6, 1]);
    assert.deepEqual(p.rerolled, [false, true, true]);
    assert.equal(p.successes, 2);
    assert.equal(p.pushed, true);
  });

  it('a roll can be pushed once only, and not when it is all sixes', () => {
    const p = pushYearZero(make(2, 3), scripted(4, 5))!;
    assert.equal(canPushYearZero(p), false);
    assert.equal(pushYearZero(p, scripted(6, 6)), undefined);
    assert.equal(canPushYearZero(make(6, 6)), false);
  });

  it('Luck rerolls the dice that are not a 6 after a failure, once, and not after a success', () => {
    const f = make(2, 3, 4);
    assert.equal(canLuckYearZero(f), true);
    const l = luckYearZero(f, scripted(6, 1, 1))!;
    assert.equal(l.luck, true);
    assert.equal(l.successes, 1);
    assert.equal(luckYearZero(l, scripted(6, 6, 6)), undefined);
    assert.equal(canLuckYearZero(make(6, 2)), false);
  });

  it('a push and Luck can follow each other in either order', () => {
    const r = make(2, 2, 2);
    const a = pushYearZero(r, scripted(1, 1, 1))!;
    const b = luckYearZero(a, scripted(6, 1, 1))!;
    assert.equal(b.successes, 1);
    assert.equal(b.pushed && b.luck, true);
    const c = luckYearZero(make(2, 2), scripted(3, 3))!;
    assert.equal(canPushYearZero(c), true);
  });

  it('Pride, Shame and a Scar each add one success, once each, before or after the roll', () => {
    const r = make(1, 2, 3);
    const a = boostYearZero(r, 'pride')!;
    assert.equal(a.successes, 1);
    assert.deepEqual(a.boosts, ['pride']);
    assert.equal(canBoostYearZero(a, 'pride'), false);
    assert.equal(boostYearZero(a, 'pride'), undefined);
    const b = boostYearZero(a, 'scar')!;
    assert.equal(b.successes, 2);
    // a push keeps what was added
    const p = pushYearZero(b, scripted(6, 6, 6))!;
    assert.equal(p.successes, 5);
    assert.equal(p.sixes, 3);
  });

  it('a roll with an automatic success is no failure: no Luck on it', () => {
    const a = boostYearZero(make(1, 2), 'shame')!;
    assert.equal(canLuckYearZero(a), false);
  });

  it('nothing is left to do once the dice are sixes and all three boosts are in', () => {
    let r = make(6, 6);
    assert.equal(canActYearZero(r), true);
    for (const b of ['pride', 'shame', 'scar'] as const) r = boostYearZero(r, b)!;
    assert.equal(canActYearZero(r), false);
  });

  it('a request is checked: at least 1 die, at most the limit, parts within the rules', () => {
    const ok = rollRequestSchema.safeParse({ kind: 'yearzero', label: 'Sneak', dice: 4, parts: { attribute: 3, skill: 1, bonus: 1, penalty: 1 } });
    assert.equal(ok.success, true);
    assert.equal(rollRequestSchema.safeParse({ kind: 'yearzero', label: 'x', dice: 0 }).success, false);
    assert.equal(rollRequestSchema.safeParse({ kind: 'yearzero', label: 'x', dice: YEARZERO_MAX_DICE + 1 }).success, false);
    assert.equal(rollRequestSchema.safeParse({ kind: 'yearzero', label: 'x', dice: 3, parts: { attribute: 9, skill: 0, bonus: 0, penalty: 0 } }).success, false);
  });

  it('performRoll makes the roll like the others', () => {
    const r = performRoll({ kind: 'yearzero', label: 'Run', dice: 5 }, createRng());
    assert.equal(r.kind, 'yearzero');
    assert.equal(r.kind === 'yearzero' && r.dice.length, 5);
  });

  it('is described in both languages, with the pool, the dice and what was spent', () => {
    let r = rollYearZero({ label: 'Skradanie', dice: 4, parts: { attribute: 3, skill: 1, bonus: 1, penalty: 1 } }, scripted(6, 2, 3, 6));
    const pl = describeRoll(r, 'pl');
    assert.equal(pl.headline, '2 sukcesy');
    assert.match(pl.detail, /Cecha 3 \+ Umiejętność 1 \+ 1 premii − 1 Stan/);
    assert.match(pl.detail, /\[6, 2, 3, 6\]/);
    const en = describeRoll(r, 'en');
    assert.equal(en.headline, '2 successes');
    assert.equal(describeRoll(make(1, 2), 'pl').headline, 'Porażka');
    assert.equal(describeRoll(make(1, 2), 'en').headline, 'Failure');
    r = pushYearZero(make(2, 3), scripted(6, 1))!;
    assert.match(describeRoll(r, 'pl').detail, /↻6/);
    assert.match(describeRoll(r, 'pl').detail, /Forsowany rzut/);
    r = boostYearZero(make(1), 'pride')!;
    assert.match(describeRoll(r, 'pl').detail, /Duma: automatyczny sukces/);
    assert.match(describeRoll(boostYearZero(make(1), 'scar')!, 'en').detail, /Scar: an automatic success/);
  });

  it('polish plural: 1 sukces, 2-4 sukcesy, 5 sukcesów', () => {
    const six = (n: number) => make(...Array.from({ length: n }, () => 6));
    assert.equal(describeRoll(six(1), 'pl').headline, '1 sukces');
    assert.equal(describeRoll(six(4), 'pl').headline, '4 sukcesy');
    assert.equal(describeRoll(six(5), 'pl').headline, '5 sukcesów');
  });

  it('the dice are fair: sixes come up one time in six (p > 1e-6)', () => {
    const rng = createRng();
    const n = 60000;
    const r = rollYearZero({ label: 'x', dice: YEARZERO_MAX_DICE }, rng);
    assert.equal(r.dice.length, YEARZERO_MAX_DICE);
    let sixes = 0;
    let total = 0;
    while (total < n) {
      sixes += rollYearZero({ label: 'x', dice: YEARZERO_MAX_DICE }, rng).sixes;
      total += YEARZERO_MAX_DICE;
    }
    const p = 1 / 6;
    const z = Math.abs(sixes - total * p) / Math.sqrt(total * p * (1 - p));
    assert.ok(z < 4.9, `z = ${z}`); // two-sided p ~ 1e-6
  });
});
