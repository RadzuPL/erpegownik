import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import {
  CardEvaluator,
  deltaGreenBonuses,
  deltaGreenCreation,
  deltaGreenProblems,
  deltaGreenSanity,
  deltaGreenSkills,
  deltaGreenValues,
  emptyDeltaGreenChoice,
  type DeltaGreenChoice,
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

  it('refuses a sheet number for something the wizard does not show', () => {
    const bad = structuredClone(template) as typeof template;
    if (bad.creation?.kind !== 'deltagreen') throw new Error('no creation');
    bad.creation.numbers = { ...bad.creation.numbers, notes: 17 };
    assert.ok(validateTemplate(bad).some((e) => e.includes('creation.numbers: "notes"')));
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

describe('Delta Green: the creation wizard (starter pp. 16-19)', () => {
  const c = deltaGreenCreation(template)!;
  const stats = { str: 11, con: 10, dex: 10, int: 15, pow: 14, cha: 12 };
  const agent = (over: Partial<DeltaGreenChoice> = {}): DeltaGreenChoice => ({
    ...emptyDeltaGreenChoice(),
    profession: 'federal_agent',
    options: [3],
    specs: { o3: 'hiszpański' },
    array: 1,
    stats,
    bonuses: ['sk_dodge', 'sk_dodge', 'sk_firearms', 'sk_humint', 'sk_occult', 'sk_persuade', 'sk_law', 'sk_psychotherapy'],
    bonds: ['Taylor, były mąż', 'Waite, partner', 'Matka'],
    ...over,
  });
  let n = 0;
  const extras = { name: 'Dana Cornwell', professionName: 'Agent Federalny', specText: (id: string) => labels.pl![`creation.spec.${id}`]!, rowId: () => `r${++n}` };

  it('has six professions with the Bonds of p. 17, three arrays and eight bonuses of 20 up to 80%', () => {
    assert.deepEqual(c.professions.map((p) => [p.id, p.bonds, p.choose]), [
      ['anthropologist', 4, 2], ['engineer', 3, 4], ['federal_agent', 3, 1], ['physician', 3, 2], ['scientist', 4, 3], ['special_forces', 2, 0],
    ]);
    assert.deepEqual(c.arrays.map((a) => a.reduce((x, y) => x + y, 0)), [72, 72, 72]);
    assert.deepEqual(c.bonus, { count: 8, points: 20, cap: 80 });
    for (const p of c.professions) for (const k of [`creation.profession.${p.id}`]) assert.ok(labels.pl![k] && labels.en![k], k);
    for (const tr of c.traumas) assert.ok(labels.pl![`creation.trauma.${tr.id}.desc`] && labels.en![`creation.trauma.${tr.id}.desc`]);
  });

  it('a complete Federal Agent has no problems; the profession values replace the bases and a language becomes an extra row', () => {
    assert.deepEqual(deltaGreenProblems(template, agent()), []);
    const sk = Object.fromEntries(deltaGreenSkills(template, agent()).map((s) => [s.key, s]));
    assert.equal(sk.sk_humint!.value, 60);
    assert.equal(sk.sk_unarmed_combat!.value, 60);
    assert.equal(sk.x0!.kind, 'language');
    assert.equal(sk.x0!.value, 50);
  });

  it('a bonus adds 20 but never past 80; what does not fit stays in the pool and a click that adds nothing is a problem', () => {
    const b = deltaGreenBonuses(template, agent({ bonuses: ['sk_unarmed_combat', 'sk_unarmed_combat'] }));
    assert.equal(b.levels.sk_unarmed_combat, 80);
    assert.equal(b.left, 160 - 20);
    assert.equal(b.wasted, 1);
    assert.ok(deltaGreenProblems(template, agent({ bonuses: ['sk_unarmed_combat', 'sk_unarmed_combat'] })).includes('bonus_cap'));
    assert.ok(deltaGreenProblems(template, agent({ bonuses: ['sk_dodge'] })).includes('bonus_left'));
  });

  it('checks the options, the typed fields, the statistics and the Bonds', () => {
    assert.ok(deltaGreenProblems(template, agent({ options: [] })).includes('options'));
    assert.ok(deltaGreenProblems(template, agent({ specs: {} })).includes('spec'));
    assert.ok(deltaGreenProblems(template, agent({ stats: { ...stats, str: 17 } })).includes('stats'));
    assert.ok(deltaGreenProblems(template, agent({ bonds: ['a', 'b'] })).includes('bonds'));
    // an option the profession already gives is refused (p. 17: "których jeszcze nie posiadasz")
    const anth: Partial<DeltaGreenChoice> = { profession: 'anthropologist', alts: { 0: 0 }, specs: { p3: 'łacina', p4: 'grecki' }, options: [0, 2], bonds: ['a', 'b', 'c', 'd'] };
    assert.ok(deltaGreenProblems(template, agent(anth)).includes('options'));
    assert.ok(!deltaGreenProblems(template, agent({ ...anth, options: [1, 2] })).includes('options'));
  });

  it('a second field of a named skill becomes a row: the Engineer has Craft (Electrician) on the sheet and two more Crafts as rows', () => {
    const sk = deltaGreenSkills(template, agent({ profession: 'engineer', options: [0, 2, 4, 5] }));
    assert.equal(sk.find((s) => s.key === 'sk_craft')!.spec!.id, 'electrician');
    assert.deepEqual(sk.filter((s) => s.kind === 'craft').map((s) => [s.spec!.id, s.value]), [['mechanic', 30], ['microelectronics', 40]]);
  });

  it('writes the sheet: statistics, skills, rows, Bonds at CHA; a rookie keeps the worked-out SAN and BP', () => {
    const v = deltaGreenValues(template, agent(), extras);
    assert.equal(v.pow, 14);
    assert.equal(v.sk_dodge, 70);
    assert.equal(v.sk_humint, 80);
    assert.equal(v.sk_alertness, 50);
    assert.equal(v.sk_athletics, undefined, 'a skill at its base is not written');
    assert.deepEqual(v.bonds, [{ bond_name: 'Taylor, były mąż', bond_value: 12 }, { bond_name: 'Waite, partner', bond_value: 12 }, { bond_name: 'Matka', bond_value: 12 }]);
    assert.equal((v.extra_skills as Array<Record<string, unknown>>)[0]!.skill_name, 'hiszpański');
    assert.equal(v.san, undefined);
    const ev = new CardEvaluator(template, v);
    assert.equal(ev.value('san'), 70);
    assert.equal(ev.value('bp'), 56);
  });

  it('the traumas of a veteran (p. 19)', () => {
    const violence = deltaGreenValues(template, agent({ trauma: 'violence' }), extras);
    assert.equal(violence.cha, 9);
    assert.equal((violence.bonds as Array<Record<string, unknown>>)[0]!.bond_value, 9);
    assert.equal(violence.sk_occult, 40);
    assert.equal(violence.san, 65);
    assert.equal(violence.bp, 51);
    assert.equal(violence.violence_adapted, true);
    const captive = agent({ trauma: 'captivity' });
    assert.deepEqual(deltaGreenSanity(template, captive), { san: 65, bp: 54 });
    assert.equal(deltaGreenValues(template, captive, extras).pow, 11);
    const hard = agent({ trauma: 'hard_experience', traumaSkills: ['sk_alertness', 'sk_forensics', 'sk_occult', 'sk_drive'], dropBond: 2 });
    assert.deepEqual(deltaGreenProblems(template, hard), []);
    const hv = deltaGreenValues(template, hard, extras);
    assert.equal(hv.sk_alertness, 60);
    assert.equal(hv.sk_occult, 50, 'Occult +10 from the bonus step, +10 from the trauma, +10 as one of the four');
    assert.equal((hv.bonds as unknown[]).length, 2);
    assert.ok(deltaGreenProblems(template, agent({ trauma: 'hard_experience', traumaSkills: ['sk_unnatural', 'sk_forensics', 'sk_occult', 'sk_drive'], dropBond: 0 })).includes('trauma_skills'));
    const un = deltaGreenValues(template, agent({ trauma: 'unnatural' }), { ...extras, disorderText: 'zaburzenie' });
    assert.equal(un.san, 56);
    assert.equal(un.bp, 42);
    assert.equal(un.sk_unnatural, 10);
    assert.equal(un.disorders, 'zaburzenie');
    assert.equal(new CardEvaluator(template, un).value('san_max'), 89);
  });
});
