import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { advancementAward, CardEvaluator, sanitizeValues, systemSchema, templateSchema, validateTemplate, type Labels } from '../src';

const dir = join(fileURLToPath(new URL('.', import.meta.url)), '../../../templates/vaesen');
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));

/** The Attributes and the skills under them (Vaesen. Mityczne istoty, pp. 20-21; the sheet lists them in this order). */
const ATTRIBUTES = {
  physique: ['agility', 'force', 'close_combat'],
  precision: ['medicine', 'stealth', 'ranged_combat'],
  logic: ['vigilance', 'investigation', 'learning'],
  empathy: ['inspiration', 'manipulation', 'insight'],
};

const needed = (template: ReturnType<typeof templateSchema.parse>): string[] => {
  const keys: string[] = [];
  for (const s of template.sections) {
    keys.push(`section.${s.id}`);
    if (s.tab) keys.push(`tab.${s.tab}`);
    for (const f of s.fields) {
      keys.push(f.id);
      if ((f.type === 'text' || f.type === 'textarea') && f.mark) keys.push(`${f.id}.mark`);
      if (f.type === 'table') for (const c of f.columns) keys.push(`${f.id}.${c.id}`);
    }
  }
  return keys;
};

describe('the Vaesen system', () => {
  it('lists the character sheet and the headquarters sheet', () => {
    const system = systemSchema.parse(read('system.json'));
    assert.equal(system.id, 'vaesen');
    assert.deepEqual(system.variants.map((v) => v.id), ['character', 'headquarters']);
  });
});

describe('Vaesen character sheet template', () => {
  const template = templateSchema.parse(read('character.json'));
  const labels: Record<string, Labels> = { pl: read('character.pl.json'), en: read('character.en.json') };
  const fields = template.sections.flatMap((s) => s.fields);

  it('matches the schema and passes static validation', () => {
    assert.deepEqual(validateTemplate(template), []);
    assert.equal(template.system, 'vaesen');
    assert.equal(template.variant, 'character');
    assert.equal(template.roll, 'yearzero');
    assert.equal(template.shared, undefined, 'the character sheet is not a card that a campaign shares');
  });

  it('has every label in Polish and English', () => {
    for (const loc of ['pl', 'en']) assert.deepEqual(needed(template).filter((k) => !labels[loc]![k]), [], `missing ${loc} labels`);
  });

  it('has a tooltip text for every value field', () => {
    const described = fields.filter((f) => f.type === 'number' || f.type === 'skill' || f.type === 'dots' || f.type === 'computed');
    for (const loc of ['pl', 'en']) assert.deepEqual(described.map((f) => `${f.id}.desc`).filter((k) => !labels[loc]![k]), [], `missing ${loc} descriptions`);
  });

  it('has four Attributes and twelve skills, three under each (pp. 20-21)', () => {
    for (const [attr, skills] of Object.entries(ATTRIBUTES)) {
      const a = fields.find((f) => f.id === attr);
      assert.ok(a && a.type === 'number' && a.pool === 'attribute' && a.max === 5, attr);
      for (const s of skills) {
        const f = fields.find((x) => x.id === s);
        assert.ok(f && f.type === 'number' && f.pool === 'ability' && f.max === 5 && f.min === 0 && f.defaultAttribute === attr, s);
      }
    }
    assert.equal(fields.filter((f) => f.type === 'number' && f.pool === 'ability').length, 12);
  });

  it('has the Conditions of the book in two kinds, each with its own Exhaustion box (pp. 24, 40)', () => {
    const kinds = template.conditions!;
    assert.deepEqual(kinds.map((k) => k.id), ['physical', 'mental']);
    assert.deepEqual(kinds[0]!.attributes, ['physique', 'precision']);
    assert.deepEqual(kinds[1]!.attributes, ['logic', 'empathy']);
    for (const k of kinds) {
      assert.equal(k.fields.length, 3);
      for (const id of [...k.fields, k.exhausted]) assert.ok(fields.some((f) => f.id === id && f.type === 'checkbox'), id);
    }
  });

  it('keeps Resources between 1 and 8 (rolled as that many dice) and the experience as a plain number (pp. 22, 25)', () => {
    const r = fields.find((f) => f.id === 'resources');
    assert.ok(r && r.type === 'number' && r.min === 1 && r.max === 8 && r.roll === true);
    const xp = fields.find((f) => f.id === 'xp');
    assert.ok(xp && xp.type === 'number' && xp.min === 0);
    const damage = (fields.find((f) => f.id === 'weapons') as { columns: Array<{ id: string; type: string }> }).columns.find((c) => c.id === 'damage');
    assert.equal(damage?.type, 'text');
  });

  it('asks eight questions after a Mystery, a point of experience for each yes (p. 25)', () => {
    assert.deepEqual(template.advancement, { pool: 'xp', page: 25, questions: ['took_part', 'confronted', 'identified', 'secret', 'protected', 'learned', 'expanded_hq', 'remarkable'] });
    const award = advancementAward(template, { xp: 3, name: 'K' }, ['took_part', 'learned']);
    assert.ok(!('error' in award));
    assert.equal(award.points, 2);
    assert.equal(award.after, 5);
    assert.deepEqual(award.patch, { xp: 5 });
    assert.deepEqual(advancementAward(template, {}, ['name']), { error: 'unknown_question' });
    assert.deepEqual(advancementAward(template, { xp: 1 }, []), { error: 'nothing_answered' });
    assert.deepEqual(advancementAward(template, { xp: 999 }, ['remarkable']), { error: 'pool_full' });
    for (const lang of ['pl', 'en']) {
      const labels = read(`character.${lang}.json`) as Labels;
      for (const q of template.advancement!.questions) assert.ok(labels[`adv.${q}`], `${lang}: adv.${q}`);
      assert.ok(labels['adv.title'] && labels['adv.hint'], lang);
    }
  });

  it('has a tab of its own for the backstory', () => {
    const sec = template.sections.find((x) => x.id === 'backstory');
    assert.equal(sec?.tab, 'backstory');
    assert.equal(sec?.fields[0]?.type, 'textarea');
  });

  it('shows fellow players the identity and the talents only (public sections)', () => {
    assert.deepEqual(template.sections.filter((sec) => sec.public).map((sec) => sec.id), ['identity', 'talents']);
  });

  it('stores only what was typed, and the Conditions as ticks', () => {
    const { values, errors } = sanitizeValues(template, { name: 'Kaspar', physique: 3, force: 2, cond_wounded: true, resources: 4 });
    assert.deepEqual(errors, []);
    assert.equal(values['physique'], 3);
    assert.equal(values['cond_wounded'], true);
    const ev = new CardEvaluator(template, values);
    assert.equal(ev.value('force'), 2);
    assert.equal(ev.value('agility'), null);
  });

  it('keeps an Attribute within 2-5 (p. 20) and a skill within 0-5, as every number field is kept', () => {
    const { values } = sanitizeValues(template, { physique: 6, force: -1, logic: 0 });
    assert.equal(values['physique'], 5);
    assert.equal(values['force'], 0);
    assert.equal(values['logic'], 2);
  });
});

describe('Vaesen headquarters sheet template', () => {
  const template = templateSchema.parse(read('headquarters.json'));
  const labels: Record<string, Labels> = { pl: read('headquarters.pl.json'), en: read('headquarters.en.json') };
  const fields = template.sections.flatMap((s) => s.fields);

  it('matches the schema and is the card of a campaign that is called a headquarters', () => {
    assert.deepEqual(validateTemplate(template), []);
    assert.equal(template.system, 'vaesen');
    assert.equal(template.variant, 'headquarters');
    assert.equal(template.shared, 'headquarters');
    assert.equal(template.roll, undefined);
  });

  it('has every label in Polish and English, and the name of its kind', () => {
    for (const loc of ['pl', 'en']) {
      assert.deepEqual([...needed(template), 'shared.name'].filter((k) => !labels[loc]![k]), [], `missing ${loc} labels`);
      assert.deepEqual(fields.filter((f) => f.type === 'number').map((f) => `${f.id}.desc`).filter((k) => !labels[loc]![k]), []);
    }
  });

  it('has the four kinds of Upgrades of the sheet: a name, a function and an asset each (pp. 88-95)', () => {
    for (const id of ['facilities', 'discovered', 'contacts', 'staff']) {
      const f = fields.find((x) => x.id === id);
      assert.ok(f && f.type === 'table', id);
      assert.equal(f.columns.length, 3);
      assert.deepEqual(f.columns.map((c) => c.id.replace(/^[a-z]+_/, '')), ['name', 'function', 'asset']);
    }
  });

  it('asks seven questions after a Mystery, a development point for each yes (p. 87)', () => {
    assert.equal(template.advancement?.pool, 'points');
    assert.equal(template.advancement?.page, 87);
    assert.equal(template.advancement?.questions.length, 7);
    const award = advancementAward(template, { points: 2 }, ['hq_scene', 'contacts', 'heroic']);
    assert.ok(!('error' in award) && award.after === 5);
    for (const loc of ['pl', 'en']) for (const q of template.advancement!.questions) assert.ok(labels[loc]![`adv.${q}`], `${loc}: adv.${q}`);
  });

  it('keeps what was typed in the tables', () => {
    const rows = [{ fac_name: 'Biblioteka', fac_function: 'Wskazówki' }];
    const { values, errors } = sanitizeValues(template, { name: 'Gyllencreutz', points: 3, facilities: rows });
    assert.deepEqual(errors, []);
    assert.equal(values['points'], 3);
    assert.deepEqual(values['facilities'], rows);
  });
});
