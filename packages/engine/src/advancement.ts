import type { Template } from './schema';

/** What accepting the answers of the advancement questions does to a sheet (see `advancement` in the template schema). */
export interface AdvancementAward {
  /** One point per question answered yes. */
  points: number;
  /** The pool before and after. */
  before: number;
  after: number;
  /** The ids of the questions that counted. */
  answered: string[];
  /** The values to write: the new pool and every question box cleared (undefined = not stored). */
  patch: Record<string, number | undefined>;
}

/**
 * Accept the answers: `answers` are the question ids answered yes; when it is absent, the boxes ticked on the sheet are the answers. The points
 * go into the pool (never past its `max`: `pool_full`), the boxes are cleared. Returns the error code instead when there is nothing to do.
 */
export function advancementAward(template: Template, values: Record<string, unknown>, answers?: string[]): AdvancementAward | { error: 'no_advancement' | 'unknown_question' | 'nothing_answered' | 'pool_full' } {
  const adv = template.advancement;
  if (!adv) return { error: 'no_advancement' };
  if (answers && answers.some((q) => !adv.questions.includes(q))) return { error: 'unknown_question' };
  const answered = answers ? adv.questions.filter((q) => answers.includes(q)) : adv.questions.filter((q) => values[q] === true);
  if (answered.length === 0) return { error: 'nothing_answered' };
  const pool = template.sections.flatMap((s) => s.fields).find((f) => f.id === adv.pool);
  const max = pool && pool.type === 'number' && pool.max !== undefined ? pool.max : Infinity;
  const was = values[adv.pool];
  const before = typeof was === 'number' && Number.isFinite(was) ? was : 0;
  const after = before + answered.length;
  if (after > max) return { error: 'pool_full' };
  const patch: Record<string, number | undefined> = { [adv.pool]: after };
  for (const q of adv.questions) patch[q] = undefined;
  return { points: answered.length, before, after, answered, patch };
}

/** The boxes to clear when the answers are thrown away (*Cancel*). */
export function advancementClear(template: Template): Record<string, undefined> {
  return Object.fromEntries((template.advancement?.questions ?? []).map((q) => [q, undefined]));
}
