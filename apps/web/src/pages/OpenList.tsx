import { type MySignupItem, type OpenListItem } from '../api';
import { fmtDate, fmtDuration } from '../dates';
import { useI18n } from '../i18n';
import { Link } from '../router';
import { sessionName, useFetch } from '../ui';

/** Sessions whose organisers listed them: every signed-in account sees them and can open the sign-up page. */
export function OpenList() {
  const { t, lang } = useI18n();
  const list = useFetch<{ sessions: OpenListItem[]; mySignups: MySignupItem[] }>('/api/open');
  const items = list.data?.sessions ?? [];
  const mine = list.data?.mySignups ?? [];
  return (
    <div className="page">
      <div className="page-head">
        <h1>{t('open.list.title')}</h1>
      </div>
      <p className="muted">{t('open.list.hint')}</p>
      {list.error && <p className="msg error" role="alert">{list.error}</p>}
      {mine.length > 0 && (
        <section className="panel-box" aria-labelledby="h-mysignups">
          <h2 id="h-mysignups">{t('open.list.mine')}</h2>
          <ul className="session-list">
            {mine.map((s) => {
              const body = (
                <>
                  <span className="session-date">
                    {fmtDate(s.date, lang)}
                    {s.time ? ` · ${s.time}` : ''}
                  </span>
                  <strong>{sessionName(s, t('open.untitled'))}</strong>
                  <span className="session-sub small">{[s.organiser ? t('open.organiser', { name: s.organiser }) : '', s.systemName ?? '', s.status === 'waiting' ? t('open.mineWaiting', { n: s.position ?? 1 }) : ''].filter(Boolean).join(' · ')}</span>
                </>
              );
              const to = s.sessionId ? `/sessions/${s.sessionId}?back=/open` : s.token ? `/s/${s.token}` : null;
              return (
                <li key={`${s.date}-${s.title}-${s.organiser}-${s.time}`} className="session-row st-planned">
                  {to ? (
                    <Link to={to} className="session-main">
                      {body}
                    </Link>
                  ) : (
                    <div className="session-main">{body}</div>
                  )}
                  <span className="session-badges">
                    <span className={`badge ${s.status === 'confirmed' ? 'active' : 'pending'}`}>{t(s.status === 'confirmed' ? 'signup.confirmed' : 'signup.onWaitlist')}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <h2>{t('open.list.all')}</h2>
      {list.data && items.length === 0 && <p className="muted">{t('open.list.empty')}</p>}
      <ul className="session-list" aria-label={t('open.list.all')}>
        {items.map((s) => {
          const seats =
            s.capacity === null ? t('open.seatsFree', { n: s.confirmed }) : s.seatsLeft && s.seatsLeft > 0 ? t('open.seatsLeft', { left: s.seatsLeft, max: s.capacity }) : t('open.seatsFull', { max: s.capacity });
          return (
            <li key={s.token} className="session-row st-planned">
              <Link to={`/s/${s.token}`} className="session-main">
                <span className="session-date">
                  {fmtDate(s.date, lang)}
                  {s.time ? ` · ${s.time}` : ''}
                </span>
                <strong>{sessionName(s, t('open.untitled'))}</strong>
                <span className="session-sub small">
                  {[s.organiser ? t('open.organiser', { name: s.organiser }) : '', s.systemName ?? '', s.durationMin !== null ? fmtDuration(s.durationMin) : '', seats]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </Link>
              <span className="session-badges">
                {s.own && <span className="badge">{t('open.list.own')}</span>}
                {s.mine === 'confirmed' && <span className="badge active">{t('signup.confirmed')}</span>}
                {s.mine === 'waiting' && <span className="badge pending">{t('signup.onWaitlist')}</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
