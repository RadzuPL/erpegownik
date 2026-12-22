import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { TOUR_PARTS, type TourPart } from './api';
import { useAuth } from './auth';
import { useI18n, type TKey } from './i18n';
import { match, navigate, pathOf, useLocation } from './router';

/**
 * The tutorial of a new account: three short parts, each on the page it is about (the start page, a campaign, one's own sheet), shown
 * the first time the person gets there. A step is a bubble with one or two sentences and a frame around the thing it speaks of. The page
 * under it stays usable, so "click here" can really be clicked. What is still to be shown is kept with the account (`users.ui.tour`).
 */
interface Step {
  text: TKey;
  /** What the step points at. A step whose target is not on this page (a sheet without dice buttons) is left out. */
  target?: string;
}

const PARTS: Record<TourPart, { on: (path: string) => boolean; ready: string; steps: Step[] }> = {
  start: {
    on: (path) => path === '/',
    ready: '.home-grid',
    steps: [
      { text: 'tour.start.hello' },
      { text: 'tour.start.sessions', target: '[data-tour=sessions]' },
      { text: 'tour.start.planner', target: '[data-tour=planner]' },
      { text: 'tour.start.dice', target: '[data-tour=teamdice]' },
      { text: 'tour.start.add', target: '.home-add' },
      { text: 'tour.start.account', target: '[data-tour=account]' },
    ],
  },
  campaign: {
    on: (path) => match('/campaigns/:id', path) !== null && path !== '/campaigns/new',
    ready: '.page-tabs',
    steps: [
      { text: 'tour.campaign.tabs', target: '.page-tabs' },
      { text: 'tour.campaign.invite', target: '[data-tour=own-campaign] [data-tab=people]' },
      { text: 'tour.campaign.mine', target: '[data-tour=my-character]' },
    ],
  },
  sheet: {
    on: (path) => match('/c/:id', path) !== null,
    // a sheet one may only read is not the place to learn how to fill one in
    ready: '#sheet-panel:not([disabled])',
    steps: [
      { text: 'tour.sheet.tabs', target: '.sec-nav' },
      { text: 'tour.sheet.roll', target: '.sheet-centre .rollbtn' },
      { text: 'tour.sheet.rolls', target: '.sheet-rolls .rollbar-head' },
      { text: 'tour.sheet.settings', target: '#tab-settings' },
    ],
  },
};

/** While one of these is on the screen the tutorial waits: the cookie question and the windows over the page come first. */
const BUSY = '.cookie, [aria-modal=true]';
const GAP = 10;
const EDGE = 12;

const find = (selector: string | undefined) => (selector ? ([...document.querySelectorAll<HTMLElement>(selector)].find((el) => el.getClientRects().length > 0) ?? null) : null);

/** Where the person stopped in each part, so that a look at another page does not start it over (until a reload). */
const reached: Partial<Record<TourPart, number>> = {};

/** The tutorial from the start, from the account page. */
export function restartTour(setTour: (parts: TourPart[]) => void) {
  for (const p of TOUR_PARTS) delete reached[p];
  setTour([...TOUR_PARTS]);
  navigate('/');
}

export function Tour() {
  const { user, setTour } = useAuth();
  const path = pathOf(useLocation()).replace(/(.)\/+$/, '$1');
  const waiting = user?.ui.tour ?? [];
  const part = waiting.find((p) => PARTS[p].on(path));
  if (!part) return null;
  return <Part key={`${part}:${path}`} part={part} onDone={() => setTour(waiting.filter((p) => p !== part))} onSkip={() => setTour([])} />;
}

function Part({ part, onDone, onSkip }: { part: TourPart; onDone: () => void; onSkip: () => void }) {
  const { t } = useI18n();
  const all = PARTS[part].steps;
  // positions in `all`: where the person is, and the steps whose target is on the page now (null: the page is still loading)
  const [at, setAt] = useState(reached[part] ?? 0);
  const [here, setHere] = useState<number[] | null>(null);
  const [busy, setBusy] = useState(false);
  const bubble = useRef<HTMLDivElement | null>(null);
  const ring = useRef<HTMLDivElement | null>(null);

  // the page loads its data piece by piece, so what can be shown is looked up again and again
  useEffect(() => {
    const look = () => {
      setBusy(document.querySelector(BUSY) !== null);
      if (!find(PARTS[part].ready)) return;
      const now = all.flatMap((x, n) => (!x.target || find(x.target) ? [n] : []));
      setHere((was) => (was && was.join() === now.join() ? was : now));
    };
    const timer = window.setInterval(look, 300);
    return () => window.clearInterval(timer);
  }, [part, all]);

  // the target of the current step can go away (another tab of the page): the step stays, without its frame
  const list = here && (here.includes(at) || !reached[part] ? here : [...here, at].sort((a, b) => a - b));
  const cur = list ? (list.includes(at) ? at : list[0]) : undefined;
  const step = cur === undefined ? undefined : all[cur];
  const shown = step !== undefined && !busy;

  // brings the target into view once, then keeps the frame and the bubble on it while the page moves
  useLayoutEffect(() => {
    if (!shown) return;
    find(step.target)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const target = find(step.target);
    if (target) {
      const r = target.getBoundingClientRect();
      // the top bar stays on the screen on a computer and would cover what is under it
      const bar = document.querySelector('.top');
      const free = bar && !bar.contains(target) ? Math.max(0, bar.getBoundingClientRect().bottom) : 0;
      if (r.bottom > window.innerHeight * 0.6 || r.top < free) target.scrollIntoView({ block: 'center', inline: 'nearest' });
    }
    const place = () => {
      const b = bubble.current;
      const f = ring.current;
      if (!b || !f) return;
      const el = find(step.target);
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      f.hidden = !el;
      if (!el) {
        b.style.left = `${Math.max(EDGE, (vw - b.offsetWidth) / 2)}px`;
        b.style.top = `${Math.max(EDGE, vh - b.offsetHeight - 2 * EDGE)}px`;
        return;
      }
      const r = el.getBoundingClientRect();
      const left = Math.max(2, r.left - 4);
      f.style.left = `${left}px`;
      f.style.top = `${r.top - 4}px`;
      f.style.width = `${Math.min(vw - 2, r.right + 4) - left}px`;
      f.style.height = `${r.height + 8}px`;
      // a menu the person opened, as the step says, stays free to click
      const menu = el.querySelector('[role=menu]')?.getBoundingClientRect();
      const below = Math.max(r.bottom, menu?.bottom ?? 0) + GAP;
      const above = r.top - GAP - b.offsetHeight;
      const top = below + b.offsetHeight <= vh - EDGE || above < EDGE ? below : above;
      b.style.left = `${Math.min(Math.max(EDGE, r.left), vw - b.offsetWidth - EDGE)}px`;
      b.style.top = `${Math.min(Math.max(EDGE, top), vh - b.offsetHeight - EDGE)}px`;
    };
    place();
    // the page can move for many reasons (a list that loads, a menu that opens), so the place is also checked on a timer
    const timer = window.setInterval(place, 250);
    // at once after a click: a menu it opened must not flash under the bubble
    const clicked = () => window.requestAnimationFrame(place);
    document.addEventListener('click', clicked);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('click', clicked);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [shown, step]);

  if (!shown || !list || cur === undefined) return null;
  const i = list.indexOf(cur);
  const go = (n: number) => {
    reached[part] = n;
    setAt(n);
  };
  const last = i === list.length - 1;
  return createPortal(
    <>
      <div className="tour-ring" ref={ring} aria-hidden="true" />
      <div className="tour" ref={bubble} role="dialog" aria-modal="false" aria-labelledby="tour-title" data-tour-part={part}>
        <p className="tour-head">
          <strong id="tour-title">{t('tour.title')}</strong>
          <span className="muted">{t('tour.count', { n: i + 1, all: list.length })}</span>
        </p>
        <p className="tour-text" aria-live="polite">
          {t(step.text)}
        </p>
        <div className="tour-actions">
          <button type="button" className="linklike" onClick={onSkip}>
            {t('tour.skip')}
          </button>
          <span className="tour-steps">
            {i > 0 && (
              <button type="button" className="btn sm" onClick={() => go(list[i - 1]!)}>
                {t('tour.back')}
              </button>
            )}
            <button type="button" className="btn sm primary" onClick={() => (last ? onDone() : go(list[i + 1]!))}>
              {last ? t('tour.done') : t('tour.next')}
            </button>
          </span>
        </div>
      </div>
    </>,
    document.body,
  );
}
