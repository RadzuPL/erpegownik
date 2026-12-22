import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { CardEvaluator, falloutCreation, systemSchema, templateSchema, validateTemplate, type Labels } from '../src';

const dir = join(fileURLToPath(new URL('.', import.meta.url)), '../../../templates/fallout');
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
const sheets = ['human', 'robot'].map((v) => ({
  v,
  template: templateSchema.parse(read(`${v}.json`)),
  labels: { pl: read(`${v}.pl.json`), en: read(`${v}.en.json`) } as Record<'pl' | 'en', Labels>,
}));
const human = sheets[0]!.template;
const robot = sheets[1]!.template;

describe('the Fallout 2D20 system and its two sheets', () => {
  it('is listed with both, matches the schema and passes static validation', () => {
    assert.deepEqual(systemSchema.parse(read('system.json')).variants.map((v) => v.id), ['human', 'robot']);
    for (const s of sheets) assert.deepEqual(validateTemplate(s.template), [], s.v);
  });

  it('notices a block that points at nothing', () => {
    const broken = structuredClone(human);
    broken.fallout!.skills[0]!.spec = 'nothing';
    broken.fallout!.weapons.dice = 'nothing';
    if (broken.creation?.kind === 'fallout') broken.creation.origins[0]!.kits = ['nothing'];
    assert.equal(validateTemplate(broken).length, 3);
    assert.ok(validateTemplate({ ...human, fallout: undefined }).length > 0);
  });

  it('has every label in Polish and English, a tooltip for every value and the texts of the wizard', () => {
    for (const { v, template, labels } of sheets) {
      const c = falloutCreation(template)!;
      const needed: string[] = [];
      for (const s of template.sections) {
        needed.push(`section.${s.id}`);
        if (s.tab) needed.push(`tab.${s.tab}`);
        for (const f of s.fields) {
          needed.push(f.id);
          if (f.type === 'number' || f.type === 'computed') needed.push(`${f.id}.desc`);
          if (f.type === 'computed' || (f.type === 'number' && f.formula)) needed.push(`${f.id}.how`);
          if (f.type === 'table')
            for (const col of f.columns) {
              needed.push(`${f.id}.${col.id}`);
              if (col.type === 'choice') for (const o of col.options) needed.push(`${f.id}.${col.id}.${o}`);
            }
        }
      }
      for (const [list, items] of Object.entries(template.suggestions ?? {})) for (const i of items) needed.push(`suggest.${list}.${i}`);
      for (const o of c.origins) needed.push(`creation.origin.${o.id}`, `creation.origin.${o.id}.hint`, ...(o.traits ? [] : [`creation.origin.${o.id}.trait`]));
      for (const x of c.traits) needed.push(`creation.trait.${x.id}`, `creation.trait.${x.id}.hint`);
      for (const p of c.perks) needed.push(`creation.perk.${p.id}`, `creation.perk.${p.id}.hint`);
      c.arrays.forEach((_, i) => needed.push(`creation.array.${i}`));
      for (const k of c.kits) needed.push(`creation.kit.${k.id}`, ...k.choices.map((x) => `creation.choice.${x.id}`));
      for (const g of c.specGear) if (g.choice) needed.push(`creation.choice.${g.choice.id}`);
      for (const [id, item] of Object.entries(c.items)) {
        needed.push(`creation.item.${id}`);
        for (const e of item.weapon?.effects ?? []) needed.push(`creation.effect.${e}`);
        for (const q of item.weapon?.qualities ?? []) needed.push(`creation.quality.${q}`);
      }
      if (c.kits.some((k) => k.trinket)) for (const x of c.trinkets) needed.push(`creation.trinket.${x}`);
      for (const part of ['head', 'torso', 'arm1', 'arm2', 'leg1', 'leg2']) needed.push(`group.loc_${part}`, `creation.place.${part}`);
      for (const lang of ['pl', 'en'] as const) assert.deepEqual(needed.filter((k) => !labels[lang][k]), [], `${v} ${lang}`);
      assert.deepEqual(Object.keys(labels.pl).sort(), Object.keys(labels.en).sort(), `${v}: the same keys in both languages`);
    }
  });

  it('works out the derived statistics of a human (pp. 48-50, 75)', () => {
    const ev = new CardEvaluator(human, { strength: 7, perception: 5, endurance: 6, agility: 9, luck: 6, level: 3, rad: 2, luck_mod: -1, small_guns: 3 });
    assert.equal(ev.value('hp_max'), 14, '6 + 6 and one for every level after the first');
    assert.equal(ev.value('hp_now'), 12, 'radiation lowers the maximum');
    assert.equal(ev.value('luck_now'), 5);
    assert.equal(ev.value('defence'), 2);
    assert.equal(ev.value('initiative'), 14);
    assert.equal(ev.value('melee_dice'), 1);
    assert.equal(ev.value('carry_max'), 220);
    assert.equal(ev.value('xp_next'), 600);
    assert.equal(ev.value('small_guns_tn'), 12);
  });

  it('adds up the weight and the overload (p. 48)', () => {
    const at = (weight: number, over = {}) =>
      new CardEvaluator(human, { weapons: [{ weapon_name: 'a', weapon_weight: 20 }], gear: [{ gear_name: 'b', gear_count: 2, gear_weight: (weight - 29) / 2 }, { gear_name: 'c', gear_weight: 9 }, { gear_name: 'd', gear_count: 3 }], ...over });
    assert.equal(at(200).value('load'), 200, 'a row without a count is one piece, a row without a weight adds nothing');
    assert.equal(at(200).value('overload'), 0, '150 + 10 x 5 is still fine');
    assert.equal(at(202).value('overload'), 1);
    assert.equal(at(250).value('overload'), 2);
    assert.equal(at(250).value('initiative'), 8);
    assert.equal(at(400).value('initiative'), 0, 'twice the carry weight');
    assert.equal(at(100, { small_frame: true }).value('carry_max'), 175);
  });

  it('lets a robot carry 150 pounds whatever its Strength (p. 57)', () => {
    assert.equal(new CardEvaluator(robot, { strength: 10 }).value('carry_max'), 150);
    assert.equal(new CardEvaluator(robot, { strength: 10, carry_bonus: -10 }).value('carry_max'), 140);
  });
});
