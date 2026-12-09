import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { canPushIronAngels, iaAttackDamage, iaCriticalRow, createRng, describeRoll, iaSuccesses, performRoll, pushIronAngels, readIronAngels, rollIronAngels, rollRequestSchema, RollError, type Rng } from '../src';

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

describe('Iron Angels: the dice (handbook pp. 36-37)', () => {
  it('reads every die on the table of p. 36', () => {
    assert.deepEqual([1, 5, 6, 7, 8, 9, 10, 11, 12].map(iaSuccesses), [0, 0, 1, 1, 2, 2, 3, 3, 4]);
  });

  it('rolls the d6 first, then the Power Dice, and adds up the successes', () => {
    const r = rollIronAngels({ d6: 3, power: [10, 8], strain: 'physical', maxPushes: 1 }, scripted([6, 2, 5, 10, 8]));
    assert.deepEqual(
      r.dice.map((d) => d.sides),
      [6, 6, 6, 10, 8],
    );
    assert.deepEqual(r.each, [1, 0, 0, 3, 2]);
    assert.equal(r.successes, 6);
    assert.equal(r.pushes, 0);
  });

  it('a push rolls the whole pool again and the new roll stands even when it is worse (p. 37); it can be pushed again', () => {
    const first = readIronAngels([{ sides: 6, value: 6 }, { sides: 10, value: 3 }], 'mental', 0, 1);
    assert.ok(canPushIronAngels(first));
    const pushed = pushIronAngels(first, scripted([1, 2]))!;
    assert.equal(pushed.successes, 0);
    assert.equal(pushed.pushes, 1);
    assert.equal(pushed.strain, 'mental');
    assert.ok(canPushIronAngels(pushed), 'no limit: the pushes are numbered instead');
    const third = pushIronAngels(pushIronAngels(pushed, scripted([6, 10]))!, scripted([1, 1]))!;
    assert.equal(third.pushes, 3);
  });

  it('a Defence Roll is never pushed', () => {
    const defence = rollIronAngels({ d6: 7, power: [10], strain: 'none', maxPushes: 2 }, createRng());
    assert.equal(defence.maxPushes, 0);
    assert.ok(!canPushIronAngels(defence));
  });

  it('the request is checked, and a pool with no dice at all is refused', () => {
    assert.ok(!rollRequestSchema.safeParse({ kind: 'ironangels', label: 'x', d6: 2, power: [6] }).success, 'a Power Die is a d8, a d10 or a d12');
    assert.ok(!rollRequestSchema.safeParse({ kind: 'ironangels', label: 'x', d6: 31 }).success);
    const req = rollRequestSchema.parse({ kind: 'ironangels', label: 'x', d6: 0 });
    assert.throws(() => performRoll(req, createRng()), RollError);
  });

  it('describes a roll in Polish and English with the pushes and their cost', () => {
    const req = rollRequestSchema.parse({ kind: 'ironangels', label: 'Celność', d6: 4, power: [12], strain: 'physical', parts: { attribute: 3, skill: 2, modifier: -1 } });
    const r = performRoll(req, scripted([6, 6, 1, 1, 12]));
    assert.equal(r.kind, 'ironangels');
    const pl = describeRoll(r, 'pl');
    assert.equal(pl.headline, '6 sukcesów');
    assert.match(pl.detail, /Cecha 3 \+ Umiejętność 2 − 1 mod\./);
    assert.match(pl.detail, /12\/k12/);
    if (r.kind !== 'ironangels') return;
    const pushed = { ...pushIronAngels(r, scripted([1, 1, 1, 1, 2]))!, label: r.label };
    assert.equal(describeRoll(pushed, 'pl').headline, 'Porażka');
    assert.match(describeRoll(pushed, 'pl').detail, /\+1 obrażenie fizyczne/);
    assert.match(describeRoll(pushed, 'en').detail, /\+1 physical damage/);
    const five = { ...pushed, pushes: 5 };
    assert.match(describeRoll(five, 'pl').detail, /Forsowanie nr 5: razem \+5 obrażeń fizycznych/);
  });

  it('a Determination Point adds a success that stays through a push (p. 28)', () => {
    const r = rollIronAngels({ d6: 2, power: [], strain: 'physical', maxPushes: 1, auto: 1 }, scripted([1, 6]));
    assert.equal(r.successes, 2);
    const p = pushIronAngels(r, scripted([1, 1]))!;
    assert.equal(p.successes, 1);
    assert.match(describeRoll({ ...p, label: 'x' } as never, 'pl').detail, /Punkt Determinacji: \+1 sukces/);
  });

  it('works out the damage of an attack: Base Damage, and again for every Critical Hit, at most three (p. 44)', () => {
    assert.deepEqual(iaAttackDamage(0, 4), { hits: 0, damage: 0 });
    assert.deepEqual(iaAttackDamage(1, 4), { hits: 0, damage: 4 });
    assert.deepEqual(iaAttackDamage(3, 4), { hits: 2, damage: 12 });
    assert.deepEqual(iaAttackDamage(9, 4), { hits: 3, damage: 16 });
  });

  it('maps a Critical Threshold to its row of the table (p. 46)', () => {
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 9, -1].map(iaCriticalRow), [0, 1, 1, 3, 4, 5, 6, 6, 0]);
    const r = { ...rollIronAngels({ d6: 2, power: [], strain: 'physical', maxPushes: 1, damage: 5 }, scripted([8 - 2, 6])), label: 'x' };
    assert.equal(r.successes, 2);
    assert.match(describeRoll(r as never, 'pl').detail, /Obrażenia: 10 \(Bazowe 5, 1 Trafienie Krytyczne\)/);
    const miss = { ...rollIronAngels({ d6: 1, power: [], strain: 'physical', maxPushes: 1, damage: 5 }, scripted([1])), label: 'x' };
    assert.match(describeRoll(miss as never, 'en').detail, /A miss/);
  });
});
