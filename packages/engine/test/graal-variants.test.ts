import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { CardEvaluator, sanitizeValues, systemSchema, templateSchema, validateTemplate, type Labels } from '../src';

const dir = join(fileURLToPath(new URL('.', import.meta.url)), '../../../templates/graal');
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
const system = systemSchema.parse(read('system.json'));

/** The Archetype fields of every sheet of the system (the fan sheets rename them), and what is special about each. */
const ARCHETYPES: Record<string, string[]> = {
  sheet: ['knight', 'hunter', 'rogue', 'priest', 'sorcerer'],
  universal: ['a1', 'a2', 'a3', 'a4', 'a5'],
  pirate: ['adventurer', 'sailor', 'rogue', 'medic', 'captain'],
  potter: ['gryffindor', 'hufflepuff', 'slytherin', 'ravenclaw', 'enigmal'],
  starwars: ['jedi', 'sith', 'politician', 'smuggler', 'sage'],
  pokemon: ['trainer', 'caretaker', 'researcher', 'explorer', 'nurse_joy'],
  ilvermorny: ['wampus', 'pukwudgie', 'thunderbird', 'horned_serpent', 'obscurus'],
};
const WITH_WIND = ['sheet'];
const WITH_FLAW = ['sheet', 'universal', 'potter', 'starwars'];

describe('the sheets of Mroczny Graal', () => {
  it('system.json lists every sheet once', () => {
    assert.deepEqual(system.variants.map((v) => v.id), Object.keys(ARCHETYPES));
  });

  for (const v of system.variants) {
    const template = templateSchema.parse(read(`${v.file}.json`));
    const labels: Record<string, Labels> = { pl: read(`${v.file}.pl.json`), en: read(`${v.file}.en.json`) };
    const fields = template.sections.flatMap((s) => s.fields);
    const ids = ARCHETYPES[v.id]!;

    describe(v.id, () => {
      it('matches its system entry and passes static validation', () => {
        assert.equal(template.system, 'graal');
        assert.equal(template.variant, v.id);
        assert.equal(template.roll, 'graal');
        assert.deepEqual(validateTemplate(template), []);
      });

      it('has every label, tooltip and note in Polish and English', () => {
        const needed: string[] = [];
        for (const s of template.sections) {
          needed.push(`section.${s.id}`);
          if (s.tab) needed.push(`tab.${s.tab}`);
        }
        for (const f of fields) {
          needed.push(f.id);
          if (f.group) needed.push(`group.${f.group}`);
          if (f.type === 'number' || f.type === 'dots' || f.type === 'computed') needed.push(`${f.id}.desc`);
          if (('formula' in f && f.formula) || f.type === 'computed') needed.push(`${f.id}.how`);
          if (f.type === 'levels') for (const k of ['rating', 'level', 'placeholder', 'none', 'hidden']) needed.push(`${f.id}.${k}`);
        }
        for (const loc of ['pl', 'en']) {
          const missing = needed.filter((k) => labels[loc]![k] === undefined || (k !== 'flaw_levels.rating' && !k.endsWith('.rating') && labels[loc]![k] === ''));
          assert.deepEqual(missing, [], `missing ${loc} labels`);
        }
      });

      it('has the five Archetypes, each with the dice given and the dice left now, a roll button on the second', () => {
        for (const a of ids) {
          const given = fields.find((f) => f.id === a);
          const now = fields.find((f) => f.id === `${a}_now`);
          assert.ok(given && given.type === 'number' && !('roll' in given && given.roll), `${a} is a number with no roll`);
          assert.ok(now && now.type === 'number' && now.roll === true, `${a}_now rolls`);
        }
        assert.equal(fields.filter((f) => f.type === 'number' && f.roll).length, 5);
      });

      it('counts the dice shared out and keeps a wound out of the sum', () => {
        const dice = Object.fromEntries(ids.map((a, i) => [a, i]));
        const card = new CardEvaluator(template, { ...dice, [`${ids[4]!}_now`]: 0 });
        assert.equal(card.value('dice_total'), 0 + 1 + 2 + 3 + 4);
        assert.equal(card.value(`${ids[3]!}_now`), 3, 'the dice left follow the dice given');
        assert.equal(new CardEvaluator(template, {}).value('dice_total'), 0);
      });

      it(`${WITH_WIND.includes(v.id) ? 'has' : 'has no'} Wind of Corruption and ${WITH_FLAW.includes(v.id) ? 'has' : 'has no'} Taint, as the printed sheet`, () => {
        assert.equal(fields.some((f) => f.id === 'wind'), WITH_WIND.includes(v.id));
        assert.equal(fields.some((f) => f.id === 'flaw_level'), WITH_FLAW.includes(v.id));
      });

      it('keeps what is typed and cuts numbers to the printed boxes', () => {
        const typed: Record<string, unknown> = { name: 'Owain', [ids[0]!]: 3, [`${ids[1]!}_now`]: 1 };
        const { values, errors } = sanitizeValues(template, typed);
        assert.deepEqual(errors, []);
        assert.equal(values['name'], 'Owain');
        assert.equal(values[ids[0]!], 3);
        assert.equal(sanitizeValues(template, { [ids[2]!]: 11 }).values[ids[2]!], 10);
      });
    });
  }

  it('universal: the player names the Archetypes and a tracker of their own', () => {
    const t = templateSchema.parse(read('universal.json'));
    const { values } = sanitizeValues(t, { a1_name: 'Szermierz', track_title: 'Wiatr', track: 3, track_levels: ['a', 'b'] });
    assert.equal(values['a1_name'], 'Szermierz');
    assert.equal(values['track'], 3);
    assert.deepEqual(values['track_levels'], ['a', 'b']);
  });

  it('pirate: the ship and the boxes of luck and experience of the printed sheet', () => {
    const t = templateSchema.parse(read('pirate.json'));
    const { values } = sanitizeValues(t, { ship_name: 'Czarna Perła', hull: 4, crew: 2, sails: 3, guns: 1, devil_luck: 3, experience: 9, cargo: 'rum' });
    assert.equal(values['hull'], 4);
    assert.equal(values['devil_luck'], 3);
    assert.equal(values['experience'], 4, 'four boxes at most');
    assert.equal(values['cargo'], 'rum');
  });

  it('pokemon: a table of pokémon with a type and a description, no limit, a backpack and a pokédex', () => {
    const t = templateSchema.parse(read('pokemon.json'));
    const f = t.sections.flatMap((s) => s.fields);
    assert.equal(f.filter((x) => x.id.startsWith('badge_')).length, 0, 'the sheet has nothing to tick but the Archetypes');
    const team = f.find((x) => x.id === 'pokemon_team');
    assert.ok(team && team.type === 'table');
    assert.deepEqual(team.columns.map((c) => [c.id, c.type, c.width]), [['creature', 'text', 25], ['kind', 'text', 25], ['note', 'textarea', 50]]);
    assert.ok(team.columns[2]?.type === 'textarea' && team.columns[2].inline === true);
    const row = { creature: 'Pikachu', kind: 'Elektryczny', note: 'Dostał od Asha\nlubi jagody' };
    const ok = sanitizeValues(t, { pokemon_team: Array(9).fill(row), backpack: 'x', pokedex: 'y', age: '10', other: 'z' });
    assert.deepEqual(ok.errors, []);
    assert.equal((ok.values['pokemon_team'] as unknown[]).length, 9, 'more than six are kept');
    assert.deepEqual((ok.values['pokemon_team'] as unknown[])[0], row);
  });

  it('the plus and minus lines are called Plusy and Minusy on every sheet that has them', () => {
    for (const v of ['pirate', 'ilvermorny']) {
      const pl = read(`${v}.pl.json`) as Record<string, string>;
      const en = read(`${v}.en.json`) as Record<string, string>;
      assert.equal(pl['trait_plus'], 'Plusy');
      assert.equal(pl['trait_minus'], 'Minusy');
      assert.equal(pl['trait_other'], 'Inne');
      assert.equal(en['trait_plus'], 'Pluses');
      assert.equal(en['trait_minus'], 'Minuses');
    }
    const pirate = read('pirate.pl.json') as Record<string, string>;
    assert.deepEqual([pirate['ship_plus_1'], pirate['ship_plus_2'], pirate['ship_minus']], ['Plusy', 'Plusy', 'Minusy']);
  });

  it('ilvermorny: nine States, all circles, two of them with two, and Karma of three boxes', () => {
    const t = templateSchema.parse(read('ilvermorny.json'));
    const f = t.sections.flatMap((s) => s.fields);
    const states = f.filter((x) => x.id.startsWith('st_'));
    assert.equal(states.length, 9);
    assert.ok(states.every((x) => x.type === 'dots' && x.markFirst === true), 'every State is drawn the same way, its circles before the name');
    assert.deepEqual(states.map((x) => (x.type === 'dots' ? x.max : 0)), [1, 2, 2, 1, 1, 1, 1, 1, 1]);
    assert.ok(f.some((x) => x.id === 'trait_other'), 'the third line under Plusy and Minusy');
    const { values } = sanitizeValues(t, { st_wounded: 5, st_cursed: 1, st_tired: 1, karma: 9 });
    assert.equal(values['st_wounded'], 2, 'two circles at most');
    assert.equal(values['st_tired'], 1);
    assert.equal(values['karma'], 3);
  });

  it('potter and starwars: Karma of nine circles and a scale of six, with no rules attached', () => {
    for (const v of ['potter', 'starwars']) {
      const t = templateSchema.parse(read(`${v}.json`));
      const { values } = sanitizeValues(t, { karma: 20, karma_scale: 9 });
      assert.equal(values['karma'], 9);
      assert.equal(values['karma_scale'], 6);
    }
  });
});
