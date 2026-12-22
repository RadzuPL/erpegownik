import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { graalCreation, graalHasItems, graalProblems, graalValues, sanitizeValues, templateSchema, type GraalChoice } from '../src';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../templates/graal');
const read = (f: string) => JSON.parse(readFileSync(path.join(dir, f), 'utf8'));
const FILES = ['sheet', 'universal', 'pirate', 'potter', 'starwars', 'pokemon', 'ilvermorny'];
const sheet = templateSchema.parse(read('sheet.json'));

const hero: GraalChoice = {
  dice: { knight: 3, priest: 2, hunter: 1 },
  items: { knight: ['sword', 'lantern', 'knight_coins'], priest: ['holy_cross', 'stale_bread'], hunter: ['bow'] },
};

describe('creation of a Mroczny Graal character (pp. 14-18)', () => {
  test('every sheet has the wizard, five Archetypes and a name for everything it offers', () => {
    for (const f of FILES) {
      const t = templateSchema.parse(read(`${f}.json`));
      const c = graalCreation(t)!;
      assert.equal(c.archetypes.length, 5, f);
      assert.deepEqual([c.dice, c.perArchetype], [6, 3], f);
      for (const lang of ['pl', 'en']) {
        const l = read(`${f}.${lang}.json`);
        for (const a of c.archetypes) assert.ok(l[`group.${a.id}`], `${f} ${lang} ${a.id}`);
        for (const x of c.taints ?? []) assert.ok(l[`creation.taint.${x}`], `${f} ${lang} ${x}`);
        for (const x of c.archetypes.flatMap((a) => a.items ?? [])) assert.ok(l[`creation.item.${x}`], `${f} ${lang} ${x}`);
      }
    }
    assert.equal(graalHasItems(graalCreation(sheet)!), true);
  });

  test('six dice, at most three in one Archetype, an item for each die', () => {
    assert.deepEqual(graalProblems(sheet, hero), []);
    assert.deepEqual(graalProblems(sheet, { ...hero, dice: { knight: 3, priest: 2 } }), ['dice_total', 'items']);
    assert.ok(graalProblems(sheet, { ...hero, dice: { knight: 4, priest: 2 } }).includes('dice_range'));
    assert.deepEqual(graalProblems(sheet, { ...hero, items: { ...hero.items, hunter: [] } }), ['items']);
    assert.deepEqual(graalProblems(sheet, { ...hero, items: { ...hero.items, hunter: ['sword'] } }), ['items'], 'an item of another Archetype');
    assert.deepEqual(graalProblems(sheet, { ...hero, items: { ...hero.items, priest: ['holy_cross', 'holy_cross'] } }), ['items']);
  });

  test('the values are ones the sheet takes', () => {
    const v = graalValues(sheet, hero, { name: ' Gawain ', taint: 'Bestia', itemText: (x) => x });
    assert.equal(v['name'], 'Gawain');
    assert.equal(v['flaw_level'], 1);
    assert.equal(v['sorcerer'], 0);
    assert.equal(v['equipment'], ['sword', 'lantern', 'knight_coins', 'bow', 'holy_cross', 'stale_bread'].join('\n'));
    assert.deepEqual(sanitizeValues(sheet, v), { values: v, errors: [] });
    const clean = graalValues(sheet, hero, { name: 'Gawain', itemText: (x) => x });
    assert.ok(!('flaw' in clean) && !('flaw_level' in clean), 'no Taint, no level');
  });

  test('the universal sheet keeps the names of its Archetypes', () => {
    const t = templateSchema.parse(read('universal.json'));
    const choice = { dice: { a1: 3, a2: 3 }, items: {} };
    assert.deepEqual(graalProblems(t, choice), []);
    const v = graalValues(t, choice, { name: 'X', names: { a1: 'Pilot' }, itemText: (x) => x });
    assert.equal(v['a1_name'], 'Pilot');
    assert.deepEqual(sanitizeValues(t, v).errors, []);
  });
});
