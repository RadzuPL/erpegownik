import { HttpError } from './http';

/** What comes in is checked here, in one place: the routes only call these and never trust a field. */

// eslint-disable-next-line no-control-regex
const BAD_TEXT = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
// eslint-disable-next-line no-control-regex
const BAD_NAME = /[\u0000-\u001f\u007f<>]/;

export type SessionStatus = 'planned' | 'played' | 'cancelled';
export type CampaignStatus = 'active' | 'paused' | 'finished';
export type PersonRole = 'player' | 'gm';

export const SESSION_STATUSES: readonly SessionStatus[] = ['planned', 'played', 'cancelled'];
export const CAMPAIGN_STATUSES: readonly CampaignStatus[] = ['active', 'paused', 'finished'];

export interface Person {
  name: string;
  role: PersonRole;
}

const bad = (code: string): never => {
  throw new HttpError(400, code);
};

/** A real calendar date in `YYYY-MM-DD` (the year between 1990 and 2100). */
export function readDate(v: unknown, code = 'invalid_date'): string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return bad(code);
  const [y, m, d] = v.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d));
  if (y < 1990 || y > 2100 || t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return bad(code);
  return v;
}

/** `HH:MM`, or null when empty or missing. */
export function readTime(v: unknown, code = 'invalid_time'): string | null {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) return bad(code);
  return v;
}

export function readText(v: unknown, max: number, code: string, { required = false, multiline = false } = {}): string {
  if (v === undefined || v === null) {
    if (required) return bad(code);
    return '';
  }
  if (typeof v !== 'string') return bad(code);
  const text = multiline ? v.replace(/\r\n?/g, '\n').trim() : v.trim().replace(/\s+/g, ' ');
  if (required && text === '') return bad(code);
  if (text.length > max || BAD_TEXT.test(text)) return bad(code);
  return text;
}

export function readEnum<T extends string>(v: unknown, allowed: readonly T[], code: string, fallback?: T): T {
  if ((v === undefined || v === null || v === '') && fallback !== undefined) return fallback;
  if (typeof v !== 'string' || !(allowed as readonly string[]).includes(v)) return bad(code);
  return v as T;
}

/** An integer in [min, max], or null when empty or missing. */
export function readInt(v: unknown, min: number, max: number, code: string): number | null {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) return bad(code);
  return v;
}

/** The other people of a session or a campaign, typed in by hand: a name (at most 40 characters) and a role. */
export function readPeople(v: unknown, max = 30): Person[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > max) return bad('invalid_people');
  const out: Person[] = [];
  for (const item of v) {
    if (typeof item !== 'object' || item === null) return bad('invalid_people');
    const o = item as Record<string, unknown>;
    const name = typeof o['name'] === 'string' ? o['name'].trim().replace(/\s+/g, ' ') : '';
    if (name === '' || name.length > 40 || BAD_NAME.test(name)) return bad('invalid_people');
    out.push({ name, role: readEnum(o['role'], ['player', 'gm'] as const, 'invalid_people', 'player') });
  }
  return out;
}

export function readId(v: unknown, code: string): string | null {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || v.length > 64 || !/^[\w-]+$/.test(v)) return bad(code);
  return v;
}
