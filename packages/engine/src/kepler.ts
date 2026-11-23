import type { Rng } from './dice';

/**
 * Kepler (the homebrew of the maintainer's friend; there is no book, the rules are on the second page of the author's sheet, "Skrót Mechaniczny").
 *
 * A standard test is a pool of six d10 (fewer when something takes dice away: a quick attack has one die less). A die that shows a value equal
 * to or lower than the skill is a success; on an ordinary die a 1 counts as two successes, on a **strong** die a 1 and a 2 do, and on a **weak** die
 * no die gives more than one success. The face "0" of a d10 is the value 10 here: it is never a success and, by the author's rule, it cannot be rerolled.
 * One die may be rerolled (the traits "Przerzut do ..." give that right). Every point of Willpower buys one more success, at most two in a test.
 *
 * My readings, each marked in `docs/en/rules.md`: a die doubles only when it is a success (a 2 on a strong die against a skill of 1 is not one);
 * a test has one reroll; the sheet does not check that a trait gives it.
 */

export const KEPLER_MAX_DICE = 10;
export const KEPLER_DEFAULT_DICE = 6;
export const KEPLER_MAX_LEVEL = 6;
/** The most successes Willpower can buy in one test. */
export const KEPLER_MAX_BOUGHT = 2;
export const KEPLER_ZERO = 10;

export type KeplerDieKind = 'normal' | 'strong' | 'weak';

export interface KeplerRequest {
  /** The skill's level: the highest value that is still a success. */
  level: number;
  /** How many dice are rolled (six by default). */
  dice: number;
  dieKind: KeplerDieKind;
}

export interface KeplerResult {
  kind: 'kepler';
  level: number;
  dieKind: KeplerDieKind;
  /** The dice as they lie now (the face "0" is 10). */
  dice: number[];
  /** The successes of every die, in the same order. */
  each: number[];
  /** The die that was rerolled and what it showed before. */
  rerolled?: { index: number; was: number };
  /** The successes Willpower bought (0-2). */
  bought: number;
  /** The successes of the dice. */
  successes: number;
  /** The successes of the dice and the ones Willpower bought. */
  total: number;
}

/** What one die is worth: nothing above the level, one success at or below it, two for a 1 (a 1 or a 2 on a strong die; never two on a weak one). */
export function keplerDie(value: number, level: number, kind: KeplerDieKind): number {
  if (value > level) return 0;
  if (kind === 'weak') return 1;
  return value === 1 || (kind === 'strong' && value === 2) ? 2 : 1;
}

/** The result of dice that lie already (the rolling and the reading are apart so that the reading can be tested). */
export function readKepler(dice: number[], level: number, dieKind: KeplerDieKind, bought = 0, rerolled?: { index: number; was: number }): KeplerResult {
  const each = dice.map((d) => keplerDie(d, level, dieKind));
  const successes = each.reduce((a, b) => a + b, 0);
  return { kind: 'kepler', level, dieKind, dice, each, ...(rerolled ? { rerolled } : {}), bought, successes, total: successes + bought };
}

export function rollKepler(req: KeplerRequest, rng: Rng): KeplerResult {
  const dice = Array.from({ length: req.dice }, () => rng.int(1, 10));
  return readKepler(dice, req.level, req.dieKind);
}

/** Rerolls one die (once per test, never a "0"). Nothing when it is not allowed. */
export function rerollKepler(r: KeplerResult, index: number, rng: Rng): KeplerResult | undefined {
  if (r.rerolled || !Number.isInteger(index) || index < 0 || index >= r.dice.length || r.dice[index] === KEPLER_ZERO) return undefined;
  const dice = r.dice.slice();
  dice[index] = rng.int(1, 10);
  return readKepler(dice, r.level, r.dieKind, r.bought, { index, was: r.dice[index]! });
}

/** One Willpower point buys one more success, two at most in a test. Nothing when the limit is reached. */
export function buyKepler(r: KeplerResult): KeplerResult | undefined {
  if (r.bought >= KEPLER_MAX_BOUGHT) return undefined;
  return readKepler(r.dice, r.level, r.dieKind, r.bought + 1, r.rerolled);
}

export const canRerollKepler = (r: KeplerResult): boolean => !r.rerolled && r.dice.some((d) => d !== KEPLER_ZERO);
export const canBuyKepler = (r: KeplerResult): boolean => r.bought < KEPLER_MAX_BOUGHT;
/** Whether anything can still be done with the roll (it is kept by the server until nothing can). */
export const canActKepler = (r: KeplerResult): boolean => canRerollKepler(r) || canBuyKepler(r);
