/**
 * Where a person was going when they had to sign in or make an account (an invitation, a sign-up link, a poll). It lives in the tab; the
 * activation e-mail opens another one, so the address also travels in its link (`/activate?…&next=`, checked by the server and again here).
 */
const KEY = 'erpegownik.next';

const local = (v: string | null): string | null => (v && v.startsWith('/') && !v.startsWith('//') && !v.startsWith('/\\') ? v : null);

export function rememberNext(path: string | null): void {
  const to = local(path);
  if (!to) return;
  try {
    window.sessionStorage.setItem(KEY, to);
  } catch {
    /* then they land on the start page and open the link again */
  }
}

export function peekNext(): string | null {
  try {
    return local(window.sessionStorage.getItem(KEY));
  } catch {
    return null;
  }
}

/** The remembered address, once. */
export function takeNext(): string | null {
  const to = peekNext();
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    /* nothing was remembered */
  }
  return to;
}
