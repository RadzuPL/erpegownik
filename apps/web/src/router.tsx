import { useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { confirmLeave } from './guard';

/** A very small History API router: enough for a handful of pages, no extra dependency. */

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

// where the page stands now, so that a Back the person did not mean (a form with unsaved changes) can be undone
let settled = typeof window !== 'undefined' ? window.location.pathname + window.location.search : '';

// how many pages of this app the person has gone through to get here (kept in the history entry, so a Back and a Forward keep it right):
// 0 means the page was opened directly, and there is nothing of ours to go back to
const stateIndex = (): number => {
  const i = (window.history.state as { idx?: number } | null)?.idx;
  return typeof i === 'number' ? i : 0;
};

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (!confirmLeave()) {
      window.history.pushState(null, '', settled);
      return;
    }
    settled = window.location.pathname + window.location.search;
    notify();
  });
}

export function navigate(to: string, replace = false): void {
  if (to === window.location.pathname + window.location.search) return;
  if (!confirmLeave()) return;
  settled = to;
  if (replace) window.history.replaceState({ idx: stateIndex() }, '', to);
  else window.history.pushState({ idx: stateIndex() + 1 }, '', to);
  notify();
  window.scrollTo(0, 0);
}

/** Back to the page the person came from inside the app; when the page was opened directly, to `fallback`. */
export function goBack(fallback: string): void {
  if (stateIndex() > 0) window.history.back();
  else navigate(fallback);
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

const snapshot = () => window.location.pathname + window.location.search;

/** Current "path?query". */
export function useLocation(): string {
  return useSyncExternalStore(subscribe, snapshot);
}

export function useQuery(): URLSearchParams {
  const loc = useLocation();
  return new URLSearchParams(loc.includes('?') ? loc.slice(loc.indexOf('?')) : '');
}

export function pathOf(loc: string): string {
  return loc.includes('?') ? loc.slice(0, loc.indexOf('?')) : loc;
}

/** Matches "/c/:id" against a path; returns params or null. */
export function match(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split('/').filter(Boolean);
  const b = path.split('/').filter(Boolean);
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    const seg = a[i]!;
    const part = b[i]!;
    if (seg.startsWith(':')) params[seg.slice(1)] = decodeURIComponent(part);
    else if (seg !== part) return null;
  }
  return params;
}

export function Link(props: { to: string; className?: string; children: ReactNode; title?: string; role?: string; current?: boolean; tour?: string; onNavigate?: () => void }) {
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    props.onNavigate?.();
    navigate(props.to);
  };
  return (
    <a href={props.to} onClick={onClick} className={props.className} title={props.title} role={props.role} data-tour={props.tour} aria-current={props.current ? 'page' : undefined}>
      {props.children}
    </a>
  );
}
