import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import {
  CardEvaluator,
  canAct,
  canPush,
  canSpendLuck,
  deltaGreenLevel,
  describeRoll,
  performRoll,
  rollPercentile,
  strengthDamageFor,
  systemSchema,
  templateSchema,
  validateTemplate,
  withDamageBonus,
  type Labels,
  type Rng,
} from '../src';

const dir = join(fileURLToPath(new URL('.', import.meta.url)), '../../../templates/deltagreen');
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
const template = templateSchema.parse(read('agent.json'));
const labels: Record<string, Labels> = { pl: read('agent.pl.json'), en: read('agent.en.json') };
const fields = template.sections.flatMap((s) => s.fields);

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

describe('Delta Green: the percentile test (starter p. 33)', () => {
  it('a success at or under the value, a critical on a double or 01, a fumble on a failed double or 00', () => {
    assert.equal(deltaGreenLevel(40, 40), 'regular');
    assert.equal(deltaGreenLevel(41, 40), 'fail');
    assert.equal(deltaGreenLevel(1, 40), 'critical');
    assert.equal(deltaGreenLevel(33, 40), 'critical');
    assert.equal(deltaGreenLevel(44, 40), 'fumble');
    assert.equal(deltaGreenLevel(100, 99), 'fumble');
    assert.equal(deltaGreenLevel(1, 0), 'fail', '01 is a critical only when it is a success');
    assert.equal(deltaGreenLevel(10, 40), 'regular', '10 is not a double');
    assert.equal(deltaGreenLevel(99, 99), 'critical');
  });

  it('rolls the tens and the units die, 00 and 0 are 100, and the modifier moves the value', () => {
    const r = rollPercentile({ kind: 'percentile', label: 'Czujność', target: 50, rules: 'dg', modifier: 20 }, scripted([6, 6]));
    assert.equal(r.roll, 66);
    assert.equal(r.level, 'critical', '66 under 70 is a critical success');
    assert.equal(r.target, 50);
    assert.equal(r.modifier, 20);
    const hundred = rollPercentile({ kind: 'percentile', label: 'x', target: 99, rules: 'dg' }, scripted([0, 0]));
    assert.equal(hundred.roll, 100);
    assert.equal(hundred.level, 'fumble');
  });

  it('ignores bonus dice, and nothing can be pushed or bought with Luck', () => {
    const r = rollPercentile({ kind: 'percentile', label: 'x', target: 30, rules: 'dg', dice: 2 }, scripted([5, 7]));
    assert.equal(r.dice, 0);
    assert.deepEqual(r.tens, [5]);
    assert.equal(r.level, 'fail');
    assert.equal(canPush(r), false);
    assert.equal(canSpendLuck(r), false);
    assert.equal(canAct(r), false);
  });

  it('says the result in its own words', () => {
    const r = rollPercentile({ kind: 'percentile', label: 'x', target: 50, rules: 'dg', modifier: -20 }, scripted([2, 5]));
    const pl = describeRoll(r, 'pl');
    assert.equal(pl.headline, '25/30 – Sukces');
    assert.match(pl.detail, /−20%/);
    assert.equal(describeRoll(r, 'en').headline, '25/30 – Success');
  });

  it('development adds 1D4 to a skill, never above 99', () => {
    const r = performRoll({ kind: 'development', label: 'Unik', value: 40, rules: 'dg' }, scripted([3]));
    assert.ok(r.kind === 'development');
    assert.equal(r.after, 43);
    assert.equal(r.improved, true);
    const top = performRoll({ kind: 'development', label: 'Unik', value: 98, rules: 'dg' }, scripted([4]));
    assert.ok(top.kind === 'development');
    assert.equal(top.after, 99);
    assert.equal(describeRoll(r, 'pl').headline, 'Rozwój +3 (1K4) → 43%');
  });
});

describe('the Delta Green system and its Agent sheet', () => {
  it('is listed with one sheet', () => {
    const system = systemSchema.parse(read('system.json'));
    assert.equal(system.id, 'deltagreen');
    assert.deepEqual(system.variants.map((v) => v.id), ['agent']);
  });

  it('matches the schema and passes static validation', () => {
    assert.deepEqual(validateTemplate(template), []);
  });

  it('has every label in Polish and English and a tooltip for every value field', () => {
    const needed: string[] = [];
    for (const s of template.sections) {
      needed.push(`section.${s.id}`);
      if (s.tab) needed.push(`tab.${s.tab}`);
      for (const f of s.fields) {
        needed.push(f.id);
        if (f.type === 'number' || f.type === 'skill' || f.type === 'computed') needed.push(`${f.id}.desc`);
        if (f.type === 'computed' || (f.type === 'number' && f.formula)) needed.push(`${f.id}.how`);
        if (f.type === 'table') for (const col of f.columns) needed.push(`${f.id}.${col.id}`);
      }
    }
    for (const loc of ['pl', 'en']) {
      assert.deepEqual(needed.filter((k) => !labels[loc]![k]), [], `missing ${loc} labels`);
      assert.deepEqual(Object.keys(labels[loc]!).sort(), Object.keys(labels[loc === 'pl' ? 'en' : 'pl']!).sort(), 'the two files have the same keys');
    }
  });

  it('has the 42 skills of the printed sheet with their base values, and Unnatural has no tick box', () => {
    const skills = fields.filter((f) => f.type === 'skill');
    assert.equal(skills.length, 42);
    const base = (id: string) => (fields.find((f) => f.id === id) as { base?: number }).base;
    assert.equal(base('sk_unarmed_combat'), 40);
    assert.equal(base('sk_athletics'), 30);
    assert.equal(base('sk_firearms'), 20);
    assert.equal(base('sk_unnatural'), 0);
    assert.equal((fields.find((f) => f.id === 'sk_unnatural') as { mark?: boolean }).mark, undefined);
    assert.ok(skills.filter((f) => f.id !== 'sk_unnatural').every((f) => (f as { mark?: boolean }).mark === true));
  });

  it('works out the derived attributes as the starter does (p. 16: STR 12, CON 13, POW 14 → 13 HP, 14 WP, 70 SAN, BP 56)', () => {
    const ev = new CardEvaluator(template, { str: 12, con: 13, pow: 14 });
    assert.equal(ev.value('hp_max'), 13);
    assert.equal(ev.value('hp'), 13);
    assert.equal(ev.value('wp_max'), 14);
    assert.equal(ev.value('wp'), 14);
    assert.equal(ev.value('san'), 70);
    assert.equal(ev.value('bp'), 56);
    assert.equal(ev.value('san_max'), 99);
    assert.equal(new CardEvaluator(template, { pow: 14, sk_unnatural: 12 }).value('san_max'), 87);
    assert.equal(new CardEvaluator(template, { pow: 14, san: 50, bp: 36 }).value('bp'), 36, 'a typed Breaking Point stays');
  });

  it('the Strength modifier to damage follows p. 35 and goes into the weapon damage', () => {
    assert.deepEqual([3, 4, 5, 8, 9, 12, 13, 16, 17, 18].map(strengthDamageFor), ['-2', '-2', '-1', '-1', '0', '0', '+1', '+1', '+2', '+2']);
    assert.equal(new CardEvaluator(template, { str: 14 }).value('damage_bonus'), '+1');
    assert.equal(withDamageBonus('1K4 − 1 + MO', '+1'), '1K4 − 1+1');
    assert.equal(withDamageBonus('1K4 − 1 + MO', '0'), '1K4 − 1');
  });
});
