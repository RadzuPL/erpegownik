import { useState } from 'react';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { AccountTabs } from '../subnav';
import { DangerButton } from '../ui';

/** The user's own systems: rename or delete. There is no shared list. */
export function Systems() {
  const { t, err } = useI18n();
  const { systems, reloadSystems } = useAuth();
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fresh, setFresh] = useState('');

  async function save(id: string) {
    setError(null);
    try {
      await api('PUT', `/api/systems/${id}`, { name });
      await reloadSystems();
      setEditing(null);
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  async function add() {
    setError(null);
    try {
      await api('POST', '/api/systems', { name: fresh });
      await reloadSystems();
      setFresh('');
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  async function remove(id: string) {
    setError(null);
    try {
      await api('DELETE', `/api/systems/${id}`);
      await reloadSystems();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  return (
    <div className="page narrow">
      <AccountTabs />
      <div className="page-head">
        <h1>{t('systems.title')}</h1>
      </div>
      <p className="muted">{t('systems.hint')}</p>
      <form
        className="btn-row inline"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <input type="text" name="new-system" maxLength={60} placeholder={t('session.systemPlaceholder')} aria-label={t('session.systemPlaceholder')} value={fresh} onChange={(e) => setFresh(e.target.value)} />
        <button type="submit" className="btn primary sm" disabled={fresh.trim() === ''}>
          {t('session.addSystem')}
        </button>
      </form>
      {error && <p className="msg error" role="alert">{error}</p>}
      {systems.length === 0 && <p className="muted">{t('systems.empty')}</p>}
      <ul className="session-list">
        {systems.map((s) => (
          <li key={s.id} className="session-row">
            {editing === s.id ? (
              <form
                className="btn-row inline grow"
                onSubmit={(e) => {
                  e.preventDefault();
                  void save(s.id);
                }}
              >
                <input type="text" name="system-name" maxLength={60} autoFocus aria-label={t('session.systemPlaceholder')} value={name} onChange={(e) => setName(e.target.value)} />
                <button type="submit" className="btn primary sm" disabled={name.trim() === ''}>
                  {t('common.save')}
                </button>
                <button type="button" className="btn ghost sm" onClick={() => setEditing(null)}>
                  {t('common.cancel')}
                </button>
              </form>
            ) : (
              <>
                <strong className="session-main">{s.name}</strong>
                <span className="btn-row inline">
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => {
                      setEditing(s.id);
                      setName(s.name);
                      setError(null);
                    }}
                  >
                    {t('systems.edit')}
                  </button>
                  <DangerButton label={t('common.delete')} onConfirm={() => remove(s.id)} />
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
