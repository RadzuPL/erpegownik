import { useMemo, useState } from 'react';
import type { CampaignItem, SessionItem, SessionStatus } from '../api';
import { useAuth } from '../auth';
import { useI18n, type TKey } from '../i18n';
import { Link, navigate, useQuery } from '../router';
import { Pager, SessionRow, useCurrentPath, useFetch } from '../ui';

/** Rows on one page of the list: a list of years of play would otherwise draw hundreds of rows at once. */
const PAGE = 25;

/** All sessions of the user, newest first, with filters done in the browser and the list cut into pages (the page is in the address, so Back from a session returns to it). */
export function Sessions() {
  const { t } = useI18n();
  const { systems } = useAuth();
  const here = useCurrentPath();
  const list = useFetch<{ sessions: SessionItem[] }>('/api/sessions?order=desc');
  const campaigns = useFetch<{ campaigns: CampaignItem[] }>('/api/campaigns');
  const query = useQuery();
  const [year, setYearRaw] = useState('');
  const [status, setStatusRaw] = useState<'' | SessionStatus>('');
  const [campaign, setCampaignRaw] = useState('');
  const [system, setSystemRaw] = useState('');
  // a new filter starts again from the first page
  const first = () => navigate('/sessions', true);
  const setYear = (v: string) => (setYearRaw(v), first());
  const setStatus = (v: '' | SessionStatus) => (setStatusRaw(v), first());
  const setCampaign = (v: string) => (setCampaignRaw(v), first());
  const setSystem = (v: string) => (setSystemRaw(v), first());

  const all = list.data?.sessions ?? [];
  const years = useMemo(() => [...new Set(all.map((s) => s.date.slice(0, 4)))].sort().reverse(), [all]);
  const shown = all.filter(
    (s) =>
      (year === '' || s.date.startsWith(year)) &&
      (status === '' || s.status === status) &&
      (campaign === '' || (campaign === 'none' ? s.campaignId === null : s.campaignId === campaign)) &&
      (system === '' || s.systemId === system),
  );
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const page = Math.min(pages, Math.max(1, Number(query.get('page')) || 1));
  const onPage = (p: number) => {
    navigate(p === 1 ? '/sessions' : `/sessions?page=${p}`, true);
    window.scrollTo(0, 0);
  };

  return (
    <div className="page">
      <div className="page-head">
        <h1>{t('sessions.title')}</h1>
        <Link to="/sessions/new?back=/sessions" className="btn primary">
          {t('sessions.add')}
        </Link>
      </div>

      <div className="filters">
        <label className="form-field">
          <span>{t('sessions.filterYear')}</span>
          <select name="f-year" value={year} onChange={(e) => setYear(e.target.value)}>
            <option value="">{t('common.all')}</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <label className="form-field">
          <span>{t('sessions.filterStatus')}</span>
          <select name="f-status" value={status} onChange={(e) => setStatus(e.target.value as '' | SessionStatus)}>
            <option value="">{t('common.all')}</option>
            {(['planned', 'played', 'cancelled'] as const).map((s) => (
              <option key={s} value={s}>
                {t(`status.${s}` as TKey)}
              </option>
            ))}
          </select>
        </label>
        <label className="form-field">
          <span>{t('sessions.filterCampaign')}</span>
          <select name="f-campaign" value={campaign} onChange={(e) => setCampaign(e.target.value)}>
            <option value="">{t('common.all')}</option>
            <option value="none">{t('sessions.oneShot')}</option>
            {(campaigns.data?.campaigns ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="form-field">
          <span>{t('sessions.filterSystem')}</span>
          <select name="f-system" value={system} onChange={(e) => setSystem(e.target.value)}>
            <option value="">{t('common.all')}</option>
            {systems.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {list.error && <p className="msg error" role="alert">{list.error}</p>}
      {list.data && <p className="muted small">{t('sessions.count', { n: shown.length })}</p>}
      {list.data && shown.length === 0 && <p className="muted">{t('sessions.empty')}</p>}
      <ul className="session-list">
        {shown.slice((page - 1) * PAGE, page * PAGE).map((s) => (
          <SessionRow key={s.id} s={s} back={here} />
        ))}
      </ul>
      <Pager page={page} size={PAGE} total={shown.length} onPage={onPage} />
    </div>
  );
}
