import { useRef, type KeyboardEvent } from 'react';

export interface PageTab<T extends string> {
  id: T;
  label: string;
  /** A small number next to the name (announcements, for example); nothing when empty or zero. */
  badge?: number;
}

/**
 * Tabs for a long page, so that it does not have to be scrolled: one section at a time, the others one click away. The look is the
 * one of the tabs inside a sheet (`.subtabs`); the arrow keys, Home and End move between them. The state lives in the page, which
 * can also open on a given tab (`?tab=` in the address, for links from the notifications).
 */
export function PageTabs<T extends string>(props: { label: string; tabs: PageTab<T>[]; active: T; onChange(id: T): void }) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  function onKey(e: KeyboardEvent) {
    const i = props.tabs.findIndex((x) => x.id === props.active);
    let to = i;
    if (e.key === 'ArrowRight') to = (i + 1) % props.tabs.length;
    else if (e.key === 'ArrowLeft') to = (i - 1 + props.tabs.length) % props.tabs.length;
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = props.tabs.length - 1;
    else return;
    e.preventDefault();
    props.onChange(props.tabs[to]!.id);
    refs.current[to]?.focus();
  }

  return (
    <div className="subtabs page-tabs" role="tablist" aria-label={props.label} onKeyDown={onKey}>
      {props.tabs.map((tab, i) => (
        <button
          key={tab.id}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="tab"
          data-tab={tab.id}
          aria-selected={tab.id === props.active}
          tabIndex={tab.id === props.active ? 0 : -1}
          onClick={() => props.onChange(tab.id)}
        >
          {tab.label}
          {tab.badge ? <span className="badge">{tab.badge}</span> : null}
        </button>
      ))}
    </div>
  );
}

/** The tab asked for in the address, when it is one of the page's own. */
export function tabFromQuery<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return allowed.find((x) => x === value) ?? fallback;
}
