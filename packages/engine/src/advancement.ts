import type { Template } from './schema';

/** What accepting the answers to the questions after a game does to a sheet (see `advancement` in the template schema). */
export interface AdvancementAward {
  /** One point per question answered yes. */
  points: number;
  /** The pool before and after. */
  before: number;
  after: number;
  /** The ids of the questions that counted, in the template's order. */
  answered: string[];
  /** The value to write: the new pool. */
  patch: Record<string, number>;
}

export type AdvancementError = 'no_advancement' | 'unknown_question' | 'nothing_answered' | 'pool_full';

/**
 * Accept the answers: `answers` are the ids of the questions answered yes. Each is one point in the pool (never past its `max`: `pool_full`).
 * The answers themselves are not stored: they belong to one game.
 */
export function advancementAward(template: Template, values: Record<string, unknown>, answers: readonly string[]): AdvancementAward | { error: AdvancementError } {
  const adv = template.advancement;
  if (!adv) return { error: 'no_advancement' };
  if (answers.some((q) => !adv.questions.includes(q))) return { error: 'unknown_question' };
  const answered = adv.questions.filter((q) => answers.includes(q));
  if (answered.length === 0) return { error: 'nothing_answered' };
  const pool = template.sections.flatMap((s) => s.fields).find((f) => f.id === adv.pool);
  const max = pool && pool.type === 'number' && pool.max !== undefined ? pool.max : Infinity;
  const was = values[adv.pool];
  const before = typeof was === 'number' && Number.isFinite(was) ? was : 0;
  const after = before + answered.length;
  if (after > max) return { error: 'pool_full' };
  return { points: answered.length, before, after, answered, patch: { [adv.pool]: after } };
}
