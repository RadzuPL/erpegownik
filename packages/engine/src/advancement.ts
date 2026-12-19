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

/** What spending the pool buys (`advancement.spend`): one step of a skill, or a talent (a new row of the talents table). */
export type AdvancementPurchase = { skill: string } | { talent: { name: string; description?: string } };

export interface AdvancementSpend {
  cost: number;
  /** The pool before and after. */
  before: number;
  after: number;
  /** A skill that went up: its id and its value before and after. */
  skill?: { id: string; before: number; after: number };
  /** A talent that was bought: the new row (with its id). */
  talent?: Record<string, unknown>;
  /** The values to write. */
  patch: Record<string, unknown>;
}

export type AdvancementSpendError = 'no_spend' | 'not_enough' | 'unknown_skill' | 'skill_max' | 'no_talents' | 'talent_name' | 'too_many_rows';

/** Longest name and description of a bought talent, and the most rows of a table (as everywhere else on a sheet). */
const NAME_MAX = 500;
const TEXT_MAX = 5000;
const ROWS_MAX = 100;

/**
 * Spend `cost` points of the pool (Vaesen p. 25: 5 experience points raise a skill by one, never past 5, or buy a talent; any number of talents).
 * `newId` makes the id of a new row (the browser and the server each have their own).
 */
export function spendAdvancement(
  template: Template,
  values: Record<string, unknown>,
  buy: AdvancementPurchase,
  newId: () => string,
): AdvancementSpend | { error: AdvancementSpendError } {
  const spend = template.advancement?.spend;
  if (!spend) return { error: 'no_spend' };
  const pool = template.advancement!.pool;
  const was = values[pool];
  const before = typeof was === 'number' && Number.isFinite(was) ? was : 0;
  if (before < spend.cost) return { error: 'not_enough' };
  const after = before - spend.cost;
  const fields = template.sections.flatMap((s) => s.fields);
  if ('skill' in buy) {
    if (!spend.skills.includes(buy.skill)) return { error: 'unknown_skill' };
    const f = fields.find((x) => x.id === buy.skill);
    const max = f && f.type === 'number' && f.max !== undefined ? f.max : Infinity;
    const v = values[buy.skill];
    const from = typeof v === 'number' && Number.isFinite(v) ? v : 0;
    if (from + 1 > max) return { error: 'skill_max' };
    return { cost: spend.cost, before, after, skill: { id: buy.skill, before: from, after: from + 1 }, patch: { [pool]: after, [buy.skill]: from + 1 } };
  }
  const tl = spend.talents;
  if (!tl) return { error: 'no_talents' };
  const name = buy.talent.name.trim();
  if (!name || name.length > NAME_MAX) return { error: 'talent_name' };
  const description = (buy.talent.description ?? '').trim().slice(0, TEXT_MAX);
  const rows = Array.isArray(values[tl.table]) ? (values[tl.table] as Record<string, unknown>[]) : [];
  if (rows.length >= ROWS_MAX) return { error: 'too_many_rows' };
  const row: Record<string, unknown> = { _id: newId(), [tl.name]: name, ...(description ? { [tl.description]: description } : {}) };
  return { cost: spend.cost, before, after, talent: row, patch: { [pool]: after, [tl.table]: [...rows, row] } };
}
