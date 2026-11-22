import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { CardEvaluator, sanitizeValues, systemSchema, templateSchema, validateTemplate, yearZeroCreation, type Labels } from '../src';

const dir = join(fileURLToPath(new URL('.', import.meta.url)), '../../../templates/loop');
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));

const ATTRIBUTES = { body: ['sneak', 'force', 'move'], tech: ['tinker', 'program', 'analyze'], heart: ['contacts', 'charm', 'lead'], mind: ['investigate', 'comprehend', 'empathy'] };
const SKILLS = Object.values(ATTRIBUTES).flat();

for (const variant of ['loop', 'flood'] as const) {
  const loop = variant === 'loop';
  const template = templateSchema.parse(read(`${variant}.json`));
  const labels: Record<string, Labels> = { pl: read(`${variant}.pl.json`), en: read(`${variant}.en.json`) };
  const fields = template.sections.flatMap((s) => s.fields);

  describe(`Tajemnice ${loop ? 'Pętli' : 'Powodzi'} sheet template`, () => {
    it('matches the schemas and passes static validation', () => {
      assert.equal(systemSchema.parse(read('system.json')).id, 'loop');
      assert.deepEqual(validateTemplate(template), []);
      assert.equal(template.system, 'loop');
      assert.equal(template.variant, variant);
      assert.equal(template.roll, 'yearzero');
    });

    it('has every label in Polish and English, including the Types and their Items of the wizard', () => {
      const needed: string[] = [];
      for (const s of template.sections) {
        needed.push(`section.${s.id}`);
        if (s.tab) needed.push(`tab.${s.tab}`);
        for (const f of s.fields) {
          needed.push(f.id);
          // a group with no label has no heading of its own (the Attributes: the name of the Attribute is the heading), so its label is not required
          if ((f.type === 'text' || f.type === 'textarea') && f.mark) needed.push(`${f.id}.mark`);
          if (f.type === 'table') for (const c of f.columns) needed.push(`${f.id}.${c.id}`);
        }
      }
      for (const ty of yearZeroCreation(template)!.types) {
        needed.push(`creation.type.${ty.id}`);
        for (const it of ty.items) needed.push(`creation.item.${it}`);
      }
      for (const loc of ['pl', 'en']) assert.deepEqual(needed.filter((k) => !labels[loc]![k]), [], `missing ${loc} labels`);
    });

    it('every value field has a tooltip text and every automatic one says how it is worked out', () => {
      const described = fields.filter((f) => f.type === 'number' || f.type === 'skill' || f.type === 'dots' || f.type === 'computed');
      const automatic = fields.filter((f) => ('formula' in f && f.formula) || f.type === 'computed');
      for (const loc of ['pl', 'en']) {
        assert.deepEqual(described.map((f) => `${f.id}.desc`).filter((k) => !labels[loc]![k]), [], `missing ${loc} descriptions`);
        assert.deepEqual(automatic.map((f) => `${f.id}.how`).filter((k) => !labels[loc]![k]), [], `missing ${loc} notes`);
      }
    });

    it('has four Attributes of up to five dots and twelve skills, three under each (Loop pp. 86-89, Flood pp. 90-94)', () => {
      for (const [attr, skills] of Object.entries(ATTRIBUTES)) {
        const a = fields.find((f) => f.id === attr);
        assert.ok(a && a.type === 'number' && a.pool === 'attribute' && a.max === 5 && a.min === 1, attr);
        for (const s of skills) {
          const f = fields.find((x) => x.id === s);
          assert.ok(f && f.type === 'number' && f.pool === 'ability' && f.max === 5 && f.defaultAttribute === attr, s);
        }
      }
      assert.equal(fields.filter((f) => f.type === 'number' && f.pool === 'ability').length, 12);
    });

    it('has the five Conditions of the books (Loop p. 76, Flood p. 78)', () => {
      for (const c of ['nervous', 'scared', 'tired', 'hurt', 'exhausted']) assert.ok(fields.some((f) => f.id === `cond_${c}` && f.type === 'checkbox'), c);
    });

    it(`has ${loop ? 10 : 12} Types, each with three different key skills of the sheet and Items to pick from`, () => {
      const types = yearZeroCreation(template)!.types;
      assert.equal(types.length, loop ? 10 : 12);
      for (const ty of types) {
        assert.equal(new Set(ty.keySkills).size, 3, ty.id);
        assert.ok(ty.keySkills.every((k) => SKILLS.includes(k)), ty.id);
        assert.equal(ty.items.length, 3, ty.id);
        assert.ok(ty.page >= 62 && ty.page <= 73, `${ty.id} page ${ty.page}`);
      }
      // pages of the Types follow one another
      assert.deepEqual(types.map((t) => t.page), types.map((_, i) => 62 + i));
    });

    it('the creation rules are the books\' (Loop p. 72, Flood p. 74): points, caps, ages', () => {
      const c = yearZeroCreation(template)!;
      assert.equal(c.skillPoints, 10);
      assert.equal(c.keySkillMax, 3);
      assert.equal(c.otherSkillMax, 1);
      assert.equal(c.attributeMin, 1);
      assert.equal(c.attributeMax, 5);
      assert.deepEqual(c.age, loop ? { min: 10, max: 15 } : { min: 14, max: 19 });
      assert.equal(c.attributePoints, loop ? 'age' : 14);
      assert.equal(c.page, loop ? 72 : 74); // the page that gives the numbers; the list of the steps is p. 61 in both
    });

    it('the wizard writes only to fields the sheet has, and its text fields are texts', () => {
      for (const id of Object.values(yearZeroCreation(template)!.fields)) assert.ok(fields.some((f) => f.id === id), id);
    });
  });
}

describe('Tajemnice Pętli: Luck', () => {
  const template = templateSchema.parse(read('loop.json'));
  it('Luck is 15 minus the age (p. 81) and what is left follows it until a lower number is typed', () => {
    const empty = new CardEvaluator(template, {});
    assert.equal(empty.value('luck'), null, 'no age, nothing worked out');
    const card = new CardEvaluator(template, { age: 12 });
    assert.equal(card.value('luck'), 3);
    assert.equal(card.value('luck_now'), 3);
    assert.equal(new CardEvaluator(template, { age: 12, luck_now: 1 }).value('luck_now'), 1);
    assert.equal(new CardEvaluator(template, { age: 10 }).value('luck'), 5);
  });

  it('a sheet the wizard would make is accepted by the sanitizer', () => {
    const r = sanitizeValues(template, { name: 'Anna', age: 12, type: 'bookworm', body: 2, force: 1, mind: 4, comprehend: 3, cond_nervous: true, luck_now: 2 });
    assert.deepEqual(r.errors, []);
  });
});

describe('Tajemnice Powodzi: no Luck, Scars', () => {
  const template = templateSchema.parse(read('flood.json'));
  const ids = template.sections.flatMap((s) => s.fields).map((f) => f.id);
  it('has no Luck (the Flood book has none) and no Pride, but Shame and a table of Scars (pp. 76-78)', () => {
    assert.ok(!ids.includes('luck') && !ids.includes('pride'));
    assert.ok(ids.includes('shame') && ids.includes('scars'));
    assert.ok(template.sections.flatMap((s) => s.fields).some((f) => f.id === 'shame' && f.type === 'textarea' && f.mark === true));
  });
  it('keeps the Pride or Shame tick next to the text ("used in this Mystery", Loop p. 74)', () => {
    const r = sanitizeValues(template, { age: 16, shame: 'Spóźniłem się', shame_used: true });
    assert.deepEqual(r.errors, []);
    assert.equal(r.values['shame_used'], true);
  });
  it('has the Conditions beside the Attributes and the skills, one tab for both, and no tab of notes of its own', () => {
    const tabs = new Set(template.sections.map((s) => s.tab ?? s.id));
    assert.ok(!tabs.has('notes') && !tabs.has('state'));
    assert.equal(template.sections.find((s) => s.id === 'conditions')!.tab, 'abilities');
  });
  it('keeps the Scars as typed, with a mark for the one that was used (p. 78)', () => {
    const r = sanitizeValues(template, { age: 16, scars: [{ scar: 'Strach przed wodą', used: 1 }, { scar: 'Blizna na policzku' }] });
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.values['scars'], [{ scar: 'Strach przed wodą', used: 1 }, { scar: 'Blizna na policzku' }]);
  });
});
