import { useState } from 'react';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { Link } from '../router';
import { useFetch } from '../ui';

interface Preview {
  from: { id: string; name: string };
  relation: 'self' | 'friend' | 'requested' | 'incoming' | null;
  needsName: boolean;
}

/**
 * Where a friend link leads (`/f/<token>`): who invites, and one button that makes the two of them friends. A visitor who is not
 * signed in is sent to the sign-in by the shell, which remembers the address and brings them back here.
 */
export function FriendLink({ token }: { token: string }) {
  const { t, err } = useI18n();
  const { refresh } = useAuth();
  const preview = useFetch<Preview>(`/api/friend-link/${encodeURIComponent(token)}`);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (preview.error) {
    return (
      <div className="page narrow">
        <h1>{t('friendLink.title')}</h1>
        <p className="msg error" role="alert">{t('friendLink.invalid')}</p>
      </div>
    );
  }
  const p = preview.data;
  if (!p) return <div className="center muted">{t('common.loading')}</div>;

  async function accept() {
    setError(null);
    setBusy(true);
    try {
      const r = await api<{ from: { name: string } }>('POST', `/api/friend-link/${encodeURIComponent(token)}/accept`, {});
      setDone(r.from.name);
      void refresh();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
      setBusy(false);
    }
  }

  const friends = (
    <p>
      <Link to="/friends" className="btn primary">
        {t('friendLink.open')}
      </Link>
    </p>
  );

  return (
    <div className="page narrow">
      <h1>{t('friendLink.title')}</h1>
      {done !== null ? (
        <>
          <p className="msg ok">{t('friendLink.done', { name: done })}</p>
          {friends}
        </>
      ) : p.relation === 'self' ? (
        <p className="muted">{t('friendLink.self')}</p>
      ) : p.relation === 'friend' ? (
        <>
          <p>{t('friendLink.from', { name: p.from.name })}</p>
          <p className="msg ok">{t('friendLink.already')}</p>
          {friends}
        </>
      ) : (
        <>
          <p>{t('friendLink.from', { name: p.from.name })}</p>
          {p.relation === 'requested' && <p className="muted">{t('friendLink.requested')}</p>}
          {p.needsName ? (
            <>
              <p className="msg error" role="alert">{t('friendLink.needName')}</p>
              <p>
                <Link to="/account" className="btn">
                  {t('friends.setName')}
                </Link>
              </p>
            </>
          ) : (
            <>
              {error && <p className="msg error" role="alert">{error}</p>}
              <div className="btn-row inline">
                <button type="button" className="btn primary" disabled={busy} onClick={() => void accept()}>
                  {t('friendLink.accept')}
                </button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
