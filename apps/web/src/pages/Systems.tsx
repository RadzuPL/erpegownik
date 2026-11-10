import { useState } from 'react';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { DangerButton } from '../ui';

/** The systems the user added: rename or delete. The shared list is not theirs and does not show here. */
export function Systems() {
  const { t, err } = useI18n();
  const { systems, reloadSystems } = useAuth();
  const mine = systems.filter((s) => s.mine);
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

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
      <div className="page-head">
        <h1>{t('systems.title')}</h1>
      </div>
      <p className="muted">{t('systems.hint')}</p>
      {error && <p className="msg error" role="alert">{error}</p>}
      {mine.length === 0 && <p className="muted">{t('systems.empty')}</p>}
      <ul className="session-list">
        {mine.map((s) => (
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
