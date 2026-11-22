import type { Rng } from './dice';

/**
 * Tajemnice Pętli and Tajemnice Powodzi (Tales from the Loop, Things from the Flood): the roll of the Polish editions.
 * Page numbers are the printed ones of the Loop book (L) and the Flood book (F); the PDF page is one more.
 *
 * Take as many six-sided dice as the Attribute and the Skill together give, plus the bonus dice (Items: a Special Item adds 2),
 * minus one for every Condition, but never fewer than one (L pp. 76, 80, 81; F pp. 76, 78, 84). Every 6 is a success; one success is
 * usually enough (L p. 80; F p. 84). A push (Forsowanie) is made once: a Condition is ticked and every die that is not a 6 is rolled
 * again; it is allowed after a failure and, to buy more Effects, after a success (L p. 83; F p. 86). In the Loop a Luck point
 * (Szczęście) rerolls the dice that are not a 6 after a failure without pushing, one point per roll, and a failed push still leaves
 * Luck and Pride (L pp. 81, 83); the Flood has no Luck. Pride (L pp. 74, 81, once per Mystery), Shame (F p. 85, once per Mystery) and a
 * Scar (F pp. 78, 85, each one once, ever) each give one automatic success (a six), before or after the roll, also after a success.
 * Not modelled here: Exhaustion (every roll fails, the sheet does not roll) and extra successes needed against special NPCs.
 */

/** The most dice of one roll: Attribute 5 + Skill 5 + bonus dice. */
export const YEARZERO_MAX_DICE = 30;

/** What gives an automatic success: Pride (the Loop), Shame or a Scar (the Flood). Each at most once on a roll. */
export type YearZeroBoost = 'pride' | 'shame' | 'scar';
export const YEARZERO_BOOSTS: readonly YearZeroBoost[] = ['pride', 'shame', 'scar'];

export interface YearZeroResult {
  kind: 'yearzero';
  label: string;
  /** The id of the Attribute that was rolled (a sheet with Conditions of kinds ticks the ones of its kind when the roll is pushed). */
  attribute?: string;
  /** What the pool was made of: Attribute, Skill, bonus dice and the Conditions taken away (to be shown, they are not used to roll). */
  parts?: { attribute: number; skill: number; bonus: number; penalty: number };
  /** The dice as they stand now (a pushed roll shows the new value of a die that was rolled again). */
  dice: number[];
  /** `true` where a die was rolled again. */
  rerolled: boolean[];
  /** Sixes among the dice. */
  sixes: number;
  /** Automatic successes (Pride, Shame, Scar) added to this roll, and which. */
  boosts: YearZeroBoost[];
  /** Sixes and automatic successes together. */
  successes: number;
  pushed?: true;
  luck?: true;
  /** Nothing can be done about this roll afterwards (Resources). */
  plain?: true;
}

export interface YearZeroInput {
  label: string;
  dice: number;
  attribute?: string;
  plain?: boolean;
  parts?: { attribute: number; skill: number; bonus: number; penalty: number };
}

const count = (dice: number[], rerolled: boolean[], boosts: YearZeroBoost[]) => {
  const sixes = dice.filter((d) => d === 6).length;
  return { sixes, successes: sixes + boosts.length, rerolled };
};

export function rollYearZero(req: YearZeroInput, rng: Rng): YearZeroResult {
  const dice = Array.from({ length: Math.max(0, Math.min(YEARZERO_MAX_DICE, req.dice)) }, () => rng.int(1, 6));
  const rerolled = dice.map(() => false);
  return { kind: 'yearzero', label: req.label, ...(req.attribute ? { attribute: req.attribute } : {}), ...(req.plain ? { plain: true as const } : {}), ...(req.parts ? { parts: req.parts } : {}), dice, boosts: [], ...count(dice, rerolled, []) };
}

/** The roll has no success yet, whatever was done to it. */
export const yearZeroFailed = (r: YearZeroResult): boolean => r.successes === 0;

/** Something is left to roll again: a push or Luck have no use on a roll made of sixes only. */
const hasLoose = (r: YearZeroResult): boolean => r.dice.some((d) => d !== 6);

/** A roll can be pushed once, after a failure or, to buy more Effects, after a success (L p. 83, F p. 86). */
export const canPushYearZero = (r: YearZeroResult): boolean => !r.plain && !r.pushed && hasLoose(r);

/** Luck (the Loop only): after a failure, once per roll, before or after a push (L p. 81, 83). */
export const canLuckYearZero = (r: YearZeroResult): boolean => !r.plain && !r.luck && yearZeroFailed(r) && hasLoose(r);

/** Pride, Shame or a Scar can be used once each on a roll, before or after the roll, also after a success (L pp. 74, 81; F pp. 76, 85). */
export const canBoostYearZero = (r: YearZeroResult, boost: YearZeroBoost): boolean => !r.plain && !r.boosts.includes(boost);

/** Anything at all can still be done about this roll. */
export const canActYearZero = (r: YearZeroResult): boolean => canPushYearZero(r) || canLuckYearZero(r) || YEARZERO_BOOSTS.some((b) => canBoostYearZero(r, b));

/** Every die that is not a 6 is rolled again (L p. 83). A pushed roll and a roll bought with Luck are made the same way; only what they cost differs. */
function again(r: YearZeroResult, rng: Rng): Pick<YearZeroResult, 'dice' | 'rerolled'> {
  const dice = r.dice.map((d) => (d === 6 ? d : rng.int(1, 6)));
  const rerolled = r.rerolled.map((was, i) => was || r.dice[i] !== 6);
  return { dice, rerolled };
}

export function pushYearZero(r: YearZeroResult, rng: Rng): YearZeroResult | undefined {
  if (!canPushYearZero(r)) return undefined;
  const next = again(r, rng);
  return { ...r, ...next, ...count(next.dice, next.rerolled, r.boosts), pushed: true };
}

export function luckYearZero(r: YearZeroResult, rng: Rng): YearZeroResult | undefined {
  if (!canLuckYearZero(r)) return undefined;
  const next = again(r, rng);
  return { ...r, ...next, ...count(next.dice, next.rerolled, r.boosts), luck: true };
}

export function boostYearZero(r: YearZeroResult, boost: YearZeroBoost): YearZeroResult | undefined {
  if (!canBoostYearZero(r, boost)) return undefined;
  const boosts = [...r.boosts, boost];
  return { ...r, boosts, ...count(r.dice, r.rerolled, boosts) };
}
