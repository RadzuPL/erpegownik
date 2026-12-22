import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { mageAboveArete, mageCreation, mageFreebiesLeft, mageLayout, mageProblems, mageRating, mageValues, sanitizeValues, templateSchema, type MageChoice } from '../src';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../templates/wod');
const t = templateSchema.parse(JSON.parse(readFileSync(path.join(dir, 'mage.json'), 'utf8')));
const c = mageCreation(t)!;

const mage: MageChoice = {
  attributeOrder: ['mental', 'social', 'physical'],
  abilityOrder: ['knowledges', 'talents', 'skills'],
  dots: {
    perception: 2, intelligence: 3, wits: 2, charisma: 2, manipulation: 2, appearance: 1, strength: 1, dexterity: 1, stamina: 1,
    k_occult: 3, k_cosmology: 3, k_enigmas: 3, k_science: 3, k_law: 1, t_awareness: 3, t_alertness: 3, t_expression: 3, s_meditation: 3, s_drive: 2,
    sph_mind: 1, sph_forces: 2, sph_prime: 2,
  },
  backgrounds: { avatar: 3, library: 2, mentor: 2 },
  affinity: 'mind',
  bought: { arete: 1, willpower: 2, k_occult: 1 },
  boughtBackgrounds: { avatar: 1 },
  boughtQuintessence: 1,
};
const extras = { name: 'Rayan', tradition: 'T', foci: { sph_mind: 'lustro', sph_time: 'zegar' }, backgroundText: (x: string) => x };

describe('creation of a mage (pp. 86-87, 138-139)', () => {
  test('the layout comes from the sheet', () => {
    const l = mageLayout(t);
    assert.deepEqual(l.attributes.map((g) => [g.id, g.fields.length]), [['physical', 3], ['social', 3], ['mental', 3]]);
    assert.deepEqual(l.abilities.map((g) => [g.id, g.fields.length]), [['talents', 11], ['skills', 11], ['knowledges', 11]]);
    assert.equal(l.spheres.length, 9);
  });

  test('the freebie costs are those of the calculator on the sheet (p. 139)', () => {
    const cost = (id: string) => t.xp!.groups.find((g) => g.id === id)!.freebie;
    assert.deepEqual(
      [cost('attributes'), cost('talents_skills'), cost('knowledges'), cost('spheres'), cost('arete'), cost('willpower')],
      [c.freebies.attribute, c.freebies.ability, c.freebies.ability, c.freebies.sphere, c.freebies.arete, c.freebies.willpower],
    );
  });

  test('a complete mage has no problems; 4 + 2 + 2 + 1 + 1 freebie points are spent', () => {
    assert.deepEqual(mageProblems(t, mage), []);
    assert.equal(mageFreebiesLeft(t, mage), 5);
    assert.equal(mageRating(t, mage, 'sph_mind'), 2, 'the free dot of the Tradition and one point');
  });

  test('every budget is checked', () => {
    const but = (p: Partial<MageChoice>) => mageProblems(t, { ...mage, ...p });
    assert.deepEqual(but({ attributeOrder: ['physical', 'social', 'mental'] }), ['attributes']);
    assert.deepEqual(but({ dots: { ...mage.dots, k_law: 0 } }), ['abilities']);
    assert.deepEqual(but({ dots: { ...mage.dots, k_occult: 4, k_law: 0 } }), ['abilities'], 'an Ability over three');
    assert.deepEqual(but({ backgrounds: { avatar: 3 } }), ['backgrounds']);
    assert.deepEqual(but({ dots: { ...mage.dots, sph_prime: 1 } }), ['spheres']);
    assert.deepEqual(but({ bought: { arete: 4 } }), ['freebies']);
    assert.ok(but({ affinity: '' }).includes('affinity'));
    assert.ok(but({ bought: { arete: 1, hp: 1 } }).includes('range'));
    assert.ok(but({ boughtBackgrounds: { avatar: 3 } }).includes('range'), 'a Background over five');
    assert.ok(but({ bought: { arete: 1, sph_forces: 2 } }).includes('range'), 'a Sphere over three');
  });

  test('no Sphere above Arete (p. 87)', () => {
    const low = { ...mage, bought: {} };
    assert.deepEqual(mageAboveArete(t, low), ['sph_prime', 'sph_forces', 'sph_mind']);
    assert.deepEqual(mageProblems(t, low), ['arete']);
  });

  test('the values are ones the sheet takes', () => {
    const v = mageValues(t, mage, extras);
    assert.equal(v['intelligence'], 4);
    assert.equal(v['k_occult'], 4);
    assert.equal(v['arete'], 2);
    assert.equal(v['willpower'], 7);
    assert.equal(v['quintessence'], 8, 'Avatar 4 and one point for four');
    assert.ok(!('sph_time' in v));
    assert.deepEqual(v['backgrounds'], [{ bg_name: 'avatar', bg_rating: 4 }, { bg_name: 'library', bg_rating: 2 }, { bg_name: 'mentor', bg_rating: 2 }]);
    assert.deepEqual(v['foci_list'], [{ focus_sphere: 'mind', focus_item: 'lustro' }], 'a prop of a Sphere the mage does not have is left out');
    assert.deepEqual(sanitizeValues(t, v), { values: v, errors: [] });
  });
});
