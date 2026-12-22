import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  CardEvaluator,
  cocAge,
  cocBases,
  cocCreation,
  cocInterestPoints,
  cocOccupationPoints,
  cocPickOptions,
  cocProblems,
  cocRollEdu,
  cocRollLuck,
  cocRollStat,
  cocStats,
  cocValues,
  createRng,
  sanitizeValues,
  templateSchema,
  validateTemplate,
  type CocChoice,
  type Rng,
} from '../src';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../templates/coc7');
const t = templateSchema.parse(JSON.parse(readFileSync(path.join(dir, 'modern.json'), 'utf8')));
const labels = { pl: JSON.parse(readFileSync(path.join(dir, 'modern.pl.json'), 'utf8')), en: JSON.parse(readFileSync(path.join(dir, 'modern.en.json'), 'utf8')) } as Record<'pl' | 'en', Record<string, string>>;
const c = cocCreation(t)!;

/** Dice that fall as told. */
const scripted = (...rolls: number[]): Rng => ({ int: () => rolls.shift()! });

/** The example of the book, a journalist of 42 (p. 42). */
const harvey: CocChoice = {
  stats: { str: 20, con: 70, siz: 80, dex: 60, app: 85, int: 85, pow: 45, edu: 80 },
  age: 42,
  reduce: { dex: 5 },
  eduGain: 4,
  luck: 45,
  occupation: 'journalist',
  formula: 0,
  picks: [['sk_fast_talk'], ['sk_occult', '+science#1']],
  extras: ['+science#1'],
  names: { sk_art_craft: 'Fotografia', '+science#1': 'Archeologia', sk_language_own: 'angielski' },
  occupationPoints: { sk_credit_rating: 30, sk_library_use: 60, sk_psychology: 50, sk_art_craft: 45, '+science#1': 40, sk_language_own: 6 },
  interestPoints: { sk_dodge: 30, sk_art_craft: 10 },
};
const but = (patch: Partial<CocChoice>): CocChoice => ({ ...harvey, ...patch });

describe('creation of an Investigator (pp. 34-50)', () => {
  test('the example of p. 42', () => {
    assert.deepEqual(cocProblems(t, harvey), []);
    assert.deepEqual(cocStats(c, harvey), { str: 20, con: 70, dex: 55, app: 80, pow: 45, siz: 80, int: 85, edu: 84 });
    assert.equal(cocOccupationPoints(c, harvey), 336);
    assert.equal(cocInterestPoints(c, harvey), 170);
    const v = cocValues(t, harvey, { name: ' Harvey Walters ', occupation: 'Dziennikarz', text: { traits: 'Bawidamek', ideology: 'Przeznaczenie' }, key: 'ideology' });
    assert.deepEqual([v['hp'], v['san'], v['mp'], v['luck'], v['age']], [15, 45, 9, 45, 42]);
    assert.equal(new CardEvaluator(t, v).value('move'), 6);
    assert.deepEqual([v['name'], v['occupation'], v['ideology'], v['traits']], ['Harvey Walters', 'Dziennikarz', '★ Przeznaczenie', 'Bawidamek']);
    // the base value is added to the points; Dodge and the own language start from the characteristics after the age
    assert.deepEqual([v['sk_library_use'], v['sk_art_craft'], v['sk_art_craft_name'], v['sk_dodge'], v['sk_language_own']], [80, 60, 'Fotografia', 57, 90]);
    assert.deepEqual(v['custom_skills'], [{ prefix: 'science', skill_name: 'Archeologia', base: 1, value: 41 }]);
    assert.equal(v['sk_occult'], undefined, 'a skill with no points stays at its base');
    assert.deepEqual(sanitizeValues(t, v).errors, []);
  });

  test('the dice: 3D6 x 5, (2D6 + 6) x 5, Luck once or the best of two', () => {
    assert.equal(cocRollStat(c, 'str', scripted(1, 2, 3)), 30);
    assert.equal(cocRollStat(c, 'siz', scripted(1, 1)), 40);
    assert.deepEqual(cocRollLuck(c, cocAge(c, 30)!, scripted(3, 3, 3)), [45]);
    assert.deepEqual(cocRollLuck(c, cocAge(c, 17)!, scripted(1, 1, 1, 6, 6, 6)), [15, 90]);
    const rng = createRng();
    for (let i = 0; i < 300; i++) {
      for (const [id, min] of [['pow', 15], ['edu', 40]] as const) {
        const n = cocRollStat(c, id, rng);
        assert.ok(n >= min && n <= 90 && n % 5 === 0, `${id} ${n}`);
      }
    }
  });

  test('EDU checks: only above EDU, the second one against the new value, never past 99', () => {
    assert.deepEqual(cocRollEdu(c, harvey, scripted(86, 4, 82)), [{ roll: 86, gain: 4 }, { roll: 82, gain: 0 }]);
    assert.deepEqual(cocRollEdu(c, but({ stats: { ...harvey.stats, edu: 95 } }), scripted(100, 9, 100, 10)), [{ roll: 100, gain: 4 }, { roll: 100, gain: 0 }]);
    assert.deepEqual(cocRollEdu(c, but({ age: 16 }), scripted()), []);
  });

  test('the ages (p. 36)', () => {
    assert.equal(cocAge(c, 14), undefined);
    assert.equal(cocAge(c, 91), undefined);
    assert.deepEqual([15, 19, 20, 39, 40, 50, 60, 70, 80, 90].map((n) => [cocAge(c, n)!.points, cocAge(c, n)!.app, cocAge(c, n)!.eduChecks]), [[5, 0, 0], [5, 0, 0], [0, 0, 1], [0, 0, 1], [5, 5, 2], [10, 10, 3], [20, 15, 4], [40, 20, 4], [80, 25, 4], [80, 25, 4]]);
    const young = but({ age: 17, reduce: { siz: 5 }, eduGain: null });
    assert.deepEqual([cocStats(c, young)['edu'], cocStats(c, young)['siz']], [75, 75]);
    assert.ok(!cocProblems(t, young).includes('reduce') && !cocProblems(t, young).includes('edu'));
    assert.ok(cocProblems(t, but({ reduce: {} })).includes('reduce'));
    assert.ok(cocProblems(t, but({ reduce: { siz: 5 } })).includes('reduce'), 'the older ones do not shrink');
    assert.ok(cocProblems(t, but({ age: 82, reduce: { str: 20, con: 30, dex: 30 } })).includes('reduce'), 'nothing goes below 1');
    assert.ok(cocProblems(t, but({ eduGain: null })).includes('edu'));
  });

  test('limits of the skills', () => {
    const has = (patch: Partial<CocChoice>, p: string) => assert.ok(cocProblems(t, but(patch)).includes(p as never), p);
    has({ occupationPoints: { sk_credit_rating: 41 } }, 'credit'); // 9-30 for a journalist
    has({ occupationPoints: { sk_credit_rating: 8 } }, 'credit');
    has({ occupationPoints: { ...harvey.occupationPoints, sk_law: 5 } }, 'occupation_points');
    has({ occupationPoints: { ...harvey.occupationPoints, sk_history: 200 } }, 'occupation_points');
    has({ interestPoints: { sk_law: 60, sk_swim: 60, sk_climb: 60 } }, 'interest_points');
    has({ interestPoints: { sk_mythos: 5 } }, 'range');
    has({ interestPoints: { sk_library_use: 40 } }, 'range'); // 20 + 60 + 40
    has({ picks: [['sk_law'], ['sk_occult', 'sk_swim']] }, 'picks');
    has({ picks: [['sk_charm'], ['sk_occult', 'sk_history']] }, 'picks'); // history is there already
    has({ names: {} }, 'names');
    has({ occupation: '' }, 'occupation');
    assert.ok(!cocPickOptions(t, harvey, 1).includes('sk_mythos') && !cocPickOptions(t, harvey, 1).includes('sk_credit_rating') && !cocPickOptions(t, harvey, 1).includes('sk_history'));
    assert.equal(cocBases(t, harvey)('+art_craft#2'), 5);
  });

  test('28 occupations of at most eight skills, with names in both languages', () => {
    const book = c.occupations.filter((o) => !o.own);
    assert.equal(book.length, 28);
    for (const o of c.occupations) {
      // Firearms is one skill of the book and two fields of the sheet; a soldier has nine with that
      const n = o.skills.length - (o.skills.some((s) => s.skill === 'sk_firearms_rifle') ? 1 : 0) + o.picks.reduce((a, p) => a + p.count, 0);
      assert.equal(n, 8, `${o.id}: ${n} skills`);
      assert.ok(o.points.every((p) => Object.values(p).reduce((a, b) => a + b, 0) === 4), o.id);
      for (const l of [labels.pl, labels.en]) {
        assert.ok(l[`creation.occupation.${o.id}`], o.id);
        for (const s of o.skills) if (s.about) assert.ok(l[`creation.about.${s.about}`], s.about);
      }
    }
    assert.deepEqual(validateTemplate(t), []);
  });
});
