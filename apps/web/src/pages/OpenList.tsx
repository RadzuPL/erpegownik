import { useState } from 'react';
import { api, ApiError, type InvitationItem, type MySignupItem, type OpenListItem } from '../api';
import { useAuth } from '../auth';
import { fmtDate, fmtDuration } from '../dates';
import { useI18n } from '../i18n';
import { Link, navigate } from '../router';
import { sessionName, useFetch } from '../ui';

/** Sessions whose organisers listed them: anybody sees them, and the sign-up page behind each needs an account. */
const NEXT_KEY = 'chronomancer.next';

export function OpenList() {
  const { t, lang, err } = useI18n();
  const { user } = useAuth();
  const invitations = useFetch<{ invitations: InvitationItem[] }>(user ? '/api/invitations' : null);
  const [invError, setInvError] = useState<string | null>(null);
  const list = useFetch<{ sessions: OpenListItem[]; mySignups: MySignupItem[] }>('/api/open');
  const items = list.data?.sessions ?? [];
  const mine = list.data?.mySignups ?? [];
  const invited = invitations.data?.invitations ?? [];

  function signIn() {
    try {
      window.sessionStorage.setItem(NEXT_KEY, '/open');
    } catch {
      /* then they land on the start page */
    }
    navigate('/login');
  }

  async function answer(i: InvitationItem, accept: boolean) {
    setInvError(null);
    try {
      if (accept) {
        const r = await api<{ campaignId: string | null; sessionId: string | null }>('POST', `/api/invitations/${i.id}/accept`, {});
        navigate(r.campaignId ? `/campaigns/${r.campaignId}` : r.sessionId ? `/sessions/${r.sessionId}` : '/open');
      } else {
        await api('DELETE', `/api/invitations/${i.id}`);
        invitations.reload();
      }
    } catch (e) {
      setInvError(err(e instanceof ApiError ? e.code : 'default'));
      invitations.reload();
    }
  }
  return (
    <div className="page">
      <div className="page-head">
        <h1>{t('open.list.title')}</h1>
      </div>
      <p className="muted">{t(user ? 'open.list.hint' : 'open.list.hintVisitor')}</p>
      {!user && (
        <p>
          <button type="button" className="btn primary sm" onClick={() => signIn()}>
            {t('open.list.signIn')}
          </button>
        </p>
      )}
      {list.error && <p className="msg error" role="alert">{list.error}</p>}
      {invError && <p className="msg error" role="alert">{invError}</p>}
      {invited.length > 0 && (
        <section className="panel-box" aria-labelledby="h-invitations">
          <h2 id="h-invitations">{t('open.invitations')}</h2>
          <ul className="session-list">
            {invited.map((i) => (
              <li key={i.id} className="session-row st-planned">
                <div className="session-main">
                  {i.date && (
                    <span className="session-date">
                      {fmtDate(i.date, lang)}
                      {i.time ? ` · ${i.time}` : ''}
                    </span>
                  )}
                  <strong>{i.name || t('open.untitled')}</strong>
                  <span className="session-sub small">{[t(i.kind === 'campaign' ? 'open.invitedCampaign' : 'open.invitedSession', { name: i.from }), i.systemName ?? ''].filter(Boolean).join(' · ')}</span>
                </div>
                <span className="btn-row inline">
                  <button type="button" className="btn primary sm" onClick={() => void answer(i, true)}>
                    {t('friends.accept')}
                  </button>
                  <button type="button" className="btn ghost sm" onClick={() => void answer(i, false)}>
                    {t('friends.decline')}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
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
      <h2 className="list-title">{t('open.list.all')}</h2>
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
