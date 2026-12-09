import type { Fn } from '../expr';

/**
 * Delta Green: what a formula cannot say on its own. Source: the Polish starter *Delta Green: Dostęp ograniczony* (pages as printed).
 */

/**
 * p. 35: the Strength of the attacker changes the damage of Unarmed Combat and Melee Weapons: −2 at STR 3-4, −1 at 5-8, +1 at 13-16, +2 at
 * 17-18, nothing in between. Given like the Call of Cthulhu damage bonus (`-1`, `0`, `+2`), so that `MO` in the damage of a weapon is replaced
 * by it. The book adds that the damage can go down to zero but not below; the dice roller does not know that, so the sheet says it.
 */
export function strengthDamageFor(str: number): string {
  if (str <= 4) return '-2';
  if (str <= 8) return '-1';
  if (str >= 17) return '+2';
  if (str >= 13) return '+1';
  return '0';
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export const dgFunctions: Record<string, Fn> = {
  damage_mod: ([s]) => {
    const x = num(s);
    return x === null ? null : strengthDamageFor(x);
  },
};
