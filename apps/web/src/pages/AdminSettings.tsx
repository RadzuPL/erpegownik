import { useEffect, useState } from 'react';
import { api, ApiError, type AdminSystem, type UpdateStatus } from '../api';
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
  const { t, err, date } = useI18n();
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

  const [checking, setChecking] = useState(false);
  async function checkNow() {
    setChecking(true);
    try {
      const r = await api<{ update: UpdateStatus }>('POST', '/api/admin/update-check', {});
      setS((cur) => (cur ? { ...cur, update: r.update } : cur));
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    } finally {
      setChecking(false);
    }
  }

  const bot = s?.bot;
  const load = s?.load;
  const own = load?.source === 'process';
  const up = s?.update;
  const updateState = !up ? '' : !up.enabled ? 'off' : !up.comparable ? 'dev' : up.error && !up.latest ? 'error' : up.available ? 'available' : up.latest ? 'current' : 'unknown';
  const updateLine = !up
    ? ''
    : updateState === 'off'
      ? t('tile.update.off')
      : updateState === 'dev'
        ? t('tile.update.dev')
        : updateState === 'error'
          ? t(`tile.update.error.${up.error}` as TKey)
          : updateState === 'available'
            ? t('tile.update.available', { latest: up.latest ?? '', current: up.current })
            : updateState === 'current'
              ? t('tile.update.current', { current: up.current })
              : t('tile.update.unknown');
  const st = s?.stats;
  const rows: [string, string][] = st
    ? [
        [t('stats.users'), t('stats.usersOf', { active: st.usersActive, total: st.users })],
        [t('stats.pending'), String(st.usersPending)],
        [t('stats.blocked'), String(st.usersBlocked)],
        [t('stats.admins'), String(st.admins)],
        [t('stats.campaigns'), String(st.campaigns)],
        [t('stats.sessions'), t('stats.sessionsOf', { played: st.sessionsPlayed, planned: st.sessionsPlanned, total: st.sessions })],
        [t('stats.polls'), t('stats.pollsOf', { open: st.pollsOpen, total: st.polls })],
        [t('stats.cards'), String(st.cards)],
        [t('stats.friendships'), String(st.friendships)],
        [t('stats.rooms'), String(st.rooms)],
        [t('stats.database'), `${st.databaseMb} MB`],
      ]
    : [];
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
          <div className="tiles settings-tiles">
            <div className={`tile${s.update.available ? ' ok' : ''}`} data-tile="version">
              <div className="label">{t('tile.version')}</div>
              <div className="value">{s.version === 'dev' ? 'dev' : `v${s.version}`}</div>
              <div className="sub" data-update={updateState}>
                {updateLine}
              </div>
              {s.update.available && s.update.url && (
                <a className="btn small" href={s.update.url} target="_blank" rel="noopener noreferrer">
                  {t('tile.whatsNew')}
                </a>
              )}
              {s.update.enabled && s.update.comparable && (
                <>
                  <div className="sub">{s.update.checkedAt ? t('tile.checked', { time: date(s.update.checkedAt) }) : t('tile.notChecked')}</div>
                  <button type="button" className="btn small" disabled={checking} onClick={() => void checkNow()}>
                    {checking ? t('common.loading') : t('tile.checkNow')}
                  </button>
                </>
              )}
              <div className="sub tile-note">{t('tile.updateHint')}</div>
            </div>

            <div className="tile" data-tile="uptime">
              <div className="label">{t('tile.uptime')}</div>
              <div className="value">{uptime(s.uptimeSec)}</div>
              <div className="sub">{t('tile.uptimeSince', { time: date(s.startedAt) })}</div>
              <div className="sub tile-note">{t('tile.uptimeHint')}</div>
            </div>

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

            <div className="tile" data-tile="stats">
              <div className="label">{t('tile.stats')}</div>
              <dl className="tile-stats">
                {rows.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
          <p className="muted small">{t(own ? 'tile.hintProcess' : 'tile.hint', { cores: load.cores, source: load.source })}</p>
        </>
      )}
    </div>
  );
}
