import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { CardEvaluator, fifthOf, halfOf, sanitizeValues, systemSchema, templateSchema, validateTemplate, type Labels } from '../src';

const dir = join(fileURLToPath(new URL('.', import.meta.url)), '../../../templates/coc7');
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));

const template = templateSchema.parse(read('modern.json'));
const labels: Record<string, Labels> = { pl: read('modern.pl.json'), en: read('modern.en.json') };

describe('coc7 modern template', () => {
  it('matches the schemas', () => {
    assert.equal(systemSchema.parse(read('system.json')).variants[0]!.file, 'modern');
  });

  it('passes static validation (ids, formulas, cycles)', () => {
    assert.deepEqual(validateTemplate(template), []);
  });

  it('has a label for every field, section, column and text key in PL and EN', () => {
    const needed: string[] = [];
    for (const s of template.sections) {
      needed.push(`section.${s.id}`);
      if (s.tab) needed.push(`tab.${s.tab}`);
      for (const f of s.fields) {
        needed.push(f.id);
        if (f.type === 'table') {
          for (const c of f.columns) {
            needed.push(`${f.id}.${c.id}`);
            if (c.type === 'choice') for (const o of c.options) needed.push(`${f.id}.${c.id}.${o}`);
          }
          for (const r of f.fixedRows ?? []) {
            for (const cell of Object.values(r.cells)) if (cell.textKey) needed.push(cell.textKey);
          }
        }
      }
    }
    for (const loc of ['pl', 'en']) {
      const missing = needed.filter((k) => !labels[loc]![k]);
      assert.deepEqual(missing, [], `missing ${loc} labels`);
    }
  });

  it('every value field has a description for the tooltip, and every automatic one says how it is worked out (PL and EN)', () => {
    const fields = template.sections.flatMap((s) => s.fields);
    const described = fields.filter((f) => f.type === 'number' || f.type === 'skill' || f.type === 'dots' || f.type === 'computed');
    const automatic = fields.filter((f) => ('formula' in f && f.formula) || f.type === 'computed' || (f.type === 'number' && f.base !== undefined && f.id.endsWith('_max')));
    for (const loc of ['pl', 'en']) {
      assert.deepEqual(described.map((f) => `${f.id}.desc`).filter((k) => !labels[loc]![k]), [], `missing ${loc} descriptions`);
      assert.deepEqual(automatic.map((f) => `${f.id}.how`).filter((k) => !labels[loc]![k]), [], `missing ${loc} calculation notes`);
    }
    // a text that is to be shown in a bubble stays short
    for (const loc of ['pl', 'en']) {
      const long = Object.entries(labels[loc]!).filter(([k, v]) => /\.(desc|how)$/.test(k) && v.length > 320);
      assert.deepEqual(long.map(([k]) => k), [], `too long in ${loc}`);
    }
  });

  it('has the 47 skills of the printed sheet plus Ride (a standard skill the sheet leaves out, book p. 61)', () => {
    const skills = template.sections.flatMap((s) => s.fields).filter((f) => f.type === 'skill');
    assert.equal(skills.length, 48);
    assert.ok(skills.some((f) => f.id === 'sk_ride' && f.base === 5));
  });
});

describe('coc7 card calculations', () => {
  const values = { str: 50, con: 60, siz: 65, dex: 70, pow: 55, edu: 80, age: 45 };
  const ev = new CardEvaluator(template, values);

  it('derives points from characteristics', () => {
    assert.equal(ev.value('hp_max'), 12);
    assert.equal(ev.value('mp_max'), 11);
    assert.equal(ev.value('san_start'), 55);
    assert.equal(ev.value('san_max'), 99);
    assert.equal(ev.value('luck_max'), 99);
  });

  it('major wound threshold is half of max HP rounded up (book p. 132: 15 HP -> 8 damage)', () => {
    assert.equal(ev.value('major_wound_threshold'), 6);
    assert.equal(new CardEvaluator(template, { ...values, hp_max: 15 }).value('major_wound_threshold'), 8);
    assert.equal(new CardEvaluator(template, {}).value('major_wound_threshold'), null);
  });

  it('cash, assets and spending level follow Credit Rating (Table II, book p. 50, modern era)', () => {
    assert.equal(ev.value('spending'), 10);
    assert.equal(ev.value('cash_amount'), 10);
    assert.equal(ev.value('assets_amount'), 0);
    const cr40 = new CardEvaluator(template, { ...values, sk_credit_rating: 40 });
    assert.equal(cr40.value('cash_amount'), 1_600);
    assert.equal(cr40.value('assets_amount'), 40_000);
    assert.equal(cr40.value('spending'), 200);
    const rich = new CardEvaluator(template, { ...values, sk_credit_rating: 95 });
    assert.deepEqual([rich.value('cash_amount'), rich.value('assets_amount'), rich.value('spending')], [38_000, 3_800_000, 5_000]);
    const own = new CardEvaluator(template, { ...values, sk_credit_rating: 40, cash_amount: 123 });
    assert.equal(own.value('cash_amount'), 123);
    assert.equal(own.isOverridden('cash_amount'), true);
  });

  it('derives build, damage bonus and move', () => {
    assert.equal(ev.value('build'), 0);
    assert.equal(ev.value('damage_bonus'), '0');
    assert.equal(ev.value('move'), 7);
  });

  it('skills follow their base until typed over', () => {
    assert.equal(ev.value('sk_dodge'), 35);
    assert.equal(ev.value('sk_language_own'), 80);
    assert.equal(ev.value('sk_stealth'), 20);
    const typed = new CardEvaluator(template, { ...values, sk_dodge: 40, sk_stealth: 55 });
    assert.equal(typed.value('sk_dodge'), 40);
    assert.equal(typed.value('dodge'), 40);
    assert.equal(typed.value('sk_stealth'), 55);
    assert.equal(typed.isOverridden('sk_dodge'), true);
    assert.equal(ev.isOverridden('sk_dodge'), false);
  });

  it('computes thresholds', () => {
    assert.equal(halfOf(ev.value('sk_dodge')), 17);
    assert.equal(fifthOf(ev.value('sk_dodge')), 7);
    assert.equal(halfOf(null), null);
  });

  it('lets the user override a formula value (house rules)', () => {
    const house = new CardEvaluator(template, { ...values, hp_max: 15, sk_mythos: 12 });
    assert.equal(house.value('hp_max'), 15);
    assert.equal(house.isOverridden('hp_max'), true);
    assert.equal(house.value('san_max'), 87);
  });

  it('shows empty derived values while characteristics are missing', () => {
    const empty = new CardEvaluator(template, {});
    assert.equal(empty.value('hp_max'), null);
    assert.equal(empty.value('build'), null);
    assert.equal(empty.value('move'), null);
    assert.equal(empty.value('sk_stealth'), 20);
  });

  it('computes table rows, including the fixed unarmed row', () => {
    assert.deepEqual(
      pick(ev.row('weapons', { fixedId: 'unarmed' }), ['weapon', 'normal', 'hard', 'extreme', 'damage']),
      { weapon: 'weapon_unarmed', normal: 25, hard: 12, extreme: 5, damage: 'unarmed_damage' },
    );
    assert.deepEqual(
      pick(ev.row('weapons', { values: { weapon: 'Colt', normal: 60, damage: '1D10' } }), ['weapon', 'normal', 'hard', 'extreme']),
      { weapon: 'Colt', normal: 60, hard: 30, extreme: 12 },
    );
    assert.deepEqual(pick(ev.row('weapons', { values: {} }), ['normal', 'hard']), { normal: null, hard: null });
    assert.deepEqual(
      pick(ev.row('custom_skills', { values: { skill_name: 'Język: niemiecki', base: 1, value: 50 } }), ['half', 'fifth']),
      { half: 25, fifth: 10 },
    );
    assert.deepEqual(pick(ev.row('custom_skills', { values: { base: 5 } }), ['half', 'fifth']), { half: 2, fifth: 1 });
  });
});

function pick<T extends Record<string, unknown>>(o: T, keys: string[]) {
  return Object.fromEntries(keys.map((k) => [k, o[k]]));
}

describe('template validation catches mistakes', () => {
  const clone = () => structuredClone(template);

  it('unknown identifier', () => {
    const t = clone();
    const f = t.sections[1]!.fields.find((x) => x.id === 'move');
    if (f && f.type === 'number') f.formula = 'move(str, dex, siz, oldness)';
    assert.match(validateTemplate(t).join('\n'), /unknown identifier "oldness"/);
  });

  it('circular reference', () => {
    const t = clone();
    const a = t.sections[2]!.fields.find((x) => x.id === 'hp_max');
    const b = t.sections[2]!.fields.find((x) => x.id === 'mp_max');
    if (a && a.type === 'number') a.formula = 'mp_max + 1';
    if (b && b.type === 'number') b.formula = 'hp_max + 1';
    assert.match(validateTemplate(t).join('\n'), /Circular reference/);
  });

  it('duplicate ids and unknown functions', () => {
    const t = clone();
    t.sections[0]!.fields.push({ type: 'text', id: 'name' });
    const f = t.sections[1]!.fields.find((x) => x.id === 'move');
    if (f && f.type === 'number') f.formula = 'teleport(1)';
    const msg = validateTemplate(t).join('\n');
    assert.match(msg, /Duplicate field id "name"/);
    assert.match(msg, /unknown function "teleport"/);
  });
});

describe('coc7 weapons and named skills', () => {
  it('a weapon takes its attack value from the skill picked in the row, unless a number is typed', () => {
    const ev = new CardEvaluator(template, { sk_firearms_handgun: 45, sk_brawl: 60, weapons: [{ weapon: 'Glock', skill: 'sk_firearms_handgun' }, { skill: 'sk_firearms_handgun', normal: 30 }, {}, { skill: 'sk_nope' }] });
    const rows = [0, 1, 2, 3].map((i) => ev.row('weapons', { values: (ev.values['weapons'] as Array<Record<string, string | number>>)[i]! }));
    assert.deepEqual(rows.map((r) => r['normal']), [45, 30, null, null]);
    assert.deepEqual([rows[0]!['hard'], rows[0]!['extreme']], [22, 9]);
    assert.equal(rows[3]!['skill'], '', 'a choice that is not on the list counts as none');
    assert.equal(ev.row('weapons', { fixedId: 'unarmed' })['normal'], 60);
  });

  it('stores only the choices on the list, and the text next to a named skill', () => {
    const ok = sanitizeValues(template, { weapons: [{ skill: 'sk_throw', normal: 20 }], sk_language_other_name: 'angielski', sk_language_own_name: 'polski', sk_listen_name: 'x' });
    assert.deepEqual(ok.errors, []);
    assert.deepEqual(ok.values, { weapons: [{ skill: 'sk_throw', normal: 20 }], sk_language_other_name: 'angielski', sk_language_own_name: 'polski' });
    const bad = sanitizeValues(template, { weapons: [{ skill: 'sk_listen' }], sk_language_other_name: 'x'.repeat(61) });
    assert.equal(bad.errors.length, 2);
  });
});

describe('coc7 extra skills', () => {
  const rows = [
    { _id: 'aaa111', prefix: 'fighting', skill_name: 'Bicz', base: 10, value: 35 },
    { _id: 'bbb222', prefix: 'firearms', skill_name: 'Łuk', base: 10 },
    { _id: 'ccc333', prefix: 'science', skill_name: 'Fizyka', base: 1, value: 40 },
    { _id: 'ddd444', skill_name: 'Pływanie w nocy', base: 20 },
  ];

  it('lists them with the value they have now, and says which can be used with a weapon', () => {
    const ev = new CardEvaluator(template, { custom_skills: rows });
    assert.deepEqual(ev.extraSkills('custom_skills').map((x) => [x.ref, x.value, x.combat]), [
      ['custom_skills:aaa111', 35, true],
      ['custom_skills:bbb222', 10, true],
      ['custom_skills:ccc333', 40, false],
      ['custom_skills:ddd444', 20, true],
    ]);
  });

  it('a weapon set to one of them takes its value, and nothing when the skill is gone', () => {
    const ev = new CardEvaluator(template, { custom_skills: rows, weapons: [{ skill: 'custom_skills:aaa111' }, { skill: 'custom_skills:zzz999' }, { skill: 'custom_skills:bbb222', normal: 5 }] });
    const w = (ev.values['weapons'] as Array<Record<string, string | number>>).map((r) => ev.row('weapons', { values: r })['normal']);
    assert.deepEqual(w, [35, null, 5]);
  });

  it('keeps the row ids and the kinds, and nothing that does not look like them', () => {
    const ok = sanitizeValues(template, { custom_skills: [{ _id: 'aaa111', prefix: 'fighting', skill_name: 'Bicz' }, { _id: 'bad id!', skill_name: 'x' }], weapons: [{ skill: 'custom_skills:aaa111' }] });
    assert.deepEqual(ok.errors, []);
    assert.deepEqual(ok.values['custom_skills'], [{ prefix: 'fighting', skill_name: 'Bicz', _id: 'aaa111' }, { skill_name: 'x' }]);
    assert.deepEqual(ok.values['weapons'], [{ skill: 'custom_skills:aaa111' }]);
    assert.equal(sanitizeValues(template, { custom_skills: [{ prefix: 'wizardry' }] }).errors.length, 1);
    assert.equal(sanitizeValues(template, { weapons: [{ skill: 'evil:../x' }] }).errors.length, 1);
    // a table that has no row ids drops the key
    assert.deepEqual(sanitizeValues(template, { fellows: [{ investigator: 'x', _id: 'abc' }] }).values['fellows'], [{ investigator: 'x' }]);
  });
});

