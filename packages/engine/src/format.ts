import type { Val } from './expr';
import type { Locale } from './schema';

/** Dice are written "D" in English and "K" in Polish (1K3, +1K4). */
export function localizeDice(s: string, locale: Locale): string {
  return locale === 'pl' ? s.replace(/D/g, 'K') : s;
}

export function formatValue(v: Val, locale: Locale, format?: 'number' | 'dice' | 'name'): string {
  if (v === null) return '—';
  if (typeof v === 'boolean') return v ? '✓' : '';
  if (typeof v === 'string') return format === 'dice' ? localizeDice(v, locale) : v;
  return String(v);
}
