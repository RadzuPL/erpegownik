import type { Rng } from './dice';

/**
 * OBSCURE (Polish edition): the Effort Test and the afterlife of a dead character. Printed pages of the Polish book: Energy Points
 * pp. 6-7, Fear Points p. 7, difficulties p. 8, Advantage p. 9, attacks pp. 10-11, Death of a Character p. 21 (the pages of pp. 6-9 are read
 * from an OCR text whose columns are interleaved, so they can be one page off; the table in docs/en/rules.md says so).
 *
 * A test is two six-sided dice. Every Energy Point spent before the test adds one more die (an Energy Die), and only the highest of them
 * counts. Every Fear Point the character has adds a Fear Die, and only the lowest counts; a 1 on any Fear Die is a panic. An Advantage
 * is one more plain die from which the lowest of all is thrown away. The equipment that fits the task adds +1, a weapon or a tool the
 * modifier written on it. The test is passed with a result higher than the Difficulty (ST); with a result equal to it nothing happens (a tie: neither a
 * pass nor a loss of Energy Points); a lower one costs the difference in Energy Points.
 */

export const OBSCURE_MAX_ENERGY = 12;
export const OBSCURE_MAX_FEAR = 12;

export interface ObscureRequest {
  /** Energy Points spent on this test (each adds an Energy Die). */
  energy: number;
  /** Fear Points of the character (each adds a Fear Die). */
  fear: number;
  advantage?: boolean;
  /** Added to the result: +1 for fitting equipment, or the modifier of a weapon or a tool. */
  modifier: number;
  /** The Difficulty the Observer set; without it the roll only says the result. */
  difficulty?: number;
}

export interface ObscureResult {
  kind: 'obscure';
  /** The dice of the test as rolled: two, or three with an Advantage. */
  dice: number[];
  /** Index (in `dice`) of the die an Advantage threw away. */
  dropped?: number;
  energyDice: number[];
  fearDice: number[];
  /** What the Energy Dice add: the highest, 0 when none were rolled. */
  energyAdded: number;
  /** What the Fear Dice add: the lowest, 0 when none were rolled. */
  fearAdded: number;
  modifier: number;
  total: number;
  /** A 1 on a Fear Die. */
  panic: boolean;
  difficulty?: number;
  /** Only with a Difficulty: the result has to be higher than it. */
  passed?: boolean;
  /** Only with a Difficulty: the result is equal to it. A tie is neither a pass nor a failure: nothing happens and nothing is lost (a handwritten note of the authors on the combat page of the book: if the result equals the opponent's PE, both attacks miss). */
  tie?: boolean;
  /** Only with a Difficulty: Energy Points lost by a test that fell short, the points it fell short by (p. 6). 0 when passed or equal. */
  shortfall?: number;
}

/** The result of dice that have been rolled already (the rolling and the reading are apart so that the reading can be tested). */
export function readObscure(
  dice: number[],
  energyDice: number[],
  fearDice: number[],
  advantage: boolean,
  modifier: number,
  difficulty?: number,
): ObscureResult {
  let kept = dice;
  let dropped: number | undefined;
  if (advantage && dice.length > 2) {
    dropped = dice.indexOf(Math.min(...dice));
    kept = dice.filter((_, i) => i !== dropped);
  }
  const energyAdded = energyDice.length > 0 ? Math.max(...energyDice) : 0;
  const fearAdded = fearDice.length > 0 ? Math.min(...fearDice) : 0;
  const total = kept.reduce((a, b) => a + b, 0) + energyAdded + fearAdded + modifier;
  const result: ObscureResult = {
    kind: 'obscure',
    dice,
    ...(dropped !== undefined ? { dropped } : {}),
    energyDice,
    fearDice,
    energyAdded,
    fearAdded,
    modifier,
    total,
    panic: fearDice.some((d) => d === 1),
  };
  if (difficulty !== undefined) {
    result.difficulty = difficulty;
    result.passed = total > difficulty;
    result.tie = total === difficulty;
    result.shortfall = total < difficulty ? difficulty - total : 0;
  }
  return result;
}

export function rollObscure(req: ObscureRequest, rng: Rng): ObscureResult {
  const advantage = req.advantage === true;
  const dice = Array.from({ length: advantage ? 3 : 2 }, () => rng.int(1, 6));
  const energyDice = Array.from({ length: req.energy }, () => rng.int(1, 6));
  const fearDice = Array.from({ length: req.fear }, () => rng.int(1, 6));
  return readObscure(dice, energyDice, fearDice, advantage, req.modifier, req.difficulty);
}

// ---------------------------------------------------------------------------------------------------------------------------------
// After death (p. 21)

/** The two kinds of ghost, in the order of the book's table. */
export const GHOST_KINDS = ['bad', 'helpful'] as const;
export type GhostKind = (typeof GHOST_KINDS)[number];
/** Every ghost has three actions, each to be used once before the end of the game (p. 21). */
export const GHOST_ACTIONS = 3;

/** One six-sided die decides: 1-3 a bad ghost, 4-6 a helpful one (p. 21). */
export function ghostFor(die: number): GhostKind {
  return die <= 3 ? 'bad' : 'helpful';
}

/** Key under which the tick of one action of one kind of ghost is stored: `<field id>_<kind>_<1..3>`. */
export const ghostKey = (id: string, kind: GhostKind, n: number): string => `${id}_${kind}_${n}`;

/** Every key a ghost field may store (for the sanitiser and for the reset when the character is brought back). */
export function ghostKeys(id: string): string[] {
  return GHOST_KINDS.flatMap((k) => Array.from({ length: GHOST_ACTIONS }, (_, i) => ghostKey(id, k, i + 1)));
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Supplies of the equipment (p. 16): the shots of a camera, the half hours of a battery, the flares of a flare pistol

/** `2d6` as a number of dice and their size; undefined for anything else. */
export function parseSupplyDice(text: string): { count: number; sides: number } | undefined {
  const m = /^([1-4])d([2-9]|1[0-9]|20)$/.exec(text.trim().toLowerCase());
  return m ? { count: Number(m[1]), sides: Number(m[2]) } : undefined;
}

/** How many boxes of a supply there are: the dice added up (a supply is never longer than twelve boxes on the sheet). */
export function rollSupply(dice: string, rng: Rng): number {
  const d = parseSupplyDice(dice);
  if (!d) throw new Error(`not a supply: ${dice}`);
  let total = 0;
  for (let i = 0; i < d.count; i++) total += rng.int(1, d.sides);
  return Math.min(total, OBSCURE_MAX_SUPPLY);
}

export const OBSCURE_MAX_SUPPLY = 12;
