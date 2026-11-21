import type { Rng } from './dice';

/**
 * Mroczny Graal (Dark Graal): the test of the Polish extended edition, pp. 6-8.
 *
 * Roll one d6 of the Test, a d6 for every die of the Archetype the character has, and as many Graal dice as wanted.
 * The highest die decides. Every 1 (a Doom) cancels the highest die, so a 1 takes away a 6 first, then a 5, and so on.
 * The result is the highest die that is left: 1 Doom, 2-4 Complication, 5 Minor success, 6 Major success.
 * When the ones eat every other die, what is left is a 1: a Doom.
 *
 * Two readings that the book does not spell out (marked in docs/en/roadmap.md):
 * - the Graal dice are counted in the pool like any other, only their ones matter for the Wind of Corruption;
 * - the Wind of Corruption rises when a Graal die shows a Doom and there is no 6 in the whole test (p. 7).
 */

export const GRAAL_MAX_DICE = 30;
export const GRAAL_MAX_PART = 10;

export type GraalOutcome = 'doom' | 'complication' | 'minor' | 'major';

export interface GraalDie {
  value: number;
  /** A Graal die (rolled in another colour). */
  graal: boolean;
  /** A Doom: a 1, or a 2 too when the Wind of Corruption is at 6 (p. 8). */
  doom: boolean;
  /** Thrown out by a Doom. */
  cancelled: boolean;
}

export interface GraalResult {
  kind: 'graal';
  /** Dice of the Archetype in this test (not counting the Test die). */
  archetype: number;
  graalDice: number;
  /** The Wind of Corruption is at 6: a 1 or a 2 is a Doom (p. 8). */
  windSix: boolean;
  dice: GraalDie[];
  dooms: number;
  /** The die that decides: 1..6. */
  value: number;
  outcome: GraalOutcome;
  /** A Graal die came up a Doom and no 6 is there to take it (p. 7): the Wind of Corruption goes up by 1. */
  windRises: boolean;
}

export interface GraalRequest {
  archetype: number;
  graal?: number;
  windSix?: boolean;
  /** The sheet has no Wind of Corruption (some fan sheets leave it out): a roll then never says that the Wind rises. */
  noWind?: boolean;
}

export class GraalError extends Error {
  constructor(readonly code: 'bad_pool') {
    super(code);
  }
}

export function graalOutcome(value: number): GraalOutcome {
  return value >= 6 ? 'major' : value === 5 ? 'minor' : value >= 2 ? 'complication' : 'doom';
}

/** The result of dice that have been rolled already (the rolling and the reading are apart so that the reading can be tested). */
export function readGraal(dice: Array<{ value: number; graal: boolean }>, windSix: boolean): Pick<GraalResult, 'dice' | 'dooms' | 'value' | 'outcome' | 'windRises'> {
  const marked: GraalDie[] = dice.map((d) => ({ value: d.value, graal: d.graal, doom: d.value === 1 || (windSix && d.value === 2), cancelled: false }));
  const dooms = marked.filter((d) => d.doom).length;
  // the highest dice that are not Dooms go first; a Doom cancels one of them
  const live = marked.filter((d) => !d.doom).sort((a, b) => b.value - a.value);
  const cut = Math.min(dooms, live.length);
  for (let i = 0; i < cut; i++) live[i]!.cancelled = true;
  const value = dooms >= live.length ? 1 : live[dooms]!.value;
  const windRises = marked.some((d) => d.graal && d.doom) && !marked.some((d) => d.value === 6);
  return { dice: marked, dooms, value, outcome: graalOutcome(value), windRises };
}

export function rollGraal(req: GraalRequest, rng: Rng): GraalResult {
  const archetype = req.archetype;
  const graal = req.graal ?? 0;
  const part = (n: number): boolean => Number.isInteger(n) && n >= 0 && n <= GRAAL_MAX_PART;
  if (!part(archetype) || !part(graal) || 1 + archetype + graal > GRAAL_MAX_DICE) throw new GraalError('bad_pool');
  const windSix = req.windSix === true;
  const rolled: Array<{ value: number; graal: boolean }> = [];
  for (let i = 0; i < 1 + archetype; i++) rolled.push({ value: rng.int(1, 6), graal: false });
  for (let i = 0; i < graal; i++) rolled.push({ value: rng.int(1, 6), graal: true });
  const read = readGraal(rolled, windSix);
  return { kind: 'graal', archetype, graalDice: graal, windSix, ...read, windRises: read.windRises && req.noWind !== true };
}
