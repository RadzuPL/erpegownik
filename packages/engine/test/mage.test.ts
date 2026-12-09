import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { CardEvaluator, sanitizeValues, systemSchema, templateSchema, upgradeValues, upgradeCard, xpPrice, validateTemplate, type Labels } from '../src';

const dir = join(fileURLToPath(new URL('.', import.meta.url)), '../../../templates/wod');
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
const template = templateSchema.parse(read('mage.json'));
const labels: Record<string, Labels> = { pl: read('mage.pl.json'), en: read('mage.en.json') };

describe('mage handbook template', () => {
  it('matches the schemas and passes static validation', () => {
    assert.equal(systemSchema.parse(read('system.json')).id, 'wod');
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
        if (f.type === 'health') for (let n = 1; n <= f.levels; n++) needed.push(`${f.id}.level.${n}`);
        if (f.type === 'health') for (let k = 1; k <= 3; k++) needed.push(`${f.id}.state.${k}`);
        if (f.type === 'table') for (const c of f.columns) if (c.type === 'choice') for (const o of c.options) needed.push(`${f.id}.${c.id}.${o}`);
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
    const health = fields.find((f) => f.id === 'health');
    assert.equal(health?.type === 'health' ? health.levels : 0, 7);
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
    const penalty = (marked: number) => new CardEvaluator(template, { health: Array.from({ length: marked }, () => 2) }).value('wound_penalty');
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(penalty), [0, 0, -1, -1, -2, -2, -5, -5]);
  });

  it('the penalty follows the deepest box marked, whatever the kind of damage', () => {
    assert.equal(new CardEvaluator(template, { health: [1, 1, 1, 1] }).value('wound_penalty'), -2);
    assert.equal(new CardEvaluator(template, { health: [3, 0, 0, 0, 0, 2] }).value('wound_penalty'), -5);
    assert.equal(new CardEvaluator(template, { health: [3] }).value('health'), 1);
  });

  it('experience: available is earned minus spent (the group keeps 115 / 93 / 22)', () => {
    assert.equal(new CardEvaluator(template, { xp_total: 115, xp_spent: 93 }).value('xp_available'), 22);
    assert.equal(new CardEvaluator(template, { xp_total: 10 }).value('xp_available'), 10);
  });

  it('the settings of the magic roll start at the values of the sheet and can be changed', () => {
    const ev = new CardEvaluator(template, { magic_vulgar: 5 });
    assert.deepEqual(['magic_coincidental', 'magic_vulgar', 'magic_quint_limit', 'magic_paradox_vulgar', 'magic_paradox_botch'].map((id) => ev.value(id)), [3, 5, 3, 1, 1]);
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
      health: [1, 2, 3, 0, 0],
      backgrounds: [{ bg_name: 'Mentor', bg_rating: 3 }, { bg_name: '' }],
      merits: [{ merit_name: 'Szczęście', merit_uses: 3, merit_uses_used: 1 }],
      conditions: [{ cond_name: 'Guz', cond_mod: 1, cond_when: 'skupienie', cond_always: true }],
      foci_list: [{ focus_sphere: 'forces', focus_item: 'Zippo', focus_lost: 1 }],
      talismans: [{ tal_name: 'Instrumentarium', tal_arete: 3, tal_quint: 4, tal_quint_max: 10 }],
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(values, {
      health: [1, 2, 3],
      backgrounds: [{ bg_name: 'Mentor', bg_rating: 3 }],
      merits: [{ merit_name: 'Szczęście', merit_uses: 3, merit_uses_used: 1 }],
      conditions: [{ cond_name: 'Guz', cond_mod: 1, cond_when: 'skupienie', cond_always: 1 }],
      foci_list: [{ focus_sphere: 'forces', focus_item: 'Zippo', focus_lost: 1 }],
      talismans: [{ tal_name: 'Instrumentarium', tal_arete: 3, tal_quint: 4, tal_quint_max: 10 }],
    });
  });

  it('refuses a health box that is not a kind of damage, and more boxes than levels', () => {
    assert.match(sanitizeValues(template, { health: [4] }).errors.join(), /health/);
    assert.match(sanitizeValues(template, { health: [1, 1, 1, 1, 1, 1, 1, 1] }).errors.join(), /too many/);
    assert.deepEqual(sanitizeValues(template, { health: [0, 0] }).values, {});
  });
});

describe('mage: the Initiative button', () => {
  it('rolls Wits + Alertness against the difficulty field of the sheet (4 by default, the table can change it)', () => {
    assert.deepEqual(template.presets, [{ id: 'initiative', attribute: 'wits', ability: 't_alertness', difficulty: 4, difficultyFrom: 'init_difficulty' }]);
    assert.equal(new CardEvaluator(template, {}).value('init_difficulty'), 4);
    assert.ok(labels['pl']!['preset.initiative'] && labels['en']!['preset.initiative']);
  });

  it('a preset that names something that is not a trait of the pool is refused', () => {
    const bad = { ...template, presets: [{ id: 'x', attribute: 'arete', ability: 'sph_time', difficulty: 6 }] };
    assert.equal(validateTemplate(bad).length, 2);
  });
});

describe('mage: old sheets are brought to version 4', () => {
  it('seven ticks become lethal damage in the same places, experience becomes experience earned', () => {
    const up = upgradeValues('mage-handbook', 3, { name: 'Rayan', hl_1: true, hl_2: true, hl_5: true, experience: 22, arete: 3 });
    assert.deepEqual(up, { name: 'Rayan', health: [2, 2, 0, 0, 2], xp_total: 22, arete: 3 });
    const { values, errors } = sanitizeValues(template, up);
    assert.deepEqual(errors, []);
    assert.equal(new CardEvaluator(template, values).value('wound_penalty'), -2);
    assert.equal(new CardEvaluator(template, values).value('xp_available'), 22);
  });

  it('leaves a current sheet and other templates alone', () => {
    assert.deepEqual(upgradeValues('mage-handbook', 4, { hl_1: true }), { hl_1: true });
    assert.deepEqual(upgradeValues('coc7-modern', 1, { experience: 3 }), { experience: 3 });
    assert.deepEqual(upgradeValues('mage-handbook', 3, { name: 'x' }), { name: 'x' });
  });
});

describe('mage: the layout of version 5', () => {
  it('five tabs in the order of play: the character, the traits, magic, magical abilities, the history', () => {
    const tabs: string[] = [];
    for (const sec of template.sections) if (!tabs.includes(sec.tab ?? sec.id)) tabs.push(sec.tab ?? sec.id);
    assert.deepEqual(tabs, ['character', 'traits', 'magic', 'sphere_abilities', 'story']);
    const health = template.sections.find((sec) => sec.id === 'health_section');
    assert.equal(health?.beside, true, 'health stands beside Arete and Willpower');
  });

  it('Arete and permanent Willpower are rolled alone; the current Willpower has as many dots as the permanent', () => {
    const f = (id: string) => template.sections.flatMap((sec) => sec.fields).find((x) => x.id === id) as { pool?: string; maxFrom?: string; type: string };
    assert.equal(f('arete').pool, 'single');
    assert.equal(f('willpower').pool, 'single');
    assert.equal(f('willpower').type, 'number');
    assert.equal(f('willpower_points').maxFrom, 'willpower');
  });

  it('no box for the Avatar, the foci notes or the old notes tab; Nature and Demeanor have descriptions', () => {
    const ids = template.sections.flatMap((sec) => sec.fields.map((x) => x.id));
    for (const gone of ['avatar_desc', 'foci']) assert.ok(!ids.includes(gone), gone);
    for (const kept of ['specialties', 'nature_desc', 'demeanor_desc', 'foci_list', 'backgrounds']) assert.ok(ids.includes(kept), kept);
  });

  it('an old card file: the Avatar becomes a Background row, the foci notes a note', () => {
    const up = upgradeCard('mage-handbook', 3, { name: 'R', hl_1: true, avatar_desc: 'Płomień', foci: 'Różdżka', backgrounds: [{ bg_name: 'Awatar', bg_rating: 3 }] });
    assert.deepEqual(up.values, { name: 'R', health: [2], backgrounds: [{ bg_name: 'Avatar', bg_rating: 3, bg_description: 'Płomień' }] });
    assert.deepEqual(up.notes, [{ title: 'Rekwizyty (notatki z karty)', body: 'Różdżka' }]);
    assert.deepEqual(sanitizeValues(template, up.values).errors, []);
  });
});

describe('mage: version 6', () => {
  const price = (values: Record<string, unknown>, field: string) => xpPrice(template, new CardEvaluator(template, values), field);

  it('experience costs as in the handbook table: new Ability 3, Knowledge x1, Talent/Skill x2, Attribute x4, Willpower x1, Arete x8', () => {
    assert.equal(price({}, 'k_occult')?.xp, 3);
    assert.equal(price({ k_occult: 2 }, 'k_occult')?.xp, 2);
    assert.equal(price({}, 't_alertness')?.xp, 3);
    assert.equal(price({ t_alertness: 2 }, 't_alertness')?.xp, 4);
    assert.equal(price({ wits: 3 }, 'wits')?.xp, 12);
    assert.equal(price({}, 'willpower')?.xp, 5, 'Willpower 5 by default costs 5');
    assert.equal(price({ arete: 3 }, 'arete')?.xp, 24);
  });

  it('a new Sphere 10, the Sphere of the Tradition x7, others x8; nothing above the maximum', () => {
    assert.equal(price({}, 'sph_forces')?.xp, 10);
    assert.equal(price({ sph_forces: 2 }, 'sph_forces')?.xp, 16);
    const aff = price({ sph_forces: 2, affinity_sphere: 'forces' }, 'sph_forces');
    assert.equal(aff?.xp, 14);
    assert.equal(aff?.affinity, true);
    assert.equal(price({ sph_forces: 5 }, 'sph_forces')?.xp, null);
    assert.equal(price({ sph_forces: 2 }, 'sph_forces')?.freebie, 7);
  });

  it('the names of Nature and Demeanor are shown twice and stored once; the Tradition Sphere is one of the nine', () => {
    const { values, errors } = sanitizeValues(template, { nature: 'Wizjoner', nature_name: 'inny', affinity_sphere: 'mind' });
    assert.deepEqual(errors, []);
    assert.deepEqual(values, { nature: 'Wizjoner', affinity_sphere: 'mind' });
    assert.deepEqual(sanitizeValues(template, { affinity_sphere: 'cooking' }).errors, ['affinity_sphere: not one of the choices']);
  });

  it('an old card file gets the Background spelled Avatar', () => {
    const up = upgradeCard('mage-handbook', 5, { backgrounds: [{ bg_name: 'Awatar', bg_rating: 2 }, { bg_name: 'Mentor' }] });
    assert.deepEqual(up.values['backgrounds'], [{ bg_name: 'Avatar', bg_rating: 2 }, { bg_name: 'Mentor' }]);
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
    const bad = JSON.parse(JSON.stringify(read('mage.json')));
    bad.sections.find((s: { id: string }) => s.id === 'sphere_abilities').fields[1].of = 'name';
    assert.ok(validateTemplate(templateSchema.parse(bad)).some((e) => e.includes('is not a dots field')));
    const bad2 = JSON.parse(JSON.stringify(read('mage.json')));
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
