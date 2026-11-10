import type { CampaignItem } from '../api';
import { fmtDate } from '../dates';
import { useI18n, type TKey } from '../i18n';
import { Link } from '../router';
import { RoleBadge, useFetch } from '../ui';

export function Campaigns() {
  const { t, lang } = useI18n();
  const list = useFetch<{ campaigns: CampaignItem[] }>('/api/campaigns');
  const items = list.data?.campaigns ?? [];
  return (
    <div className="page">
      <div className="page-head">
        <h1>{t('campaigns.title')}</h1>
        <Link to="/campaigns/new" className="btn primary">
          {t('campaigns.add')}
        </Link>
      </div>
      {list.error && <p className="msg error" role="alert">{list.error}</p>}
      {list.data && items.length === 0 && <p className="muted">{t('campaigns.empty')}</p>}
      <ul className="card-list">
        {items.map((c) => (
          <li key={c.id}>
            <Link to={`/campaigns/${c.id}`} className="card-item">
              <span className="card-title">
                <strong>{c.name}</strong>
                <span className="badge-row">
                  {!c.mine && <span className="badge">{t('campaigns.shared')}</span>}
                  <RoleBadge role={c.myRole} />
                  <span className={`badge cs-${c.status}`}>{t(`cstatus.${c.status}` as TKey)}</span>
                </span>
              </span>
              <span className="muted small">
                {[c.systemName, t('campaigns.played', { n: c.played }), c.planned > 0 ? t('campaigns.planned', { n: c.planned }) : null, c.lastPlayed ? fmtDate(c.lastPlayed, lang) : null]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
