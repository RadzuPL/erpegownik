import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import {
  CardEvaluator,
  iaAttributeCap,
  iaGearPortMax,
  iaGearPortUsed,
  iaPool,
  iaProblems,
  iaSkillRange,
  iaSkills,
  iaValues,
  ironAngelsCreation,
  sanitizeValues,
  systemSchema,
  templateSchema,
  validateTemplate,
  type IaChoice,
  type Labels,
} from '../src';

const dir = join(fileURLToPath(new URL('.', import.meta.url)), '../../../templates/ironangels');
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
const template = templateSchema.parse(read('character.json'));
const labels: Record<string, Labels> = { pl: read('character.pl.json'), en: read('character.en.json') };
const c = ironAngelsCreation(template)!;
const ia = template.ironangels!;

/** A Sniper (Dexterity main) Angel of Death (Tactical Sense, Intelligence): 14 Attribute points, 13 skill points with the professional skill at 2. */
const valid = (over: Partial<IaChoice> = {}): IaChoice => ({
  pr: 2,
  age: 28,
  service: 2,
  archetype: 'avenger',
  flaw: 'hyperfocus',
  spec: 'sniper',
  talent: 'killer',
  role: 'angel_of_death',
  power: { strength: 'k8', dexterity: 'k10' },
  attributes: { strength: 3, dexterity: 5, intelligence: 3, empathy: 3 },
  skills: { marksmanship: 4, composure: 3, perception: 2, agility: 2, int_prof: 2 },
  upgrades: { nanocarbon: 1, cortex: 1 },
  weapons: { bh_440: 1, shadow: 1, frag_grenade: 2 },
  gear: { pack_15: 1 },
  ...over,
});

describe('the Iron Angels system and its character sheet', () => {
  it('is listed with its two sheets, matches the schema and passes static validation', () => {
    const system = systemSchema.parse(read('system.json'));
    assert.equal(system.id, 'ironangels');
    assert.deepEqual(system.variants.map((v) => v.id), ['character', 'vehicle']);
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
        if (f.type === 'text' && f.options) for (const o of f.options) needed.push(`${f.id}.${o}`);
      }
    }
    for (const [list, items] of Object.entries(template.suggestions ?? {})) for (const i of items) needed.push(`suggest.${list}.${i}`);
    for (const a of c.archetypes) {
      needed.push(`creation.archetype.${a.id}`, `creation.archetype.${a.id}.desc`);
      for (const f of a.flaws) needed.push(`creation.flaw.${f}`, `creation.flaw.${f}.desc`);
    }
    for (const s of c.specializations) {
      needed.push(`creation.spec.${s.id}`, `creation.spec.${s.id}.desc`);
      for (const tl of s.talents) needed.push(`creation.talent.${tl}`, `creation.talent.${tl}.desc`);
    }
    for (const r of c.roles) needed.push(`creation.role.${r.id}`, `creation.role.${r.id}.desc`, `creation.prof.${r.skill}`, `creation.prof.${r.skill}.desc`);
    for (const tp of c.turningPoints) needed.push(`creation.turning.${tp}`);
    for (const u of c.upgrades) needed.push(`creation.upgrade.${u.id}`, `creation.upgrade.${u.id}.desc`);
    for (const w of c.weapons) needed.push(`creation.weapon.${w.id}`, `creation.weapon.${w.id}.traits`);
    for (const g of c.gear) needed.push(`creation.gear.${g.id}`, `creation.gear.${g.id}.traits`);
    for (const r of c.relations) needed.push(`creation.relation.${r}`);
    for (let i = c.pr.min; i <= c.pr.max; i++) needed.push(`creation.rank.${i}`);
    for (const lang of ['pl', 'en'] as const) {
      const missing = needed.filter((k) => !labels[lang]![k]);
      assert.deepEqual(missing, [], `${lang} labels missing`);
    }
  });

  it('works out the Resiliences, the armour, the energy and the GearPort (pp. 17, 27, 32-34)', () => {
    const ev = new CardEvaluator(template, { strength: 3, dexterity: 4, intelligence: 3, empathy: 2, pr: 2, upg_nanocarbon: 1, upg_powerpack: 2, upg_cargo: 1 });
    assert.equal(ev.value('phys_res'), 8, 'ceil(7/2) + PR 2 + 2');
    assert.equal(ev.value('ment_res'), 3, 'ceil(5/2)');
    assert.equal(ev.value('armor_max'), 8);
    assert.equal(ev.value('armor_now'), 8);
    assert.equal(ev.value('energy_max'), 5);
    assert.equal(ev.value('gearport_max'), 13);
    assert.equal(ev.value('upgrades_max'), 2);
    const tough = new CardEvaluator(template, { strength: 3, dexterity: 4, intelligence: 3, empathy: 2, pr: 2, phys_res_bonus: 2, ment_res_bonus: 1 });
    assert.equal(tough.value('phys_res'), 10);
    assert.equal(tough.value('ment_res'), 4);
  });

  it('builds a pool: Attribute + skill + modifier, the Power Die, the Armour Die on the helmet skills, the PR on Charisma (pp. 26, 33, 36)', () => {
    const base = { attributeValue: 4, skillValue: 3, modifier: 2, powerOption: 'k10', inArmor: true, overheat: false, cortex: false, pr: 2, doublePush: false };
    const shot = iaPool(ia, { ...base, attribute: 'dexterity', skill: 'marksmanship' });
    assert.equal(shot.d6, 9);
    assert.deepEqual(shot.power, [10, 10]);
    assert.equal(shot.strain, 'physical');
    assert.equal(shot.maxPushes, 1);
    assert.deepEqual(iaPool(ia, { ...base, attribute: 'dexterity', skill: 'marksmanship', inArmor: false }).power, [10], 'out of the armour only the Power Die');
    assert.deepEqual(iaPool(ia, { ...base, attribute: 'dexterity', skill: 'marksmanship', overheat: true }).power, [10, 12], 'Overheat makes the Armour Die a d12');
    assert.deepEqual(iaPool(ia, { ...base, attribute: 'dexterity', skill: 'medicine' }).power, [10], 'Medicine has no helmet');
    const hack = iaPool(ia, { ...base, attribute: 'intelligence', skill: 'technology', powerOption: undefined });
    assert.deepEqual(hack.power, [], 'Intelligence has no Power Die, Technology no helmet');
    assert.equal(hack.strain, 'mental');
    assert.deepEqual(iaPool(ia, { ...base, attribute: 'intelligence', skill: 'technology', cortex: true }).power, [10], 'Cortex adds the Armour Die to Technology');
    const talk = iaPool(ia, { ...base, attribute: 'empathy', skill: 'charisma', modifier: 0 });
    assert.equal(talk.d6, 4 + 3 + 2, 'PR 2 adds two d6');
    assert.ok(talk.added.includes('recognition'));
    assert.deepEqual(iaPool(ia, { ...base, attribute: 'dexterity', skill: 'marksmanship', holoCom: false }).power, [10], 'Marksmanship takes the Armour Die only with the HoloCom (p. 32)');
    assert.deepEqual(iaPool(ia, { ...base, attribute: 'strength', skill: 'combat', holoCom: false }).power, [10, 10], 'Combat does not need it');
    assert.equal(iaPool(ia, { ...base, attribute: 'strength', modifier: -20 }).d6, 0, 'never below zero');
  });

  it('accepts a valid choice and turns it into the sheet values', () => {
    assert.deepEqual(iaProblems(template, valid()), []);
    const v = iaValues(template, valid(), {
      name: 'Kaja Wolf',
      squad: 'Steel Valkyries',
      label: (k) => labels.pl![k] ?? k,
      turningPoint: 'Ostatni żyjący',
      goal: 'Zemsta',
      relations: { buddy: 'Rex', rival: '', enemy: 'Syndykat', authority: 'Komandor' },
      text: { look: 'Blizna', gadget: 'Zapalniczka', unknown: 'x' },
    });
    assert.equal(v['name'], 'Kaja Wolf');
    assert.equal(v['rank'], 'porucznik');
    assert.equal(v['archetype'], 'Mściciel');
    assert.equal(v['flaw'], 'Hiperkoncentracja');
    assert.equal(v['specialization'], 'Snajper');
    assert.equal(v['role'], 'Anioł Śmierci');
    assert.equal(v['int_prof_name'], 'Zmysł taktyczny');
    assert.equal(v['int_prof'], 2);
    assert.equal(v['power_dex'], 'k10');
    assert.equal(v['dexterity'], 5);
    assert.equal(v['medicine'], undefined, 'a skill at 0 is not stored');
    assert.equal(v['upg_cortex'], 1);
    const weapons = v['weapons'] as Array<Record<string, unknown>>;
    assert.equal(weapons.length, 3, 'one row per weapon');
    const grenades = weapons.find((w) => String(w['weapon_name']).startsWith('Granat'))!;
    assert.equal(grenades['weapon_name'], 'Granat odłamkowy ×2');
    assert.equal(grenades['weapon_gp'], 1, 'two half slots');
    assert.equal((v['talents'] as Array<Record<string, unknown>>)[0]!['talent_name'], 'Zabójca');
    assert.equal((v['relations'] as unknown[]).length, 4);
    assert.equal(v['unknown'], undefined);
    // what the wizard writes is what the sheet keeps
    const clean = sanitizeValues(template, v);
    assert.deepEqual(clean.errors, []);
    assert.deepEqual(clean.values, v);
  });

  it('keeps the limits of creation (p. 27)', () => {
    assert.equal(iaAttributeCap(template, 'sniper', 'dexterity'), 5);
    assert.equal(iaAttributeCap(template, 'sniper', 'strength'), 4);
    assert.deepEqual(iaSkillRange(template, valid(), 'marksmanship'), { min: 0, max: 4 });
    assert.deepEqual(iaSkillRange(template, valid(), 'medicine'), { min: 0, max: 2 });
    assert.deepEqual(iaSkillRange(template, valid(), 'int_prof'), { min: 2, max: 4 }, 'at least 2 (p. 27); the book gives no top, 4 like the specialisation skills');
    assert.deepEqual(iaSkillRange(template, valid(), 'dex_prof'), { min: 0, max: 0 }, 'only the role\'s slot');
    assert.equal(iaSkills(template).length, 16);
    assert.ok(iaProblems(template, valid({ attributes: { strength: 5, dexterity: 3, intelligence: 3, empathy: 3 } })).includes('attribute_range'), 'Strength is not the Sniper\'s main');
    assert.ok(iaProblems(template, valid({ attributes: { strength: 2, dexterity: 5, intelligence: 3, empathy: 3 } })).includes('attribute_points'));
    assert.ok(iaProblems(template, valid({ skills: { marksmanship: 4, composure: 3, perception: 2, agility: 2, int_prof: 1, medicine: 1 } })).includes('professional'));
    assert.ok(iaProblems(template, valid({ skills: { marksmanship: 4, composure: 3, perception: 2, agility: 3, int_prof: 2 } })).includes('skill_range'));
    assert.ok(iaProblems(template, valid({ skills: { marksmanship: 4, composure: 3, perception: 2, int_prof: 2 } })).includes('skill_points'));
    assert.ok(iaProblems(template, valid({ flaw: 'narcissist' })).includes('flaw'), 'a flaw of another archetype');
    assert.ok(iaProblems(template, valid({ talent: 'hulk' })).includes('talent'), 'a talent of another specialisation');
    assert.ok(iaProblems(template, valid({ service: 11 })).includes('service'));
    assert.ok(iaProblems(template, valid({ power: { strength: 'k8' } })).includes('power'));
    assert.ok(iaProblems(template, valid({ upgrades: { nanocarbon: 1, cortex: 1, cargo: 1 } })).includes('upgrades'), 'PR 2: two upgrades');
    assert.ok(iaProblems(template, valid({ pr: 3, upgrades: { powerpack: 3 } })).includes('upgrades') === false);
  });

  it('counts the GearPort: 10 slots, 13 with Cargo, the service pistol free, a grenade half a slot (pp. 32, 34, 49-53)', () => {
    assert.equal(iaGearPortUsed(template, valid()), 5 + 0 + 1 + 1);
    assert.equal(iaGearPortMax(template, {}), 10);
    assert.equal(iaGearPortMax(template, { cargo: 1 }), 13);
    assert.ok(iaProblems(template, valid({ weapons: { bh_440: 1, km_308: 1 } })).includes('gearport'));
    assert.deepEqual(iaProblems(template, valid({ upgrades: { cargo: 1 }, weapons: { bh_440: 1, km_308: 1 }, gear: { pack_25: 1 } })), []);
    assert.ok(iaProblems(template, valid({ gear: { owl: 1 } })).includes('only'), 'the OWL drone is the Combat Technician\'s');
  });

  it('a role of one\'s own puts its skill in the slot of its Attribute (p. 25)', () => {
    const own = valid({ role: '', ownRole: { name: 'Herold Wojny', skill: 'Propaganda', attribute: 'empathy' }, skills: { marksmanship: 4, composure: 3, perception: 2, agility: 2, emp_prof: 2 } });
    assert.deepEqual(iaProblems(template, own), []);
    const v = iaValues(template, own, { label: (k) => labels.pl![k] ?? k });
    assert.equal(v['role'], 'Herold Wojny');
    assert.equal(v['emp_prof_name'], 'Propaganda');
    assert.ok(iaProblems(template, { ...own, ownRole: { name: '', skill: 'x', attribute: 'empathy' } }).includes('role'));
  });
});
