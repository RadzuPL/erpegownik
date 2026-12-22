/**
 * How the person likes the screen, kept with the account so that it follows them to another computer and the phone:
 * which parts of the tutorial are still to be shown, and how tall the text areas of the sheets and the notes are, in lines (not pixels: a line is the same on every screen,
 * a pixel count would be wrong on a phone). Nothing else about the person is in here, and the server never needs it for anything.
 */
import { HttpError } from './http';

export interface UiPrefs {
  /** Height of a text area in lines, by where it is (`coc7-modern:description`, `note`, ...). */
  areas: Record<string, number>;
  /** The parts of the tutorial still to be shown. Empty: all seen, skipped, or an account from before the tutorial. */
  tour: TourPart[];
}

export const TOUR_PARTS = ['start', 'campaign', 'sheet'] as const;
export type TourPart = (typeof TOUR_PARTS)[number];
/** What `users.ui` holds in a new account: the whole tutorial waits. An account made earlier has `{}` and is left alone. */
export const NEW_ACCOUNT_UI = JSON.stringify({ areas: {}, tour: TOUR_PARTS });

export const MIN_AREA_ROWS = 2;
export const MAX_AREA_ROWS = 60;
export const MAX_AREAS = 200;
const KEY = /^[A-Za-z0-9_.:-]{1,80}$/;

const isRows = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= MIN_AREA_ROWS && v <= MAX_AREA_ROWS;

/** Reads what is stored; anything that does not fit is dropped, so a bad row can never break a page. */
export function parseUi(json: string): UiPrefs {
  const areas: Record<string, number> = {};
  let tour: TourPart[] = [];
  try {
    const raw: unknown = JSON.parse(json);
    const a = raw && typeof raw === 'object' ? (raw as { areas?: unknown }).areas : undefined;
    const t = raw && typeof raw === 'object' ? (raw as { tour?: unknown }).tour : undefined;
    if (Array.isArray(t)) tour = TOUR_PARTS.filter((x) => t.includes(x));
    if (a && typeof a === 'object' && !Array.isArray(a)) {
      for (const [k, v] of Object.entries(a as Record<string, unknown>)) if (KEY.test(k) && isRows(v) && Object.keys(areas).length < MAX_AREAS) areas[k] = v;
    }
  } catch {
    /* an empty set */
  }
  return { areas, tour };
}

/**
 * Applies a change from the browser to what is stored: `{areas: {key: lines}}` sets, a `null` forgets; `{tour: [parts]}` is the whole
 * list of parts still to be shown. Refuses anything else.
 */
export function applyUiPatch(current: UiPrefs, patch: unknown): UiPrefs {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new HttpError(400, 'invalid_body');
  const p = patch as { areas?: unknown; tour?: unknown };
  let tour = current.tour;
  if (p.tour !== undefined) {
    const list = p.tour;
    if (!Array.isArray(list) || list.some((x) => !(TOUR_PARTS as readonly unknown[]).includes(x))) throw new HttpError(400, 'invalid_body');
    tour = TOUR_PARTS.filter((x) => list.includes(x));
  }
  const areas = { ...current.areas };
  if (p.areas !== undefined) {
    if (!p.areas || typeof p.areas !== 'object' || Array.isArray(p.areas)) throw new HttpError(400, 'invalid_body');
    for (const [k, v] of Object.entries(p.areas as Record<string, unknown>)) {
      if (!KEY.test(k)) throw new HttpError(400, 'invalid_body');
      if (v === null) delete areas[k];
      else if (isRows(v)) areas[k] = v;
      else throw new HttpError(400, 'invalid_body');
    }
  }
  if (Object.keys(areas).length > MAX_AREAS) throw new HttpError(400, 'invalid_body');
  return { areas, tour };
}
