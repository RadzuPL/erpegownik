import { useEffect, useState } from 'react';
import { api, ApiError, type AdminSystem } from '../api';
import { useI18n, type TKey } from '../i18n';
import { AdminTabs } from '../subnav';

/** The last few minutes as a small chart. Drawn with SVG attributes only (the page forbids inline styles). */
function Spark({ values, min = 0, label }: { values: number[]; min?: number; label: string }) {
  if (values.length < 2) return <svg className="spark" viewBox="0 0 100 40" role="img" aria-label={label} />;
  const max = Math.max(min + 1, ...values);
  const lo = Math.min(min, ...values);
  const x = (i: number) => (i / (values.length - 1)) * 100;
  const y = (v: number) => 38 - ((v - lo) / (max - lo || 1)) * 36;
  const line = values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(2)} ${y(v).toFixed(2)}`).join(' ');
  return (
    <svg className="spark" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label={label}>
      <path className="area" d={`${line} L100 40 L0 40 Z`} />
      <path className="line" d={line} />
    </svg>
  );
}

function uptime(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return d > 0 ? `${d} d ${h} h` : h > 0 ? `${h} h ${m} min` : `${m} min`;
}

const pct = (v: number | null): string => (v === null ? '–' : v.toFixed(1));

/** What the administrator sees about the running instance: the dice bot, the load of the container, the counts. */
export function AdminSettings() {
  const { t, err } = useI18n();
  const [s, setS] = useState<AdminSystem | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const r = await api<AdminSystem>('GET', '/api/admin/system');
        if (alive) {
          setS(r);
          setError(null);
        }
      } catch (e) {
        if (alive) setError(err(e instanceof ApiError ? e.code : 'default'));
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 3000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  const bot = s?.bot;
  const load = s?.load;
  const own = load?.source === 'process';
  const botTone = bot?.status === 'ready' ? ' ok' : bot?.status === 'off' ? '' : ' bad';

  return (
    <div className="page wide">
      <AdminTabs />
      <div className="page-head">
        <h1>{t('adminSettings.title')}</h1>
      </div>
      {error && !s && (
        <p className="msg error" role="alert">
          {error}
        </p>
      )}
      {!s && !error && <p className="muted">{t('common.loading')}</p>}
      {s && load && bot && (
        <>
          <div className="tiles">
            <div className={`tile${botTone}`} data-tile="bot">
              <div className="label">{t('tile.bot')}</div>
              <div className="value">{t(`tile.bot.${bot.status}` as TKey)}</div>
              <div className="sub">
                {bot.status === 'ready'
                  ? bot.name
                  : t(bot.status === 'off' ? 'tile.bot.offHint' : bot.status === 'unauthorized' ? 'tile.bot.unauthorizedHint' : 'tile.bot.unavailableHint')}
              </div>
              {bot.inviteUrl ? (
                <a className="btn small" href={bot.inviteUrl} target="_blank" rel="noopener noreferrer" title={t('tile.inviteHint')}>
                  ➕ {t('tile.invite')}
                </a>
              ) : (
                <div className="sub">{t('tile.noInvite')}</div>
              )}
            </div>

            <div className={`tile${load.cpu !== null && load.cpu >= 80 ? ' hot' : ''}`} data-tile="cpu">
              <div className="label">{t('tile.cpu')}</div>
              <div className="value">
                {pct(load.cpu)}
                <small> %</small>
              </div>
              <div className="sub">
                {t('tile.cpuAvg')} <b>{pct(load.cpuAverage)} %</b> · {t('tile.cpuPeak')} <b>{pct(load.cpuPeak)} %</b>
              </div>
              <Spark values={load.history.cpu} label={t('tile.cpu')} />
            </div>

            <div className="tile" data-tile="mem">
              <div className="label">{t('tile.mem')}</div>
              <div className="value">
                {load.memoryMb}
                <small> MB</small>
              </div>
              <div className="sub">{t(own ? 'tile.memSubProcess' : 'tile.memSub')}</div>
              <Spark values={load.history.memoryMb} label={t('tile.mem')} />
            </div>
          </div>
          <p className="muted small">{t(own ? 'tile.hintProcess' : 'tile.hint', { cores: load.cores, source: load.source })}</p>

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
            <dt>{t('adminSettings.cards')}</dt>
            <dd>{s.cards}</dd>
          </dl>
        </>
      )}
    </div>
  );
}
