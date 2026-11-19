import { useState } from 'react';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { Avatar, accountAvatarUrl } from '../people';
import { Link } from '../router';
import { CopyField } from '../social';
import { AccountTabs } from '../subnav';
import { DangerButton, Hint, useFetch } from '../ui';

interface Person {
  id: string;
  name: string;
}
interface Mine extends Person {
  friendshipId: number;
  avatarVersion: string | null;
}
interface Found extends Person {
  relation: 'friend' | 'requested' | 'incoming' | null;
}

/** Friends: the people who agreed, the requests in both directions, a search among profiles that can be found, and the switch for one's own. */
export function Friends() {
  const { t, err } = useI18n();
  const { user, refresh } = useAuth();
  const list = useFetch<{ friends: Mine[]; incoming: Mine[]; outgoing: Mine[] }>('/api/friends');
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Found[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // the switch answers at once; it goes back if the server refuses
  const [on, setOn] = useState(user?.searchable ?? false);

  async function act(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      list.reload();
      return true;
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
      return false;
    }
  }

  async function search() {
    setError(null);
    try {
      const r = await api<{ people: Found[] }>('GET', `/api/friends/search?q=${encodeURIComponent(q.trim())}`);
      setFound(r.people);
    } catch (e) {
      setFound(null);
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  async function ask(p: Found) {
    if (await act(() => api('POST', '/api/friends/requests', { userId: p.id }))) await search();
  }

  async function setSearchable(want: boolean) {
    setError(null);
    setOn(want);
    try {
      await api('PATCH', '/api/auth/me', { searchable: want });
      await refresh();
    } catch (e) {
      setOn(!want);
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  // the link that makes a friend of whoever opens it
  const mine = useFetch<{ link: { token: string } | null }>('/api/friend-link');

  async function makeLink() {
    setError(null);
    try {
      await api('POST', '/api/friend-link', {});
      mine.reload();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }
  async function dropLink() {
    setError(null);
    try {
      await api('DELETE', '/api/friend-link');
      mine.reload();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  const d = list.data;
  const noName = !user?.displayName;
  const link = mine.data?.link ?? null;

  return (
    <div className="page narrow">
      <AccountTabs />
      <div className="page-head">
        <h1>{t('friends.title')}</h1>
      </div>
      <p className="muted">{t('friends.hint')}</p>
      {error && <p className="msg error" role="alert">{error}</p>}
      {list.error && <p className="msg error" role="alert">{list.error}</p>}

      <section className="panel-box" aria-labelledby="h-visible">
        <h2 id="h-visible">{t('friends.profile')}</h2>
        <label className="choice-row">
          <input type="checkbox" name="searchable" checked={on} disabled={noName} onChange={(e) => void setSearchable(e.target.checked)} />
          <span>
            {t('friends.searchable')}
            <br />
            <span className="muted small">{noName ? t('friends.needName') : t('friends.searchableHint')}</span>
          </span>
        </label>
        {noName && (
          <p>
            <Link to="/account" className="btn sm">
              {t('friends.setName')}
            </Link>
          </p>
        )}
      </section>

      <section className="panel-box" aria-labelledby="h-link">
        <h2 id="h-link">{t('friends.link.title')}<Hint text={t('friends.link.hint')} /></h2>
        {noName ? (
          <p className="muted small">{t('friends.link.needName')}</p>
        ) : link ? (
          <>
            <CopyField label={t('friends.link.label')} value={`${window.location.origin}/f/${link.token}`} />
            <div className="btn-row inline">
              <button type="button" className="btn sm" onClick={() => void makeLink()}>
                {t('friends.link.renew')}
              </button>
              <button type="button" className="btn sm" onClick={() => void dropLink()}>
                {t('friends.link.disable')}
              </button>
            </div>
          </>
        ) : (
          <div className="btn-row inline">
            <button type="button" className="btn primary sm" onClick={() => void makeLink()}>
              {t('friends.link.create')}
            </button>
          </div>
        )}
      </section>

      {d && d.incoming.length > 0 && (
        <section className="panel-box" aria-labelledby="h-incoming">
          <h2 id="h-incoming">{t('friends.incoming')}</h2>
          <ul className="session-list">
            {d.incoming.map((p) => (
              <li key={p.friendshipId} className="session-row">
                <span className="session-main person-inline">
                  <Avatar name={p.name} src={accountAvatarUrl(p.id, p.avatarVersion)} />
                  <strong>{p.name || t('people.unnamed')}</strong>
                </span>
                <span className="btn-row inline">
                  <button type="button" className="btn primary sm" onClick={() => void act(() => api('POST', `/api/friends/${p.friendshipId}/accept`, {}))}>
                    {t('friends.accept')}
                  </button>
                  <button type="button" className="btn sm" onClick={() => void act(() => api('DELETE', `/api/friends/${p.friendshipId}`))}>
                    {t('friends.decline')}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel-box" aria-labelledby="h-friends">
        <h2 id="h-friends">{t('friends.mine')}</h2>
        {d && d.friends.length === 0 && <p className="muted">{t('friends.empty')}</p>}
        <ul className="session-list">
          {(d?.friends ?? []).map((p) => (
            <li key={p.friendshipId} className="session-row">
              <span className="session-main person-inline">
                  <Avatar name={p.name} src={accountAvatarUrl(p.id, p.avatarVersion)} />
                  <strong>{p.name || t('people.unnamed')}</strong>
                </span>
              <DangerButton label={t('friends.remove')} onConfirm={() => act(() => api('DELETE', `/api/friends/${p.friendshipId}`))} />
            </li>
          ))}
        </ul>
      </section>

      <section className="panel-box" aria-labelledby="h-find">
        <h2 id="h-find">{t('friends.find')}<Hint text={t('friends.findHint')} /></h2>
        <form
          className="add-row"
          onSubmit={(e) => {
            e.preventDefault();
            void search();
          }}
        >
          <input type="search" name="search" maxLength={40} placeholder={t('friends.searchPlaceholder')} aria-label={t('friends.searchPlaceholder')} value={q} onChange={(e) => setQ(e.target.value)} />
          <button type="submit" className="btn primary sm" disabled={q.trim().length < 3}>
            {t('friends.search')}
          </button>
        </form>
        {found && found.length === 0 && <p className="muted">{t('friends.noResults')}</p>}
        <ul className="session-list">
          {(found ?? []).map((p) => (
            <li key={p.id} className="session-row">
              <strong className="session-main">{p.name}</strong>
              {p.relation === null && (
                <button type="button" className="btn sm" onClick={() => void ask(p)}>
                  {t('friends.ask')}
                </button>
              )}
              {p.relation === 'friend' && <span className="badge active">{t('friends.isFriend')}</span>}
              {p.relation === 'requested' && <span className="badge pending">{t('friends.requested')}</span>}
              {p.relation === 'incoming' && <span className="badge pending">{t('friends.asksYou')}</span>}
            </li>
          ))}
        </ul>
      </section>

      {d && d.outgoing.length > 0 && (
        <section className="panel-box" aria-labelledby="h-outgoing">
          <h2 id="h-outgoing">{t('friends.outgoing')}</h2>
          <ul className="session-list">
            {d.outgoing.map((p) => (
              <li key={p.friendshipId} className="session-row">
                <span className="session-main person-inline">
                  <Avatar name={p.name} src={accountAvatarUrl(p.id, p.avatarVersion)} />
                  <strong>{p.name || t('people.unnamed')}</strong>
                </span>
                <button type="button" className="btn sm" onClick={() => void act(() => api('DELETE', `/api/friends/${p.friendshipId}`))}>
                  {t('friends.cancel')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
