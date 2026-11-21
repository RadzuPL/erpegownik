import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GraalError, createRng, describeRoll, graalOutcome, performRoll, readGraal, rollGraal, rollRequestSchema, type Rng } from '../src';

const plain = (...v: number[]) => v.map((value) => ({ value, graal: false }));
const graal = (...v: number[]) => v.map((value) => ({ value, graal: true }));
const scripted = (...v: number[]): Rng => {
  let i = 0;
  return { int: () => v[i++]! };
};

describe('Mroczny Graal: reading a test (Polish extended edition, pp. 6-8)', () => {
  it('example p. 6: 6, 3, 5, 1 — the 1 cancels the 6, the 5 decides: Minor success', () => {
    const r = readGraal(plain(6, 3, 5, 1), false);
    assert.equal(r.value, 5);
    assert.equal(r.outcome, 'minor');
    assert.equal(r.dooms, 1);
    assert.deepEqual(r.dice.filter((d) => d.cancelled).map((d) => d.value), [6]);
  });

  it('example p. 7: 1, 4, 5, 5 and Graal 1, 3 — two 1s cancel both 5s, the 4 is left: Complication, and the Wind rises', () => {
    const r = readGraal([...plain(1, 4, 5, 5), ...graal(1, 3)], false);
    assert.equal(r.value, 4);
    assert.equal(r.outcome, 'complication');
    assert.equal(r.dooms, 2);
    assert.deepEqual(r.dice.filter((d) => d.cancelled).map((d) => d.value), [5, 5]);
    assert.equal(r.windRises, true);
  });

  it('the highest die decides; with no 1 nothing is cancelled', () => {
    assert.equal(readGraal(plain(2, 6, 3), false).outcome, 'major');
    assert.equal(readGraal(plain(2, 4, 3), false).outcome, 'complication');
    assert.equal(readGraal(plain(2, 5, 3), false).outcome, 'minor');
    assert.ok(readGraal(plain(2, 6, 3), false).dice.every((d) => !d.cancelled));
  });

  it('a single die that shows 1 is a Doom, and a 1 among others that eat everything else leaves a 1', () => {
    assert.equal(readGraal(plain(1), false).outcome, 'doom');
    assert.equal(readGraal(plain(1, 3), false).value, 1);
    assert.equal(readGraal(plain(1, 1, 4), false).value, 1);
    assert.equal(readGraal(plain(1, 1, 1), false).outcome, 'doom');
  });

  it('a 1 beside several low dice takes the highest only', () => {
    assert.equal(readGraal(plain(1, 2, 2), false).value, 2);
    assert.equal(readGraal(plain(1, 6, 6), false).value, 6);
  });

  it('the Wind rises only for a Doom on a Graal die with no 6 anywhere in the test (p. 7)', () => {
    assert.equal(readGraal([...plain(4, 3), ...graal(1)], false).windRises, true);
    assert.equal(readGraal([...plain(6, 3), ...graal(1)], false).windRises, false);
    assert.equal(readGraal([...plain(1, 3), ...graal(4)], false).windRises, false, 'a 1 on an ordinary die does not move the Wind');
    assert.equal(readGraal(plain(4, 3), false).windRises, false);
  });

  it('at Wind 6 a 2 is a Doom too (p. 8)', () => {
    const r = readGraal(plain(2, 5, 4), true);
    assert.equal(r.dooms, 1);
    assert.equal(r.value, 4);
    assert.equal(readGraal(plain(2, 5, 4), false).value, 5);
    assert.equal(readGraal(plain(2, 2), true).outcome, 'doom');
  });

  it('outcomes by value', () => {
    assert.deepEqual([1, 2, 3, 4, 5, 6].map(graalOutcome), ['doom', 'complication', 'complication', 'complication', 'minor', 'major']);
  });
});

describe('Mroczny Graal: rolling', () => {
  it('rolls the Test die, the Archetype dice and the Graal dice, in that order', () => {
    const r = rollGraal({ archetype: 2, graal: 1 }, scripted(3, 4, 5, 6));
    assert.deepEqual(r.dice.map((d) => [d.value, d.graal]), [[3, false], [4, false], [5, false], [6, true]]);
    assert.equal(r.value, 6);
    assert.equal(r.outcome, 'major');
  });

  it('with no Archetype dice it is one die', () => {
    assert.equal(rollGraal({ archetype: 0 }, scripted(5)).dice.length, 1);
  });

  it('refuses a pool that is not sensible', () => {
    const rng = createRng();
    for (const bad of [{ archetype: -1 }, { archetype: 1.5 }, { archetype: 11 }, { archetype: 1, graal: 11 }, { archetype: 1, graal: -1 }]) {
      assert.throws(() => rollGraal(bad, rng), GraalError);
    }
    assert.equal(rollGraal({ archetype: 10, graal: 10 }, rng).dice.length, 21);
  });

  it('every face of the dice comes up (real randomness)', () => {
    const rng = createRng();
    const seen = new Set<number>();
    for (let i = 0; i < 400; i++) for (const d of rollGraal({ archetype: 5 }, rng).dice) seen.add(d.value);
    assert.deepEqual([...seen].sort(), [1, 2, 3, 4, 5, 6]);
  });
});

describe('Mroczny Graal: a roll asked for by the sheet', () => {
  it('is a request kind of its own, with limits', () => {
    const ok = rollRequestSchema.parse({ kind: 'graal', label: 'Rycerz', archetype: 3 });
    assert.equal(ok.kind === 'graal' && ok.graal, 0);
    for (const bad of [{ archetype: 11 }, { archetype: -1 }, { archetype: 1.5 }, { archetype: 1, graal: 11 }, { archetype: 1, graal: -1 }, {}]) {
      assert.equal(rollRequestSchema.safeParse({ kind: 'graal', label: 'x', ...bad }).success, false, JSON.stringify(bad));
    }
  });

  it('performRoll draws the Test die first, then the Archetype, then the Graal dice, and keeps the label', () => {
    const r = performRoll({ kind: 'graal', label: 'Łowca', archetype: 2, graal: 1, windSix: false }, scripted(4, 6, 1, 3));
    assert.equal(r.kind, 'graal');
    if (r.kind !== 'graal') return;
    assert.equal(r.label, 'Łowca');
    assert.deepEqual(r.dice.map((d) => [d.value, d.graal]), [[4, false], [6, false], [1, false], [3, true]]);
    // the 1 cancels the 6; the 4 decides
    assert.equal(r.value, 4);
    assert.equal(r.outcome, 'complication');
  });

  it('a sheet with no Wind of Corruption is never told that the Wind rises', () => {
    const rolled = (noWind: boolean) => performRoll({ kind: 'graal', label: 'Rycerz', archetype: 3, graal: 1, windSix: false, ...(noWind ? { noWind: true } : {}) }, scripted(4, 3, 5, 1, 1));
    assert.equal((rolled(false) as { windRises: boolean }).windRises, true);
    const r = rolled(true) as { windRises: boolean; value: number };
    assert.equal(r.windRises, false);
    assert.equal(r.value, 3, 'only the words about the Wind change, not the dice');
    assert.doesNotMatch(describeRoll(rolled(true), 'pl').detail, /Wiatr Spaczenia rośnie/);
  });

  it('says it in words, in both languages, with the Doom and what it cancelled in brackets', () => {
    const r = performRoll({ kind: 'graal', label: 'Rycerz', archetype: 3, graal: 1, windSix: false }, scripted(4, 3, 5, 1, 1));
    const pl = describeRoll(r, 'pl');
    assert.equal(pl.headline, '3 – Komplikacja');
    assert.match(pl.detail, /\[\(4\), 3, \(5\), \(1\), \(1\)G\]/);
    assert.match(pl.detail, /Zagłady: 2/);
    assert.match(pl.detail, /Wiatr Spaczenia rośnie o 1/);
    const en = describeRoll(r, 'en');
    assert.equal(en.headline, '3 – Complication');
    assert.match(en.detail, /Dooms: 2/);
    // tone and names of the four results
    const tone = (v: number[]) => describeRoll(performRoll({ kind: 'graal', label: 'x', archetype: v.length - 1, graal: 0 }, scripted(...v)), 'pl');
    assert.deepEqual([tone([1]), tone([3]), tone([5]), tone([6])].map((t) => [t.headline, t.tone]), [
      ['1 – Zagłada', 'fumble'],
      ['3 – Komplikacja', 'neutral'],
      ['5 – Mniejszy sukces', 'good'],
      ['6 – Większy sukces', 'critical'],
    ]);
  });

  it('Wind 6 is announced in the text and makes a 2 a Doom', () => {
    const r = performRoll({ kind: 'graal', label: 'x', archetype: 1, graal: 0, windSix: true }, scripted(2, 4));
    assert.equal(r.kind === 'graal' && r.dooms, 1);
    assert.match(describeRoll(r, 'pl').detail, /Wiatr 6/);
  });
});
