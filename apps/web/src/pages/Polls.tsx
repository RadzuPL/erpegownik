import type { PollSummary } from '../api';
import { fmtDate } from '../dates';
import { useI18n } from '../i18n';
import { Link } from '../router';
import { useFetch } from '../ui';

/** The polls of the user and of the campaigns they belong to. */
export function Polls() {
  const { t, lang } = useI18n();
  const list = useFetch<{ polls: PollSummary[] }>('/api/polls');
  const items = list.data?.polls ?? [];
  return (
    <div className="page">
      <div className="page-head">
        <h1>{t('polls.title')}</h1>
        <Link to="/polls/new" className="btn primary">
          {t('polls.add')}
        </Link>
      </div>
      {list.error && <p className="msg error" role="alert">{list.error}</p>}
      {list.data && items.length === 0 && <p className="muted">{t('polls.empty')}</p>}
      <ul className="card-list">
        {items.map((p) => (
          <li key={p.id}>
            <Link to={`/p/${p.token}`} className="card-item">
              <span className="card-title">
                <strong>{p.title}</strong>
                <span className="badge-row">
                  <span className={`badge ps-${p.status}`}>{t(p.status === 'open' ? 'polls.open' : 'polls.closed')}</span>
                </span>
              </span>
              <span className="muted small">
                {[p.campaignName ?? t('polls.standalone'), t('polls.votes', { n: p.votes }), p.mine ? null : t('polls.by', { name: p.ownerName || t('people.unnamed') }), fmtDate(p.createdAt.slice(0, 10), lang)]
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
