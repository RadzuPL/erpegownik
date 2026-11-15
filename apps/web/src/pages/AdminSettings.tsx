import type { AdminSystem } from '../api';
import { useI18n } from '../i18n';
import { AdminTabs } from '../subnav';
import { useFetch } from '../ui';

function uptime(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return d > 0 ? `${d} d ${h} h` : h > 0 ? `${h} h ${m} min` : `${m} min`;
}

/** What the administrator sees about the running instance. */
export function AdminSettings() {
  const { t } = useI18n();
  const sys = useFetch<AdminSystem>('/api/admin/system');
  const s = sys.data;
  return (
    <div className="page narrow">
      <AdminTabs />
      <div className="page-head">
        <h1>{t('adminSettings.title')}</h1>
      </div>
      {sys.error && <p className="msg error" role="alert">{sys.error}</p>}
      {s && (
        <dl className="facts-list">
          <dt>{t('adminSettings.version')}</dt>
          <dd>{s.version}</dd>
          <dt>{t('adminSettings.uptime')}</dt>
          <dd>{uptime(s.uptimeSec)}</dd>
          <dt>{t('adminSettings.users')}</dt>
          <dd>{s.users}</dd>
          <dt>{t('adminSettings.campaigns')}</dt>
          <dd>{s.campaigns}</dd>
          <dt>{t('adminSettings.sessions')}</dt>
          <dd>{s.sessions}</dd>
        </dl>
      )}
    </div>
  );
}
