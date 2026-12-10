import { useEffect, useRef, type TextareaHTMLAttributes } from 'react';
import { useAuth } from './auth';

const MIN_ROWS = 2;
const MAX_ROWS = 60;

/** How many lines a text area of this height holds, as the browser draws it. */
function linesOf(el: HTMLTextAreaElement): number {
  const cs = getComputedStyle(el);
  const size = parseFloat(cs.fontSize) || 16;
  const line = parseFloat(cs.lineHeight) || size * 1.4;
  const frame = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0) + (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
  const inner = cs.boxSizing === 'border-box' ? el.offsetHeight - frame : el.offsetHeight;
  return Math.min(MAX_ROWS, Math.max(MIN_ROWS, Math.round(inner / line)));
}

/**
 * A text area whose height the person chose stays that high: on the next tab, after a reload, and on another computer or the
 * phone, because the height is kept with the account (`users.ui`, in lines). `where` says which area it is (the same for all
 * the notes, the same for a field of a sheet of one system); `rows` is the height until the person changes it.
 */
export function Area({ where, rows, ...rest }: { where: string; rows: number } & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'rows'>) {
  const { user, setAreaRows } = useAuth();
  const stored = user?.ui.areas[where];
  const current = stored ?? rows;
  const ref = useRef<HTMLTextAreaElement>(null);
  const currentRef = useRef(current);
  currentRef.current = current;

  // the person drags the corner: the browser writes a height of its own, which is read once it has stopped changing
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined' || !user) return;
    let last = el.offsetHeight;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const watch = new ResizeObserver(() => {
      const h = el.offsetHeight;
      if (h === 0 || Math.abs(h - last) < 4) return; // hidden, or not a real change (the first report is the start)
      // only a height the person dragged is kept (the browser writes it on the element); a box stretched to the tallest one of its row is not
      if (!el.style.height) {
        last = h;
        return;
      }
      last = h;
      clearTimeout(timer);
      timer = setTimeout(() => {
        const lines = linesOf(el);
        if (lines !== currentRef.current) setAreaRows(where, lines);
      }, 600);
    });
    watch.observe(el);
    return () => {
      watch.disconnect();
      clearTimeout(timer);
    };
  }, [where, user !== null, setAreaRows]);

  return <textarea ref={ref} rows={current} {...rest} />;
}
