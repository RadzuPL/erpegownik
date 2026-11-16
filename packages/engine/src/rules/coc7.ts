import type { Fn, Val } from '../expr';

/**
 * Call of Cthulhu 7th edition rule helpers, checked against the Polish Keeper's Book (Księga Strażnika).
 * Page numbers below are the book's printed pages; the table of what was checked is in docs/en/rules.md and docs/pl/rules.md.
 */

const num = (v: Val | undefined): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Build for STR+SIZ (Table I, p. 37; beyond the table every further 80 points adds 1). */
export function buildFor(sum: number): number {
  if (sum <= 64) return -2;
  if (sum <= 84) return -1;
  if (sum <= 124) return 0;
  if (sum <= 164) return 1;
  if (sum <= 204) return 2;
  return 3 + Math.floor((sum - 205) / 80);
}

/** Damage bonus for STR+SIZ (Table I, p. 37), as a dice string with "D" (localised to "K" in Polish by the UI). */
export function damageBonusFor(sum: number): string {
  if (sum <= 64) return '-2';
  if (sum <= 84) return '-1';
  if (sum <= 124) return '0';
  if (sum <= 164) return '+1D4';
  if (sum <= 204) return '+1D6';
  return `+${2 + Math.floor((sum - 205) / 80)}D6`;
}

/**
 * Movement rate (pp. 37-38): 7 when STR and DEX are both below SIZ, 9 when both are above, otherwise 8.
 * Age lowers it by 1 for 40-49, 2 for 50-59 ... 5 for 80-90 (the book's age range ends at 90, so the penalty stops at 5).
 */
export function moveFor(str: number, dex: number, siz: number, age: number | null): number {
  let mov = 8;
  if (str < siz && dex < siz) mov = 7;
  else if (str > siz && dex > siz) mov = 9;
  const decades = age !== null && age >= 40 ? Math.min(5, Math.floor((age - 30) / 10)) : 0;
  return Math.max(0, mov - decades);
}

export type Era = 'classic' | 'modern';

interface Wealth {
  cash: number;
  assets: number;
  spending: number;
}

/**
 * Table II: Cash and assets (p. 50), by Credit Rating. For the top band (99+) the book gives the assets as
 * "over 5 million" (1920s) / "over 100 million" (modern); the lower bound is used.
 */
export function wealthFor(creditRating: number, era: Era): Wealth {
  const cr = Math.max(0, Math.floor(creditRating));
  if (era === 'classic') {
    if (cr === 0) return { cash: 0.5, assets: 0, spending: 0.5 };
    if (cr <= 9) return { cash: cr, assets: cr * 10, spending: 2 };
    if (cr <= 49) return { cash: cr * 2, assets: cr * 50, spending: 10 };
    if (cr <= 89) return { cash: cr * 5, assets: cr * 500, spending: 50 };
    if (cr <= 98) return { cash: cr * 20, assets: cr * 2000, spending: 250 };
    return { cash: 50_000, assets: 5_000_000, spending: 5_000 };
  }
  if (cr === 0) return { cash: 10, assets: 0, spending: 10 };
  if (cr <= 9) return { cash: cr * 20, assets: cr * 200, spending: 40 };
  if (cr <= 49) return { cash: cr * 40, assets: cr * 1_000, spending: 200 };
  if (cr <= 89) return { cash: cr * 100, assets: cr * 10_000, spending: 1_000 };
  if (cr <= 98) return { cash: cr * 400, assets: cr * 40_000, spending: 5_000 };
  return { cash: 1_000_000, assets: 100_000_000, spending: 100_000 };
}

const eraOf = (v: Val | undefined): Era => (v === 'classic' ? 'classic' : 'modern');

const wealthFn =
  (pick: keyof Wealth): Fn =>
  ([cr, era]) => {
    const x = num(cr);
    return x === null ? null : wealthFor(x, eraOf(era))[pick];
  };

export const coc7Functions: Record<string, Fn> = {
  cr_cash: wealthFn('cash'),
  cr_assets: wealthFn('assets'),
  cr_spending: wealthFn('spending'),
  build: ([s]) => {
    const x = num(s);
    return x === null ? null : buildFor(x);
  },
  damage_bonus: ([s]) => {
    const x = num(s);
    return x === null ? null : damageBonusFor(x);
  },
  move: ([str, dex, siz, age]) => {
    const a = num(str);
    const b = num(dex);
    const c = num(siz);
    if (a === null || b === null || c === null) return null;
    return moveFor(a, b, c, num(age));
  },
};
