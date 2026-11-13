import { useState } from 'react';
import { api, ApiError, type OpenView } from '../api';
import { fmtDate, fmtDuration } from '../dates';
import { useI18n } from '../i18n';
import { Link, navigate, useLocation } from '../router';
import { AddToCalendar } from '../signups';
import { sessionName, StatusBadge, useFetch } from '../ui';

/** Remembered so that a visitor who has to sign in lands back on this page (the shell reads it after the login). */
const NEXT_KEY = 'chronomancer.next';

/**
 * The page behind a sign-up link (`/s/<token>`). Anybody with the link sees the session and how many seats are left;
 * signing up needs an account. The names of the others are not shown here: only the organiser sees them.
 */
export function OpenSession({ token }: { token: string }) {
  const { t, err, lang } = useI18n();
  const here = useLocation();
  const path = `/api/open/${encodeURIComponent(token)}`;
  const view = useFetch<OpenView>(path);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (view.error) {
    return (
      <div className="page narrow">
        <h1>{t('open.title')}</h1>
        <p className="msg error" role="alert">{t('open.invalid')}</p>
      </div>
    );
  }
  const v = view.data;
  if (!v) return <div className="center muted">{t('common.loading')}</div>;
  const s = v.session;
  const title = sessionName({ title: s.title, campaignName: s.campaignName }, t('open.untitled'));

  async function act(method: 'POST' | 'DELETE') {
    setError(null);
    setBusy(true);
    try {
      view.setData(await api<OpenView>(method, `${path}/signup`, method === 'POST' ? { name } : undefined));
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    } finally {
      setBusy(false);
    }
  }

  function signIn() {
    try {
      window.sessionStorage.setItem(NEXT_KEY, here);
    } catch {
      /* then they land on the start page and open the link again */
    }
    navigate('/login');
  }

  const seats =
    s.capacity === null
      ? t('open.seatsFree', { n: v.confirmed })
      : v.seatsLeft && v.seatsLeft > 0
        ? t('open.seatsLeft', { left: v.seatsLeft, max: s.capacity })
        : t('open.seatsFull', { max: s.capacity });

  return (
    <div className="page narrow">
      <div className="page-head">
        <h1>{title}</h1>
        <span className="session-badges">
          <StatusBadge status={s.status} />
        </span>
      </div>
      {s.organiser && <p className="muted">{t('open.organiser', { name: s.organiser })}</p>}
      <dl className="facts-list">
        <dt>{t('session.date')}</dt>
        <dd>
          {fmtDate(s.date, lang)}
          {s.time ? ` · ${s.time}` : ''}
        </dd>
        {s.durationMin !== null && (
          <>
            <dt>{t('session.duration')}</dt>
            <dd>{fmtDuration(s.durationMin)}</dd>
          </>
        )}
        {s.systemName && (
          <>
            <dt>{t('session.system')}</dt>
            <dd>{s.systemName}</dd>
          </>
        )}
        <dt>{t('open.seats')}</dt>
        <dd>
          {seats}
          {v.waiting > 0 ? ` · ${t('signup.waiting', { n: v.waiting })}` : ''}
        </dd>
      </dl>
      {s.description && <p className="pre">{s.description}</p>}

      {!v.open && <p className="msg warn">{t('open.closed')}</p>}
      {v.own && <p className="msg warn">{t('open.own')}</p>}

      {v.mine && (
        <>
          <p className={v.mine.status === 'confirmed' ? 'msg ok' : 'msg warn'}>
            {v.mine.status === 'confirmed' ? t('signup.mineConfirmed') : t('open.mineWaiting', { n: v.mine.position ?? 1 })}
          </p>
          <div className="btn-row inline">
            <button type="button" className="btn ghost" disabled={busy} onClick={() => void act('DELETE')}>
              {t('signup.cancel')}
            </button>
          </div>
          {v.mine.status === 'confirmed' && <AddToCalendar s={{ ...s, id: undefined }} icsPath={`${path}/ics`} />}
        </>
      )}

      {!v.mine && v.open && !v.own && (
        <>
          {!v.signedIn ? (
            <div className="stack">
              <p>{t('open.needAccount')}</p>
              <div className="btn-row inline">
                <button type="button" className="btn primary" onClick={signIn}>
                  {t('open.signIn')}
                </button>
              </div>
            </div>
          ) : (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                void act('POST');
              }}
            >
              {v.needsName && (
                <label className="form-field">
                  <span>{t('open.name')}</span>
                  <input type="text" name="name" maxLength={40} required value={name} onChange={(e) => setName(e.target.value)} />
                  <span className="muted small">{t('open.nameHint')}</span>
                </label>
              )}
              <div className="btn-row">
                <button type="submit" className="btn primary" disabled={busy}>
                  {v.seatsLeft === 0 ? t('open.joinWaitlist') : t('open.join')}
                </button>
              </div>
            </form>
          )}
        </>
      )}
      {error && <p className="msg error" role="alert">{error}</p>}
      {v.signedIn && (
        <p className="links">
          <Link to="/">{t('open.home')}</Link>
        </p>
      )}
    </div>
  );
}
