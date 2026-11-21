import { useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { Link } from '../router';
import { avatarUrl } from '../sheet/avatar';
import { AdminTabs } from '../subnav';
import { Hint } from '../ui';

interface Row {
  id: string;
  name: string;
  templateId: string;
  updatedAt: string;
  ownerEmail: string;
  ownerName: string;
  avatarVersion: string | null;
}

/** Every card there is, for an administrator (read only: the owner alone changes a card). */
export function AdminCards() {
  const { t, err, lang, date } = useI18n();
  const { catalog: systems } = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ characters: Row[] }>('GET', '/api/admin/characters').then(
      (r) => setRows(r.characters),
      (e) => setError(err(e instanceof ApiError ? e.code : 'default')),
    );
  }, []);

  const systemLabel = (templateId: string): string => {
    for (const s of systems) {
      const v = s.variants.find((x) => x.templateId === templateId);
      if (v) return `${s.name[lang] ?? s.id} · ${v.name[lang] ?? v.id}`;
    }
    return templateId;
  };

  return (
    <div className="page wide">
      <AdminTabs />
      <div className="page-head">
        <h1>
          {t('adminCards.title')}
          <Hint text={t('adminCards.hint')} />
        </h1>
      </div>
      {error && <p className="msg error" role="alert">{error}</p>}
      {rows === null && !error && <p className="muted">{t('common.loading')}</p>}
      <ul className="cards">
        {rows?.map((c) => (
          <li key={c.id} className="card-item">
            <Link to={`/c/${c.id}`} className={`card-main${c.avatarVersion ? ' has-avatar' : ''}`}>
              {c.avatarVersion && <img className="card-avatar" src={avatarUrl(c.id, c.avatarVersion)!} alt="" />}
              <strong>{c.name || t('cards.unnamed')}</strong>
              <span className="muted">{systemLabel(c.templateId)}</span>
              <span className="muted small">
                {t('adminCards.owner')}: {c.ownerName ? `${c.ownerName} (${c.ownerEmail})` : c.ownerEmail} · {t('cards.updated')}: {date(c.updatedAt)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
