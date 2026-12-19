import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import {
  archetypeAttributeBudget,
  archetypeAttributeCap,
  archetypeCreation,
  archetypeProblems,
  archetypeSkillBudget,
  archetypeSkillCap,
  archetypeValues,
  canActYearZero,
  creationLayout,
  rollYearZero,
  sanitizeValues,
  templateSchema,
  validateTemplate,
  type ArchetypeChoice,
  type Labels,
} from '../src';

const dir = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..', 'templates', 'vaesen');
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
const template = templateSchema.parse(read('character.json'));
const labels: Record<string, Labels> = { pl: read('character.pl.json'), en: read('character.en.json') };
const c = archetypeCreation(template)!;
const layout = creationLayout(template);

/** A legal character of an archetype and an age group: the points go to the best Attribute first, then round the rest. */
function legal(archetypeId: string, age: string): ArchetypeChoice {
  const arch = c.archetypes.find((a) => a.id === archetypeId)!;
  const attributes: Record<string, number> = Object.fromEntries(layout.attributes.map((id) => [id, c.attributeMin]));
  let left = archetypeAttributeBudget(template, age) - c.attributeMin * layout.attributes.length;
  for (const id of [arch.bestAttribute, ...layout.attributes.filter((a) => a !== arch.bestAttribute)]) {
    const add = Math.min(left, archetypeAttributeCap(template, archetypeId, id) - attributes[id]!);
    attributes[id]! += add;
    left -= add;
  }
  const skills: Record<string, number> = {};
  let points = archetypeSkillBudget(template, age);
  for (const s of [layout.skills.find((x) => x.id === arch.bestSkill)!, ...layout.skills.filter((x) => x.id !== arch.bestSkill)]) {
    const add = Math.min(points, archetypeSkillCap(template, archetypeId, s.id));
    if (add > 0) skills[s.id] = add;
    points -= add;
  }
  // what is left goes to the Resources, up to the archetype's highest
  let resources = arch.resources.min;
  while (points > 0 && resources < arch.resources.max) {
    resources++;
    points--;
  }
  return { archetype: archetypeId, age, attributes, skills, resources };
}

describe('Vaesen creation wizard (Vaesen. Mityczne istoty pp. 17-35)', () => {
  it('the template is valid and its labels cover the archetypes, the talents and the ages in both languages', () => {
    assert.deepEqual(validateTemplate(template), []);
    for (const lang of ['pl', 'en']) {
      const l = labels[lang]!;
      for (const a of c.archetypes) {
        assert.ok(l[`creation.archetype.${a.id}`], `${lang} ${a.id}`);
        for (const t of a.talents) assert.ok(l[`creation.talent.${t}`], `${lang} ${t}`);
      }
      for (const a of c.ages) assert.ok(l[`creation.age.${a.id}`], `${lang} ${a.id}`);
      for (const id of [...c.text, ...Object.values(c.fields)]) assert.ok(l[id], `${lang} ${id}`);
    }
  });

  it('has the ten archetypes of the book, one page each, 26-35', () => {
    assert.equal(c.archetypes.length, 10);
    assert.deepEqual(c.archetypes.map((a) => a.page), [26, 27, 28, 29, 30, 31, 32, 33, 34, 35]);
    for (const a of c.archetypes) assert.equal(a.talents.length, 3, a.id);
  });

  it('has the points of the book: Young 15/10, Mature 14/12, Old 13/14 (p. 18)', () => {
    assert.equal(c.page, 18);
    assert.deepEqual(c.ages.map((a) => [a.id, a.attributePoints, a.skillPoints]), [['young', 15, 10], ['mature', 14, 12], ['old', 13, 14]]);
  });

  it('has the Resources of the archetypes as printed (pp. 26-35)', () => {
    const got = Object.fromEntries(c.archetypes.map((a) => [a.id, [a.resources.min, a.resources.max]]));
    assert.deepEqual(got, {
      priest: [4, 6], hunter: [2, 4], officer: [3, 7], doctor: [4, 6], writer: [2, 5],
      vagabond: [1, 3], detective: [2, 5], servant: [2, 4], academic: [4, 6], witch: [1, 4],
    });
  });

  it('the best Attribute may be 5, the others 4; the best skill 3, the others 2 (pp. 20, 21)', () => {
    const priest = c.archetypes.find((a) => a.id === 'priest')!;
    assert.equal(archetypeAttributeCap(template, 'priest', priest.bestAttribute), 5);
    assert.equal(archetypeAttributeCap(template, 'priest', 'logic'), 4);
    assert.equal(archetypeSkillCap(template, 'priest', priest.bestSkill), 3);
    assert.equal(archetypeSkillCap(template, 'priest', 'force'), 2);
  });

  for (const a of ['priest', 'hunter', 'officer', 'doctor', 'writer', 'vagabond', 'detective', 'servant', 'academic', 'witch']) {
    for (const age of ['young', 'mature', 'old']) {
      it(`${a}, ${age}: a legal character can be made`, () => {
        const choice = legal(a, age);
        assert.deepEqual(archetypeProblems(template, choice), []);
        const { values, errors } = sanitizeValues(template, archetypeValues(template, choice, { archetypeLabel: 'x', ageLabel: 'y', talent: 'z' }));
        assert.deepEqual(errors, []);
        for (const id of layout.attributes) assert.equal(values[id], choice.attributes[id]);
      });
    }
  }

  it('refuses what the book does not allow', () => {
    const ok = legal('priest', 'young');
    const priest = c.archetypes.find((a) => a.id === 'priest')!;
    assert.deepEqual(archetypeProblems(template, { ...ok, archetype: 'nobody' }).slice(0, 1), ['archetype']);
    assert.ok(archetypeProblems(template, { ...ok, age: 'ancient' }).includes('age'));
    // an Attribute below the minimum, or above the cap of a not-best Attribute
    assert.ok(archetypeProblems(template, { ...ok, attributes: { ...ok.attributes, logic: 1 } }).includes('attribute_range'));
    assert.ok(archetypeProblems(template, { ...ok, attributes: { ...ok.attributes, logic: 5 } }).includes('attribute_range'));
    // the points have to be spent exactly
    assert.ok(archetypeProblems(template, { ...ok, attributes: { ...ok.attributes, [priest.bestAttribute]: 4 } }).includes('attribute_points'));
    // a skill above its cap
    assert.ok(archetypeProblems(template, { ...ok, skills: { ...ok.skills, force: 3 } }).includes('skill_range'));
    // Resources outside the archetype's range
    assert.ok(archetypeProblems(template, { ...ok, resources: priest.resources.max + 1 }).includes('resources_range'));
    assert.ok(archetypeProblems(template, { ...ok, resources: priest.resources.min - 1 }).includes('resources_range'));
    // a point put into Resources is taken from the skills (p. 22)
    assert.ok(archetypeProblems(template, { ...ok, resources: ok.resources - 1 }).includes('skill_points'));
  });

  it('writes only what was chosen into the new sheet', () => {
    const choice = legal('hunter', 'mature');
    const v = archetypeValues(template, choice, { name: ' Aino ', archetypeLabel: 'Myśliwa', ageLabel: 'Dojrzała', talent: 'Tropicielka', talentDesc: '+2 do Czujności', text: { motivation: 'Zemsta', hacked: 'no' } });
    assert.equal(v['name'], 'Aino');
    assert.equal(v['archetype'], 'Myśliwa');
    assert.equal(v['age_group'], 'Dojrzała');
    // the sheet keeps its talents in a table (template version 3): one row, with the description
    assert.deepEqual(v['talents'], [{ talent_name: 'Tropicielka', talent_desc: '+2 do Czujności' }]);
    assert.equal(v['motivation'], 'Zemsta');
    assert.equal(v['hacked'], undefined);
    assert.equal(v['resources'], choice.resources);
  });
});

describe('Resources roll: dice and nothing else (p. 22, p. 74)', () => {
  it('cannot be pushed, helped by Luck or by Pride, Shame or a Scar', () => {
    const rng = { int: (a: number) => a, bytes: () => new Uint8Array(0) } as never;
    const r = rollYearZero({ label: 'Zasobność', dice: 4, plain: true }, rng);
    assert.equal(r.dice.length, 4);
    assert.equal(r.plain, true);
    assert.equal(canActYearZero(r), false);
    assert.equal(canActYearZero(rollYearZero({ label: 'x', dice: 4 }, rng)), true);
  });
});
