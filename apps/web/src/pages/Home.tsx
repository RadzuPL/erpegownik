import { useEffect, useRef, useState } from 'react';
import { api, ApiError, type SessionItem, type SessionStatus } from '../api';
import { useAuth } from '../auth';
import { fmtDate, today } from '../dates';
import { useI18n, type TKey } from '../i18n';
import { NewsBox } from '../news';
import { Link } from '../router';
import { Band, Hint, Meta, SessionLine, sessionName, useFetch } from '../ui';

/** Rows of "To settle" shown before the expand row. */
const SETTLE_SHOWN = 3;
/** Rows of "Played recently" on a narrow screen (one column, nothing to line up with), and the most it ever shows. */
const RECENT_BASE = 5;
const RECENT_MAX = 40;

/**
 * Lines the two columns of the start page up. The right column takes as many rows of "Played recently" (all of one height) as it needs
 * to reach the bottom of the left column, or just past it; then the last panel on the left grows by what is left over, so both end on
 * one line. Rows past that number are hidden. On one column (a phone) only the first rows show and nothing is stretched. Measured again
 * whenever either column changes size; the sizes are set through the DOM (no inline style attribute, CSP).
 */
function useEqualColumns(rows: number) {
  const left = useRef<HTMLDivElement | null>(null);
  const right = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const l = left.current;
    const r = right.current;
    if (!l || !r || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const last = l.lastElementChild as HTMLElement | null;
      const items = Array.from(r.querySelectorAll<HTMLElement>('.recent-row'));
      if (last) last.style.minHeight = '';
      r.style.minHeight = '';
      const stacked = r.offsetTop > l.offsetTop + 1;
      if (stacked) {
        items.forEach((li, i) => (li.hidden = i >= RECENT_BASE));
        return;
      }
      items.forEach((li) => (li.hidden = false));
      const goal = l.offsetHeight;
      const list = r.querySelector<HTMLElement>('.rlist');
      // everything in the right panel except the rows: the band, the frame
      const chrome = r.offsetHeight - (list?.offsetHeight ?? 0);
      let h = chrome;
      let n = 0;
      while (n < items.length && h < goal) {
        h += items[n].offsetHeight;
        n++;
      }
      items.forEach((li, i) => (li.hidden = i >= n));
      const got = r.offsetHeight;
      if (got > goal && last) last.style.minHeight = `${last.offsetHeight + (got - goal)}px`;
      else if (got < goal) r.style.minHeight = `${goal}px`;
    };
    const ro = new ResizeObserver(() => measure());
    ro.observe(l);
    ro.observe(r);
    measure();
    return () => ro.disconnect();
  }, [rows]);
  return [left, right] as const;
}

function RecentRow({ s }: { s: SessionItem }) {
  const { t, lang } = useI18n();
  return (
    <li className="recent-row">
      <Link to={`/sessions/${s.id}?back=/`} className="recent-main">
        <strong>{sessionName(s, t('sessions.oneShot'))}</strong>
        <Meta className="small" parts={[s.systemName, t(`role.${s.myRole}` as TKey)]} />
      </Link>
      <span className="recent-date small">{fmtDate(s.date, lang)}</span>
    </li>
  );
}

/** The start page: on the left what has to be settled, what is next and the news; on the right what was played last. */
export function Home() {
  const { t, err } = useI18n();
  const { user } = useAuth();
  const now = today();
  const year = now.slice(0, 4);
  const upcoming = useFetch<{ sessions: SessionItem[] }>(`/api/sessions?status=planned&from=${now}&order=asc`);
  const planned = useFetch<{ sessions: SessionItem[] }>('/api/sessions?status=planned&order=asc');
  const recent = useFetch<{ sessions: SessionItem[] }>('/api/sessions?status=played&order=desc');
  const thisYear = useFetch<{ sessions: SessionItem[] }>(`/api/sessions?status=played&from=${year}-01-01&to=${year}-12-31`);
  const [error, setError] = useState<string | null>(null);
  const [allSettle, setAllSettle] = useState(false);

  const overdue = (planned.data?.sessions ?? []).filter((s) => s.mine && s.date < now);
  const played = recent.data?.sessions ?? [];
  const [leftCol, rightCol] = useEqualColumns(played.length);

  async function mark(id: string, status: SessionStatus) {
    setError(null);
    try {
      await api('PATCH', `/api/sessions/${id}`, { status });
      planned.reload();
      upcoming.reload();
      recent.reload();
      thisYear.reload();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  const loading = upcoming.data === null || planned.data === null || recent.data === null;
  const nothingYet = !loading && upcoming.data!.sessions.length === 0 && overdue.length === 0 && played.length === 0;
  const settleShown = allSettle ? overdue : overdue.slice(0, SETTLE_SHOWN);

  return (
    <div className="page home">
      <div className="page-head">
        <div>
          <h1>{t('home.welcome', { name: user?.displayName || user?.email.split('@')[0] || '' })}</h1>
          {!nothingYet && thisYear.data && (
            <p className="year-line muted">
              {t('home.thisYear', { n: thisYear.data.sessions.length })} <Link to="/stats">{t('home.allStats')}</Link>
            </p>
          )}
        </div>
        <Link to="/sessions/new?back=/" className="btn primary home-add">
          {t('sessions.add')}
        </Link>
      </div>
      {error && <p className="msg error" role="alert">{error}</p>}

      <div className="home-grid">
        <div className="home-main" ref={leftCol}>
          {overdue.length > 0 && (
            <section className="bpanel attention" aria-labelledby="h-overdue">
              <Band
                id="h-overdue"
                title={
                  <>
                    {t('home.overdue')}
                    <Hint text={t('home.overdueHint')} />
                  </>
                }
                right={<span className="band-count">{overdue.length}</span>}
              />
              <ul className="slist">
                {settleShown.map((s) => (
                  <SessionLine
                    key={s.id}
                    s={s}
                    back="/"
                    actions={
                      <span className="btn-row inline">
                        <button type="button" className="btn sm primary" onClick={() => void mark(s.id, 'played')}>
                          {t('home.markPlayed')}
                        </button>
                        <button type="button" className="btn sm" onClick={() => void mark(s.id, 'cancelled')}>
                          {t('home.markCancelled')}
                        </button>
                      </span>
                    }
                  />
                ))}
              </ul>
              {!allSettle && overdue.length > SETTLE_SHOWN && (
                <button type="button" className="expand-row" aria-expanded="false" onClick={() => setAllSettle(true)}>
                  {t('home.showMore', { n: overdue.length - SETTLE_SHOWN })}
                </button>
              )}
            </section>
          )}

          <section className="bpanel" aria-labelledby="h-upcoming">
            <Band id="h-upcoming" title={t('home.upcoming')} right={<Link to="/calendar">{t('home.toCalendar')}</Link>} />
            {upcoming.data && upcoming.data.sessions.length === 0 && <p className="bpanel-empty muted">{t('home.upcomingEmpty')}</p>}
            <ul className="slist">
              {(upcoming.data?.sessions ?? []).slice(0, 5).map((s) => (
                <SessionLine key={s.id} s={s} back="/" />
              ))}
            </ul>
          </section>

          <NewsBox limit={2} />
        </div>

        <section className="bpanel home-recent" aria-labelledby="h-recent" ref={rightCol}>
          <Band id="h-recent" title={t('home.recent')} right={<Link to="/sessions">{t('home.all')}</Link>} />
          {recent.data && played.length === 0 && <p className="bpanel-empty muted">{t('home.recentEmpty')}</p>}
          <ul className="rlist">
            {played.slice(0, RECENT_MAX).map((s) => (
              <RecentRow key={s.id} s={s} />
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
