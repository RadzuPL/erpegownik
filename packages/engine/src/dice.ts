import { z } from 'zod';
import { GRAAL_MAX_PART, GraalError, rollGraal, type GraalResult } from './graal';
import { KEPLER_DEFAULT_DICE, KEPLER_MAX_DICE, KEPLER_MAX_LEVEL, rollKepler, type KeplerResult } from './kepler';
import { falloutLocation, FO_MAX_COMBAT_DICE, FO_MAX_D20, FO_MAX_DIFFICULTY, FO_MAX_TARGET, rollFallout, rollFalloutDamage, type FalloutDamageResult, type FalloutResult } from './fallout';
import { iaAttackDamage, iaComplication, IA_MAX_D6, IA_MAX_POWER, rollIronAngels, type IronAngelsResult } from './ironangels';
import { OBSCURE_MAX_ENERGY, OBSCURE_MAX_FEAR, rollObscure, type ObscureResult } from './obscure';
import { YEARZERO_MAX_DICE, rollYearZero, type YearZeroResult } from './yearzero';

/**
 * Dice for the browser and the server: one implementation, one source of randomness.
 *
 * The source is the Web Crypto API (`crypto.getRandomValues`, the operating system's CSPRNG; present in browsers
 * and in Node 22). A number in a range is made by rejection sampling: draws that fall into the incomplete last
 * block of the 32-bit range are thrown away, so there is no modulo bias. This is the pattern audited in
 * RadzuPL/ganz-graf-dice-roller (Python's `randint` does the same with `getrandbits`), on a stronger generator.
 */

export interface Rng {
  /** A uniformly distributed integer from `min` to `max`, both included. */
  int(min: number, max: number): number;
}

export interface RandomSource {
  getRandomValues(array: Uint32Array): Uint32Array;
}

const half = (n: number): number => Math.floor(n / 2);
const fifth = (n: number): number => Math.floor(n / 5);

const TWO_32 = 4294967296;
const BUFFER_WORDS = 128;

export function createRng(source?: RandomSource): Rng {
  const src = source ?? (globalThis.crypto as RandomSource | undefined);
  if (!src) throw new Error('No Web Crypto API available');
  const buffer = new Uint32Array(BUFFER_WORDS);
  let next = BUFFER_WORDS;
  const word = (): number => {
    if (next >= BUFFER_WORDS) {
      src.getRandomValues(buffer);
      next = 0;
    }
    return buffer[next++]!;
  };
  return {
    int(min, max) {
      if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min > max) {
        throw new RangeError(`Invalid range ${min}..${max}`);
      }
      const range = max - min + 1;
      if (range > TWO_32) throw new RangeError('Range too large');
      if (range === 1) return min;
      // Largest multiple of `range` that fits in 32 bits; anything above it would favour small results.
      const limit = TWO_32 - (TWO_32 % range);
      for (;;) {
        const x = word();
        if (x < limit) return min + (x % range);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Requests (what the sheet asks for) and results (what came out)
// ---------------------------------------------------------------------------

const label = z.string().trim().min(1).max(80);

/**
 * What the test is, because the book lets different things be done after a failure (pp. 96, 110, 111):
 * `skill` is a test of a skill or a characteristic, `combat` an attack or a dodge, `luck` a Luck test, `sanity` a Sanity test.
 */
export const TEST_KINDS = ['skill', 'combat', 'luck', 'sanity'] as const;
export type TestKind = (typeof TEST_KINDS)[number];

/** Percentile test: roll 1d100 and compare with a value. Bonus/penalty dice: -2..2 (Keeper's Book p. 102). */
const percentileRequest = z.object({
  kind: z.literal('percentile'),
  label,
  target: z.number().int().min(0).max(999),
  dice: z.number().int().min(-2).max(2).default(0),
  test: z.enum(TEST_KINDS).default('skill'),
  /** A weapon's malfunction number: a roll at or above it cannot be bought up with Luck (p. 111). */
  malfunction: z.number().int().min(1).max(100).optional(),
  /**
   * Whose rules read the roll. Absent: Call of Cthulhu 7th ed. `dg`: Delta Green (starter *Dostęp ograniczony* p. 33): success at or under
   * the value, a double or 01 on a success is a critical, a double or 00 on a failure a fumble, no bonus dice (`dice` is ignored), no push, no Luck.
   */
  rules: z.enum(['dg']).optional(),
  /** Delta Green: the Handler's modifier in per cent (p. 33: ±20, ±40 in exceptional cases), added to the value. */
  modifier: z.number().int().min(-40).max(40).optional(),
});

const poolPart = z.object({
  label,
  dots: z.number().int().min(0).max(10),
  /** The specialty of this trait applies to the action (Mage handbook pp. 88, 120). */
  specialty: z.boolean().optional(),
});

/** Dice pool of d10: difficulty 2..10 (Mage handbook p. 80), one or two traits (p. 80), modifier in dice (p. 79). */
const poolRequest = z.object({
  kind: z.literal('pool'),
  label,
  parts: z.array(poolPart).min(1).max(2),
  modifier: z.number().int().min(-10).max(10).default(0),
  difficulty: z.number().int().min(2).max(10).default(6),
  /**
   * Every 10 is followed by one more die, again and again until a die is not a 10. An optional rule of the card (the
   * browser fills it in from the card; the server takes it from the card's settings, never from the request).
   */
  explode: z.boolean().optional(),
  /** Dice the wounds of the character take away (the penalty of the deepest health level marked, Mage handbook p. 139), shown apart from the modifier. */
  wounds: z.number().int().min(0).max(10).optional(),
  /** A point of Willpower is spent on the roll: one success that is not rolled (p. 81). The sheet takes the point off itself. */
  willpower: z.boolean().optional(),
  /**
   * A magical effect (a roll of Arete): what it was, for the log and for Discord. The difficulty itself is worked out by the sheet (the highest Sphere
   * used, the kind of magic, the Quintessence spent, the table's corrections) and comes in `difficulty`; nothing here changes the dice.
   */
  magic: z
    .object({
      vulgar: z.boolean(),
      spheres: z.array(label).min(1).max(9),
      /** Quintessence spent to lower the difficulty. */
      quintessence: z.number().int().min(0).max(20).default(0),
      /** The Spheres used that have no prop (focus) on the sheet, or only a lost one. */
      noFocus: z.array(label).max(9).optional(),
    })
    .optional(),
});

/** One test of the development phase (Keeper's Book p. 106) for a skill that has this value now. */
const developmentRequest = z.object({
  kind: z.literal('development'),
  label,
  value: z.number().int().min(0).max(999),
  /** `dg`: Delta Green (starter p. 13, the sheet): a skill ticked after a failure simply grows by 1D4, nothing is rolled against it. */
  rules: z.enum(['dg']).optional(),
});

/** A free roll of dice, e.g. damage: `1D6+2`, `2K6 - 1`. Parsed by `parseDiceExpression`; the sheet puts its damage modifier in before it asks. */
const diceRequest = z.object({
  kind: z.literal('dice'),
  label,
  expr: z.string().trim().min(1).max(120),
  /** What the total is, for the words next to it: damage of a weapon; `lowest`: the total is the lowest die rolled (Farciarz of Iron Angels, p. 38). */
  unit: z.enum(['damage', 'lowest']).optional(),
});

/**
 * Mroczny Graal: one Test die, the dice of the Archetype and as many Graal dice as wanted (extended edition pp. 6-8).
 * `windSix`: the Wind of Corruption is at 6, so a 2 is a Doom too (p. 8). The browser reads it from the card.
 */
const graalRequest = z.object({
  kind: z.literal('graal'),
  label,
  archetype: z.number().int().min(0).max(GRAAL_MAX_PART),
  graal: z.number().int().min(0).max(GRAAL_MAX_PART).default(0),
  windSix: z.boolean().optional(),
  /** The sheet has no Wind of Corruption: the roll does not say that it rises. */
  noWind: z.boolean().optional(),
});

/**
 * Tajemnice Pętli / Powodzi: a pool of six-sided dice (see `yearzero.ts`). The sheet adds up the Attribute, the Skill and the bonus
 * dice and takes the Conditions away; `parts` is only what the log shows. At least one die unless the character is Exhausted
 * (then the sheet does not roll at all).
 */
const yearzeroRequest = z.object({
  kind: z.literal('yearzero'),
  label,
  dice: z.number().int().min(1).max(YEARZERO_MAX_DICE),
  /** The id of the Attribute that was rolled: a sheet whose Conditions are of kinds (Vaesen) needs it to know which Conditions a push ticks. */
  attribute: z.string().regex(/^[a-z][a-z0-9_]*$/).max(40).optional(),
  /** A roll that cannot be pushed, bought up with Luck or helped by Pride, Shame or a Scar: Resources, rolled in the preparation phase (Vaesen p. 22). */
  plain: z.boolean().optional(),
  parts: z
    .object({
      attribute: z.number().int().min(0).max(5),
      skill: z.number().int().min(0).max(5),
      bonus: z.number().int().min(0).max(YEARZERO_MAX_DICE),
      penalty: z.number().int().min(0).max(5),
    })
    .optional(),
});

/**
 * OBSCURE: an Effort Test (see `obscure.ts`). The sheet reads the Fear Points from the card; the Energy Points are the ones the player declares.
 * Without a `difficulty` the roll only says the result.
 */
const obscureRequest = z.object({
  kind: z.literal('obscure'),
  label,
  energy: z.number().int().min(0).max(OBSCURE_MAX_ENERGY).default(0),
  fear: z.number().int().min(0).max(OBSCURE_MAX_FEAR).default(0),
  advantage: z.boolean().optional(),
  modifier: z.number().int().min(-10).max(10).default(0),
  difficulty: z.number().int().min(1).max(40).optional(),
});

/** Kepler: a pool of d10 against the level of a skill (see `kepler.ts`). Rerolling a die and buying successes with Willpower follow the roll. */
const keplerRequest = z.object({
  kind: z.literal('kepler'),
  label,
  level: z.number().int().min(0).max(KEPLER_MAX_LEVEL),
  dice: z.number().int().min(1).max(KEPLER_MAX_DICE).default(KEPLER_DEFAULT_DICE),
  dieKind: z.enum(['normal', 'strong', 'weak']).default('normal'),
});

/**
 * Iron Angels: a pool of d6 with Power Dice (see `ironangels.ts`). The sheet adds up the Attribute, the skill and the modifiers; `parts` is only what
 * the log shows. A push follows the roll.
 */
const ironangelsRequest = z.object({
  kind: z.literal('ironangels'),
  label,
  d6: z.number().int().min(0).max(IA_MAX_D6),
  power: z.array(z.union([z.literal(8), z.literal(10), z.literal(12)])).max(IA_MAX_POWER).default([]),
  strain: z.enum(['physical', 'mental', 'ai', 'none']).default('none'),
  maxPushes: z.number().int().min(1).max(2).default(1),
  /** Determination Points spent on the test: as many successes that are not rolled (p. 28). */
  auto: z.number().int().min(0).max(3).optional(),
  /** The Base Damage of the weapon of an attack: the log works out the damage (p. 44). */
  damage: z.number().int().min(0).max(30).optional(),
  parts: z
    .object({
      attribute: z.number().int().min(0).max(10),
      skill: z.number().int().min(0).max(10),
      modifier: z.number().int().min(-10).max(20),
    })
    .optional(),
});

/**
 * Fallout 2D20: a test of 1-5 d20 against a target number (see `fallout.ts`). The sheet adds the attribute and the skill; `luck` only says in the log
 * that Luck stood in for the attribute (p. 20). A single die is help for somebody else. A Luck point can reroll a die afterwards.
 */
const falloutRequest = z.object({
  kind: z.literal('fallout'),
  label,
  target: z.number().int().min(0).max(FO_MAX_TARGET),
  focus: z.number().int().min(1).max(FO_MAX_TARGET).default(1),
  dice: z.number().int().min(1).max(FO_MAX_D20).default(2),
  difficulty: z.number().int().min(0).max(FO_MAX_DIFFICULTY).default(1),
  complication: z.number().int().min(1).max(5).default(1),
  luck: z.boolean().optional(),
});

/** Fallout 2D20: Combat Dice (p. 29). `effects` is the text of the weapon's damage effects, shown beside the number of Effects the dice gave. */
const falloutDamageRequest = z.object({
  kind: z.literal('falloutdamage'),
  label,
  dice: z.number().int().min(1).max(FO_MAX_COMBAT_DICE),
  location: z.enum(['human', 'robot']).optional(),
  damageType: z.enum(['physical', 'energy', 'radiation', 'poison']).optional(),
  effects: z.string().trim().max(120).optional(),
});

export const rollRequestSchema = z.discriminatedUnion('kind', [percentileRequest, poolRequest, developmentRequest, diceRequest, graalRequest, yearzeroRequest, obscureRequest, keplerRequest, ironangelsRequest, falloutRequest, falloutDamageRequest]);
export type RollRequest = z.output<typeof rollRequestSchema>;
export type PercentileRequest = z.output<typeof percentileRequest>;
/** What a caller may leave out (`dice`, `test`): the rolling functions fill it in. */
export type PercentileInput = z.input<typeof percentileRequest>;
export type PoolRequest = z.output<typeof poolRequest>;
export type DevelopmentRequest = z.output<typeof developmentRequest>;
export type DiceRequest = z.output<typeof diceRequest>;
export type GraalRollRequest = z.output<typeof graalRequest>;
export type YearZeroRollRequest = z.output<typeof yearzeroRequest>;
export type ObscureRollRequest = z.output<typeof obscureRequest>;
export type KeplerRollRequest = z.output<typeof keplerRequest>;
export type IronAngelsRollRequest = z.output<typeof ironangelsRequest>;
export type FalloutRollRequest = z.output<typeof falloutRequest>;
export type FalloutDamageRollRequest = z.output<typeof falloutDamageRequest>;

export type SuccessLevel = 'critical' | 'extreme' | 'hard' | 'regular' | 'fail' | 'fumble';

export interface PercentileResult {
  kind: 'percentile';
  label: string;
  target: number;
  dice: number;
  test: TestKind;
  malfunction?: number;
  /** Delta Green rules (see the request); absent for Call of Cthulhu. */
  rules?: 'dg';
  /** Delta Green: the modifier that was added to `target` (the value on the sheet); `level` is worked out against the sum. */
  modifier?: number;
  /** The tens dice as rolled, 0..9 each (the first one is the ordinary one). */
  tens: number[];
  units: number;
  /** The result that counts: 1..100. */
  roll: number;
  level: SuccessLevel;
  /** This was the second and last try of a pushed roll (Keeper's Book pp. 95-96). */
  pushed?: boolean;
  /** Luck points were spent to lower the roll (optional rule, p. 110): how many, and what was rolled. */
  luck?: { spent: number; from: number };
}

export interface PoolDie {
  value: number;
  /** Rolled after a 10: because of a specialty, or of the card's exploding tens. */
  reroll: boolean;
  /** Index of the trait in `parts`, or -1 for dice from the modifier. */
  part: number;
}

export type PoolOutcome = 'success' | 'failure' | 'botch';

export interface PoolResult {
  kind: 'pool';
  label: string;
  parts: Array<{ label: string; dots: number; specialty: boolean }>;
  modifier: number;
  difficulty: number;
  dice: PoolDie[];
  /** Dice that met the difficulty. */
  hits: number;
  /** Dice that show 1. */
  ones: number;
  /** Every 10 was followed by one more die (the optional rule of the card). */
  exploding?: boolean;
  /** Dice taken away by wounds. */
  wounds?: number;
  /** A point of Willpower gave one success that was not rolled. */
  willpower?: boolean;
  /** The roll was a magical effect (see the request). */
  magic?: { vulgar: boolean; spheres: string[]; quintessence: number; noFocus?: string[] };
  /** Successes left after the ones took theirs away (0 when none), with the one from Willpower. */
  successes: number;
  outcome: PoolOutcome;
}

export interface DevelopmentRollResult extends DevelopmentResult {
  kind: 'development';
  label: string;
  /** Delta Green: `roll` is the 1D4 that was added, and the skill always grows. */
  rules?: 'dg';
}

/** One term of a dice expression: dice (`count`d`sides`, with what they showed) or a fixed number. */
export type DiceTerm =
  | { sign: 1 | -1; count: number; sides: number; rolls: number[]; /** the sum of the dice is halved, rounded down */ half?: true }
  | { sign: 1 | -1; value: number };

/**
 * A piece of an expression with brackets or multiplication, in the order it was written: dice with what they showed, a number, an
 * operator or a bracket. Only such a roll has it (`layout` of a `DiceResult`); `describeRoll` draws it as `(2K6 [1, 4] + 6) × 5`.
 */
export type DiceToken = { op: '+' | '-' | '*' | '(' | ')' } | { sign: 1; count: number; sides: number; rolls: number[]; half?: true } | { sign: 1; value: number };

export interface DiceResult {
  kind: 'dice';
  label: string;
  /** The dice and numbers of the expression. With `layout` they are all positive (the signs and brackets are in the layout). */
  terms: DiceTerm[];
  /** Present only when the expression has brackets or multiplication. */
  layout?: DiceToken[];
  total: number;
  unit?: 'damage' | 'lowest';
}

export interface GraalRollResult extends GraalResult {
  label: string;
}

export interface ObscureRollResult extends ObscureResult {
  label: string;
}

export interface KeplerRollResult extends KeplerResult {
  label: string;
}

export interface IronAngelsRollResult extends IronAngelsResult {
  label: string;
  parts?: { attribute: number; skill: number; modifier: number };
}

export interface FalloutRollResult extends FalloutResult {
  label: string;
  /** Luck stood in for the attribute (p. 20). */
  luck?: boolean;
}
export interface FalloutDamageRollResult extends FalloutDamageResult {
  label: string;
  damageType?: FalloutDamageRollRequest['damageType'];
  effectText?: string;
}

export type RollResult = PercentileResult | PoolResult | DevelopmentRollResult | DiceResult | GraalRollResult | YearZeroResult | ObscureRollResult | KeplerRollResult | IronAngelsRollResult | FalloutRollResult | FalloutDamageRollResult;

export class RollError extends Error {
  constructor(readonly code: 'empty_pool' | 'specialty_needs_4' | 'bad_expression' | 'too_many_dice' | 'too_big') {
    super(code);
  }
}

// ---------------------------------------------------------------------------
// Call of Cthulhu, 7th edition: percentile test (Keeper's Book pp. 101-102)
// ---------------------------------------------------------------------------

/** pp. 101: 01 is a critical success; fumble on 100, or on 96-100 when the value is below 50. */
export function successLevel(roll: number, target: number): SuccessLevel {
  if (roll === 100 || (roll >= 96 && target < 50)) return 'fumble';
  if (roll === 1) return 'critical';
  if (roll > target) return 'fail';
  if (roll <= fifth(target)) return 'extreme';
  if (roll <= half(target)) return 'hard';
  return 'regular';
}

/** Order of the draws: the tens dice first (one, plus one per bonus or penalty die), then the units die. */
export function rollPercentile(input: PercentileInput, rng: Rng): PercentileResult {
  const req = percentileRequest.parse(input);
  if (req.rules === 'dg') return rollDeltaGreen(req, rng);
  const extra = Math.abs(req.dice);
  const tens = Array.from({ length: 1 + extra }, () => rng.int(0, 9));
  const units = rng.int(0, 9);
  // 00 and 0 together are 100 (p. 101: "przy wyniku 100").
  const values = tens.map((t) => t * 10 + units || 100);
  const roll = req.dice > 0 ? Math.min(...values) : req.dice < 0 ? Math.max(...values) : values[0]!;
  return {
    kind: 'percentile',
    label: req.label,
    target: req.target,
    dice: req.dice,
    test: req.test,
    ...(req.malfunction !== undefined ? { malfunction: req.malfunction } : {}),
    tens,
    units,
    roll,
    level: successLevel(roll, req.target),
  };
}

// ---------------------------------------------------------------------------
// Delta Green: percentile test (starter *Delta Green: Dostęp ograniczony* p. 33)
// ---------------------------------------------------------------------------

/**
 * p. 33: at or under the value is a success; a success with the same number on both dice, or 01, is a critical success; a failure with the same
 * number on both dice, or 00 (100), is a critical failure. 100 is a failure whatever the value (it is "00" on the dice). The levels are the
 * shared `SuccessLevel` names: `regular` is a plain success, `extreme` and `hard` never happen.
 */
export function deltaGreenLevel(roll: number, target: number): SuccessLevel {
  const double = roll < 100 && roll >= 11 && roll % 11 === 0;
  if (roll === 100) return 'fumble';
  if (roll <= target) return roll === 1 || double ? 'critical' : 'regular';
  return double ? 'fumble' : 'fail';
}

/** The value a Delta Green test is rolled against: the value and the modifier, never below 0 nor above 99 (p. 12: a skill is 0-99%). */
export const deltaGreenTarget = (target: number, modifier = 0): number => Math.max(0, Math.min(99, target + modifier));

function rollDeltaGreen(req: PercentileRequest, rng: Rng): PercentileResult {
  const tens = rng.int(0, 9);
  const units = rng.int(0, 9);
  const roll = tens * 10 + units || 100;
  const modifier = req.modifier ?? 0;
  return {
    kind: 'percentile',
    label: req.label,
    target: req.target,
    dice: 0,
    test: req.test,
    rules: 'dg',
    ...(modifier !== 0 ? { modifier } : {}),
    tens: [tens],
    units,
    roll,
    level: deltaGreenLevel(roll, deltaGreenTarget(req.target, modifier)),
  };
}

// ---------------------------------------------------------------------------
// Mage: The Ascension: d10 pool (Mage handbook pp. 79-81, 88, 120)
// ---------------------------------------------------------------------------

/** Safety limits, not rules: the handbook says a pool above 10 is practically impossible (p. 80). */
export const MAX_POOL = 30;
const MAX_REROLLS = 100;
/** Safety limit, not a rule: the dice that tens can add to one roll. Something has gone wrong long before this many. */
export const MAX_EXTRA_DICE = 100;

export function rollPool(req: PoolRequest, rng: Rng): PoolResult {
  for (const p of req.parts) if (p.specialty && p.dots < 4) throw new RollError('specialty_needs_4');
  const size = req.parts.reduce((n, p) => n + p.dots, 0) + req.modifier - (req.wounds ?? 0);
  // a pool that wounds took to nothing can still be rolled for the point of Willpower alone
  if (size < 1 && req.willpower !== true) throw new RollError('empty_pool');
  const total = Math.min(size, MAX_POOL);

  const dice: PoolDie[] = [];
  // Dice are assigned to the traits in order; whatever is left over comes from the modifier.
  let left = total;
  const owners: number[] = [];
  req.parts.forEach((p, i) => {
    const n = Math.min(p.dots, left);
    for (let k = 0; k < n; k++) owners.push(i);
    left -= n;
  });
  while (left-- > 0) owners.push(-1);

  let extra = 0;
  for (const part of owners) {
    let value = rng.int(1, 10);
    dice.push({ value, reroll: false, part });
    // p. 120: a specialty lets a die that shows 10 be rolled again, the first success stays, and so on until it is not a 10.
    // The same for every die when the card plays with exploding tens (an optional rule, not the handbook's).
    if (req.explode === true || (part >= 0 && req.parts[part]!.specialty)) {
      let again = 0;
      while (value === 10 && again++ < MAX_REROLLS && extra < MAX_EXTRA_DICE) {
        value = rng.int(1, 10);
        extra++;
        dice.push({ value, reroll: true, part });
      }
    }
  }

  // p. 80: a success is a die at or above the difficulty (a 10 always is), every 1 cancels one success.
  const hits = dice.filter((d) => d.value >= req.difficulty || d.value === 10).length;
  const ones = dice.filter((d) => d.value === 1).length;
  // p. 81: a point of Willpower is one automatic success. That the ones cannot take it away (so that the roll is never a botch) is an
  // assumption to be checked against the page, written down in docs/en/rules.md.
  const bonus = req.willpower === true ? 1 : 0;
  const successes = Math.max(0, hits - ones) + bonus;
  const outcome: PoolOutcome = successes > 0 ? 'success' : ones > hits ? 'botch' : 'failure';
  return {
    kind: 'pool',
    label: req.label,
    parts: req.parts.map((p) => ({ label: p.label, dots: p.dots, specialty: p.specialty === true })),
    modifier: req.modifier,
    difficulty: req.difficulty,
    dice,
    hits,
    ones,
    ...(req.explode === true ? { exploding: true } : {}),
    ...(req.wounds ? { wounds: req.wounds } : {}),
    ...(bonus ? { willpower: true } : {}),
    ...(req.magic ? { magic: { vulgar: req.magic.vulgar, spheres: req.magic.spheres, quintessence: req.magic.quintessence, ...(req.magic.noFocus?.length ? { noFocus: req.magic.noFocus } : {}) } } : {}),
    successes,
    outcome,
  };
}

// ---------------------------------------------------------------------------
// Call of Cthulhu: the investigator development phase (Keeper's Book pp. 105-106)
// ---------------------------------------------------------------------------

export interface DevelopmentResult {
  /** The skill before the test. */
  value: number;
  roll: number;
  /** The roll was above the skill or above 95: the skill grows. */
  improved: boolean;
  /** 1D10 when it grew, else 0. */
  gain: number;
  after: number;
  /** 2D6 Sanity for reaching 90% or more (p. 106); absent when not earned. */
  sanity?: number;
}

/**
 * One development test: 1D100 above the skill, or above 95, and the skill grows by 1D10 (it may pass 100%).
 * The 2D6 Sanity of p. 106 is given when the skill gets to 90% or more from below it; the book does not say whether a
 * skill that was already at 90% or more earns it again, and this takes the narrower reading.
 */
export function rollDevelopment(value: number, rng: Rng): DevelopmentResult {
  const roll = rng.int(1, 100);
  const improved = roll > value || roll > 95;
  const gain = improved ? rng.int(1, 10) : 0;
  const after = value + gain;
  const sanity = improved && value < 90 && after >= 90 ? rng.int(1, 6) + rng.int(1, 6) : undefined;
  return { value, roll, improved, gain, after, ...(sanity !== undefined ? { sanity } : {}) };
}

/**
 * Delta Green (the sheet in the starter, p. 13): after the session every skill ticked after a failure grows by 1D4. The skill stops at 99
 * (p. 12: a skill is 0-99%).
 */
export function rollDeltaGreenDevelopment(value: number, rng: Rng): DevelopmentResult {
  const roll = rng.int(1, 4);
  const after = Math.min(99, value + roll);
  return { value, roll, improved: after > value, gain: after - value, after };
}

// ---------------------------------------------------------------------------
// Free dice: damage and the like
// ---------------------------------------------------------------------------

/** Safety limits, not rules. */
export const MAX_DICE_TERMS = 20;
export const MAX_DICE_TOTAL = 100;
export const MAX_DICE_SIDES = 1000;
const MAX_CONSTANT = 9999;

export type DiceShape = { sign: 1 | -1; count: number; sides: number; half?: true } | { sign: 1 | -1; value: number };

/**
 * `1D6`, `2K6+3`, `1k3 - 1`, `4`, `-1D4 + 2`: dice (D or K, the Polish letter), whole numbers, plus and minus.
 * Anything else is refused. Throws a RollError.
 */
export function parseDiceExpression(text: string): DiceShape[] {
  const s = text.replace(/[\s\u00a0]+/g, '').replace(/[\u2212\u2013\u2014]/g, '-');
  if (!s || !/^[+-]?\d+([dDkK]\d+(\/2)?)?([+-]\d+([dDkK]\d+(\/2)?)?)*$/.test(s)) throw new RollError('bad_expression');
  const shapes: DiceShape[] = [];
  let dice = 0;
  for (const m of s.matchAll(/([+-]?)(\d+)(?:[dDkK](\d+)(\/2)?)?/g)) {
    const sign = m[1] === '-' ? -1 : 1;
    const a = Number(m[2]);
    if (m[3] === undefined) {
      if (a > MAX_CONSTANT) throw new RollError('bad_expression');
      shapes.push({ sign, value: a });
    } else {
      const sides = Number(m[3]);
      if (a < 1 || sides < 2 || sides > MAX_DICE_SIDES) throw new RollError('bad_expression');
      dice += a;
      shapes.push({ sign, count: a, sides, ...(m[4] ? { half: true as const } : {}) });
    }
  }
  if (shapes.length > MAX_DICE_TERMS || dice > MAX_DICE_TOTAL) throw new RollError('too_many_dice');
  return shapes;
}

/**
 * Puts the card's damage modifier (`+1D4`, `-2`, `0`, as `damageBonusFor` gives it) in place of `MO` / `DB` in the
 * damage of a weapon, e.g. `1K3 + MO` -> `1K3+1D4`. "Half the modifier" (`połowa MO`, `1/2 MO`, `½MO`, `MO/2`, as in the
 * weapon tables, Keeper's Book p. 452) puts in half of it: a plain number is halved toward zero, dice are rolled and the
 * sum is halved, rounded down (`+1D4/2`). Undefined when the text asks for the modifier and the card has none yet.
 */
export function withDamageBonus(text: string, bonus: string | null): string | undefined {
  let missing = false;
  const re = /\s*([+\-\u2212])?\s*(?<![A-Za-z0-9_])((?:(?:1\s*\/\s*2|\u00bd|0[.,]5|po\u0142owa|po\u0142ow\u0119|po\u0142owy|half(?:\s+of)?)\s*)?)(?:MO|DB)(?![A-Za-z0-9_])(\s*\/\s*2)?/gi;
  const out = text.replace(re, (_m, sign: string | undefined, halfBefore: string, halfAfter: string | undefined) => {
    let b = (bonus ?? '').replace(/\s+/g, '').replace(/^\u2212/, '-');
    if (!b) {
      missing = true;
      return '';
    }
    if (halfBefore.trim() !== '' || halfAfter) {
      const dice = /^([+-]?)(\d+)D(\d+)$/i.exec(b);
      if (dice) b = `${dice[1] || '+'}${dice[2]}D${dice[3]}/2`;
      else {
        const n = Math.trunc(Number(b) / 2);
        b = n === 0 ? '0' : n > 0 ? `+${n}` : String(n);
      }
    }
    if (b === '0') return '';
    const flip = sign === '-' || sign === '\u2212';
    const lead = b.startsWith('-') ? '-' : '+';
    const rest = b.replace(/^[+-]/, '');
    return `${flip ? (lead === '-' ? '+' : '-') : lead}${rest}`;
  });
  return missing ? undefined : out.trim().replace(/^\+/, '');
}

// ---- brackets and multiplication ---------------------------------------------------------------------------------------------

type Node =
  | { k: 'num'; v: number }
  | { k: 'dice'; count: number; sides: number; half: boolean }
  | { k: 'neg'; a: Node }
  | { k: 'group'; a: Node }
  | { k: 'bin'; op: '+' | '-' | '*'; a: Node; b: Node };

const MAX_DEPTH = 10;
const MAX_VALUE = 1e9;

/** The plain `1D6+2` shape that `parseDiceExpression` reads (kept as it was: its results are already in logs). */
const LEGACY = /^[+-]?\d+([dDkK]\d+(\/2)?)?([+-]\d+([dDkK]\d+(\/2)?)?)*$/;

const normalize = (text: string): string =>
  text.replace(/[\s\u00a0]+/g, '').replace(/[\u2212\u2013\u2014]/g, '-').replace(/[\u00d7\u00b7]/g, '*');

/** Reads `(2K6+6)*5`: dice, whole numbers, + - * and brackets. Throws a RollError. */
function parseTree(text: string): Node {
  const s = normalize(text);
  if (!s) throw new RollError('bad_expression');
  let i = 0;
  let leaves = 0;
  let dice = 0;
  const bad = (): never => {
    throw new RollError('bad_expression');
  };
  const number = (): number => {
    const m = /^\d+/.exec(s.slice(i));
    if (!m) return bad();
    i += m[0].length;
    return Number(m[0]);
  };
  const atom = (depth: number): Node => {
    if (depth > MAX_DEPTH) return bad();
    const c = s[i];
    if (c === '(') {
      i++;
      const inner = expr(depth + 1);
      if (s[i] !== ')') return bad();
      i++;
      return { k: 'group', a: inner };
    }
    if (c === '+' || c === '-') {
      i++;
      const a = atom(depth + 1);
      return c === '-' ? { k: 'neg', a } : a;
    }
    const a = number();
    if (++leaves > MAX_DICE_TERMS) throw new RollError('too_many_dice');
    if (/[dDkK]/.test(s[i] ?? '')) {
      i++;
      const sides = number();
      if (a < 1 || sides < 2 || sides > MAX_DICE_SIDES) return bad();
      dice += a;
      if (dice > MAX_DICE_TOTAL) throw new RollError('too_many_dice');
      let half = false;
      if (s.startsWith('/2', i)) {
        half = true;
        i += 2;
      }
      return { k: 'dice', count: a, sides, half };
    }
    if (a > MAX_CONSTANT) return bad();
    return { k: 'num', v: a };
  };
  const term = (depth: number): Node => {
    let a = atom(depth);
    while (s[i] === '*') {
      i++;
      a = { k: 'bin', op: '*', a, b: atom(depth) };
    }
    return a;
  };
  const expr = (depth: number): Node => {
    let a = term(depth);
    while (s[i] === '+' || s[i] === '-') {
      const op = s[i] as '+' | '-';
      i++;
      a = { k: 'bin', op, a, b: term(depth) };
    }
    return a;
  };
  const tree = expr(0);
  if (i !== s.length) bad();
  return tree;
}

/** Throws a RollError when the text is not a dice expression this can roll; the sheet uses it to enable a button. */
export function checkDiceExpression(text: string): void {
  if (LEGACY.test(normalize(text))) parseDiceExpression(text);
  else parseTree(text);
}

function rollTree(text: string, rng: Rng): { terms: DiceTerm[]; layout: DiceToken[]; total: number } {
  const terms: DiceTerm[] = [];
  const layout: DiceToken[] = [];
  const big = (n: number): number => {
    if (Math.abs(n) > MAX_VALUE) throw new RollError('too_big');
    return n;
  };
  const go = (n: Node): number => {
    switch (n.k) {
      case 'num': {
        const t: DiceTerm = { sign: 1, value: n.v };
        terms.push(t);
        layout.push(t as DiceToken);
        return n.v;
      }
      case 'dice': {
        const rolls = Array.from({ length: n.count }, () => rng.int(1, n.sides));
        const t: DiceTerm = { sign: 1, count: n.count, sides: n.sides, rolls, ...(n.half ? { half: true as const } : {}) };
        terms.push(t);
        layout.push(t as DiceToken);
        const all = rolls.reduce((a, b) => a + b, 0);
        return n.half ? Math.floor(all / 2) : all;
      }
      case 'neg':
        layout.push({ op: '-' });
        return -go(n.a);
      case 'group': {
        layout.push({ op: '(' });
        const v = go(n.a);
        layout.push({ op: ')' });
        return v;
      }
      case 'bin': {
        const a = go(n.a);
        layout.push({ op: n.op });
        const b = go(n.b);
        return big(n.op === '+' ? a + b : n.op === '-' ? a - b : a * b);
      }
    }
  };
  const total = go(parseTree(text));
  return { terms, layout, total };
}

export function rollDice(req: DiceRequest, rng: Rng): DiceResult {
  const r = rollDiceSum(req, rng);
  if (req.unit !== 'lowest') return r;
  const faces = r.terms.flatMap((t) => ('rolls' in t ? t.rolls : []));
  return { ...r, total: faces.length ? Math.min(...faces) : r.total };
}

function rollDiceSum(req: DiceRequest, rng: Rng): DiceResult {
  if (!LEGACY.test(normalize(req.expr))) {
    const { terms, layout, total } = rollTree(req.expr, rng);
    return { kind: 'dice', label: req.label, terms, layout, total, ...(req.unit ? { unit: req.unit } : {}) };
  }
  const terms: DiceTerm[] = parseDiceExpression(req.expr).map((t) =>
    'value' in t ? t : { ...t, rolls: Array.from({ length: t.count }, () => rng.int(1, t.sides)) },
  );
  const sum = (t: DiceTerm): number => {
    if ('value' in t) return t.value;
    const all = t.rolls.reduce((a, b) => a + b, 0);
    return t.half ? Math.floor(all / 2) : all;
  };
  const total = terms.reduce((n, t) => n + t.sign * sum(t), 0);
  return { kind: 'dice', label: req.label, terms, total, ...(req.unit ? { unit: req.unit } : {}) };
}

/** A Fallout result with what the log shows besides the dice: used for the roll and again for every reroll of it. */
export function falloutRolled(req: FalloutRollRequest | FalloutDamageRollRequest, r: FalloutResult | FalloutDamageResult): FalloutRollResult | FalloutDamageRollResult {
  if (r.kind === 'fallout') return { ...r, label: req.label, ...(req.kind === 'fallout' && req.luck ? { luck: true } : {}) };
  if (req.kind !== 'falloutdamage') return { ...r, label: req.label };
  return { ...r, label: req.label, ...(req.damageType ? { damageType: req.damageType } : {}), ...(req.effects ? { effectText: req.effects } : {}) };
}

const FALLOUT_PLACES = {
  pl: {
    human: { head: 'głowa', torso: 'korpus', arm1: 'lewa ręka', arm2: 'prawa ręka', leg1: 'lewa noga', leg2: 'prawa noga' },
    robot: { head: 'sensory', torso: 'korpus', arm1: 'ramię 1', arm2: 'ramię 2', leg1: 'ramię 3', leg2: 'silnik' },
  },
  en: {
    human: { head: 'head', torso: 'torso', arm1: 'left arm', arm2: 'right arm', leg1: 'left leg', leg2: 'right leg' },
    robot: { head: 'optics', torso: 'main body', arm1: 'arm 1', arm2: 'arm 2', leg1: 'arm 3', leg2: 'thruster' },
  },
} as const;
const FALLOUT_TYPES = {
  pl: { physical: 'fizyczne', energy: 'energetyczne', radiation: 'radiacyjne', poison: 'toksyczne' },
  en: { physical: 'physical', energy: 'energy', radiation: 'radiation', poison: 'poison' },
} as const;
/** The Polish form for a number: one, 2-4, 5 and more. */
const plForm = (n: number, one: string, few: string, many: string): string => (n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many);

export function performRoll(req: RollRequest, rng: Rng): RollResult {
  if (req.kind === 'percentile') return rollPercentile(req, rng);
  if (req.kind === 'pool') return rollPool(req, rng);
  if (req.kind === 'dice') return rollDice(req, rng);
  if (req.kind === 'graal') {
    try {
      return { ...rollGraal(req, rng), label: req.label };
    } catch (e) {
      if (e instanceof GraalError) throw new RollError('too_many_dice');
      throw e;
    }
  }
  if (req.kind === 'yearzero') return rollYearZero(req, rng);
  if (req.kind === 'obscure') return { ...rollObscure(req, rng), label: req.label };
  if (req.kind === 'kepler') return { ...rollKepler(req, rng), label: req.label };
  if (req.kind === 'ironangels' && req.d6 + req.power.length === 0) throw new RollError('empty_pool');
  if (req.kind === 'ironangels') return { ...rollIronAngels(req, rng), label: req.label, ...(req.parts ? { parts: req.parts } : {}) };
  if (req.kind === 'fallout') return falloutRolled(req, rollFallout(req, rng));
  if (req.kind === 'falloutdamage') return falloutRolled(req, rollFalloutDamage(req, rng));
  if (req.rules === 'dg') return { kind: 'development', label: req.label, rules: 'dg', ...rollDeltaGreenDevelopment(req.value, rng) };
  return { kind: 'development', label: req.label, ...rollDevelopment(req.value, rng) };
}

// ---------------------------------------------------------------------------
// Call of Cthulhu: after a failure (Keeper's Book pp. 95-96, 110)
// ---------------------------------------------------------------------------

const failed = (r: PercentileResult): boolean => (r.level === 'fail' || r.level === 'fumble') && !r.pushed && !r.luck;

/**
 * A failed roll can be pushed once, and only a test of a skill or a characteristic: not Luck, Sanity, combat, damage
 * or Sanity-loss rolls (p. 96). One of pushing and Luck, never both (p. 110).
 */
export function canPush(r: RollResult): r is PercentileResult {
  return r.kind === 'percentile' && r.rules === undefined && r.test === 'skill' && failed(r);
}

/**
 * Luck can be spent (an optional rule) to change the result of any roll but Luck tests, damage, Sanity tests and Sanity
 * loss (p. 110): a failure can be bought up to a success, a regular or a hard success to a higher level. Criticals,
 * fumbles and weapon malfunctions stay as rolled (p. 111), and so does an extreme success (the only level above it is a
 * critical). A pushed roll cannot be changed (p. 110).
 */
export function canSpendLuck(r: RollResult): r is PercentileResult {
  return (
    r.kind === 'percentile' &&
    r.rules === undefined &&
    (r.test === 'skill' || r.test === 'combat') &&
    (r.level === 'fail' || r.level === 'regular' || r.level === 'hard') &&
    !r.pushed &&
    !r.luck &&
    !(r.malfunction !== undefined && r.roll >= r.malfunction)
  );
}

/** Anything at all can still be done about this roll. */
export const canAct = (r: RollResult): r is PercentileResult => canPush(r) || canSpendLuck(r);

/** The second and last try: the same skill and difficulty, rolled again (pp. 95-96). */
export function pushRoll(req: PercentileInput, rng: Rng): PercentileResult {
  return { ...rollPercentile(req, rng), pushed: true };
}

export type LuckLevel = 'regular' | 'hard' | 'extreme';

export interface LuckOption {
  level: LuckLevel;
  /** The highest result that gets there. */
  threshold: number;
  /** Luck points: one for every point the roll is lowered (p. 110: "jeden do jednego"). */
  cost: number;
}

/** The success levels a roll can be lowered to (a failure to a success, a success to a higher level), with their price in Luck. */
export function luckOptions(r: PercentileResult): LuckOption[] {
  if (!canSpendLuck(r)) return [];
  const levels: Array<[LuckLevel, number]> = [
    ['regular', r.target],
    ['hard', half(r.target)],
    ['extreme', fifth(r.target)],
  ];
  return levels.filter(([, t]) => t >= 1 && t < r.roll).map(([level, threshold]) => ({ level, threshold, cost: r.roll - threshold }));
}

/** The roll as it stands after paying `cost` Luck to bring it down to the level. Undefined when that is not possible. */
export function spendLuck(r: PercentileResult, level: LuckLevel): PercentileResult | undefined {
  if (!canSpendLuck(r)) return undefined;
  const option = luckOptions(r).find((o) => o.level === level);
  if (!option) return undefined;
  // The level is the one that was paid for (a roll bought down to 1 is an extreme success, not a natural critical)
  return { ...r, roll: option.threshold, level, luck: { spent: option.cost, from: r.roll } };
}

// ---------------------------------------------------------------------------
// Text of a result (the same in the sheet and in the Discord message)
// ---------------------------------------------------------------------------

export type Tone = 'critical' | 'good' | 'bad' | 'fumble' | 'neutral';

export interface RollText {
  /** The result in one short line, e.g. "28/25 – Porażka" or "16/70 – Trudny sukces (1/2)". */
  headline: string;
  /** What else is worth saying (bonus dice, a pushed roll, Luck spent); empty for a plain roll. */
  detail: string;
  tone: Tone;
}

type Lang = 'pl' | 'en';

const LEVEL_TEXT: Record<Lang, Record<SuccessLevel, string>> = {
  pl: {
    critical: 'Krytyczny sukces',
    extreme: 'Ekstremalny sukces (1/5)',
    hard: 'Trudny sukces (1/2)',
    regular: 'Normalny sukces',
    fail: 'Porażka',
    fumble: 'Krytyczna porażka',
  },
  en: {
    critical: 'Critical success',
    extreme: 'Extreme success (1/5)',
    hard: 'Hard success (1/2)',
    regular: 'Regular success',
    fail: 'Failure',
    fumble: 'Fumble',
  },
};

/** Degrees of success, Mage handbook p. 80. The English names are the standard terms (the book is Polish). */
const DEGREE_TEXT: Record<Lang, string[]> = {
  pl: ['Marginalny', 'Przeciętny', 'Pełny', 'Wybitny', 'Fenomenalny'],
  en: ['Marginal', 'Moderate', 'Complete', 'Exceptional', 'Phenomenal'],
};

const LEVEL_TONE: Record<SuccessLevel, Tone> = {
  critical: 'critical',
  extreme: 'good',
  hard: 'good',
  regular: 'good',
  fail: 'bad',
  fumble: 'fumble',
};

export const levelText = (level: SuccessLevel, lang: Lang): string => LEVEL_TEXT[lang][level];

/** Delta Green has one kind of success (starter p. 33). */
const DG_LEVEL_TEXT: Record<Lang, Partial<Record<SuccessLevel, string>>> = {
  pl: { regular: 'Sukces' },
  en: { regular: 'Success' },
};

const GRAAL_TEXT: Record<Lang, Record<GraalResult['outcome'], string>> = {
  pl: { doom: 'Zagłada', complication: 'Komplikacja', minor: 'Mniejszy sukces', major: 'Większy sukces' },
  en: { doom: 'Doom', complication: 'Complication', minor: 'Minor success', major: 'Major success' },
};
const GRAAL_TONE: Record<GraalResult['outcome'], Tone> = { doom: 'fumble', complication: 'neutral', minor: 'good', major: 'critical' };

export function describeRoll(r: RollResult, lang: Lang): RollText {
  const pl = lang === 'pl';
  if (r.kind === 'percentile') {
    const extras: string[] = [];
    if (r.pushed) extras.push(pl ? 'Forsowany rzut' : 'Pushed roll');
    if (r.luck) extras.push(pl ? `Szczęście −${r.luck.spent} (wyrzucono ${r.luck.from})` : `Luck −${r.luck.spent} (rolled ${r.luck.from})`);
    // The tens dice only matter when a bonus or a penalty die made a choice between them (p. 102).
    if (r.dice !== 0 && !r.luck) {
      const tens = r.tens.map((t) => String(t * 10).padStart(2, '0')).join(', ');
      const n = Math.abs(r.dice);
      const name =
        r.dice > 0
          ? pl ? (n === 1 ? 'Kość premiowa' : '2 kości premiowe') : n === 1 ? 'Bonus die' : '2 bonus dice'
          : pl ? (n === 1 ? 'Kość karna' : '2 kości karne') : n === 1 ? 'Penalty die' : '2 penalty dice';
      extras.push(`${name} (${pl ? 'dziesiątki' : 'tens'} ${tens} → ${String(Math.floor(r.roll / 10) * 10 % 100).padStart(2, '0')})`);
    }
    if (r.rules === 'dg') {
      const mod = r.modifier ? `${r.modifier > 0 ? '+' : '−'}${Math.abs(r.modifier)}` : '';
      const target = r.modifier ? deltaGreenTarget(r.target, r.modifier) : r.target;
      return {
        headline: `${r.roll}/${target} – ${DG_LEVEL_TEXT[lang][r.level] ?? LEVEL_TEXT[lang][r.level]}`,
        detail: mod ? (pl ? `Modyfikator ${mod}% (wartość ${r.target}%)` : `Modifier ${mod}% (value ${r.target}%)`) : '',
        tone: LEVEL_TONE[r.level],
      };
    }
    return {
      headline: `${r.roll}/${r.target} – ${LEVEL_TEXT[lang][r.level]}`,
      detail: extras.join(' · '),
      tone: LEVEL_TONE[r.level],
    };
  }

  if (r.kind === 'dice') {
    const letter = pl ? 'K' : 'D';
    const piece = (t: Exclude<DiceToken, { op: unknown }> | DiceTerm): string => ('value' in t ? String(t.value) : `${t.count}${letter}${t.sides} [${t.rolls.join(', ')}]${t.half ? ' ÷ 2' : ''}`);
    const drawn = (layout: DiceToken[]): string => {
      let out = '';
      let operand = false; // is the thing before this one a value (so that + and - are operators, not signs)
      for (const t of layout) {
        if ('op' in t) {
          if (t.op === '(') {
            out += '(';
            operand = false;
          } else if (t.op === ')') {
            out += ')';
            operand = true;
          } else if (!operand) {
            out += t.op === '-' ? '−' : '';
          } else {
            out += ` ${t.op === '*' ? '×' : t.op === '-' ? '−' : '+'} `;
            operand = false;
          }
        } else {
          out += piece(t);
          operand = true;
        }
      }
      return out;
    };
    const shown = r.layout ? drawn(r.layout) : r.terms
      .map((t, i) => {
        const body = 'value' in t ? String(t.value) : `${t.count}${letter}${t.sides} [${t.rolls.join(', ')}]${t.half ? ' ÷ 2' : ''}`;
        return i === 0 ? (t.sign < 0 ? `−${body}` : body) : `${t.sign < 0 ? '−' : '+'} ${body}`;
      })
      .join(' ');
    const headline =
      r.unit === 'damage' ? (pl ? `${r.total} pkt obrażeń` : `${r.total} damage`) : r.unit === 'lowest' ? `${pl ? 'Najniższa' : 'Lowest'}: ${r.total}` : `${pl ? 'Suma' : 'Total'}: ${r.total}`;
    return { headline, detail: shown, tone: 'neutral' };
  }

  if (r.kind === 'graal') {
    const name = GRAAL_TEXT[lang][r.outcome];
    // What decides is the die that is left; a Doom and the die it cancelled are in brackets
    const shown = r.dice.map((d) => (d.doom || d.cancelled ? `(${d.value})` : String(d.value)) + (d.graal ? 'G' : '')).join(', ');
    const extras: string[] = [];
    extras.push(pl ? `Kość Testu + ${r.archetype} z Archetypu${r.graalDice ? ` + ${r.graalDice} Graala` : ''}` : `Test die + ${r.archetype} of the Archetype${r.graalDice ? ` + ${r.graalDice} Graal` : ''}`);
    if (r.windSix) extras.push(pl ? 'Wiatr 6: dwójka to też Zagłada' : 'Wind 6: a 2 is a Doom too');
    extras.push(`[${shown}]`);
    if (r.dooms > 0) extras.push(pl ? `Zagłady: ${r.dooms} (w nawiasach: odrzucone)` : `Dooms: ${r.dooms} (in brackets: set aside)`);
    if (r.windRises) extras.push(pl ? 'Wiatr Spaczenia rośnie o 1 (s. 7)' : 'The Wind of Corruption rises by 1 (p. 7)');
    return { headline: `${r.value} – ${name}`, detail: extras.join(' · '), tone: GRAAL_TONE[r.outcome] };
  }

  if (r.kind === 'kepler') {
    const shown = r.dice.map((d) => (d === 10 ? '0' : String(d))).join(', ');
    const word = (n: number) => (pl ? (n === 1 ? 'sukces' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'sukcesy' : 'sukcesów') : n === 1 ? 'success' : 'successes');
    const kind = r.dieKind === 'strong' ? (pl ? 'silne kostki' : 'strong dice') : r.dieKind === 'weak' ? (pl ? 'słabe kostki' : 'weak dice') : '';
    const extras: string[] = [`${pl ? 'Poziom' : 'Level'} ${r.level} · [${shown}]${kind ? ` · ${kind}` : ''}`];
    if (r.rerolled) extras.push(pl ? `Przerzut: ${r.rerolled.was === 10 ? 0 : r.rerolled.was} → ${r.dice[r.rerolled.index] === 10 ? 0 : r.dice[r.rerolled.index]}` : `Reroll: ${r.rerolled.was === 10 ? 0 : r.rerolled.was} → ${r.dice[r.rerolled.index] === 10 ? 0 : r.dice[r.rerolled.index]}`);
    if (r.bought > 0) extras.push(pl ? `Siła Woli: +${r.bought} (kości dały ${r.successes})` : `Willpower: +${r.bought} (the dice gave ${r.successes})`);
    return { headline: r.total === 0 ? (pl ? 'Porażka' : 'Failure') : `${r.total} ${word(r.total)}`, detail: extras.join(' · '), tone: r.total === 0 ? 'fumble' : r.total >= 4 ? 'critical' : 'good' };
  }

  if (r.kind === 'fallout') {
    const n = r.successes;
    const count = pl ? `${n} ${plForm(n, 'sukces', 'sukcesy', 'sukcesów')}` : `${n} ${n === 1 ? 'success' : 'successes'}`;
    const verdict = r.assist ? count : r.passed ? (pl ? 'Test zdany' : 'Passed') : pl ? 'Test niezdany' : 'Failed';
    const extras: string[] = [`${pl ? 'PS' : 'TN'} ${r.target}${r.focus > 1 ? (pl ? `, krytyk do ${r.focus}` : `, critical to ${r.focus}`) : ''}${r.luck ? (pl ? ', Szczęście zamiast atrybutu' : ', Luck instead of the attribute') : ''}`];
    extras.push(`[${r.dice.join(', ')}]`);
    if (r.assist) extras.push(pl ? 'Pomoc w teście' : 'Help in a test');
    else extras.push(pl ? `${count} przy trudności ${r.difficulty}` : `${count} against difficulty ${r.difficulty}`);
    if (r.ap > 0) extras.push(pl ? `Punkty Akcji: +${r.ap}` : `Action Points: +${r.ap}`);
    if (r.complications > 0) extras.push(pl ? `Komplikacje: ${r.complications}` : `Complications: ${r.complications}`);
    if (r.rerolled.length > 0) extras.push(`${pl ? 'Przerzut' : 'Reroll'}: ${r.rerolled.map((i, k) => `${r.was[k]} → ${r.dice[i]}`).join(', ')}`);
    return { headline: verdict, detail: extras.join(' · '), tone: r.complications > 0 && !r.passed ? 'fumble' : !r.passed ? 'bad' : r.ap >= 2 ? 'critical' : 'good' };
  }

  if (r.kind === 'falloutdamage') {
    const type = r.damageType ? FALLOUT_TYPES[lang][r.damageType] : '';
    const headline = pl ? `${r.damage} ${plForm(r.damage, 'obrażenie', 'obrażenia', 'obrażeń')}` : `${r.damage} damage`;
    const extras: string[] = [];
    if (type) extras.push(type);
    extras.push(`${r.dice.length} ${pl ? 'KW' : 'CD'} [${r.dice.join(', ')}]`);
    if (r.effects > 0) extras.push(`${pl ? 'Efekty' : 'Effects'}: ${r.effects}${r.effectText ? ` (${r.effectText})` : ''}`);
    if (r.location) extras.push(`${pl ? 'Trafienie' : 'Hit'} ${r.location.roll}: ${FALLOUT_PLACES[lang][r.location.table][falloutLocation(r.location.roll)]}`);
    if (r.rerolled.length > 0) extras.push(`${pl ? 'Przerzut' : 'Reroll'}: ${r.rerolled.map((i, k) => `${r.was[k]} → ${r.dice[i]}`).join(', ')}`);
    return { headline, detail: extras.join(' · '), tone: r.damage === 0 ? 'bad' : r.damage >= 5 ? 'critical' : 'good' };
  }

  if (r.kind === 'ironangels') {
    const n = r.successes;
    const few = n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14);
    const headline = n === 0 ? (pl ? 'Porażka' : 'Failure') : pl ? `${n} ${n === 1 ? 'sukces' : few ? 'sukcesy' : 'sukcesów'}` : `${n} ${n === 1 ? 'success' : 'successes'}`;
    const extras: string[] = [];
    if (r.parts) {
      const p = r.parts;
      extras.push(`${pl ? 'Cecha' : 'Attribute'} ${p.attribute} + ${pl ? 'Umiejętność' : 'Skill'} ${p.skill}${p.modifier ? ` ${p.modifier > 0 ? '+' : '−'} ${Math.abs(p.modifier)} mod.` : ''}`);
    }
    extras.push(`[${r.dice.map((d) => (d.sides === 6 ? String(d.value) : `${d.value}/${pl ? 'k' : 'd'}${d.sides}`)).join(', ')}]`);
    if (r.pushes > 0 && r.strain === 'ai') {
      // a vehicle's push costs no damage; the complication die says what its AI does (p. 56)
      const c = r.complication ?? 6;
      const what = {
        hallucination: pl ? 'Halucynacje: SI od razu robi coś groźnego' : 'Hallucinations: the AI does something dangerous at once',
        critical: pl ? 'Błąd krytyczny: SI traci poziom (−1/−1) do naprawy' : 'Critical error: the AI loses a level (−1/−1) until repaired',
        glitch: pl ? 'Glitch: SI robi coś pozornie niegroźnego' : 'Glitch: the AI does something harmless-looking',
        none: pl ? 'SI działa normalnie' : 'the AI works as it should',
      }[iaComplication(c)];
      extras.push(pl ? `Forsowany test SI · kość komplikacji ${c}: ${what}` : `Pushed AI test · complication die ${c}: ${what}`);
    } else if (r.pushes > 0) {
      // Polish: 1 obrażenie, 2-4 obrażenia, 5+ obrażeń (12-14 too)
      const k = r.pushes;
      const form = k === 1 ? 0 : k % 10 >= 2 && k % 10 <= 4 && (k % 100 < 12 || k % 100 > 14) ? 1 : 2;
      const plWhat = r.strain === 'physical' ? ['obrażenie fizyczne', 'obrażenia fizyczne', 'obrażeń fizycznych'][form] : ['obrażenie psychiczne', 'obrażenia psychiczne', 'obrażeń psychicznych'][form];
      const what = pl ? plWhat : r.strain === 'physical' ? 'physical damage' : 'mental damage';
      extras.push(pl ? `Forsowanie nr ${k}: razem +${k} ${what}` : `Push no. ${k}: +${k} ${what} in all`);
    }
    if (r.auto) extras.push(pl ? `Punkt Determinacji: +${r.auto} ${r.auto === 1 ? 'sukces' : 'sukcesy'}` : `Determination: +${r.auto} ${r.auto === 1 ? 'success' : 'successes'}`);
    if (r.damage) {
      const d = iaAttackDamage(n, r.damage);
      if (d.damage > 0) {
        const crits = pl ? `${d.hits} ${d.hits === 1 ? 'Trafienie Krytyczne' : d.hits === 0 ? 'Trafień Krytycznych' : 'Trafienia Krytyczne'}` : `${d.hits} Critical ${d.hits === 1 ? 'Hit' : 'Hits'}`;
        extras.push(pl ? `Obrażenia: ${d.damage} (Bazowe ${r.damage}, ${crits})` : `Damage: ${d.damage} (Base ${r.damage}, ${crits})`);
      } else extras.push(pl ? 'Pudło: bez obrażeń' : 'A miss: no damage');
    }
    if (n >= 2 && r.strain !== 'none') extras.push(pl ? 'Wyczyn' : 'Feat');
    return { headline, detail: extras.join(' · '), tone: n === 0 ? 'bad' : n >= 3 ? 'critical' : 'good' };
  }

  if (r.kind === 'obscure') {
    const extras: string[] = [];
    const shown = r.dice.map((d, i) => (i === r.dropped ? `(${d})` : String(d))).join(', ');
    extras.push(`Test [${shown}]${r.dropped !== undefined ? (pl ? ' – Przewaga: najniższa odrzucona' : ' – Advantage: the lowest is thrown away') : ''}`);
    if (r.energyDice.length > 0) extras.push(`${pl ? 'Energia' : 'Energy'} [${r.energyDice.join(', ')}] → +${r.energyAdded}`);
    if (r.fearDice.length > 0) extras.push(`${pl ? 'Lęk' : 'Fear'} [${r.fearDice.join(', ')}] → +${r.fearAdded}`);
    if (r.modifier !== 0) extras.push(`${pl ? 'Modyfikator' : 'Modifier'} ${r.modifier > 0 ? '+' : '−'}${Math.abs(r.modifier)}`);
    if (r.panic) extras.push(pl ? 'PANIKA: jedynka na Kości Lęku' : 'PANIC: a 1 on a Fear Die');
    let headline = String(r.total);
    let tone: Tone = r.passed === undefined || r.tie ? 'neutral' : r.passed ? 'good' : 'bad';
    if (r.difficulty !== undefined) {
      const verdict = r.passed ? (pl ? 'Sukces' : 'Success') : r.tie ? (pl ? 'Remis' : 'Tie') : pl ? 'Porażka' : 'Failure';
      headline = `${r.total}/${r.difficulty} – ${verdict}`;
      if (r.tie) tone = 'neutral';
      if (!r.passed && r.shortfall) extras.push(pl ? `Brakuje ${r.shortfall} (tyle PE traci postać w niebezpiecznej sytuacji)` : `Short by ${r.shortfall} (the Energy Points lost in a dangerous situation)`);
    }
    if (r.panic) tone = 'fumble';
    return { headline, detail: extras.join(' · '), tone };
  }

  if (r.kind === 'yearzero') {
    const n = r.successes;
    const few = n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14);
    const headline =
      n === 0
        ? pl ? 'Porażka' : 'Failure'
        : pl ? `${n} ${n === 1 ? 'sukces' : few ? 'sukcesy' : 'sukcesów'}` : `${n} ${n === 1 ? 'success' : 'successes'}`;
    const extras: string[] = [];
    if (r.parts) {
      const p = r.parts;
      extras.push(
        `${pl ? 'Cecha' : 'Attribute'} ${p.attribute} + ${pl ? 'Umiejętność' : 'Skill'} ${p.skill}` +
          (p.bonus ? ` + ${p.bonus} ${pl ? 'premii' : 'bonus'}` : '') +
          (p.penalty ? ` − ${p.penalty} ${pl ? (p.penalty === 1 ? 'Stan' : 'Stany') : p.penalty === 1 ? 'Condition' : 'Conditions'}` : ''),
      );
    }
    extras.push(`[${r.dice.map((d, i) => (r.rerolled[i] ? `↻${d}` : String(d))).join(', ')}]`);
    if (r.pushed) extras.push(pl ? 'Forsowany rzut' : 'Pushed roll');
    if (r.luck) extras.push(pl ? 'Punkt Szczęścia' : 'Luck point');
    const names: Record<string, [string, string]> = { pride: ['Duma', 'Pride'], shame: ['Wstyd', 'Shame'], scar: ['Blizna', 'Scar'] };
    for (const b of r.boosts) extras.push(pl ? `${names[b]![0]}: automatyczny sukces` : `${names[b]![1]}: an automatic success`);
    return { headline, detail: extras.join(' · '), tone: n === 0 ? 'bad' : n >= 3 ? 'critical' : 'good' };
  }

  if (r.kind === 'development' && r.rules === 'dg') {
    return { headline: pl ? `Rozwój +${r.gain} (1K4) → ${r.after}%` : `Improves +${r.gain} (1D4) → ${r.after}%`, detail: '', tone: 'good' };
  }
  if (r.kind === 'development') {
    const head = r.improved
      ? pl ? `Rozwój +${r.gain} → ${r.after}%` : `Improves +${r.gain} → ${r.after}%`
      : pl ? 'Bez rozwoju' : 'No improvement';
    return {
      headline: `${r.roll}/${r.value} – ${head}`,
      detail: r.sanity !== undefined ? (pl ? `Poczytalność +${r.sanity} (2K6): umiejętność doszła do 90%` : `Sanity +${r.sanity} (2D6): the skill reached 90%`) : '',
      tone: r.improved ? 'good' : 'neutral',
    };
  }

  const shown = r.dice.map((d) => (d.reroll ? `↻${d.value}` : String(d.value))).join(', ');
  const extras: string[] = [];
  if (r.magic) {
    const kind = r.magic.vulgar ? (pl ? 'magia wulgarna' : 'vulgar magic') : pl ? 'magia zbieżna' : 'coincidental magic';
    extras.push(`${kind}: ${r.magic.spheres.join(', ')}`);
  }
  extras.push(`${pl ? 'ST' : 'diff.'} ${r.difficulty}`);
  if (r.magic && r.magic.quintessence > 0) extras.push(`${pl ? 'Kwintesencja' : 'Quintessence'} −${r.magic.quintessence}`);
  if (r.magic?.noFocus?.length) extras.push(`${pl ? 'bez rekwizytu' : 'no focus'}: ${r.magic.noFocus.join(', ')}`);
  if (r.modifier !== 0) extras.push(`${pl ? 'kości' : 'dice'} ${r.modifier > 0 ? '+' : '−'}${Math.abs(r.modifier)}`);
  if (r.wounds) extras.push(`${pl ? 'rany' : 'wounds'} −${r.wounds}`);
  if (r.willpower) extras.push(pl ? 'Siła Woli: +1 sukces' : 'Willpower: +1 success');
  const spec = r.parts.filter((p) => p.specialty).map((p) => p.label);
  if (spec.length) extras.push(`${pl ? 'specjalizacja' : 'specialty'}: ${spec.join(', ')}`);
  if (r.exploding) extras.push(pl ? 'dziesiątki wybuchają' : 'tens explode');
  let headline: string;
  let tone: Tone;
  if (r.outcome === 'success') {
    const name = DEGREE_TEXT[lang][Math.min(r.successes, 5) - 1]!;
    const n = r.successes;
    const few = n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14);
    headline = pl
      ? `${n} ${n === 1 ? 'sukces' : few ? 'sukcesy' : 'sukcesów'} – ${name}`
      : `${n} ${n === 1 ? 'success' : 'successes'} – ${name}`;
    tone = r.successes >= 5 ? 'critical' : 'good';
  } else if (r.outcome === 'botch') {
    headline = pl ? 'Pech' : 'Botch';
    tone = 'fumble';
  } else {
    headline = pl ? 'Porażka' : 'Failure';
    tone = 'bad';
  }
  return { headline, detail: `${extras.join(' · ')} · [${shown}]`, tone };
}
