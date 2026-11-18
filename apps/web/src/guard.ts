/**
 * The one place that knows whether the page in front of the person holds changes that were not saved. A page that has a form sets a
 * message here while its form differs from what was saved (`useUnsaved`); the router asks before it moves to another page and the
 * browser asks before the tab is closed or reloaded. No imports: the router uses it, and it must not use the router.
 */
let message: string | null = null;

export const setGuard = (m: string | null): void => {
  message = m;
};

/** True when nothing is unsaved, or the person agreed to lose it. */
export function confirmLeave(): boolean {
  if (message === null) return true;
  const ok = window.confirm(message);
  if (ok) message = null;
  return ok;
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    if (message === null) return;
    e.preventDefault();
    // some browsers still want a value to show their own question
    e.returnValue = '';
  });
}
