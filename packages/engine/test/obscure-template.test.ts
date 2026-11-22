import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import {
  CardEvaluator,
  ghostKey,
  obscureCreation,
  obscureEnergy,
  obscureEquipmentGroups,
  obscureEquipmentRoll,
  obscureProblems,
  obscureSupplyDice,
  obscureValues,
  sanitizeValues,
  systemSchema,
  templateSchema,
  validateTemplate,
  type Labels,
  type ObscureChoice,
} from '../src';

const dir = join(fileURLToPath(new URL('.', import.meta.url)), '../../../templates/obscure');
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
const template = templateSchema.parse(read('character.json'));
const labels: Record<string, Labels> = { pl: read('character.pl.json'), en: read('character.en.json') };
const fields = template.sections.flatMap((s) => s.fields);
const c = obscureCreation(template)!;

describe('the OBSCURE system and its character sheet', () => {
  it('is listed with one sheet', () => {
    const system = systemSchema.parse(read('system.json'));
    assert.equal(system.id, 'obscure');
    assert.deepEqual(system.variants.map((v) => v.id), ['character']);
  });

  it('matches the schema and passes static validation', () => {
    assert.deepEqual(validateTemplate(template), []);
    assert.equal(template.roll, 'obscure');
  });

  it('has every label in Polish and English, a tooltip for every value field and the actions of both ghosts', () => {
    const needed: string[] = [];
    for (const s of template.sections) {
      needed.push(`section.${s.id}`);
      if (s.tab) needed.push(`tab.${s.tab}`);
      for (const f of s.fields) {
        needed.push(f.id);
        if (f.type === 'number' || f.type === 'dots' || f.type === 'computed') needed.push(`${f.id}.desc`);
        if (f.type === 'table') for (const col of f.columns) needed.push(`${f.id}.${col.id}`);
        if (f.type === 'afterlife' && f.part === 'ghost') for (const k of ['bad', 'helpful']) needed.push(`${f.id}.${k}`, ...[1, 2, 3].map((n) => `${f.id}.${k}.${n}`));
      }
    }
    for (const cat of c.equipment) for (const it of cat.items) needed.push(`creation.eq.${it.id}`);
    for (const loc of ['pl', 'en']) assert.deepEqual(needed.filter((k) => !labels[loc]![k]), [], `missing ${loc} labels`);
  });

  it('keeps the back of the card in a section that waits for the switch of death', () => {
    const back = template.sections.filter((s) => s.when);
    assert.deepEqual(back.map((s) => [s.id, s.when]), [['ghost', 'dead']]);
    const sw = fields.find((f) => f.id === 'dead');
    assert.ok(sw?.type === 'afterlife' && sw.part === 'switch');
    // the front of the card never mentions the ghost: the switch is the only thing of the afterlife outside the back
    const front = template.sections.filter((s) => !s.when).flatMap((s) => s.fields);
    assert.deepEqual(front.filter((f) => f.type === 'afterlife').map((f) => f.id), ['dead']);
  });

  it('has the Energy and Fear Points and the flashbacks as boxes, as printed', () => {
    const box = (id: string) => fields.find((f) => f.id === id);
    assert.equal(box('pe')?.type === 'dots' && box('pe')?.type === 'dots' ? (box('pe') as { max?: number }).max : 0, 12);
    assert.equal((box('pl') as { max?: number }).max, 5);
    assert.equal((box('flashbacks') as { max?: number }).max, 3);
  });
});

describe('what the sheet keeps of a dead character', () => {
  it('keeps the switch, the active kind and only the ticks that are set', () => {
    const { values, errors } = sanitizeValues(template, {
      dead: true,
      ghost: 'helpful',
      [ghostKey('ghost', 'helpful', 1)]: true,
      [ghostKey('ghost', 'helpful', 2)]: false,
      [ghostKey('ghost', 'bad', 3)]: true,
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(values, { dead: true, ghost: 'helpful', ghost_helpful_1: true, ghost_bad_3: true });
  });

  it('refuses a kind of ghost that does not exist and a tick that is not a boolean', () => {
    assert.ok(sanitizeValues(template, { ghost: 'evil' }).errors.length > 0);
    assert.ok(sanitizeValues(template, { ghost_bad_1: 'yes' }).errors.length > 0);
    assert.ok(sanitizeValues(template, { dead: 'yes' }).errors.length > 0);
  });

  it('drops a tick of an action that does not exist', () => {
    assert.deepEqual(sanitizeValues(template, { ghost_bad_4: true }).values, {});
  });

  it('keeps a modifier below zero in the tables of the equipment, and not outside the range of the column', () => {
    const { values } = sanitizeValues(template, { food: [{ food_item: 'Piersiówka', food_mod: -2 }], weapons: [{ weapon: 'Siekiera', weapon_mod: 99 }] });
    assert.deepEqual(values['food'], [{ food_item: 'Piersiówka', food_mod: -2 }]);
    assert.deepEqual(values['weapons'], [{ weapon: 'Siekiera', weapon_mod: 5 }]);
  });

  it('keeps the boxes of a supply, the ones used and the dice, and never more used than there are boxes', () => {
    const { values, errors } = sanitizeValues(template, {
      devices: [{ device: 'Aparat', battery: 8, battery_used: 3, battery_dice: '2d6' }, { device: 'Latarka', battery: 4, battery_used: 99, battery_dice: 'zzz' }, { device: 'Dyktafon', battery: 99 }],
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(values['devices'], [{ device: 'Aparat', battery: 8, battery_used: 3, battery_dice: '2d6' }, { device: 'Latarka', battery: 4, battery_used: 4 }, { device: 'Dyktafon', battery: 12 }]);
  });

  it('shows the number of boxes of Energy Points as the maximum of the character, but only up to what the sheet can draw', () => {
    const pe = fields.find((f) => f.id === 'pe');
    assert.ok(pe?.type === 'dots' && pe.maxFrom === 'pe_max' && pe.max === 12);
    for (const id of ['agenda', 'background']) assert.equal((fields.find((f) => f.id === id) as { wide?: boolean }).wide, true, id);
  });

  it('the evaluator reads the switch as true or false', () => {
    assert.equal(new CardEvaluator(template, { dead: true }).value('dead'), true);
    assert.equal(new CardEvaluator(template, {}).value('dead'), false);
  });
});

describe('the OBSCURE creation (pp. 15-16)', () => {
  const six: ObscureChoice['items'] = [
    { category: 'devices', name: 'Latarka' },
    { category: 'devices', name: 'Dyktafon' },
    { category: 'weapons', name: 'Nóż myśliwski', mod: 2 },
    { category: 'food', name: 'Kanapka', mod: 2 },
    { category: 'food', name: 'Piersiówka', mod: -2 },
    { category: 'other', name: 'Lina' },
  ];
  const ok: ObscureChoice = { energyDie: 4, flashbackDie: 2, items: six };

  it('starts with 6 plus a die of Energy Points, which is the maximum (p. 15)', () => {
    assert.equal(obscureEnergy(template, 1), 7);
    assert.equal(obscureEnergy(template, 6), 12);
    assert.equal(c.energy.die, 6);
  });

  it('wants the dice in range and no more than six items', () => {
    assert.deepEqual(obscureProblems(template, ok), []);
    assert.ok(obscureProblems(template, { ...ok, energyDie: 7 }).includes('energy_die'));
    assert.ok(obscureProblems(template, { ...ok, energyDie: 0 }).includes('energy_die'));
    assert.ok(obscureProblems(template, { ...ok, energyDie: NaN }).includes('energy_die'));
    assert.ok(obscureProblems(template, { ...ok, flashbackDie: 4 }).includes('flashback_die'), 'flashbacks are one d3');
    assert.ok(obscureProblems(template, { ...ok, items: [...six, { category: 'other', name: 'Mapa' }] }).includes('items'));
    assert.ok(obscureProblems(template, { ...ok, items: [{ category: 'nowhere', name: 'x' }] }).includes('items'));
    assert.deepEqual(obscureProblems(template, { ...ok, items: six.slice(0, 3) }), [], 'a scenario can bring a shorter list');
  });

  it('writes the values: Energy Points now and at most, flashbacks, the texts and the equipment in the tables of its categories', () => {
    const v = obscureValues(template, ok, { name: ' Mira ', occupation: 'Dziennikarka', age: 29, phobia: 'Ciemność', text: { agenda: 'Prawda', hacked: 'x' } });
    assert.equal(v['name'], 'Mira');
    assert.equal(v['pe'], 10);
    assert.equal(v['pe_max'], 10);
    assert.equal(v['flashbacks'], 2);
    assert.equal(v['age'], 29);
    assert.equal(v['agenda'], 'Prawda');
    assert.equal(v['hacked'], undefined, 'only the texts of the template');
    assert.deepEqual(v['weapons'], [{ weapon: 'Nóż myśliwski', weapon_mod: 2 }]);
    assert.deepEqual(v['food'], [{ food_item: 'Kanapka', food_mod: 2 }, { food_item: 'Piersiówka', food_mod: -2 }]);
    assert.deepEqual(v['devices'], [{ device: 'Latarka' }, { device: 'Dyktafon' }]);
    assert.deepEqual(v['other'], [{ other_item: 'Lina' }]);
  });

  it('writes values that the sheet accepts as they are, a negative modifier included', () => {
    const v = obscureValues(template, ok, { name: 'Mira', phobia: 'Ciemność' });
    const { values, errors } = sanitizeValues(template, v);
    assert.deepEqual(errors, []);
    assert.deepEqual(values['food'], v['food']);
    assert.equal(values['pe'], 10);
  });

  it('rolls the supply of a suggested item with its own dice, else with the dice of the column, and none where the category has no supply', () => {
    assert.equal(obscureSupplyDice(template, 'devices', 'photo_camera'), '2d6');
    assert.equal(obscureSupplyDice(template, 'devices', 'flashlight'), '1d6');
    assert.equal(obscureSupplyDice(template, 'devices'), '1d6');
    assert.equal(obscureSupplyDice(template, 'weapons', 'hand_flares'), '1d3');
    for (const gun of ['pistol', 'revolver', 'hunting_rifle', 'shotgun']) assert.equal(obscureSupplyDice(template, 'weapons', gun), '1d6', gun);
    assert.equal(obscureSupplyDice(template, 'weapons', 'flare_pistol'), undefined, 'the book does not say how many shots a flare pistol has');
    assert.equal(obscureSupplyDice(template, 'devices', 'polaroid'), '2d6');
    assert.equal(obscureSupplyDice(template, 'other', 'spare_batteries'), '1d6');
    assert.equal(obscureSupplyDice(template, 'food', 'cigarettes'), '1d6');
    assert.equal(obscureSupplyDice(template, 'food', 'chips'), undefined);
  });

  it('writes the supply of an item and the dice it was rolled with, and refuses a supply that is not a number of boxes', () => {
    const choice: ObscureChoice = { energyDie: 4, flashbackDie: 2, items: [{ category: 'devices', name: 'Aparat', supply: 9, supplyDice: '2d6' }, { category: 'devices', name: 'Latarka', supply: 4, supplyDice: '1d6' }] };
    assert.deepEqual(obscureProblems(template, choice), []);
    const v = obscureValues(template, choice, { name: 'Mira' });
    assert.deepEqual(v['devices'], [{ device: 'Aparat', battery: 9, battery_dice: '2d6' }, { device: 'Latarka', battery: 4, battery_dice: '1d6' }]);
    assert.deepEqual(sanitizeValues(template, v).errors, []);
    for (const supply of [0, 13, 2.5]) assert.ok(obscureProblems(template, { ...choice, items: [{ category: 'devices', name: 'X', supply }] }).includes('items'), String(supply));
    assert.ok(obscureProblems(template, { ...choice, items: [{ category: 'devices', name: 'X', supply: 3, supplyDice: 'zzz' }] }).includes('items'));
  });

  it('rolls the equipment on the three tables of the book: a die for the left column and one for the right, two items each (p. 16)', () => {
    assert.deepEqual(obscureEquipmentGroups(template), ['gear', 'weapons', 'food']);
    assert.deepEqual(obscureEquipmentRoll(template, 'gear', 1, 4), [{ category: 'devices', itemId: 'photo_camera' }, { category: 'devices', itemId: 'dictaphone' }]);
    assert.deepEqual(obscureEquipmentRoll(template, 'gear', 6, 2), [{ category: 'devices', itemId: 'mobile' }, { category: 'other', itemId: 'dog' }], 'rope, the dog and the first-aid kit go to the other table of the sheet');
    assert.deepEqual(obscureEquipmentRoll(template, 'weapons', 2, 6), [{ category: 'weapons', itemId: 'hunting_knife', mod: 2 }, { category: 'weapons', itemId: 'shotgun', mod: 4 }]);
    assert.deepEqual(obscureEquipmentRoll(template, 'food', 6, 4), [{ category: 'food', itemId: 'canned', mod: 2 }, { category: 'food', itemId: 'beer', mod: -1 }]);
    assert.throws(() => obscureEquipmentRoll(template, 'gear', 0, 7));
  });

  it('has a place in the table for every one of the 36 results, so a roll always gives an item with a name', () => {
    for (const g of obscureEquipmentGroups(template)) for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) {
      const got = obscureEquipmentRoll(template, g, a, b);
      assert.equal(got.length, 2, `${g} ${a} ${b}`);
      for (const x of got) for (const loc of ['pl', 'en']) assert.ok(labels[loc]![`creation.eq.${x.itemId}`], `${loc} ${x.itemId}`);
    }
    for (const g of obscureEquipmentGroups(template)) for (const loc of ['pl', 'en']) assert.ok(labels[loc]![`creation.group.${g}`], `${loc} ${g}`);
  });

  it('suggests only items that have a name in both languages', () => {
    for (const cat of c.equipment) for (const it of cat.items) for (const loc of ['pl', 'en']) assert.ok(labels[loc]![`creation.eq.${it.id}`], `${loc} ${it.id}`);
  });
});
