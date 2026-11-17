import { useState } from 'react';
import { api, ApiError, type SessionItem, type SessionStatus } from '../api';
import { useAuth } from '../auth';
import { today } from '../dates';
import { useI18n } from '../i18n';
import { NewsBox } from '../news';
import { Link } from '../router';
import { SessionRow, useFetch } from '../ui';

/** The start page: what is next, what has to be settled, what was played last. */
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

  const overdue = (planned.data?.sessions ?? []).filter((s) => s.mine && s.date < now);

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
  const nothingYet = !loading && upcoming.data!.sessions.length === 0 && overdue.length === 0 && recent.data!.sessions.length === 0;

  return (
    <div className="page">
      <div className="page-head">
        <h1>{t('home.welcome', { name: user?.displayName || user?.email.split('@')[0] || '' })}</h1>
        <Link to="/sessions/new?back=/" className="btn primary">
          {t('sessions.add')}
        </Link>
      </div>
      {error && <p className="msg error" role="alert">{error}</p>}

      {overdue.length > 0 && (
        <section className="panel-box attention" aria-labelledby="h-overdue">
          <h2 id="h-overdue">{t('home.overdue')}</h2>
          <p className="muted small">{t('home.overdueHint')}</p>
          <ul className="session-list">
            {overdue.map((s) => (
              <SessionRow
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
        </section>
      )}

      <section className="panel-box" aria-labelledby="h-upcoming">
        <h2 id="h-upcoming">{t('home.upcoming')}</h2>
        {upcoming.data && upcoming.data.sessions.length === 0 && <p className="muted">{t('home.upcomingEmpty')}</p>}
        <ul className="session-list">
          {(upcoming.data?.sessions ?? []).slice(0, 8).map((s) => (
            <SessionRow key={s.id} s={s} back="/" />
          ))}
        </ul>
      </section>

      <section className="panel-box" aria-labelledby="h-recent">
        <h2 id="h-recent">{t('home.recent')}</h2>
        {recent.data && recent.data.sessions.length === 0 && <p className="muted">{t('home.recentEmpty')}</p>}
        <ul className="session-list">
          {(recent.data?.sessions ?? []).slice(0, 5).map((s) => (
            <SessionRow key={s.id} s={s} back="/" />
          ))}
        </ul>
      </section>

      <NewsBox limit={3} />

      {!nothingYet && thisYear.data && (
        <p className="year-line">
          {t('home.thisYear', { n: thisYear.data.sessions.length })}{' '}
          <Link to="/stats">{t('home.allStats')}</Link>
        </p>
      )}
    </div>
  );
}
