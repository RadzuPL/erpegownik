import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import {
  canPushIronAngels,
  CardEvaluator,
  describeRoll,
  iaComplication,
  iavFits,
  iavPoints,
  iavPointsUsed,
  iavProblems,
  iavValues,
  iaVehicleCreation,
  pushIronAngels,
  rollIronAngels,
  sanitizeValues,
  systemSchema,
  templateSchema,
  validateTemplate,
  type Labels,
  type Rng,
} from '../src';

const dir = join(fileURLToPath(new URL('.', import.meta.url)), '../../../templates/ironangels');
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
const template = templateSchema.parse(read('vehicle.json'));
const labels: Record<string, Labels> = { pl: read('vehicle.pl.json'), en: read('vehicle.en.json') };
const c = iaVehicleCreation(template)!;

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

describe('the Iron Angels vehicle sheet (handbook pp. 54-59)', () => {
  it('is the second sheet of the system, matches the schema and passes static validation', () => {
    const system = systemSchema.parse(read('system.json'));
    assert.deepEqual(system.variants.map((v) => v.id), ['character', 'vehicle']);
    assert.deepEqual(validateTemplate(template), []);
  });

  it('has every label in Polish and English', () => {
    const needed: string[] = [];
    for (const s of template.sections) {
      needed.push(`section.${s.id}`);
      if (s.tab) needed.push(`tab.${s.tab}`);
      for (const f of s.fields) {
        needed.push(f.id);
        if (f.type === 'number' || f.type === 'dots' || f.type === 'computed') needed.push(`${f.id}.desc`);
        if (f.type === 'computed') needed.push(`${f.id}.how`);
        if (f.type === 'table') for (const col of f.columns) needed.push(`${f.id}.${col.id}`);
        if (f.type === 'table') for (const col of f.columns) if (col.type === 'choice') for (const o of col.options) needed.push(`${f.id}.${col.id}.${o}`);
        if (f.type === 'text' && f.options) for (const o of f.options) needed.push(`${f.id}.${o}`);
        if (f.group) needed.push(`group.${f.group}`);
      }
    }
    for (const [list, items] of Object.entries(template.suggestions ?? {})) for (const i of items) needed.push(`suggest.${list}.${i}`);
    for (const m of c.models) needed.push(`creation.model.${m.id}`, `creation.model.${m.id}.speed`, `creation.kind.${m.kind}`);
    for (const w of c.vehicleWeapons) needed.push(`creation.vweapon.${w.id}`, `creation.vweapon.${w.id}.traits`, `creation.range.${w.range}`);
    for (const lang of ['pl', 'en'] as const) {
      const missing = needed.filter((k) => !labels[lang]![k]);
      assert.deepEqual(missing, [], `${lang} labels missing`);
    }
  });

  it('holds the numbers of the tables on pp. 58-59', () => {
    const reaper = c.models.find((m) => m.id === 'reaper')!;
    assert.deepEqual([reaper.crew, reaper.hull, reaper.armor, reaper.ai, reaper.powerCore], [5, 12, 6, [8, 4], 10]);
    const goliath = c.models.find((m) => m.id === 'goliath')!;
    assert.deepEqual([goliath.hull, goliath.armor, goliath.ai, goliath.powerCore], [15, 9, [8, 4], 14]);
    assert.equal(c.models.find((m) => m.id === 'hydroblade')!.armor, undefined, 'a dash in the table');
    assert.deepEqual(c.models.filter((m) => m.starter).map((m) => m.id), ['scorpion', 'goliath', 'reaper'], 'p. 54');
    assert.deepEqual(iavFits(c, 'vesper').map((w) => w.id), ['vortex', 'hellstorm', 'nilfheim'], 'Vesper is left out of the rest');
    assert.deepEqual(iavFits(c, 'valkyrie').map((w) => w.id), ['vortex', 'anathema', 'dragon', 'hellstorm', 'nilfheim', 'red_redemption', 'thanatos']);
    assert.deepEqual(iavFits(c, 'sports_car'), []);
  });

  it('counts the Hull points of a configuration: the Goliat of the example on p. 58 takes exactly its 15', () => {
    const example = { anathema: 1, dragon: 1, nilfheim: 4, red_redemption: 6 };
    assert.equal(iavPoints(c, example), 15);
    assert.deepEqual(iavProblems(c, { model: 'goliath', weapons: example, squad: '' }), []);
    assert.deepEqual(iavProblems(c, { model: 'goliath', weapons: { ...example, nilfheim: 5 }, squad: '' }), [{ code: 'points', used: 16, max: 15 }]);
    assert.deepEqual(iavProblems(c, { model: 'scorpion', weapons: { thanatos: 1 }, squad: '' }), [{ code: 'fits', weapon: 'thanatos' }]);
    assert.deepEqual(iavProblems(c, { model: '', weapons: {}, squad: '' }), [{ code: 'model' }]);
  });

  it('writes the model and the weapons into a blank sheet, and the sheet works them out', () => {
    const choice = { model: 'goliath', weapons: { anathema: 1, nilfheim: 4 }, squad: 'Shadow Legion' };
    const v = iavValues(c, choice, { label: (k) => labels.pl![k] ?? k, decimal: ',' });
    assert.equal(v['name'], 'Ciężki transporter szturmowy Goliat');
    assert.equal(v['kind'], 'transporter');
    assert.deepEqual([v['crew'], v['hull'], v['armor'], v['ai_auto'], v['ai_assist'], v['power_core']], [6, 15, 9, 8, 4, 14]);
    assert.equal(v['mass'], '22');
    assert.equal(v['length'], '8');
    assert.equal(v['speed'], '150 km/h');
    assert.equal(v['squad'], 'Shadow Legion');
    const rows = v['vweapons'] as Array<Record<string, unknown>>;
    assert.deepEqual(rows.map((r) => [r['vw_name'], r['vw_count'], r['vw_points'], r['vw_range']]), [
      ['Działko Kreutz-Murasaka ANATHEMA V8', 1, 3, 'extreme'],
      ['Pocisk NILFHEIM', 4, 4, 'extreme'],
    ]);
    assert.deepEqual(sanitizeValues(template, v).errors, [], 'nothing the wizard writes is refused by the sheet');
    const ev = new CardEvaluator(template, { ...v, ai_loss: 1 });
    assert.equal(ev.value('ai_auto_now'), 7);
    assert.equal(ev.value('ai_assist_now'), 3);
    assert.equal(ev.value('ram_damage'), 8, 'ceil(15 / 2), p. 55');
    assert.equal(iavPointsUsed(template.ironangelsVehicle!, v), 7);
    const en = iavValues(c, { model: 'hydroblade', weapons: {}, squad: '' }, { label: (k) => labels.en![k] ?? k, decimal: '.' });
    assert.equal(en['mass'], '0.8');
    assert.equal(en['armor'], undefined);
    assert.equal(en['vweapons'], undefined);
  });
});

describe('Iron Angels: a pushed AI test (p. 56)', () => {
  it('reads the complication die', () => {
    assert.deepEqual([1, 2, 3, 4, 5, 6].map(iaComplication), ['hallucination', 'critical', 'glitch', 'none', 'none', 'none']);
  });

  it('is pushed, the whole pool again, and rolls one more d6 for the complication', () => {
    const first = rollIronAngels({ d6: 3, power: [], strain: 'ai', maxPushes: 1 }, scripted([1, 2, 3]));
    assert.equal(first.successes, 0);
    assert.ok(canPushIronAngels(first));
    const pushed = pushIronAngels(first, scripted([6, 8 - 2, 1, 2]))!;
    assert.equal(pushed.pushes, 1);
    assert.equal(pushed.complication, 2);
    assert.equal(pushed.strain, 'ai');
    assert.ok(canPushIronAngels(pushed), 'pushed again as often as wanted');
    const text = describeRoll({ ...pushed, label: 'Test SI' } as never, 'pl').detail;
    assert.match(text, /kość komplikacji 2: Błąd krytyczny/);
    assert.doesNotMatch(text, /obrażeni/, 'no damage for a vehicle');
    assert.match(describeRoll({ ...pushed, label: 'AI test' } as never, 'en').detail, /complication die 2: Critical error/);
  });

  it('a character push has no complication die', () => {
    const first = rollIronAngels({ d6: 2, power: [], strain: 'physical', maxPushes: 1 }, scripted([1, 1]));
    assert.equal(pushIronAngels(first, scripted([1, 1]))!.complication, undefined);
  });
});
