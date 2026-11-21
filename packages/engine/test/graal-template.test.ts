import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { CardEvaluator, sanitizeValues, systemSchema, templateSchema, validateTemplate, type Labels } from '../src';

const dir = join(fileURLToPath(new URL('.', import.meta.url)), '../../../templates/graal');
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
const template = templateSchema.parse(read('sheet.json'));
const labels: Record<string, Labels> = { pl: read('sheet.pl.json'), en: read('sheet.en.json') };
const ARCHETYPES = ['knight', 'hunter', 'rogue', 'priest', 'sorcerer'];

describe('Mroczny Graal sheet template', () => {
  it('matches the schemas and passes static validation', () => {
    assert.equal(systemSchema.parse(read('system.json')).id, 'graal');
    assert.deepEqual(validateTemplate(template), []);
  });

  it('has every label in Polish and English, including group titles', () => {
    const needed: string[] = [];
    for (const s of template.sections) {
      needed.push(`section.${s.id}`);
      if (s.tab) needed.push(`tab.${s.tab}`);
      for (const f of s.fields) {
        needed.push(f.id);
        if (f.group) needed.push(`group.${f.group}`);
      }
    }
    for (const loc of ['pl', 'en']) assert.deepEqual(needed.filter((k) => !labels[loc]![k]), [], `missing ${loc} labels`);
  });

  it('every value field has a tooltip text, every automatic one says how it is worked out, all short', () => {
    const fields = template.sections.flatMap((s) => s.fields);
    const described = fields.filter((f) => f.type === 'number' || f.type === 'skill' || f.type === 'dots' || f.type === 'computed');
    const automatic = fields.filter((f) => ('formula' in f && f.formula) || f.type === 'computed');
    for (const loc of ['pl', 'en']) {
      assert.deepEqual(described.map((f) => `${f.id}.desc`).filter((k) => !labels[loc]![k]), [], `missing ${loc} descriptions`);
      assert.deepEqual(automatic.map((f) => `${f.id}.how`).filter((k) => !labels[loc]![k]), [], `missing ${loc} notes`);
      const long = Object.entries(labels[loc]!).filter(([k, v]) => /\.(desc|how)$/.test(k) && v.length > 320);
      assert.deepEqual(long.map(([k]) => k), [], `too long in ${loc}`);
    }
  });

  it('the texts of the level boxes are worded by the template, in both languages, with the place for the number', () => {
    for (const id of ['flaw_levels', 'wind_levels']) {
      for (const loc of ['pl', 'en']) {
        assert.equal(labels[loc]![`${id}.rating`], '', 'an empty heading leaves out the second row of dots');
        assert.ok(labels[loc]![`${id}.level`]!.includes('{n}'), `${id}.level in ${loc}`);
        assert.ok(labels[loc]![`${id}.hidden`]!.includes('{levels}'), `${id}.hidden in ${loc}`);
        for (const k of ['placeholder', 'none']) assert.ok(labels[loc]![`${id}.${k}`], `${id}.${k} in ${loc}`);
      }
    }
  });

  it('the table of the Wind (p. 8) is printed above the box of every level, in both languages, and the sheet says the Wind of 6 makes a 2 a Doom', () => {
    for (const loc of ['pl', 'en']) {
      for (let n = 1; n <= 6; n++) assert.ok(labels[loc]![`wind_levels.effect.${n}`], `wind_levels.effect.${n} in ${loc}`);
      assert.equal(labels[loc]!['wind_levels.effect.2'], labels[loc]!['wind_levels.effect.3'], 'the book gives 2-3 one entry');
      assert.equal(labels[loc]!['wind_levels.effect.4'], labels[loc]!['wind_levels.effect.5'], 'the book gives 4-5 one entry');
      assert.notEqual(labels[loc]!['wind_levels.effect.1'], labels[loc]!['wind_levels.effect.6']);
    }
  });

  it('counts the dice shared out between the Archetypes, six at creation (p. 14)', () => {
    assert.equal(new CardEvaluator(template, {}).value('dice_total'), 0);
    assert.equal(new CardEvaluator(template, { knight: 3, hunter: 2, sorcerer: 1 }).value('dice_total'), 6);
    assert.equal(new CardEvaluator(template, { knight: 3, knight_now: 1, priest: 2 }).value('dice_total'), 5, 'a wound does not change what was shared out');
  });

  it('has the five Archetypes of the book (p. 15), each with a number of dice and the number left now', () => {
    const ids = template.sections.flatMap((s) => s.fields).map((f) => f.id);
    for (const a of ARCHETYPES) assert.ok(ids.includes(a) && ids.includes(`${a}_now`), a);
  });

  it('the dice left now are the dice given until the player types a lower number (a wound, p. 9)', () => {
    const empty = new CardEvaluator(template, {});
    assert.equal(empty.value('knight_now'), null, 'nothing typed, nothing worked out');
    const card = new CardEvaluator(template, { knight: 3, hunter: 1 });
    assert.equal(card.value('knight_now'), 3);
    assert.equal(card.value('hunter_now'), 1);
    const wounded = new CardEvaluator(template, { knight: 3, knight_now: 2 });
    assert.equal(wounded.value('knight_now'), 2);
  });

  it('the Wind of Corruption starts at 1 (p. 8) and the Taint has no level until the player sets one', () => {
    const card = new CardEvaluator(template, {});
    assert.equal(card.value('wind'), 1);
    assert.equal(card.value('flaw_level'), null);
  });

  it('keeps what is typed and the text of every level of the Taint and of the Wind', () => {
    const { values, errors } = sanitizeValues(template, {
      name: 'Owain',
      knight: 3,
      wind: 4,
      flaw_level: 2,
      flaw_levels: ['Gniew', 'Wilcze zęby'],
      wind_levels: ['Ponuro'],
    });
    assert.deepEqual(errors, []);
    assert.equal(values['name'], 'Owain');
    assert.equal(values['knight'], 3);
    assert.equal(values['wind'], 4);
    assert.deepEqual(values['flaw_levels'], ['Gniew', 'Wilcze zęby']);
    assert.deepEqual(values['wind_levels'], ['Ponuro']);
  });

  it('cuts a number to its range: 10 dice of an Archetype at most, a Wind from 1 to 6 (the sheet has six levels)', () => {
    assert.equal(sanitizeValues(template, { hunter: 11 }).values['hunter'], 10);
    assert.equal(sanitizeValues(template, { wind: 7 }).values['wind'], 6);
    assert.equal(sanitizeValues(template, { wind: 0 }).values['wind'], 1, 'the Wind starts at 1');
  });
});

describe('Mroczny Graal sheet: rolls', () => {
  it('rolls as a Graal sheet: the dice left now of every Archetype have a button, nothing else does', () => {
    assert.equal(template.roll, 'graal');
    const rolling = template.sections.flatMap((s) => s.fields).filter((f) => f.type === 'number' && f.roll).map((f) => f.id);
    assert.deepEqual(rolling, ARCHETYPES.map((a) => `${a}_now`));
  });

  it('names every Archetype for the roll (group.<id>), in both languages', () => {
    for (const a of ARCHETYPES) for (const lang of ['pl', 'en']) assert.ok(labels[lang]![`group.${a}`], `${lang} group.${a}`);
  });

  it('the validator takes a sheet with no Wind (fan sheets) but not a Wind that is not a number, and number fields only', () => {
    const noWind = { ...template, sections: template.sections.filter((s) => s.id !== 'wind') };
    assert.deepEqual(validateTemplate(noWind), []);
    const textWind = { ...template, sections: template.sections.map((s) => (s.id === 'wind' ? { ...s, fields: s.fields.map((f) => (f.id === 'wind' ? { type: 'text' as const, id: 'wind' } : f)) } : s)) };
    assert.ok(validateTemplate(textWind).some((e) => /wind/.test(e)));
    assert.ok(validateTemplate({ ...template, roll: 'pool' }).some((e) => /roll: true/.test(e)));
  });
});
