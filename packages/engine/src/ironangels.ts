import type { Rng } from './dice';
import type { IronAngelsSheet } from './schema';

/**
 * Iron Angels (a homebrew game of the maintainer's friend; the handbook "Iron Angels. Gra fabularna", January 2026, printed pages).
 *
 * A test is a pool of d6: the Attribute plus the skill plus the modifiers (p. 36, "Schemat puli kości"). To it go the Power Dice
 * (p. 36): the die of Strength or Dexterity (a d8 or a d10, flipped with a coin at creation, p. 26) on a skill of that Attribute, and
 * the Armour Die of the Auron-7 (a d10, a d12 with Overheat, pp. 32-33) on the skills marked with a helmet. Every die is read on one
 * table (p. 36): 1-5 nothing, 6-7 one success, 8-9 two, 10-11 three, 12 four; so a d6 gives a success on a 6 only.
 *
 * A failed or a short test can be pushed (p. 37): the whole pool is rolled again and the second roll stands; every push costs one
 * physical damage (a skill of Strength or Dexterity) or one mental damage (Intelligence or Empathy), whatever comes of it. A few
 * Talents allow a second push (pp. 22-23, 38); the sheet offers it and does not check that the character has such a Talent.
 * A Defence Roll of the armour (p. 44) is no test of a skill and is never pushed.
 */

export const IA_MAX_D6 = 30;
export const IA_MAX_POWER = 4;
export const IA_POWER_SIDES = [8, 10, 12] as const;
export type IaPowerSides = (typeof IA_POWER_SIDES)[number];
/** What a push costs: a box of physical or mental damage; `ai`: a vehicle's AI test, whose push costs nothing but rolls a complication die (p. 56); `none`: never pushed. */
export type IaStrain = 'physical' | 'mental' | 'ai' | 'none';

/** The complication die of a pushed AI test (p. 56): 1 hallucinations, 2 critical error, 3 glitch, 4-6 the AI works as it should. */
export type IaComplication = 'hallucination' | 'critical' | 'glitch' | 'none';
export const iaComplication = (value: number): IaComplication => (value === 1 ? 'hallucination' : value === 2 ? 'critical' : value === 3 ? 'glitch' : 'none');

export interface IronAngelsRequest {
  /** The d6 of the pool (Attribute + skill + modifiers), never below zero. */
  d6: number;
  /** The Power Dice that go with it (8, 10 or 12 sides). */
  power: IaPowerSides[];
  strain: IaStrain;
  /** How many times the roll may be pushed: 1, or 2 with a Talent that allows it. */
  maxPushes: number;
}

export interface IaDie {
  sides: number;
  value: number;
}

export interface IronAngelsResult {
  kind: 'ironangels';
  dice: IaDie[];
  /** The successes of every die, in the same order. */
  each: number[];
  successes: number;
  strain: IaStrain;
  /** How many times the roll was pushed so far. */
  pushes: number;
  maxPushes: number;
  /** The complication die of a pushed AI test (p. 56), rolled with the push; absent otherwise. */
  complication?: number;
}

/** What one die is worth (p. 36). */
export function iaSuccesses(value: number): number {
  if (value >= 12) return 4;
  if (value >= 10) return 3;
  if (value >= 8) return 2;
  if (value >= 6) return 1;
  return 0;
}

/** The result of dice that lie already (the rolling and the reading are apart so that the reading can be tested). */
export function readIronAngels(dice: IaDie[], strain: IaStrain, pushes: number, maxPushes: number): IronAngelsResult {
  const each = dice.map((d) => iaSuccesses(d.value));
  return { kind: 'ironangels', dice, each, successes: each.reduce((a, b) => a + b, 0), strain, pushes, maxPushes };
}

const throwAll = (sides: number[], rng: Rng): IaDie[] => sides.map((s) => ({ sides: s, value: rng.int(1, s) }));

export function rollIronAngels(req: IronAngelsRequest, rng: Rng): IronAngelsResult {
  const sides = [...Array.from({ length: req.d6 }, () => 6), ...req.power];
  return readIronAngels(throwAll(sides, rng), req.strain, 0, req.strain === 'none' ? 0 : req.maxPushes);
}

/** A push may follow while the roll has pushes left; a roll with every die at its best (nothing to gain) is still the player's call. */
export const canPushIronAngels = (r: IronAngelsResult): boolean => r.strain !== 'none' && r.pushes < r.maxPushes;

/** The whole pool again; the new roll stands (p. 37). Nothing when it is not allowed. */
export function pushIronAngels(r: IronAngelsResult, rng: Rng): IronAngelsResult | undefined {
  if (!canPushIronAngels(r)) return undefined;
  const next = readIronAngels(
    throwAll(
      r.dice.map((d) => d.sides),
      rng,
    ),
    r.strain,
    r.pushes + 1,
    r.maxPushes,
  );
  // a vehicle's push costs no damage: one more d6 of another colour says whether its AI misbehaves (p. 56)
  return r.strain === 'ai' ? { ...next, complication: rng.int(1, 6) } : next;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// The pool of a test, from what the sheet says (pp. 26, 32-37)


export interface IaPoolInput {
  attribute: string;
  /** The skill, or nothing for a test of the Attribute alone. */
  skill?: string;
  attributeValue: number;
  skillValue: number;
  /** The d6 a weapon, gear or the situation add or take (p. 37: from -3 to +3, a weapon its own). */
  modifier: number;
  /** The value of the Power Die field of the Attribute (`k8`, `k10`), when it has one. */
  powerOption?: string;
  /** The character wears the Auron-7 (with an active HoloCom). */
  inArmor: boolean;
  /** Overheat is on: the Armour Die is a d12 for a minute (p. 33). */
  overheat: boolean;
  /** The Cortex upgrade is fitted (p. 34). */
  cortex: boolean;
  /** The Level of Recognition (PR). */
  pr: number;
  /** A talent of the character allows a second push of this Attribute's skills. */
  doublePush: boolean;
}

export interface IaPool {
  d6: number;
  power: IaPowerSides[];
  strain: IaStrain;
  maxPushes: number;
  parts: { attribute: number; skill: number; modifier: number };
  /** What went into the pool besides the d6, for the bar to say. */
  added: Array<'power' | 'armor' | 'recognition'>;
}

/** The number of sides at the end of an option id (`k10` is 10), when it is a Power Die. */
export function iaSides(option: string | undefined): IaPowerSides | undefined {
  const m = /(\d+)$/.exec(option ?? '');
  const n = m ? Number(m[1]) : NaN;
  return (IA_POWER_SIDES as readonly number[]).includes(n) ? (n as IaPowerSides) : undefined;
}

export function iaPool(cfg: IronAngelsSheet, x: IaPoolInput): IaPool {
  const added: IaPool['added'] = [];
  const power: IaPowerSides[] = [];
  // the Power Die of Strength or Dexterity goes with every test of the Attribute (p. 36)
  const own = cfg.power[x.attribute] ? iaSides(x.powerOption) : undefined;
  if (own) {
    power.push(own);
    added.push('power');
  }
  // the Armour Die only on the skills marked with a helmet, and on two more with the Cortex (pp. 33-34)
  const armored = x.skill !== undefined && (cfg.armorSkills.includes(x.skill) || (x.cortex && cfg.cortexSkills.includes(x.skill)));
  if (x.inArmor && armored) {
    power.push(x.overheat ? 12 : 10);
    added.push('armor');
  }
  // the PR adds as many d6 to Charisma (p. 26)
  const recognition = x.skill !== undefined && cfg.recognitionSkills.includes(x.skill) ? Math.max(0, x.pr) : 0;
  if (recognition > 0) added.push('recognition');
  const d6 = Math.max(0, Math.min(IA_MAX_D6, x.attributeValue + x.skillValue + x.modifier + recognition));
  return {
    d6,
    power,
    strain: cfg.mental.includes(x.attribute) ? 'mental' : 'physical',
    maxPushes: x.doublePush ? 2 : 1,
    parts: { attribute: x.attributeValue, skill: x.skillValue, modifier: x.modifier + recognition },
    added,
  };
}
