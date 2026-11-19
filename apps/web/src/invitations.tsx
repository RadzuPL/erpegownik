import { useState } from 'react';
import { api, ApiError } from './api';
import { useI18n } from './i18n';
import { Link } from './router';
import { Hint, useFetch } from './ui';

interface Candidate {
  id: string;
  name: string;
}
interface Pending {
  id: number;
  userId: string;
  name: string;
}
interface Data {
  invitations: Pending[];
  candidates: Candidate[];
}

/** The owner of a campaign or a planned session invites a friend by name; the friend answers on the Sign-ups page. */
export function InviteFriends(props: { kind: 'campaign' | 'session'; id: string }) {
  const { t, err } = useI18n();
  const base = `/api/${props.kind === 'campaign' ? 'campaigns' : 'sessions'}/${props.id}/invitations`;
  const list = useFetch<Data>(base);
  const [pick, setPick] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setError(null);
    try {
      const d = await api<Data>('POST', base, { userId: pick });
      list.setData(d);
      setPick('');
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  async function takeBack(id: number) {
    setError(null);
    try {
      await api('DELETE', `/api/invitations/${id}`);
      list.reload();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  const d = list.data;
  return (
    <section className="panel-box" aria-labelledby={`h-invite-friends-${props.kind}`}>
      <h2 id={`h-invite-friends-${props.kind}`}>
        {t('invFriends.title')}
        <Hint text={t(props.kind === 'campaign' ? 'invFriends.hintCampaign' : 'invFriends.hintSession')} />
      </h2>
      {list.error && <p className="msg error" role="alert">{list.error}</p>}
      {d && d.candidates.length > 0 && (
        <form
          className="add-row"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <select name="friend" aria-label={t('invFriends.pick')} value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">{t('invFriends.pick')}</option>
            {d.candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button type="submit" className="btn primary sm" disabled={pick === ''}>
            {t('invFriends.send')}
          </button>
        </form>
      )}
      {d && d.candidates.length === 0 && (
        <p className="muted">
          {t('invFriends.none')} <Link to="/friends">{t('invFriends.toFriends')}</Link>
        </p>
      )}
      {error && <p className="msg error" role="alert">{error}</p>}
      {d && d.invitations.length > 0 && (
        <>
          <h3>{t('invFriends.waiting')}</h3>
          <ul className="session-list">
            {d.invitations.map((i) => (
              <li key={i.id} className="session-row">
                <strong className="session-main">{i.name || t('people.unnamed')}</strong>
                <button type="button" className="btn ghost sm" onClick={() => void takeBack(i.id)}>
                  {t('invFriends.takeBack')}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
