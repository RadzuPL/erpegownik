import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { collectNames, formatValue, parseExpr, type CardEvaluator, type Labels, type Locale } from '@chronomancer/engine';
import { useI18n, type TKey } from '../i18n';

/**
 * Tooltips of the sheet. An element that has something to say carries `data-tip="<field id>"`; one layer, here, listens
 * for the mouse and the keyboard focus and shows the text. The text is made from the labels of the template:
 * `<id>.desc` says what the field is, `<id>.how` says how an automatic value is worked out (and, with the numbers the
 * card has now, what came out). Nothing is HTML: it is all text.
 */

/** Attributes that make an element show the tooltip of a field. */
export const tip = (id: string) => ({ 'data-tip': id });

/** "Siła (S)": the full name of a characteristic with its abbreviation; "Ruch" when both are the same word. */
export function nameOf(labels: Labels, id: string): string {
  const abbr = labels[id] ?? id;
  const full = labels[`${id}.full`];
  if (!full) return abbr;
  return full.toLowerCase() === abbr.toLowerCase() ? full : `${full} (${abbr})`;
}

export interface TipText {
  title: string;
  desc?: string;
  how?: string;
  /** What the card has now: "KON 60 · BC 65 → 12". */
  now?: string;
}

const SHORT_FN = /^(floor|ceil|round|min|max|abs|if|coalesce)$/;

/** The formula as a person would write it: the names of the fields instead of their ids. */
function readable(formula: string, labels: Labels): string {
  return formula.replace(/[a-z][a-z0-9_]*(\s*\()?/g, (m, paren) => (paren ? m : (labels[m] ?? m)));
}

export function tipText(id: string, ev: CardEvaluator, labels: Labels, lang: Locale, t: (key: TKey, params?: Record<string, string | number>) => string): TipText {
  const f = ev.field(id);
  // "Punkty wytrzymałości · Maks.": a field in a group is named after the first field of the group as well
  const lead = f?.group ? ev.template.sections.flatMap((s) => s.fields).find((x) => x.group === f.group) : undefined;
  const mine = nameOf(labels, id);
  const named = lead && lead.id !== id && id.startsWith(`${lead.id}_`);
  const text: TipText = { title: named ? `${nameOf(labels, lead.id)} · ${mine}` : mine };
  text.desc = labels[`${id}.desc`];
  const formula = f && 'formula' in f ? f.formula : undefined;
  const base = f && 'base' in f ? f.base : undefined;
  text.how = labels[`${id}.how`];
  if (!text.how) {
    if (formula) text.how = t('tip.auto', { formula: readable(formula, labels) });
    else if (f?.type === 'skill' && base !== undefined) text.how = t('tip.base', { base: String(base).padStart(2, '0') });
  }
  if (formula) {
    try {
      // The numbers that went in (the ones that are filled in), and what came out
      const inputs = [...collectNames(parseExpr(formula)).ids]
        .map((i) => [i, ev.value(i)] as const)
        .filter(([, v]) => typeof v === 'number')
        .map(([i, v]) => `${labels[i] ?? i} ${formatValue(v, lang)}`);
      const result = formatValue(ev.value(id), lang, f && 'format' in f ? f.format : undefined);
      if (inputs.length > 0 && result !== '—') text.now = `${inputs.join(' · ')} → ${result}`;
    } catch {
      /* a formula that does not read is shown as it is, without the numbers */
    }
  }
  return text;
}

interface Shown {
  id: string;
  rect: DOMRect;
}

const SHOW_AFTER_MS = 250;

export function TipLayer({ ev, labels, lang }: { ev: CardEvaluator; labels: Labels; lang: Locale }) {
  const { t } = useI18n();
  const [shown, setShown] = useState<Shown | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer: number | undefined;
    const host = (target: EventTarget | null): HTMLElement | null => (target instanceof Element ? target.closest<HTMLElement>('[data-tip]') : null);
    const show = (el: HTMLElement, delay: number) => {
      window.clearTimeout(timer);
      const id = el.dataset['tip']!;
      // Still under the pointer, or holding the focus, when the moment comes (the page may have scrolled meanwhile)
      timer = window.setTimeout(() => {
        if (el.isConnected && (el.matches(':hover') || el.contains(document.activeElement))) setShown({ id, rect: el.getBoundingClientRect() });
      }, delay);
    };
    const hide = () => {
      window.clearTimeout(timer);
      setShown(null);
      setPos(null);
    };
    // Scrolling takes a bubble that is up away, but does not cancel one that is about to come
    const scrolled = () => {
      setShown(null);
      setPos(null);
    };
    const over = (e: MouseEvent) => {
      const el = host(e.target);
      if (el) show(el, SHOW_AFTER_MS);
      else hide();
    };
    const focus = (e: FocusEvent) => {
      const el = host(e.target);
      if (el) show(el, 0);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };
    document.addEventListener('mouseover', over);
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', hide);
    document.addEventListener('keydown', key);
    window.addEventListener('scroll', scrolled, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mouseover', over);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('keydown', key);
      window.removeEventListener('scroll', scrolled, true);
    };
  }, []);

  // Below the element, or above it when there is no room; kept inside the window
  useLayoutEffect(() => {
    if (!shown || !box.current) return;
    const w = box.current.offsetWidth;
    const h = box.current.offsetHeight;
    const left = Math.max(8, Math.min(shown.rect.left, window.innerWidth - w - 8));
    const below = shown.rect.bottom + 6;
    const top = below + h > window.innerHeight - 8 ? Math.max(8, shown.rect.top - h - 6) : below;
    setPos({ left, top });
  }, [shown]);

  if (!shown) return null;
  const x = tipText(shown.id, ev, labels, lang, t);
  if (!x.desc && !x.how) return null;
  return (
    <div ref={box} className="tip-bubble" role="tooltip" style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? 'visible' : 'hidden' }}>
      <b>{x.title}</b>
      {x.desc && <p>{x.desc}</p>}
      {x.how && <p className="tip-how">{x.how}</p>}
      {x.now && <p className="tip-now">{x.now}</p>}
    </div>
  );
}
