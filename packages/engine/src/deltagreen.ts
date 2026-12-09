import type { Values } from './compute';
import type { DeltaGreenCreation, DeltaGreenSkillEntry, Template } from './schema';

/**
 * The creation of a Delta Green Agent (Polish starter *Dostęp ograniczony*, printed pp. 16-19): the arithmetic of the wizard, apart from the screen, so
 * that it is tested and the browser only draws it. The numbers come from the template (`creation`, kind `deltagreen`).
 */

export interface DeltaGreenChoice {
  profession: string;
  /** "This or that" skills of the profession: the index of the entry → the index of the alternative taken. */
  alts: Record<number, number>;
  /** Typed fields of skills (`pick`): `p<entry index>` for the profession's own skills, `o<option index>` for the chosen ones. */
  specs: Record<string, string>;
  /** The indices of the profession's options that were chosen. */
  options: number[];
  /** The array of statistics (index) and the value given to each statistic. */
  array: number;
  stats: Record<string, number>;
  /** The skills that got a bonus, in the order of the clicks (keys of `deltaGreenSkills`). */
  bonuses: string[];
  /** Extra skills added at the bonus step (a language, an art, ...): the kind and the name. */
  added: Array<{ kind: string; name: string }>;
  bonds: string[];
  /** The past trauma of a veteran; empty for a new recruit. */
  trauma: string;
  /** The skills of a trauma that gives +10% to a few skills. */
  traumaSkills: string[];
  /** The Bond a trauma takes away (its index). */
  dropBond?: number;
}

export type DeltaGreenProblem = 'profession' | 'alt' | 'spec' | 'options' | 'stats' | 'bonus_left' | 'bonus_cap' | 'bonds' | 'trauma' | 'trauma_skills' | 'trauma_bond';

/** One skill of the Agent as the wizard sees it: a skill field of the sheet, or a row of the extra skills (`x<n>` from the profession, `n<n>` added). */
export interface DeltaGreenSkill {
  key: string;
  /** The skill field of the sheet; absent for a row of the extra skills. */
  field?: string;
  /** The kind of the extra-skills row. */
  kind?: string;
  /** What the skill is about (Science: Biology); a label key `creation.spec.<id>` or a typed text, see `specText`. */
  spec?: { id?: string; text?: string };
  value: number;
}

export function deltaGreenCreation(t: Template): DeltaGreenCreation | undefined {
  return t.creation?.kind === 'deltagreen' ? t.creation : undefined;
}

export function emptyDeltaGreenChoice(): DeltaGreenChoice {
  return { profession: '', alts: {}, specs: {}, options: [], array: 0, stats: {}, bonuses: [], added: [], bonds: [], trauma: '', traumaSkills: [] };
}

const skillFields = (t: Template) => t.sections.flatMap((s) => s.fields).filter((f): f is Extract<typeof f, { type: 'skill' }> => f.type === 'skill');

/** The base value of every skill of the sheet. */
function bases(t: Template): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of skillFields(t)) out[f.id] = f.base ?? 0;
  return out;
}

/** The profession's skills as they were chosen: the "this or that" resolved, the options added. */
function professionEntries(c: DeltaGreenCreation, choice: DeltaGreenChoice): Array<{ entry: DeltaGreenSkillEntry; specKey: string }> {
  const p = c.professions.find((x) => x.id === choice.profession);
  if (!p) return [];
  const out = p.skills.map((e, i) => ({ entry: e.alt ? { ...e.alt[choice.alts[i] ?? 0]! } : e, specKey: `p${i}` }));
  for (const i of choice.options) if (p.options[i]) out.push({ entry: p.options[i]!, specKey: `o${i}` });
  return out;
}

/**
 * Every skill of the Agent before the bonuses: the sheet's skills at their base, the profession's values in their place (p. 17: they replace the base
 * value), a second field of a skill that takes one (Science, Craft...) and every language as a row of the extra skills, then the rows added by hand.
 */
export function deltaGreenSkills(t: Template, choice: DeltaGreenChoice): DeltaGreenSkill[] {
  const c = deltaGreenCreation(t);
  if (!c) return [];
  const list: DeltaGreenSkill[] = Object.entries(bases(t)).map(([id, value]) => ({ key: id, field: id, value }));
  const byKey = new Map(list.map((s) => [s.key, s]));
  const usedNamed = new Set<string>();
  let x = 0;
  for (const { entry, specKey } of professionEntries(c, choice)) {
    const spec = entry.spec ? { id: entry.spec } : entry.pick ? { text: (choice.specs[specKey] ?? '').trim() } : undefined;
    const kind = entry.skill === c.languageKind ? c.languageKind : c.kinds[entry.skill];
    if (kind && (entry.skill === c.languageKind || usedNamed.has(entry.skill))) {
      list.push({ key: `x${x++}`, kind, value: entry.value, ...(spec ? { spec } : {}) });
      continue;
    }
    const s = byKey.get(entry.skill);
    if (!s) continue;
    if (kind) usedNamed.add(entry.skill);
    s.value = entry.value;
    if (spec) s.spec = spec;
  }
  choice.added.forEach((a, i) => list.push({ key: `n${i}`, kind: a.kind, spec: { text: a.name.trim() }, value: 0 }));
  return list;
}

/** The pool of bonus points (p. 18: eight times 20). */
export const deltaGreenBonusPool = (c: DeltaGreenCreation): number => c.bonus.count * c.bonus.points;

/**
 * The bonuses applied in the order of the clicks: each adds its 20 points, or what is left of them below the cap of 80% (p. 18: what does not fit goes
 * to another skill, so it stays in the pool). `wasted` counts the clicks that could add nothing.
 */
export function deltaGreenBonuses(t: Template, choice: DeltaGreenChoice): { levels: Record<string, number>; left: number; wasted: number; added: Record<string, number> } {
  const c = deltaGreenCreation(t)!;
  const levels: Record<string, number> = {};
  for (const s of deltaGreenSkills(t, choice)) levels[s.key] = s.value;
  let left = deltaGreenBonusPool(c);
  let wasted = 0;
  const added: Record<string, number> = {};
  for (const key of choice.bonuses) {
    const cur = levels[key];
    const add = cur === undefined ? 0 : Math.max(0, Math.min(c.bonus.points, left, c.bonus.cap - cur));
    if (add === 0) {
      wasted++;
      continue;
    }
    levels[key] = cur! + add;
    added[key] = (added[key] ?? 0) + add;
    left -= add;
  }
  return { levels, left, wasted, added };
}

/** The final skills: the bonuses, then the trauma (Occult, the four skills of a hard experience, Unnatural). */
export function deltaGreenLevels(t: Template, choice: DeltaGreenChoice): Record<string, number> {
  const c = deltaGreenCreation(t)!;
  const { levels } = deltaGreenBonuses(t, choice);
  const tr = c.traumas.find((x) => x.id === choice.trauma);
  if (tr) {
    levels[c.fields.occult] = (levels[c.fields.occult] ?? 0) + tr.occult;
    if (tr.unnatural) levels[c.fields.unnatural] = (levels[c.fields.unnatural] ?? 0) + tr.unnatural;
    for (const k of new Set(choice.traumaSkills)) if (levels[k] !== undefined && k !== c.fields.unnatural) levels[k] = levels[k]! + (tr.skillBonus ?? 0);
  }
  for (const k of Object.keys(levels)) levels[k] = Math.min(99, levels[k]!);
  return levels;
}

/** The statistics after the trauma (−3 CHA or −3 POW, never below 3). */
export function deltaGreenStats(t: Template, choice: DeltaGreenChoice): Record<string, number> {
  const c = deltaGreenCreation(t)!;
  const out: Record<string, number> = { ...choice.stats };
  const tr = c.traumas.find((x) => x.id === choice.trauma);
  if (tr?.cha && out[c.fields.cha] !== undefined) out[c.fields.cha] = Math.max(3, out[c.fields.cha]! + tr.cha);
  if (tr?.pow && out[c.fields.pow] !== undefined) out[c.fields.pow] = Math.max(3, out[c.fields.pow]! + tr.pow);
  return out;
}

/**
 * SAN and the Breaking Point (p. 16: SAN = POW × 5, BP = SAN − POW; p. 19: a trauma lowers SAN). "−3 POW does not change SAN" (p. 19): SAN comes from
 * the POW before the trauma, the BP from the POW after it (my reading: the BP is "SAN minus POW", and POW is lower now).
 */
export function deltaGreenSanity(t: Template, choice: DeltaGreenChoice): { san: number; bp: number } | undefined {
  const c = deltaGreenCreation(t)!;
  const pow0 = choice.stats[c.fields.pow];
  if (pow0 === undefined) return undefined;
  const pow = deltaGreenStats(t, choice)[c.fields.pow]!;
  const tr = c.traumas.find((x) => x.id === choice.trauma);
  const loss = !tr ? 0 : tr.san === 'pow' ? pow : tr.san;
  const san = Math.max(0, pow0 * 5 - loss);
  return { san, bp: Math.max(0, san - pow) };
}

export function deltaGreenProblems(t: Template, choice: DeltaGreenChoice): DeltaGreenProblem[] {
  const c = deltaGreenCreation(t);
  if (!c) return ['profession'];
  const out = new Set<DeltaGreenProblem>();
  const p = c.professions.find((x) => x.id === choice.profession);
  if (!p) return ['profession'];
  p.skills.forEach((e, i) => {
    if (e.alt && (choice.alts[i] === undefined || !e.alt[choice.alts[i]!])) out.add('alt');
  });
  for (const { entry, specKey } of professionEntries(c, choice)) if (entry.pick && !(choice.specs[specKey] ?? '').trim()) out.add('spec');
  // the options: exactly so many, different, and none the Agent has already (p. 17: "których jeszcze nie posiadasz")
  const opts = new Set(choice.options);
  if (opts.size !== p.choose || choice.options.length !== p.choose || choice.options.some((i) => !p.options[i])) out.add('options');
  const fixed = new Set(p.skills.flatMap((e, i) => (e.alt ? [e.alt[choice.alts[i] ?? 0]!.skill] : [e.skill])).filter((s) => !c.kinds[s] && s !== c.languageKind));
  if (choice.options.some((i) => p.options[i] && fixed.has(p.options[i]!.skill))) out.add('options');
  // the statistics: every value of the array once
  const arr = c.arrays[choice.array];
  const given = c.statistics.map((s) => choice.stats[s]);
  if (!arr || given.some((v) => v === undefined) || [...given].sort((a, b) => a! - b!).join() !== [...arr].sort((a, b) => a - b).join()) out.add('stats');
  const b = deltaGreenBonuses(t, choice);
  if (b.left > 0) out.add('bonus_left');
  if (b.wasted > 0) out.add('bonus_cap');
  if (choice.bonds.length !== p.bonds || choice.bonds.some((n) => !n.trim())) out.add('bonds');
  if (choice.trauma) {
    const tr = c.traumas.find((x) => x.id === choice.trauma);
    if (!tr) out.add('trauma');
    else {
      const keys = new Set(deltaGreenSkills(t, choice).map((s) => s.key));
      const ts = new Set(choice.traumaSkills);
      if ((tr.skills ?? 0) !== choice.traumaSkills.length || ts.size !== choice.traumaSkills.length || choice.traumaSkills.some((k) => !keys.has(k) || k === c.fields.unnatural)) out.add('trauma_skills');
      if (tr.dropBond && (choice.dropBond === undefined || !choice.bonds[choice.dropBond])) out.add('trauma_bond');
    }
  }
  return [...out];
}

export interface DeltaGreenExtras {
  name: string;
  /** The name of the profession as the screen shows it (written into the sheet's profession field). */
  professionName: string;
  employer?: string;
  nationality?: string;
  sex?: string;
  age?: string;
  motivations?: string;
  /** The text of a `creation.spec.<id>` (Science: Mathematics) in the language of the screen. */
  specText(id: string): string;
  /** What goes into the disorders box after a trauma that gives one (the details are the Handler's, p. 19). */
  disorderText?: string;
  /** Makes the `_id` of a new row of the extra skills. */
  rowId(): string;
  /** The statistic notes typed in the wizard. */
  notes?: Record<string, string>;
}

/** The values the new sheet gets. Only what differs from what the sheet works out by itself is written, as everywhere else. */
export function deltaGreenValues(t: Template, choice: DeltaGreenChoice, x: DeltaGreenExtras): Values {
  const c = deltaGreenCreation(t)!;
  const f = c.fields;
  const v: Values = {};
  const text = (id: string, s?: string) => {
    if (s && s.trim()) v[id] = s.trim();
  };
  text(f.name, x.name);
  text(f.profession, x.professionName);
  text(f.employer, x.employer);
  text(f.nationality, x.nationality);
  text(f.sex, x.sex);
  text(f.age, x.age);
  text(f.motivations, x.motivations);
  const stats = deltaGreenStats(t, choice);
  for (const s of c.statistics) if (stats[s] !== undefined) v[s] = stats[s]!;
  for (const [k, n] of Object.entries(x.notes ?? {})) text(k, n);

  const levels = deltaGreenLevels(t, choice);
  const base = bases(t);
  const rows: Array<Record<string, string | number>> = [];
  for (const s of deltaGreenSkills(t, choice)) {
    const value = levels[s.key] ?? s.value;
    const spec = s.spec?.id ? x.specText(s.spec.id) : (s.spec?.text ?? '');
    if (s.field) {
      if (value !== base[s.field]) v[s.field] = value;
      if (spec) v[`${s.field}_name`] = spec;
    } else {
      rows.push({ _id: x.rowId(), prefix: s.kind!, skill_name: spec, base: 0, value });
    }
  }
  if (rows.length) v[f.extraSkills] = rows;

  const tr = c.traumas.find((y) => y.id === choice.trauma);
  const cha = stats[f.cha];
  const bonds = choice.bonds.map((n) => n.trim()).filter((_, i) => !(tr?.dropBond && i === choice.dropBond));
  if (bonds.length) v[f.bonds] = bonds.map((n) => ({ [f.bondName]: n, ...(cha !== undefined ? { [f.bondValue]: cha } : {}) }));
  if (tr) {
    const sb = deltaGreenSanity(t, choice);
    if (sb) {
      v[f.san] = sb.san;
      v[f.bp] = sb.bp;
    }
    for (const id of tr.adapt ?? []) v[id] = true;
    if (tr.disorder && x.disorderText) v[f.disorders] = x.disorderText;
  }
  return v;
}
