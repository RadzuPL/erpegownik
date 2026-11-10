import { useCallback, useRef } from 'react';

/**
 * Keeps the height of an element in a CSS variable of the page (`--top-h`, `--bar-h`, `--nav-h`), so that the bars that stay in
 * view while the page scrolls can sit one under another whatever their height is (a bar wraps to two lines on a narrow screen).
 * Used as a ref of the element: `<header ref={useCssHeight('--top-h')}>`.
 */
export function useCssHeight(name: string): (el: HTMLElement | null) => void {
  const observer = useRef<ResizeObserver | null>(null);
  return useCallback(
    (el: HTMLElement | null) => {
      observer.current?.disconnect();
      observer.current = null;
      if (!el) {
        document.documentElement.style.removeProperty(name);
        return;
      }
      const set = () => document.documentElement.style.setProperty(name, `${Math.ceil(el.getBoundingClientRect().height)}px`);
      set();
      if (typeof ResizeObserver !== 'undefined') {
        observer.current = new ResizeObserver(set);
        observer.current.observe(el);
      }
    },
    [name],
  );
}
