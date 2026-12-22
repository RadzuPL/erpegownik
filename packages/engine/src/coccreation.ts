import { CardEvaluator, type Values } from './compute';
import type { Rng } from './dice';
import type { CocCreation, Template } from './schema';

/**
 * The creation of an Investigator (Call of Cthulhu 7th edition, Polish Keeper's Book, pp. 34-50): the arithmetic of the wizard, apart from the screen, so that
 * it is tested and the browser only draws it. The numbers come from the template (`creation`, kind `coc7`).
 *
 * A skill is named by a key: the id of its field, or `+<kind>#<n>` for a row of the table of additional skills (a second specialisation of a broad skill;
 * `n` is `occ` for the one an occupation asks for, else a number).
 */

export type CocAge = CocCreation['ages'][number];
export type CocOccupation = CocCreation['occupations'][number];

export interface CocChoice {
  /** The characteristics before the age, by field id. */
  stats: Record<string, number>;
  age: number | null;
  /** Points the age takes away, shared out over the characteristics of its `share`. */
  reduce: Record<string, number>;
  /** What the EDU improvement checks gave together; null: not rolled yet. */
  eduGain: number | null;
  luck: number | null;
  /** The id of an occupation, or '' for none yet. */
  occupation: string;
  /** Which of the occupation's ways to count the points. */
  formula: number;
  /** The skills picked for each `picks` of the occupation. */
  picks: string[][];
  /** Specialisations taken on top (`+science#1`), for interests or for a free pick of the occupation. */
  extras: string[];
  /** What a named skill is about, by key. */
  names: Record<string, string>;
  occupationPoints: Record<string, number>;
  interestPoints: Record<string, number>;
}

export type CocProblem = 'stats' | 'age' | 'reduce' | 'edu' | 'luck' | 'occupation' | 'picks' | 'credit' | 'occupation_points' | 'interest_points' | 'names' | 'range';

export function cocCreation(t: Template): CocCreation | undefined {
  return t.creation?.kind === 'coc7' ? t.creation : undefined;
}

const flat = (t: Template) => t.sections.flatMap((s) => s.fields);
const sum = (r: Record<string, number>): number => Object.values(r).reduce((a, b) => a + b, 0);
const whole = (n: unknown, min: number, max: number): n is number => typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max;

/** 3D6 x 5 or (2D6 + 6) x 5 (pp. 34-35, 38). */
export function cocRollStat(c: CocCreation, id: string, rng: Rng): number {
  const r = c.rolls.find((x) => x.stats.includes(id))!;
  let n = r.plus;
  for (let i = 0; i < r.dice; i++) n += rng.int(1, 6);
  return n * c.factor;
}

export const cocAge = (c: CocCreation, age: number | null): CocAge | undefined => c.ages.find((a) => age !== null && age >= a.from && age <= a.to);

/** Luck is 3D6 x 5; the youngest roll as many times as their age says and keep the best (p. 36). */
export function cocRollLuck(c: CocCreation, age: CocAge, rng: Rng): number[] {
  return Array.from({ length: age.luckRolls }, () => (rng.int(1, 6) + rng.int(1, 6) + rng.int(1, 6)) * c.factor);
}

export interface EduCheck {
  roll: number;
  gain: number;
}

/** The EDU before the checks: the youngest lose some (p. 36). */
export const cocEduBase = (c: CocCreation, choice: CocChoice): number => Math.max(1, (choice.stats[c.fields.edu] ?? 0) - (cocAge(c, choice.age)?.edu ?? 0));

/** The EDU improvement checks of the age: 1D100 above EDU gives 1D10, never past 99 (p. 36). */
export function cocRollEdu(c: CocCreation, choice: CocChoice, rng: Rng): EduCheck[] {
  let edu = cocEduBase(c, choice);
  return Array.from({ length: cocAge(c, choice.age)?.eduChecks ?? 0 }, () => {
    const roll = rng.int(1, 100);
    const gain = roll > edu ? Math.min(rng.int(1, 10), c.statMax - edu) : 0;
    edu += gain;
    return { roll, gain };
  });
}

/** The characteristics after the age. */
export function cocStats(c: CocCreation, choice: CocChoice): Record<string, number> {
  const age = cocAge(c, choice.age);
  const out: Record<string, number> = {};
  for (const id of c.rolls.flatMap((r) => r.stats)) {
    let n = choice.stats[id] ?? 0;
    if (age?.share.includes(id)) n -= choice.reduce[id] ?? 0;
    if (id === c.fields.app) n = Math.max(1, n - (age?.app ?? 0));
    if (id === c.fields.edu) n = Math.min(c.statMax, cocEduBase(c, choice) + (choice.eduGain ?? 0));
    out[id] = n;
  }
  return out;
}

export const cocReduceLeft = (c: CocCreation, choice: CocChoice): number => (cocAge(c, choice.age)?.points ?? 0) - sum(choice.reduce);

export const cocOccupation = (c: CocCreation, choice: CocChoice): CocOccupation | undefined => c.occupations.find((o) => o.id === choice.occupation);

/** The kind of an additional skill from its key, or undefined for a field of the sheet. */
export const cocExtraKind = (key: string): string | undefined => (key.startsWith('+') ? key.slice(1).split('#')[0] : undefined);

/** Every skill of the sheet points can go to: all but the Credit Rating (counted apart) and the Cthulhu Mythos (p. 40). */
export const cocSkills = (t: Template): string[] => {
  const c = cocCreation(t)!;
  return flat(t).flatMap((f) => (f.type === 'skill' && f.id !== c.fields.credit && f.id !== c.fields.mythos ? [f.id] : []));
};

/** Whether the skill has to say what it is about (p. 59): the named ones, but not the person's own language, which everybody has. */
export const cocNeedsName = (t: Template, key: string): boolean => {
  const c = cocCreation(t)!;
  return cocExtraKind(key) !== undefined || Object.values(c.extras).includes(key);
};

/** The skills the occupation gives, without the Credit Rating: the fixed ones and the picked ones. */
export function cocOccupationSkills(c: CocCreation, choice: CocChoice): string[] {
  const o = cocOccupation(c, choice);
  if (!o) return [];
  return [...new Set([...o.skills.map((s) => s.skill), ...o.picks.flatMap((_, i) => choice.picks[i] ?? [])])];
}

/** What may be picked for a `picks` of the occupation: its own list, or any skill; without the ones the occupation has anyway. */
export function cocPickOptions(t: Template, choice: CocChoice, index: number): string[] {
  const c = cocCreation(t)!;
  const o = cocOccupation(c, choice);
  const p = o?.picks[index];
  if (!o || !p) return [];
  const taken = new Set([...o.skills.map((s) => s.skill), ...o.picks.flatMap((_, i) => (i === index ? [] : (choice.picks[i] ?? [])))]);
  return (p.from ?? [...cocSkills(t), ...choice.extras]).filter((id) => !taken.has(id));
}

export function cocOccupationPoints(c: CocCreation, choice: CocChoice): number {
  const stats = cocStats(c, choice);
  const f = cocOccupation(c, choice)?.points[choice.formula];
  return f ? Object.entries(f).reduce((n, [id, times]) => n + (stats[id] ?? 0) * times, 0) : 0;
}

export const cocInterestPoints = (c: CocCreation, choice: CocChoice): number => (cocStats(c, choice)[c.fields.int] ?? 0) * c.interest;

export const cocOccupationLeft = (c: CocCreation, choice: CocChoice): number => cocOccupationPoints(c, choice) - sum(choice.occupationPoints);
export const cocInterestLeft = (c: CocCreation, choice: CocChoice): number => cocInterestPoints(c, choice) - sum(choice.interestPoints);

/** The base value of every skill for these characteristics (Dodge and the own language come from them). */
export function cocBases(t: Template, choice: CocChoice): (key: string) => number {
  const c = cocCreation(t)!;
  const ev = new CardEvaluator(t, cocStats(c, choice));
  return (key) => {
    const kind = cocExtraKind(key);
    const n = ev.value(kind ? (c.extras[kind] ?? key) : key);
    return typeof n === 'number' ? n : 0;
  };
}

export const cocSkillPoints = (choice: CocChoice, key: string): number => (choice.occupationPoints[key] ?? 0) + (choice.interestPoints[key] ?? 0);

/** What is still wrong with the choices; empty when the Investigator can be made. Points may be left over: the book says they are lost. */
export function cocProblems(t: Template, choice: CocChoice): CocProblem[] {
  const c = cocCreation(t);
  if (!c) return ['range'];
  const out: CocProblem[] = [];
  const ids = c.rolls.flatMap((r) => r.stats);
  if (ids.some((id) => !whole(choice.stats[id], 1, c.statMax))) out.push('stats');
  const age = cocAge(c, choice.age);
  if (!age || !Number.isInteger(choice.age)) out.push('age');
  else {
    const stats = cocStats(c, choice);
    const shares = Object.entries(choice.reduce);
    if (cocReduceLeft(c, choice) !== 0 || shares.some(([id, n]) => !whole(n, 0, 99) || (n > 0 && !age.share.includes(id))) || age.share.some((id) => stats[id]! < 1)) out.push('reduce');
    if (age.eduChecks > 0 && !whole(choice.eduGain, 0, age.eduChecks * 10)) out.push('edu');
  }
  if (!whole(choice.luck, 1, 99)) out.push('luck');

  const o = cocOccupation(c, choice);
  if (!o || !o.points[choice.formula]) return [...out, 'occupation'];
  const skills = cocOccupationSkills(c, choice);
  const picksOk = o.picks.every((p, i) => {
    const got = choice.picks[i] ?? [];
    const options = cocPickOptions(t, choice, i);
    return got.length === p.count && new Set(got).size === got.length && got.every((id) => options.includes(id));
  });
  if (!picksOk) out.push('picks');

  const credit = cocSkillPoints(choice, c.fields.credit);
  if (credit < o.credit[0] || credit > o.credit[1]) out.push('credit');
  if (cocOccupationLeft(c, choice) < 0 || Object.entries(choice.occupationPoints).some(([k, n]) => n > 0 && k !== c.fields.credit && !skills.includes(k))) out.push('occupation_points');
  if (cocInterestLeft(c, choice) < 0) out.push('interest_points');

  const known = new Set([...cocSkills(t), c.fields.credit, ...choice.extras, ...o.skills.map((s) => s.skill)]);
  const used = [...new Set([...Object.keys(choice.occupationPoints), ...Object.keys(choice.interestPoints)])].filter((k) => cocSkillPoints(choice, k) > 0);
  if (used.some((k) => cocNeedsName(t, k) && !(choice.names[k] ?? '').trim())) out.push('names');
  const base = cocBases(t, choice);
  if (
    [...Object.values(choice.occupationPoints), ...Object.values(choice.interestPoints)].some((n) => !Number.isInteger(n) || n < 0) ||
    used.some((k) => !known.has(k) || base(k) + cocSkillPoints(choice, k) > c.skillMax) ||
    choice.extras.some((k) => !(cocExtraKind(k)! in c.extras))
  )
    out.push('range');
  return out;
}

export interface CocExtras {
  name?: string;
  /** The name of the occupation in the language of the sheet (or the person's own word). */
  occupation?: string;
  /** Texts of the last step, by field id. */
  text?: Record<string, string>;
  /** The field with the key connection; its text gets a star (p. 48). */
  key?: string;
}

/** The values of the new sheet. What the sheet works out itself (movement, build, the maxima, money) is not stored. */
export function cocValues(t: Template, choice: CocChoice, extras: CocExtras): Values {
  const c = cocCreation(t);
  if (!c) return {};
  const v: Values = {};
  const put = (id: string, value: string | undefined) => {
    const s = (value ?? '').trim();
    if (s) v[id] = s;
  };
  const stats = cocStats(c, choice);
  put(c.fields.name, extras.name);
  put(c.fields.occupation, extras.occupation);
  Object.assign(v, stats);
  if (choice.age !== null) v[c.fields.age] = choice.age;
  if (choice.luck !== null) v[c.fields.luck] = choice.luck;
  for (const id of [...c.text, ...c.backstory]) put(id, extras.text?.[id]);
  if (extras.key && typeof v[extras.key] === 'string') v[extras.key] = `★ ${v[extras.key] as string}`;

  const base = cocBases(t, choice);
  const { table, kind, name, base: baseCol, value } = c.fields.extraSkills;
  const rows: Values[] = [];
  const named = new Set(flat(t).flatMap((f) => (f.type === 'skill' && f.named ? [f.id] : [])));
  for (const key of [...new Set([...cocSkills(t), c.fields.credit, ...cocOccupationSkills(c, choice), ...choice.extras])]) {
    const points = cocSkillPoints(choice, key);
    const about = (choice.names[key] ?? '').trim();
    const prefix = cocExtraKind(key);
    if (prefix) {
      if (points > 0 || about) rows.push({ [kind]: prefix, [name]: about, [baseCol]: base(key), [value]: base(key) + points });
      continue;
    }
    if (points > 0) v[key] = base(key) + points;
    if (named.has(key) && about) v[`${key}_name`] = about;
  }
  if (rows.length > 0) v[table] = rows as unknown as Values[string];

  // the points that go down in play start full (pp. 35, 37-38)
  const ev = new CardEvaluator(t, v);
  for (const [now, from] of Object.entries(c.start)) {
    const n = ev.value(from);
    if (typeof n === 'number') v[now] = n;
  }
  return v;
}
