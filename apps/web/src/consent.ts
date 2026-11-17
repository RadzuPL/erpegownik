import { useSyncExternalStore } from 'react';

/**
 * What the browser may keep between visits.
 *
 * Only what the service needs to do what the person asked (the sign-in cookie, the address to return to after signing in, the ticket
 * that keeps a person in a dice room, the record of this very choice) is kept without asking. Everything that merely remembers the
 * person's preferences (the language, the theme, the rooms and the character name of the team dice, the roll log of a sheet, the
 * personal key of a guest in a poll) is kept in the browser only after the person agrees (`level` = `all`). Without it these values
 * live in memory for as long as the page is open and nothing is written to `localStorage`.
 *
 * The choice is kept for a year and then asked again. Nothing is deleted before the person decides (an old roll log is hidden
 * until then, not thrown away); declining deletes what the preferences had written.
 */
export type ConsentLevel = 'necessary' | 'all';

export const CONSENT_KEY = 'erpegownik.consent';
/** How long a choice stands before the question comes back. */
export const CONSENT_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;

interface Stored {
  v: 1;
  level: ConsentLevel;
  at: string;
}

const memory = new Map<string, string>();
const listeners = new Set<() => void>();

let level: ConsentLevel | null = null;
let asked = false;
let snapshot = { level, asked };

function local(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** A key that holds a preference (and so needs the consent), as opposed to the record of the consent itself. */
export function isPreferenceKey(key: string): boolean {
  // the old names (the app was called Chronomancer) count too, so that declining also sweeps what an earlier version left
  return key !== CONSENT_KEY && /^(erpegownik|chronomancer)[.:]/.test(key);
}

function readRecord(now = Date.now()): ConsentLevel | null {
  try {
    const raw = local()?.getItem(CONSENT_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<Stored>;
    if ((v.level !== 'all' && v.level !== 'necessary') || typeof v.at !== 'string') return null;
    const at = Date.parse(v.at);
    if (!Number.isFinite(at) || now - at > CONSENT_MAX_AGE_MS || at - now > 24 * 60 * 60 * 1000) return null;
    return v.level;
  } catch {
    return null;
  }
}

function emit(): void {
  snapshot = { level, asked };
  for (const l of listeners) l();
}

function clearPreferences(): void {
  const s = local();
  if (!s) return;
  try {
    for (let i = s.length - 1; i >= 0; i--) {
      const k = s.key(i);
      if (k !== null && isPreferenceKey(k)) s.removeItem(k);
    }
  } catch {
    /* nothing more can be done */
  }
}

/** The theme is applied before the page is drawn by /theme.js, which has its own copy of the rule: tell it to write its value down. */
function syncTheme(): void {
  (window as unknown as { ErpegownikTheme?: { sync?: () => void } }).ErpegownikTheme?.sync?.();
}

level = readRecord();
snapshot = { level, asked };

/** The saved value of a preference, or null. Without consent only what this page set itself is there. */
export function getPref(key: string): string | null {
  if (level === 'all') {
    try {
      const v = local()?.getItem(key);
      if (v !== null && v !== undefined) return v;
    } catch {
      /* the memory copy below still answers */
    }
  }
  return memory.get(key) ?? null;
}

/** Keeps a preference (null forgets it): in the browser when the person agreed, in memory otherwise. */
export function setPref(key: string, value: string | null): void {
  if (value === null) memory.delete(key);
  else memory.set(key, value);
  if (level !== 'all') return;
  try {
    if (value === null) local()?.removeItem(key);
    else local()?.setItem(key, value);
  } catch {
    /* the storage is full or switched off: the value lives in memory until the page is closed */
  }
}

function decide(next: ConsentLevel): void {
  level = next;
  asked = false;
  const record: Stored = { v: 1, level: next, at: new Date().toISOString() };
  try {
    local()?.setItem(CONSENT_KEY, JSON.stringify(record));
  } catch {
    /* without storage the choice holds until the page is closed */
  }
  if (next === 'all') {
    for (const [k, v] of memory) {
      try {
        local()?.setItem(k, v);
      } catch {
        break;
      }
    }
    syncTheme();
  } else {
    clearPreferences();
  }
  emit();
}

export const acceptPreferences = (): void => decide('all');
export const declinePreferences = (): void => decide('necessary');
/** The panel can be opened again from the footer, to change the choice. */
export const reopenConsent = (): void => {
  asked = true;
  emit();
};
export const closeConsent = (): void => {
  asked = false;
  emit();
};

/** What the choice is now, for tests and for the theme script. */
export const currentConsent = (): ConsentLevel | null => level;

if (typeof window !== 'undefined') {
  // another tab decided: follow it
  window.addEventListener('storage', (e) => {
    if (e.key !== CONSENT_KEY) return;
    level = readRecord();
    emit();
  });
}

const subscribe = (l: () => void): (() => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useConsent(): { level: ConsentLevel | null; reopened: boolean } {
  const s = useSyncExternalStore(subscribe, () => snapshot);
  return { level: s.level, reopened: s.asked };
}
