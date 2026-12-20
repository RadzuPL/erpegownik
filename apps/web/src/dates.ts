import type { Locale } from './i18n';

/** Dates are plain `YYYY-MM-DD` strings in local time, exactly as the server stores them. */

export const pad = (n: number): string => String(n).padStart(2, '0');

export const isoDate = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const today = (): string => isoDate(new Date());

export function parseIso(s: string): Date {
  const [y, m, d] = s.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}

export function addDays(s: string, n: number): string {
  const d = parseIso(s);
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

/** `YYYY-MM` of a date. */
export const monthOf = (s: string): string => s.slice(0, 7);

export function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split('-').map(Number) as [number, number];
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

/** The 42 days (six weeks, Monday first) that a month page shows. */
export function monthGrid(key: string): string[] {
  const [y, m] = key.split('-').map(Number) as [number, number];
  const first = new Date(y, m - 1, 1);
  const offset = (first.getDay() + 6) % 7;
  const start = new Date(y, m - 1, 1 - offset);
  return Array.from({ length: 42 }, (_, i) => isoDate(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)));
}

export const locale = (lang: Locale): string => (lang === 'pl' ? 'pl-PL' : 'en-GB');

export const fmtDate = (s: string, lang: Locale): string =>
  parseIso(s).toLocaleDateString(locale(lang), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

/** The parts of a date tile: the short month and the day of the month. */
export const tileParts = (s: string, lang: Locale): { month: string; day: string; weekday: string } => {
  const d = parseIso(s);
  return {
    month: d.toLocaleDateString(locale(lang), { month: 'short' }).replace('.', ''),
    day: String(d.getDate()),
    weekday: d.toLocaleDateString(locale(lang), { weekday: 'short' }),
  };
};

export const fmtDay = (s: string, lang: Locale): string =>
  parseIso(s).toLocaleDateString(locale(lang), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export const monthTitle = (key: string, lang: Locale): string =>
  parseIso(`${key}-01`).toLocaleDateString(locale(lang), { month: 'long', year: 'numeric' });

/** Monday to Sunday. */
export const weekdayNames = (lang: Locale, style: 'short' | 'long' = 'short'): string[] =>
  Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale(lang), { weekday: style }));

/** January to December. */
export const monthNames = (lang: Locale): string[] =>
  Array.from({ length: 12 }, (_, i) => new Date(2024, i, 1).toLocaleDateString(locale(lang), { month: 'short' }));

export function fmtDuration(min: number | null): string {
  if (min === null) return '';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? (m > 0 ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
}

/** Hours typed as 4 or 3,5 or 3.5 to minutes; null when empty; NaN when it is not a number. */
export function hoursToMinutes(text: string): number | null {
  const v = text.trim().replace(',', '.');
  if (v === '') return null;
  const h = Number(v);
  return Number.isFinite(h) ? Math.round(h * 60) : Number.NaN;
}

export const minutesToHours = (min: number | null): string => (min === null ? '' : String(Math.round((min / 60) * 100) / 100));
