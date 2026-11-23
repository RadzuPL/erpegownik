import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import {
  CardEvaluator,
  keplerArchetypeExtras,
  keplerCreation,
  keplerLevels,
  keplerPrintedSkills,
  keplerProblems,
  keplerSlotBase,
  keplerSpent,
  keplerValues,
  sanitizeValues,
  systemSchema,
  templateSchema,
  validateTemplate,
  type KeplerChoice,
  type Labels,
} from '../src';

const dir = join(fileURLToPath(new URL('.', import.meta.url)), '../../../templates/kepler');
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
const template = templateSchema.parse(read('character.json'));
const labels: Record<string, Labels> = { pl: read('character.pl.json'), en: read('character.en.json') };
const c = keplerCreation(template)!;
const fields = template.sections.flatMap((s) => s.fields);

const blank = (over: Partial<KeplerChoice> = {}): KeplerChoice => ({ archetype: 'soldier', traits: [], bought: [], points: {}, slots: {}, ...over });
const extras = { name: 'Ada', archetypeName: 'Żołnierz', skillNames: { biotech: 'Biotechnika', piloting: 'Pilotaż', space_piloting: 'Pilotaż Kosmos', law: 'Prawo' }, traitText: {}, equipment: 'Skafander', weapons: [{ name: 'Nóż' }] };

describe('the Kepler system and its character sheet', () => {
  it('is listed with one sheet', () => {
    const system = systemSchema.parse(read('system.json'));
    assert.equal(system.id, 'kepler');
    assert.deepEqual(system.variants.map((v) => v.id), ['character']);
  });

  it('matches the schema and passes static validation', () => {
    assert.deepEqual(validateTemplate(template), []);
  });

  it('has every label in Polish and English, a tooltip for every value field and the texts of the wizard', () => {
    const needed: string[] = [];
    for (const s of template.sections) {
      needed.push(`section.${s.id}`);
      if (s.tab) needed.push(`tab.${s.tab}`);
      for (const f of s.fields) {
        needed.push(f.id);
        if (f.type === 'number' || f.type === 'dots' || f.type === 'computed') needed.push(`${f.id}.desc`);
        if (f.type === 'computed' || (f.type === 'number' && f.formula)) needed.push(`${f.id}.how`);
        if (f.type === 'table') for (const col of f.columns) needed.push(`${f.id}.${col.id}`);
      }
    }
    for (const a of c.archetypes) needed.push(`creation.archetype.${a.id}`, `creation.archetype.${a.id}.desc`, `creation.archetype.${a.id}.kit`);
    for (const tr of c.traits) needed.push(`creation.trait.${tr.id}`, `creation.trait.${tr.id}.desc`);
    for (const e of c.extraSkills) needed.push(`creation.extra.${e}`);
    for (const f of c.firearms) needed.push(`creation.firearm.${f}`);
    for (const loc of ['pl', 'en']) {
      assert.deepEqual(needed.filter((k) => !labels[loc]![k]), [], `missing ${loc} labels`);
      assert.deepEqual(Object.keys(labels[loc]!).sort(), Object.keys(labels[loc === 'pl' ? 'en' : 'pl']!).sort(), 'the two files have the same keys');
      const long = Object.entries(labels[loc]!).filter(([k, v]) => /\.(desc|how)$/.test(k) && v.length > 320);
      assert.deepEqual(long.map(([k]) => k), [], `too long in ${loc}`);
    }
  });

  it('has the skills of the printed sheet: 5 basic at 3, 4 combat and 10 advanced at 2, and six places for extra skills printed 3, 3, 2, 2, 1, 1', () => {
    const level = (id: string) => (fields.find((f) => f.id === id) as { base?: number }).base;
    const printed = keplerPrintedSkills(template);
    assert.equal(printed.length, 19);
    assert.deepEqual(printed.slice(0, 5).map(level), [3, 3, 3, 3, 3]);
    assert.ok(printed.slice(5).every((id) => level(id) === 2));
    assert.deepEqual(c.slots.map((_, i) => keplerSlotBase(template, i)), [3, 3, 2, 2, 1, 1]);
  });

  it('works out Initiative from Perception and Agility, and starts the Pain Threshold at 3', () => {
    const ev = new CardEvaluator(template, {});
    assert.equal(ev.value('initiative'), 6);
    assert.equal(ev.value('pain_threshold'), 3);
    assert.equal(new CardEvaluator(template, { perception: 4, agility: 5 }).value('initiative'), 9);
    assert.equal(new CardEvaluator(template, { pain_mod: 1 }).value('pain_threshold'), 4);
    assert.equal(new CardEvaluator(template, { pain_threshold: 5 }).value('pain_threshold'), 5);
  });

  it('the maximum Vitality is Endurance and the maximum Willpower is Will; the current ones follow them until typed, and are lost and spent in play', () => {
    const ev = new CardEvaluator(template, {});
    assert.equal(ev.value('vitality_max'), 3);
    assert.equal(ev.value('willpower_max'), 3);
    assert.equal(ev.value('vitality'), 3);
    assert.equal(ev.value('willpower'), 3);
    const raised = new CardEvaluator(template, { endurance: 4, will: 5, vitality_mod: 2 });
    assert.equal(raised.value('vitality_max'), 6);
    assert.equal(raised.value('vitality'), 6);
    assert.equal(raised.value('willpower_max'), 5);
    const hurt = new CardEvaluator(template, { endurance: 4, vitality: 1, willpower: 0 });
    assert.equal(hurt.value('vitality'), 1);
    assert.equal(hurt.value('vitality_max'), 4);
    assert.equal(hurt.value('willpower'), 0, 'a typed zero is kept');
    assert.equal(hurt.value('willpower_max'), 3);
  });

  it('every skill only grows: the printed dots cannot be taken back', () => {
    const skills = fields.filter((f) => f.type === 'dots');
    assert.equal(skills.length, 19 + 6);
    assert.ok(skills.every((f) => f.type === 'dots' && f.grow === true));
    assert.ok(skills.every((f) => f.type === 'dots' && f.roll === true), 'every skill has a dice button');
    assert.equal(template.roll, 'kepler');
  });

  it('stores typed levels and cuts a level above six', () => {
    const ok = sanitizeValues(template, { strength: 4, extra1_name: 'Pilotaż', extra1: 4 });
    assert.deepEqual(ok.errors, []);
    assert.equal(ok.values.strength, 4);
    assert.equal(sanitizeValues(template, { strength: 7 }).values.strength, 6);
  });
});

describe('the Kepler creation', () => {
  it('has six archetypes of four distinct skills each, all known to the sheet or to the list of extra skills', () => {
    assert.equal(c.archetypes.length, 6);
    const printed = new Set(keplerPrintedSkills(template));
    for (const a of c.archetypes) {
      assert.equal(new Set(a.skills).size, 4);
      for (const s of a.skills) assert.ok(printed.has(s) || c.extraSkills.includes(s), `${a.id}: ${s}`);
    }
    assert.deepEqual(keplerArchetypeExtras(template, 'pilot'), ['piloting', 'space_piloting']);
    assert.deepEqual(keplerArchetypeExtras(template, 'medic'), ['biotech']);
    assert.deepEqual(keplerArchetypeExtras(template, 'soldier'), []);
  });

  it('puts the traits that replace each other into groups', () => {
    const group = (id: string) => c.traits.find((t) => t.id === id)?.group;
    assert.equal(group('authority'), group('empathy'));
    assert.equal(group('authority'), group('wit'));
    assert.equal(group('cowboy'), group('gunslinger'));
    assert.equal(group('tough'), group('inner_armour'));
    assert.equal(group('ego'), group('zen'));
    assert.equal(group('ego'), group('shaman'));
    assert.notEqual(group('authority'), group('ego'));
    assert.equal(group('lucky'), undefined);
  });

  it('an archetype raises its four skills by one level', () => {
    const lv = keplerLevels(template, blank());
    assert.equal(lv.long_arms, 3);
    assert.equal(lv.presence, 3);
    assert.equal(lv.endurance, 4);
    assert.equal(lv.agility, 4);
    assert.equal(lv.strength, 3);
    assert.equal(lv.short_arms, 2);
    assert.deepEqual(keplerProblems(template, blank()), []);
  });

  it('an extra skill of the archetype takes the level of its place, plus one', () => {
    const choice = blank({ archetype: 'pilot', slots: { piloting: 0, space_piloting: 2 } });
    const lv = keplerLevels(template, choice);
    assert.equal(lv.piloting, 4);
    assert.equal(lv.space_piloting, 3);
    assert.deepEqual(keplerProblems(template, choice), []);
    // without a place, or two in one place, it cannot be made
    assert.deepEqual(keplerProblems(template, blank({ archetype: 'pilot' })), ['slots']);
    assert.deepEqual(keplerProblems(template, blank({ archetype: 'pilot', slots: { piloting: 1, space_piloting: 1 } })), ['slots']);
  });

  it('the four free points go to any skill and nothing rises above level 4', () => {
    assert.deepEqual(keplerProblems(template, blank({ points: { short_arms: 2, unarmed: 2 } })), []);
    assert.equal(keplerSpent(template, blank({ points: { short_arms: 2, unarmed: 2 } })), 4);
    assert.deepEqual(keplerProblems(template, blank({ points: { short_arms: 2, unarmed: 2, strength: 1 } })), ['points']);
    // Endurance is 3 + 1 for the soldier = 4: one more is a fifth level
    assert.deepEqual(keplerProblems(template, blank({ points: { endurance: 1 } })), ['level']);
    assert.deepEqual(keplerProblems(template, blank({ points: { strength: 1 } })), []);
    assert.deepEqual(keplerProblems(template, blank({ points: { strength: 2 } })), ['level']);
    assert.deepEqual(keplerProblems(template, blank({ points: { nonsense: 1 } })), ['points']);
    assert.deepEqual(keplerProblems(template, blank({ points: { strength: -1 } })), ['points']);
  });

  it('writing a bought extra skill costs what the template says, and its level is that of the place plus the points', () => {
    const choice = blank({ bought: ['law'], slots: { law: 5 }, points: { law: 2 } });
    assert.equal(keplerSpent(template, choice), 2 + c.extraCost);
    assert.equal(keplerLevels(template, choice).law, 1 + 2);
    assert.deepEqual(keplerProblems(template, choice), []);
    // a skill of the sheet or of the archetype cannot be bought as an extra one
    assert.deepEqual(keplerProblems(template, blank({ archetype: 'medic', bought: ['biotech'], slots: { biotech: 0 } })), ['slots']);
    // too many points once the price is counted
    assert.deepEqual(keplerProblems(template, blank({ bought: ['law'], slots: { law: 0 }, points: { law: 1, strength: 1, unarmed: 1, short_arms: 1 } })), ['points']);
  });

  it('allows at most three traits, none twice, and not two of the same group', () => {
    assert.deepEqual(keplerProblems(template, blank({ traits: ['lucky', 'reflex', 'spec'] })), []);
    assert.deepEqual(keplerProblems(template, blank({ traits: ['lucky', 'reflex', 'spec', 'sapper'] })), ['traits']);
    assert.deepEqual(keplerProblems(template, blank({ traits: ['lucky', 'lucky'] })), ['traits']);
    assert.deepEqual(keplerProblems(template, blank({ traits: ['authority', 'empathy'] })), ['excluded']);
    assert.deepEqual(keplerProblems(template, blank({ traits: ['nope'] })), ['traits']);
    assert.deepEqual(keplerProblems(template, blank({ archetype: 'nope' })), ['archetype']);
  });

  it('writes only what was chosen into the new sheet', () => {
    const choice = blank({ archetype: 'pilot', traits: ['tough', 'lucky'], points: { unarmed: 1 }, slots: { piloting: 0, space_piloting: 3 } });
    const v = keplerValues(template, choice, {
      ...extras,
      archetypeName: 'Pilot',
      traitText: { tough: { name: 'Twardziel', effect: 'Przerzut Wytrzymałości.' }, lucky: { name: 'Farciarz', effect: '' } },
      weapons: [{ name: 'Nóż' }, { name: 'Strzelba', info: 'druk 3D' }],
    });
    assert.equal(v.name, 'Ada');
    assert.equal(v.archetype, 'Pilot');
    assert.equal(v.credits, 1000);
    assert.equal(v.pain_mod, 1);
    assert.equal(v.vitality_mod, 1);
    assert.equal(v.unarmed, 3);
    assert.equal(v.perception, 4, 'a basic skill the archetype raised is 3 + 1');
    assert.equal(v.software, 3);
    assert.equal(v.strength, undefined, 'a skill that stays at its printed level is not stored');
    assert.equal(v.extra1_name, 'Pilotaż');
    assert.equal(v.extra1, 4);
    assert.equal(v.extra4_name, 'Pilotaż Kosmos');
    assert.equal(v.extra4, 3);
    assert.deepEqual(v.traits, [{ trait_name: 'Twardziel', trait_effect: 'Przerzut Wytrzymałości.' }, { trait_name: 'Farciarz' }]);
    assert.deepEqual(v.weapons, [{ weapon_name: 'Nóż' }, { weapon_name: 'Strzelba', weapon_info: 'druk 3D' }]);
    assert.equal(v.vitality, undefined, 'the current Vitality and Willpower follow their maximum, so nothing is stored');
    assert.equal(v.willpower, undefined);
    assert.equal(new CardEvaluator(template, v as Record<string, unknown>).value('vitality_max'), 3 + 1, 'Endurance 3 and the +1 of Tough');
    assert.equal(new CardEvaluator(template, v as Record<string, unknown>).value('pain_threshold'), 4);
    const clean = sanitizeValues(template, v as Record<string, unknown>);
    assert.deepEqual(clean.errors, []);
  });

  it('keeps the Pain Threshold at its printed 3 when no trait changes it', () => {
    const v = keplerValues(template, blank({ traits: ['lucky'] }), extras);
    assert.equal(v.pain_mod, undefined);
    assert.equal(v.vitality_mod, undefined);
  });

  it('the Giant trait adds two to the maximum Vitality', () => {
    assert.equal(keplerValues(template, blank({ traits: ['giant'] }), extras).vitality_mod, 2);
    assert.equal(keplerValues(template, blank({ traits: ['tough', 'giant'] }), extras).vitality_mod, 3);
  });
});
