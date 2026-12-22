import type { Rng } from './dice';

/**
 * Fallout 2D20 (Polish edition, printed pages): a test of an attribute and a skill, and Combat Dice.
 *
 * A test (pp. 13-15): two d20, up to five; a die at or below the target number (attribute + skill) is a success, a 1 is two. In a skill the character
 * is specialised in, every die at or below the level of the skill is two (p. 14). A 20 is a complication; a wider range (19-20 and so on) makes it more likely.
 * Successes above the difficulty are Action Points (p. 14). Someone who helps rolls a single die (p. 16).
 *
 * A Combat Die (p. 29) is a d6: 1 is one damage, 2 is two, 3 and 4 nothing, 5 and 6 one damage and an Effect.
 *
 * A Luck point rerolls one d20 or up to three Combat Dice; a die that was rerolled stays as it is (p. 21).
 */

export const FO_MAX_D20 = 5;
export const FO_MAX_COMBAT_DICE = 40;
export const FO_MAX_TARGET = 20;
export const FO_MAX_DIFFICULTY = 9;
/** How many Combat Dice one point of Luck rerolls (p. 21). */
export const FO_REROLL_COMBAT = 3;

export interface FalloutRequest {
  /** Attribute + skill. */
  target: number;
  /** A die at or below it is two successes: the level of the skill when it is a specialisation, else 1. */
  focus: number;
  dice: number;
  difficulty: number;
  /** How many of the highest faces are complications: 1 is only the 20, 2 is 19-20. */
  complication: number;
}

export interface FalloutResult {
  kind: 'fallout';
  target: number;
  focus: number;
  difficulty: number;
  complication: number;
  dice: number[];
  /** The successes of every die, in the same order. */
  each: number[];
  successes: number;
  complications: number;
  /** A single die is help for somebody else's test (p. 16): it has no difficulty of its own. */
  assist: boolean;
  passed: boolean;
  /** Action Points: the successes above the difficulty (p. 14). */
  ap: number;
  /** The dice that were rerolled (they cannot be again), and what they showed before. */
  rerolled: number[];
  was: number[];
}

export interface FalloutDamageRequest {
  dice: number;
  /** The table the location is rolled on (p. 28, p. 56); none: it is not rolled. */
  location?: 'human' | 'robot';
}

export interface FalloutDamageResult {
  kind: 'falloutdamage';
  dice: number[];
  damage: number;
  effects: number;
  location?: { roll: number; table: 'human' | 'robot' };
  rerolled: number[];
  was: number[];
}

/** What one Combat Die is worth (p. 29). */
export function combatDie(face: number): { damage: number; effect: boolean } {
  if (face === 1) return { damage: 1, effect: false };
  if (face === 2) return { damage: 2, effect: false };
  if (face >= 5) return { damage: 1, effect: true };
  return { damage: 0, effect: false };
}

/** What an amount like "10 + 5 Combat Dice" comes to: the dice are counted as damage is (p. 29). */
export const combatAmount = (base: number, faces: number[]): number => base + faces.reduce((n, f) => n + combatDie(f).damage, 0);

export function falloutDie(face: number, target: number, focus: number): number {
  // a 1 is always two (p. 14), also when the target number is 0
  if (face === 1 || (face <= focus && face <= target)) return 2;
  return face <= target ? 1 : 0;
}

/** Reads dice that already lie (rolling and reading are apart, so that the reading can be tested). */
export function readFallout(req: Omit<FalloutRequest, 'dice'>, dice: number[], rerolled: number[] = [], was: number[] = []): FalloutResult {
  const each = dice.map((d) => falloutDie(d, req.target, req.focus));
  const successes = each.reduce((a, b) => a + b, 0);
  const assist = dice.length === 1;
  const passed = assist ? successes > 0 : successes >= req.difficulty;
  return {
    kind: 'fallout',
    target: req.target,
    focus: req.focus,
    difficulty: req.difficulty,
    complication: req.complication,
    dice,
    each,
    successes,
    complications: dice.filter((d) => d > 20 - req.complication).length,
    assist,
    passed,
    ap: passed && !assist ? successes - req.difficulty : 0,
    rerolled,
    was,
  };
}

export function rollFallout(req: FalloutRequest, rng: Rng): FalloutResult {
  return readFallout(req, Array.from({ length: req.dice }, () => rng.int(1, 20)));
}

export function readFalloutDamage(dice: number[], location?: FalloutDamageResult['location'], rerolled: number[] = [], was: number[] = []): FalloutDamageResult {
  const worth = dice.map(combatDie);
  return {
    kind: 'falloutdamage',
    dice,
    damage: worth.reduce((n, w) => n + w.damage, 0),
    effects: worth.filter((w) => w.effect).length,
    ...(location ? { location } : {}),
    rerolled,
    was,
  };
}

export function rollFalloutDamage(req: FalloutDamageRequest, rng: Rng): FalloutDamageResult {
  const dice = Array.from({ length: req.dice }, () => rng.int(1, 6));
  return readFalloutDamage(dice, req.location ? { roll: rng.int(1, 20), table: req.location } : undefined);
}

type AnyFallout = FalloutResult | FalloutDamageResult;

/** How many dice one reroll takes: one d20 or up to three Combat Dice (p. 21). */
export const falloutRerollMax = (r: AnyFallout): number => (r.kind === 'fallout' ? 1 : FO_REROLL_COMBAT);

export const canRerollFallout = (r: AnyFallout): boolean => r.dice.some((_, i) => !r.rerolled.includes(i));

/** Rerolls the picked dice; nothing when the pick is not allowed (too many, twice the same, or one that was rerolled already). */
export function rerollFallout<T extends AnyFallout>(r: T, indices: number[], rng: Rng): T | undefined {
  if (indices.length === 0 || indices.length > falloutRerollMax(r) || new Set(indices).size !== indices.length) return undefined;
  if (indices.some((i) => !Number.isInteger(i) || i < 0 || i >= r.dice.length || r.rerolled.includes(i))) return undefined;
  const sides = r.kind === 'fallout' ? 20 : 6;
  const dice = r.dice.slice();
  for (const i of indices) dice[i] = rng.int(1, sides);
  const rerolled = [...r.rerolled, ...indices];
  const was = [...r.was, ...indices.map((i) => r.dice[i]!)];
  const next = r.kind === 'fallout' ? readFallout(r, dice, rerolled, was) : readFalloutDamage(dice, r.location, rerolled, was);
  return next as T;
}

/** The part of the body a d20 hits: `head`, `torso`, `arm1` (the left arm), `arm2` (the right), `leg1` (the left leg, a robot's third arm), `leg2` (the right leg, a robot's thruster). */
export type FalloutLocation = 'head' | 'torso' | 'arm1' | 'arm2' | 'leg1' | 'leg2';
export function falloutLocation(roll: number): FalloutLocation {
  return roll <= 2 ? 'head' : roll <= 8 ? 'torso' : roll <= 11 ? 'arm1' : roll <= 14 ? 'arm2' : roll <= 17 ? 'leg1' : 'leg2';
}

/** What the dice above the first two cost in Action Points, all together (p. 18). */
export const falloutDiceCost = (dice: number): number => [0, 0, 0, 1, 3, 6][dice] ?? 0;
