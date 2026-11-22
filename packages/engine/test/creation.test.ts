import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { attributeBudget, creationLayout, creationProblems, creationValues, sanitizeValues, skillCap, templateSchema, yearZeroCreation, type CreationChoice } from '../src';

const dir = join(fileURLToPath(new URL('.', import.meta.url)), '../../../templates/loop');
const load = (f: string) => templateSchema.parse(JSON.parse(readFileSync(join(dir, f), 'utf8')));
const loop = load('loop.json');
const flood = load('flood.json');

// a Bookworm of 12: 12 points over four Attributes, 10 over the skills (p. 61)
const bookworm: CreationChoice = {
  type: 'bookworm',
  age: 12,
  attributes: { body: 2, tech: 3, heart: 2, mind: 5 },
  skills: { analyze: 3, investigate: 3, comprehend: 2, move: 1, charm: 1 },
};

describe('creation of a Year Zero character (Loop and Flood p. 61)', () => {
  it('finds the four Attributes and twelve skills with their Attributes in the sheet', () => {
    const l = creationLayout(loop);
    assert.deepEqual(l.attributes, ['body', 'tech', 'heart', 'mind']);
    assert.equal(l.skills.length, 12);
    assert.deepEqual(l.skills.filter((s) => s.attribute === 'mind').map((s) => s.id), ['investigate', 'comprehend', 'empathy']);
  });

  it('the points for the Attributes are the age in the Loop and 14 in the Flood', () => {
    assert.equal(attributeBudget(loop, 12), 12);
    assert.equal(attributeBudget(loop, 10), 10);
    assert.equal(attributeBudget(flood, 14), 14);
    assert.equal(attributeBudget(flood, 19), 14);
  });

  it('a key skill of the Type can be 3, any other 1', () => {
    assert.equal(skillCap(loop, 'bookworm', 'analyze'), 3);
    assert.equal(skillCap(loop, 'bookworm', 'force'), 1);
    assert.equal(skillCap(loop, 'nonsense', 'force'), 0);
  });

  it('a correct choice has no problems', () => {
    assert.deepEqual(creationProblems(loop, bookworm), []);
  });

  it('says what is wrong: the Type, the age, the Attributes, the skills', () => {
    assert.ok(creationProblems(loop, { ...bookworm, type: '' }).includes('type'));
    assert.ok(creationProblems(loop, { ...bookworm, age: 16 }).includes('age'));
    assert.ok(creationProblems(loop, { ...bookworm, age: 9 }).includes('age'));
    // 12 points: one short, and one Attribute at 0
    assert.deepEqual(creationProblems(loop, { ...bookworm, attributes: { ...bookworm.attributes, body: 1 } }), ['attribute_points']);
    assert.ok(creationProblems(loop, { ...bookworm, attributes: { body: 0, tech: 3, heart: 4, mind: 5 } }).includes('attribute_range'));
    assert.ok(creationProblems(loop, { ...bookworm, attributes: { body: 6, tech: 2, heart: 2, mind: 2 } }).includes('attribute_range'));
    assert.deepEqual(creationProblems(loop, { ...bookworm, skills: { ...bookworm.skills, charm: 0 } }), ['skill_points']);
    assert.ok(creationProblems(loop, { ...bookworm, skills: { analyze: 3, investigate: 3, comprehend: 2, force: 2 } }).includes('skill_range'), 'a skill outside the Type is at most 1');
    assert.ok(creationProblems(loop, { ...bookworm, skills: { analyze: 4, investigate: 3, comprehend: 2, charm: 1 } }).includes('skill_range'), 'a key skill is at most 3');
  });

  it('the age changes how many points the Attributes take, in the Loop only', () => {
    const older = { ...bookworm, age: 14 };
    assert.deepEqual(creationProblems(loop, older), ['attribute_points']);
    const teen: CreationChoice = { type: 'hacker', age: 17, attributes: { body: 2, tech: 5, heart: 2, mind: 5 }, skills: { program: 3, analyze: 3, comprehend: 2, move: 1, charm: 1 } };
    assert.deepEqual(creationProblems(flood, teen), []);
    assert.ok(creationProblems(flood, { ...teen, age: 13 }).includes('age'));
    assert.ok(creationProblems(flood, { ...teen, age: 20 }).includes('age'));
  });

  it('every Type of both books can be filled in with the points the book gives', () => {
    for (const t of [loop, flood]) {
      const age = yearZeroCreation(t)!.age.min;
      const budget = attributeBudget(t, age);
      for (const ty of yearZeroCreation(t)!.types) {
        // the 10 points: 3 + 3 + 3 on the key skills, 1 more on another
        const other = creationLayout(t).skills.find((s) => !ty.keySkills.includes(s.id))!.id;
        const skills = { [ty.keySkills[0]!]: 3, [ty.keySkills[1]!]: 3, [ty.keySkills[2]!]: 3, [other]: 1 };
        // spread the Attribute points: 1 each, then one at a time up to 5
        const attributes: Record<string, number> = { body: 1, tech: 1, heart: 1, mind: 1 };
        let left = budget - 4;
        for (const id of Object.keys(attributes)) while (left > 0 && attributes[id]! < 5) (attributes[id]!++, left--);
        assert.deepEqual(creationProblems(t, { type: ty.id, age, attributes, skills }), [], ty.id);
      }
    }
  });

  it('makes the values of the sheet: only what was chosen, and they pass the sanitizer', () => {
    const v = creationValues(loop, bookworm, { name: ' Anna ', typeLabel: 'Mól Książkowy', item: 'Encyklopedia', text: { problem: 'Brakuje nam pieniędzy.', nonsense: 'x', pride: '' } });
    assert.equal(v['name'], 'Anna');
    assert.equal(v['type'], 'Mól Książkowy');
    assert.equal(v['age'], 12);
    assert.equal(v['mind'], 5);
    assert.equal(v['analyze'], 3);
    assert.equal(v['force'], undefined, 'a skill with no dots is not stored');
    assert.equal(v['problem'], 'Brakuje nam pieniędzy.');
    assert.equal(v['nonsense'], undefined, 'only the text fields of the creation');
    assert.equal(v['pride'], undefined, 'an empty text is not stored');
    assert.deepEqual(sanitizeValues(loop, v).errors, []);
  });
});
