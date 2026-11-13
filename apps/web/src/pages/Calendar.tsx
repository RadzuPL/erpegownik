import { useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, type BusySlot, type SessionItem } from '../api';
import { fmtDay, monthGrid, monthOf, monthTitle, shiftMonth, today, weekdayNames } from '../dates';
import { useI18n } from '../i18n';
import { Link, navigate, useQuery } from '../router';
import { SessionRow, sessionName, useFetch } from '../ui';

const MAX_IN_CELL = 2;

/** The month, Monday first. A day opens in the panel below; "+" adds a session or marks the day busy. */
export function Calendar() {
  const { t, err, lang } = useI18n();
  const q = useQuery();
  const month = /^\d{4}-\d{2}$/.test(q.get('m') ?? '') ? q.get('m')! : monthOf(today());
  const day = /^\d{4}-\d{2}-\d{2}$/.test(q.get('d') ?? '') ? q.get('d')! : monthOf(today()) === month ? today() : `${month}-01`;
  const grid = useMemo(() => monthGrid(month), [month]);
  const from = grid[0]!;
  const to = grid[grid.length - 1]!;
  const sessions = useFetch<{ sessions: SessionItem[] }>(`/api/sessions?from=${from}&to=${to}&order=asc`);
  const busy = useFetch<{ busy: BusySlot[] }>(`/api/busy?from=${from}&to=${to}`);
  const [menu, setMenu] = useState(false);
  const [busyForm, setBusyForm] = useState(false);
  const [whole, setWhole] = useState(true);
  const [bFrom, setBFrom] = useState('18:00');
  const [bTo, setBTo] = useState('22:00');
  const [error, setError] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const go = (m: string, d: string) => navigate(`/calendar?m=${m}&d=${d}`, true);
  const here = `/calendar?m=${month}&d=${day}`;

  useEffect(() => {
    setMenu(false);
    setBusyForm(false);
    setError(null);
  }, [day, month]);

  useEffect(() => {
    if (!menu) return;
    const away = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', key);
    };
  }, [menu]);

  const byDay = new Map<string, SessionItem[]>();
  for (const s of sessions.data?.sessions ?? []) byDay.set(s.date, [...(byDay.get(s.date) ?? []), s]);
  const busyByDay = new Map<string, BusySlot[]>();
  for (const b of busy.data?.busy ?? []) busyByDay.set(b.date, [...(busyByDay.get(b.date) ?? []), b]);

  async function markBusy() {
    setError(null);
    try {
      await api('POST', '/api/busy', whole ? { date: day } : { date: day, fromTime: bFrom, toTime: bTo });
      setBusyForm(false);
      busy.reload();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  async function unmark(id: string) {
    try {
      await api('DELETE', `/api/busy/${id}`);
      busy.reload();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  const names = weekdayNames(lang);
  const daySessions = byDay.get(day) ?? [];
  const dayBusy = busyByDay.get(day) ?? [];
  const nowIso = today();

  return (
    <div className="page">
      <div className="page-head">
        <h1>{t('calendar.title')}</h1>
        <div className="btn-row inline">
          <button type="button" className="btn sm" aria-label="←" onClick={() => go(shiftMonth(month, -1), `${shiftMonth(month, -1)}-01`)}>
            ←
          </button>
          <strong className="month-title" aria-live="polite">
            {monthTitle(month, lang)}
          </strong>
          <button type="button" className="btn sm" aria-label="→" onClick={() => go(shiftMonth(month, 1), `${shiftMonth(month, 1)}-01`)}>
            →
          </button>
          <button type="button" className="btn sm" onClick={() => go(monthOf(nowIso), nowIso)}>
            {t('calendar.today')}
          </button>
          <a className="btn sm ghost" href={`/api/calendar.ics?from=${nowIso}`} download title={t('calendar.exportHint')}>
            {t('calendar.export')}
          </a>
        </div>
      </div>

      <div className="cal" role="grid" aria-label={monthTitle(month, lang)}>
        {names.map((n) => (
          <div key={n} className="cal-head" role="columnheader">
            {n}
          </div>
        ))}
        {grid.map((d) => {
          const list = byDay.get(d) ?? [];
          const b = busyByDay.get(d) ?? [];
          const other = monthOf(d) !== month;
          return (
            <button
              key={d}
              type="button"
              role="gridcell"
              aria-selected={d === day}
              aria-label={fmtDay(d, lang)}
              className={`cal-day${other ? ' other' : ''}${d === day ? ' sel' : ''}${d === nowIso ? ' today' : ''}`}
              onClick={() => go(other ? monthOf(d) : month, d)}
            >
              <span className="cal-num">{Number(d.slice(8))}</span>
              {b.length > 0 && <span className="cal-busy">{t('calendar.busy')}</span>}
              {list.slice(0, MAX_IN_CELL).map((s) => (
                <span key={s.id} className={`cal-item st-${s.status}`}>
                  {s.time ? `${s.time} ` : ''}
                  {sessionName(s, t('sessions.oneShot'))}
                </span>
              ))}
              {list.length > MAX_IN_CELL && <span className="cal-more">{t('calendar.more', { n: list.length - MAX_IN_CELL })}</span>}
            </button>
          );
        })}
      </div>

      <section className="panel-box" aria-labelledby="h-day">
        <div className="page-head tight">
          <h2 id="h-day">{fmtDay(day, lang)}</h2>
          <div className="plus-wrap" ref={menuRef}>
            <button type="button" className="btn primary sm" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
              + {t('calendar.plus')}
            </button>
            {menu && (
              <div className="menu" role="menu">
                <Link to={`/sessions/new?date=${day}&back=${encodeURIComponent(here)}`} className="menu-item">
                  {t('calendar.plusSession')}
                </Link>
                <button
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  onClick={() => {
                    setMenu(false);
                    setBusyForm(true);
                  }}
                >
                  {t('calendar.plusBusy')}
                </button>
              </div>
            )}
          </div>
        </div>

        {busyForm && (
          <form
            className="busy-form"
            onSubmit={(e) => {
              e.preventDefault();
              void markBusy();
            }}
          >
            <label className="check">
              <input type="checkbox" name="whole-day" checked={whole} onChange={(e) => setWhole(e.target.checked)} />
              <span>{t('calendar.busyWholeDay')}</span>
            </label>
            {!whole && (
              <>
                <label className="form-field">
                  <span>{t('calendar.busyFrom')}</span>
                  <input type="time" name="busy-from" step={300} required value={bFrom} onChange={(e) => setBFrom(e.target.value)} />
                </label>
                <label className="form-field">
                  <span>{t('calendar.busyTo')}</span>
                  <input type="time" name="busy-to" step={300} required value={bTo} onChange={(e) => setBTo(e.target.value)} />
                </label>
              </>
            )}
            <button type="submit" className="btn primary sm">
              {t('calendar.busyMark')}
            </button>
            <button type="button" className="btn ghost sm" onClick={() => setBusyForm(false)}>
              {t('common.cancel')}
            </button>
          </form>
        )}
        {error && <p className="msg error" role="alert">{error}</p>}

        {daySessions.length === 0 && dayBusy.length === 0 && !busyForm && <p className="muted">{t('calendar.dayEmpty')}</p>}
        {dayBusy.length > 0 && (
          <ul className="busy-list">
            {dayBusy.map((b) => (
              <li key={b.id}>
                <span className="badge busy">{t('calendar.busy')}</span>
                <span>{b.fromTime && b.toTime ? `${b.fromTime}–${b.toTime}` : t('calendar.busyWholeDay')}</span>
                <button type="button" className="btn ghost sm" aria-label={t('common.remove')} onClick={() => void unmark(b.id)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <ul className="session-list">
          {daySessions.map((s) => (
            <SessionRow key={s.id} s={s} back={here} />
          ))}
        </ul>
        <p className="muted small">{t('calendar.busyNote')}</p>
      </section>
    </div>
  );
}
