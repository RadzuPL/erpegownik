import { useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import { useI18n } from '../i18n';
import { CopyField } from '../social';
import { DangerButton, Hint } from '../ui';

interface Share {
  token: string;
  takenAt: string;
  outdated: boolean;
}

/**
 * The link to a read-only snapshot of a sheet, for its owner (a panel on *My sheets*). The snapshot is taken when the link is made
 * and again when the owner asks; the notes, the settings and the picture are never in it. Turning the link off kills it for good.
 */
export function SharePanel({ cardId, name }: { cardId: string; name: string }) {
  const { t, err, date } = useI18n();
  const [share, setShare] = useState<Share | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const base = `/api/characters/${encodeURIComponent(cardId)}/share`;

  useEffect(() => {
    let alive = true;
    api<{ share: Share | null }>('GET', base)
      .then((r) => alive && setShare(r.share))
      .catch((e) => alive && setError(err(e instanceof ApiError ? e.code : 'default')));
    return () => {
      alive = false;
    };
  }, [base]);

  async function call(method: 'POST' | 'PUT' | 'DELETE') {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ share: Share | null }>(method, base, method === 'DELETE' ? undefined : {});
      setShare(r.share);
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="send-copy share-panel">
      <strong>
        {t('share.title', { name: name || t('cards.unnamed') })} <Hint text={[t('share.hint1'), t('share.hint2'), t('share.hint3')]} />
      </strong>
      {error && <p className="msg error" role="alert">{error}</p>}
      {share === undefined && !error && <span className="muted small">{t('common.loading')}</span>}
      {share === null && (
        <div className="btn-row inline">
          <button type="button" className="btn primary sm" disabled={busy} onClick={() => void call('POST')}>
            {t('share.create')}
          </button>
        </div>
      )}
      {share && (
        <>
          <CopyField value={`${window.location.origin}/v/${share.token}`} label={t('share.link')} />
          <span className="muted small block">{t('share.taken', { date: date(share.takenAt) })}</span>
          {share.outdated && <span className="msg warn share-outdated" role="status">{t('share.outdated')}</span>}
          <div className="btn-row inline">
            <button type="button" className={`btn sm${share.outdated ? ' primary' : ''}`} disabled={busy} onClick={() => void call('PUT')}>
              {t('share.refresh')}
            </button>
            <DangerButton small label={t('share.off')} disabled={busy} onConfirm={() => call('DELETE')} />
          </div>
        </>
      )}
    </div>
  );
}
