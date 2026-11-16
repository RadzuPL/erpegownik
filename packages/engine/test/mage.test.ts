import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { CardEvaluator, sanitizeValues, systemSchema, templateSchema, validateTemplate, type Labels } from '../src';

const dir = join(fileURLToPath(new URL('.', import.meta.url)), '../../../templates/mage');
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
const template = templateSchema.parse(read('handbook.json'));
const labels: Record<string, Labels> = { pl: read('handbook.pl.json'), en: read('handbook.en.json') };

describe('mage handbook template', () => {
  it('matches the schemas and passes static validation', () => {
    assert.equal(systemSchema.parse(read('system.json')).id, 'mage');
    assert.deepEqual(validateTemplate(template), []);
  });

  it('has every label in Polish and English, including group titles', () => {
    const needed: string[] = [];
    for (const s of template.sections) {
      needed.push(`section.${s.id}`);
      if (s.tab) needed.push(`tab.${s.tab}`);
      for (const f of s.fields) {
        needed.push(f.id);
        if (f.type === 'tug') needed.push(f.other);
        if (f.group && !['power', 'health'].includes(f.group)) needed.push(`group.${f.group}`);
        if (f.type === 'table') for (const c of f.columns) needed.push(`${f.id}.${c.id}`);
      }
    }
    for (const loc of ['pl', 'en']) {
      assert.deepEqual(needed.filter((k) => !labels[loc]![k]), [], `missing ${loc} labels`);
    }
  });

  it('every value field has a description for the tooltip, and every automatic one says how it is worked out (PL and EN)', () => {
    const fields = template.sections.flatMap((s) => s.fields);
    const described = fields
      .filter((f) => f.type === 'number' || f.type === 'skill' || f.type === 'dots' || f.type === 'computed' || f.type === 'tug')
      .flatMap((f) => (f.type === 'tug' ? [{ id: f.id }, { id: f.other }] : [{ id: f.id }]));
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

  it('has the sheet of the handbook (p. 296): 9 attributes, 33 abilities, 9 spheres, 7 health levels', () => {
    const fields = template.sections.flatMap((s) => s.fields);
    const count = (ids: string[]) => ids.length;
    assert.equal(count(['strength', 'dexterity', 'stamina', 'charisma', 'manipulation', 'appearance', 'perception', 'intelligence', 'wits'].filter((id) => fields.some((f) => f.id === id))), 9);
    assert.equal(fields.filter((f) => /^[tsk]_/.test(f.id)).length, 33);
    assert.equal(fields.filter((f) => f.id.startsWith('sph_')).length, 9);
    assert.equal(fields.filter((f) => /^hl_\d$/.test(f.id)).length, 7);
  });
});

describe('mage card calculations', () => {
  const empty = new CardEvaluator(template, {});

  it('starting values (book p. 86-87): every attribute 1, Arete 1, Willpower 5, current Willpower follows it', () => {
    for (const id of ['strength', 'wits', 'appearance']) assert.equal(empty.value(id), 1);
    assert.equal(empty.value('arete'), 1);
    assert.equal(empty.value('willpower'), 5);
    assert.equal(empty.value('willpower_points'), 5);
    assert.equal(new CardEvaluator(template, { willpower: 7 }).value('willpower_points'), 7);
    const spent = new CardEvaluator(template, { willpower: 7, willpower_points: 3 });
    assert.equal(spent.value('willpower_points'), 3);
    assert.equal(spent.isOverridden('willpower_points'), true);
  });

  it('abilities and spheres start empty', () => {
    assert.equal(empty.value('t_brawl'), null);
    assert.equal(empty.value('sph_prime'), null);
  });

  it('wound penalty follows the lowest health level marked (book p. 139)', () => {
    const penalty = (marked: number) => {
      const values: Record<string, boolean> = {};
      for (let i = 1; i <= marked; i++) values[`hl_${i}`] = true;
      return new CardEvaluator(template, values).value('wound_penalty');
    };
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(penalty), [0, 0, -1, -1, -2, -2, -5, -5]);
  });

  it('a Sphere may not be higher than Arete (book p. 87): the margin goes negative', () => {
    assert.equal(new CardEvaluator(template, {}).value('arete_margin'), 1);
    assert.equal(new CardEvaluator(template, { arete: 3, sph_life: 2, sph_forces: 3 }).value('arete_margin'), 0);
    assert.equal(new CardEvaluator(template, { arete: 3, sph_life: 4 }).value('arete_margin'), -1);
  });
});

describe('mage input limits', () => {
  it('keeps traits inside the scales of the book', () => {
    const { values, errors } = sanitizeValues(template, {
      strength: 0, wits: 9, // attributes 1-5 (p. 86)
      t_brawl: -2, k_lore: 8, // abilities 0-5
      sph_mind: 9, // spheres 0-5
      arete: 15, willpower: 0, willpower_points: 12, // Arete and Willpower 1-10 (p. 87)
      quintessence: 25,
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(values, {
      strength: 1, wits: 5, t_brawl: 0, k_lore: 5, sph_mind: 5, arete: 10, willpower: 1, willpower_points: 10, quintessence: 20,
    });
  });

  it('stores health levels and background rows', () => {
    const { values, errors } = sanitizeValues(template, {
      hl_1: true, hl_2: true, hl_3: false,
      backgrounds: [{ bg_name: 'Mentor', bg_rating: 3 }, { bg_name: '' }],
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(values, { hl_1: true, hl_2: true, backgrounds: [{ bg_name: 'Mentor', bg_rating: 3 }] });
  });
});

describe('mage: Quintessence and Paradox on one line', () => {
  const run = (input: Record<string, unknown>) => sanitizeValues(template, input);

  it('lets them share the line, from its two ends', () => {
    assert.deepEqual(run({ quintessence: 8, paradox: 12 }).values, { quintessence: 8, paradox: 12 });
    assert.deepEqual(run({ quintessence: 0, paradox: 20 }).values, { paradox: 20 });
  });

  it('never lets them take more than the line: the second is cut to what is left, and the save still works', () => {
    const r = run({ quintessence: 15, paradox: 10 });
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.values, { quintessence: 15, paradox: 5 });
    assert.deepEqual(run({ quintessence: 25, paradox: 3 }).values, { quintessence: 20 });
  });

  it('answers wrong types as errors, like any number', () => {
    assert.equal(run({ quintessence: 'many' }).errors.length, 1);
    assert.equal(run({ paradox: {} }).errors.length, 1);
  });

  it('the second value is an ordinary number for formulas', () => {
    const ev = new CardEvaluator(template, { quintessence: 3, paradox: 4 });
    assert.equal(ev.value('quintessence'), 3);
    assert.equal(ev.value('paradox'), 4);
  });
});

describe('mage: temporary dots of an attribute', () => {
  it('are stored next to the attribute, from 0 to 5, and only when above 0', () => {
    const r = sanitizeValues(template, { intelligence: 3, intelligence_temp: 2, wits_temp: 9, strength_temp: 0, dexterity_temp: 'x' });
    assert.deepEqual(r.errors, ['dexterity_temp: expected a number']);
    assert.deepEqual(r.values, { intelligence: 3, intelligence_temp: 2, wits_temp: 5 });
  });

  it('count in a pool on top of the rating, and only for attributes that have them', () => {
    const ev = new CardEvaluator(template, { intelligence: 3, intelligence_temp: 2, t_brawl: 2, t_brawl_temp: 4 });
    assert.equal(ev.value('intelligence'), 3);
    assert.equal(ev.tempDots('intelligence'), 2);
    assert.equal(ev.effectiveDots('intelligence'), 5);
    assert.equal(ev.effectiveDots('t_brawl'), 2, 'an ability has no temporary dots');
    assert.equal(ev.effectiveDots('wits'), 1, 'the base of an attribute is 1');
  });
});

describe('mage: backgrounds, merits and flaws', () => {
  it('rates a background in dots (0-5) and keeps its description', () => {
    const r = sanitizeValues(template, {
      backgrounds: [{ bg_name: 'Mentor', bg_rating: 9, bg_description: 'Stary mag z Bostonu.' }, { bg_name: 'Awatar', bg_rating: 3 }],
    });
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.values['backgrounds'], [{ bg_name: 'Mentor', bg_rating: 5, bg_description: 'Stary mag z Bostonu.' }, { bg_name: 'Awatar', bg_rating: 3 }]);
  });

  it('keeps any number of merits and flaws, each with a name and a description', () => {
    const r = sanitizeValues(template, {
      merits: [{ merit_name: 'Zmysł kierunku', merit_text: 'Zawsze wie, gdzie jest północ.' }, { merit_name: 'Bogaty wuj' }],
      flaws: [{ flaw_name: 'Lęk wysokości', flaw_text: 'x'.repeat(5000) }],
    });
    assert.deepEqual(r.errors, []);
    assert.equal((r.values['merits'] as unknown[]).length, 2);
    assert.equal((r.values['flaws'] as Array<Record<string, string>>)[0]!.flaw_text!.length, 5000);
    assert.equal(sanitizeValues(template, { flaws: [{ flaw_name: 'a', flaw_text: 'x'.repeat(5001) }] }).errors.length, 1);
  });

  it('has the age of the character among the details', () => {
    assert.deepEqual(sanitizeValues(template, { age: 'ok. 30 (wygląda na 25)' }).values, { age: 'ok. 30 (wygląda na 25)' });
  });
});

describe('mage: what each Sphere and each of its dots allows', () => {
  const spheres = ['time', 'spirit', 'entropy', 'correspondence', 'matter', 'prime', 'forces', 'mind', 'life'];

  it('has a description and a list of texts for every Sphere, in a section of nine small tabs', () => {
    const sec = template.sections.find((s) => s.id === 'sphere_abilities')!;
    assert.equal(sec.layout, 'tabs');
    assert.deepEqual(sec.fields.map((f) => f.group), spheres.flatMap((k) => [`spw_${k}`, `spw_${k}`]));
    for (const k of spheres) {
      const levels = sec.fields.find((f) => f.id === `spw_${k}_levels`);
      assert.ok(levels && levels.type === 'levels' && levels.of === `sph_${k}` && levels.max === 5, k);
    }
  });

  it('keeps a text per dot, drops the empty ones at the end, and refuses what is not a list of texts', () => {
    const run = (v: unknown) => sanitizeValues(template, { spw_life_levels: v });
    assert.deepEqual(run(['Czuje życie.', '', 'Leczy rany.', '', '']).values, { spw_life_levels: ['Czuje życie.', '', 'Leczy rany.'] });
    assert.deepEqual(run(['', '']).values, {});
    assert.equal(run('text').errors.length, 1);
    assert.equal(run([1]).errors.length, 1);
    assert.equal(run(['a', 'b', 'c', 'd', 'e', 'f']).errors.length, 1, 'no more than five');
    assert.equal(run(['x'.repeat(5001)]).errors.length, 1);
    assert.deepEqual(sanitizeValues(template, { spw_life: 'Sfera Życia: ...' }).values, { spw_life: 'Sfera Życia: ...' });
  });

  it('keeps the texts of dots above the rating (they are only not shown)', () => {
    const r = sanitizeValues(template, { sph_life: 1, spw_life_levels: ['a', 'b', 'c'] });
    assert.deepEqual(r.values, { sph_life: 1, spw_life_levels: ['a', 'b', 'c'] });
  });

  it('is checked: a levels field must point at a dots field, and a tabs layout needs groups', () => {
    const bad = JSON.parse(JSON.stringify(read('handbook.json')));
    bad.sections.find((s: { id: string }) => s.id === 'sphere_abilities').fields[1].of = 'name';
    assert.ok(validateTemplate(templateSchema.parse(bad)).some((e) => e.includes('is not a dots field')));
    const bad2 = JSON.parse(JSON.stringify(read('handbook.json')));
    delete bad2.sections.find((s: { id: string }) => s.id === 'sphere_abilities').fields[0].group;
    assert.ok(validateTemplate(templateSchema.parse(bad2)).some((e) => e.includes('needs a group')));
  });
});

describe('mage: the attribute that usually goes with an ability', () => {
  it('is named for every ability and points at an attribute of the pool', () => {
    const fields = template.sections.flatMap((s) => s.fields);
    const attributes = new Set(fields.filter((f) => f.type === 'dots' && f.pool === 'attribute').map((f) => f.id));
    const abilities = fields.filter((f) => f.type === 'dots' && f.pool === 'ability');
    assert.equal(abilities.length, 33);
    for (const f of abilities) assert.ok(f.type === 'dots' && f.defaultAttribute && attributes.has(f.defaultAttribute), `${f.id}`);
  });
});
