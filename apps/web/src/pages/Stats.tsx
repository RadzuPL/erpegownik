import { useState } from 'react';
import type { Stats as StatsData } from '../api';
import { fmtDate, monthNames, weekdayNames } from '../dates';
import { useI18n, type Locale } from '../i18n';
import { Link } from '../router';
import { useFetch } from '../ui';

const num = (n: number | null, lang: Locale, digits = 1): string =>
  n === null ? '–' : n.toLocaleString(lang === 'pl' ? 'pl-PL' : 'en-GB', { maximumFractionDigits: digits });

/** Vertical columns: one series, one colour, no legend; the title names it. Hover or focus a column for its value. */
function Columns(props: { labels: string[]; values: number[]; tip(label: string, n: number): string; title: string }) {
  const max = Math.max(1, ...props.values);
  const peak = props.values.indexOf(Math.max(...props.values));
  return (
    <div className="chart" role="img" aria-label={props.title}>
      <div className="cols">
        {props.values.map((v, i) => (
          <div key={i} className="col" tabIndex={0} data-tip={props.tip(props.labels[i]!, v)}>
            <span className="col-bar" style={{ height: `${(v / max) * 100}%` }}>
              {v > 0 && i === peak && <span className="col-val">{v}</span>}
            </span>
          </div>
        ))}
      </div>
      <div className="col-labels">
        {props.labels.map((l, i) => (
          <span key={i}>{l}</span>
        ))}
      </div>
    </div>
  );
}

/** Horizontal bars for a ranking with names too long for a column label. */
function HBars(props: { rows: { label: string; value: number; extra: string }[]; tip(label: string, n: number): string }) {
  const max = Math.max(1, ...props.rows.map((r) => r.value));
  return (
    <ul className="hbars">
      {props.rows.map((r) => (
        <li key={r.label} tabIndex={0} data-tip={props.tip(r.label, r.value)}>
          <span className="hbar-label">{r.label}</span>
          <span className="hbar-track">
            <span className="hbar-fill" style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
          <span className="hbar-val">{r.value}</span>
          <span className="hbar-extra muted small">{r.extra}</span>
        </li>
      ))}
    </ul>
  );
}

export function Stats() {
  const { t, lang } = useI18n();
  const [year, setYear] = useState<number | null>(null);
  const stats = useFetch<StatsData>(`/api/stats${year === null ? '' : `?year=${year}`}`);
  const s = stats.data;

  return (
    <div className="page">
      <div className="page-head">
        <h1>{t('stats.title')}</h1>
        {s && (
          <label className="form-field inline">
            <span>{t('stats.year')}</span>
            <select name="year" value={s.year} onChange={(e) => setYear(Number(e.target.value))}>
              {(s.years.includes(s.year) ? s.years : [s.year, ...s.years]).map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {stats.error && <p className="msg error" role="alert">{stats.error}</p>}

      {s && s.totals.played === 0 && (
        <div className="panel-box">
          <p className="muted">{t('stats.empty', { year: s.year })}</p>
          <Link to="/sessions/new?back=/stats" className="btn primary">
            {t('sessions.add')}
          </Link>
        </div>
      )}

      {s && s.totals.played > 0 && (
        <>
          <div className="tiles">
            <div className="tile">
              <span className="tile-n">{s.totals.played}</span>
              <span className="tile-l">{t('stats.played')}</span>
            </div>
            <div className="tile">
              <span className="tile-n">{num(s.totals.hours, lang)}</span>
              <span className="tile-l">{t('stats.hours')}</span>
              {s.totals.withoutDuration > 0 && <span className="tile-note muted small">{t('stats.hoursNote', { n: s.totals.withoutDuration })}</span>}
            </div>
            <div className="tile">
              <span className="tile-n">{s.totals.campaigns}</span>
              <span className="tile-l">{t('stats.campaigns')}</span>
            </div>
            <div className="tile">
              <span className="tile-n">{num(s.totals.avgPerCampaignInYear, lang)}</span>
              <span className="tile-l">{t('stats.avgYear')}</span>
            </div>
            <div className="tile">
              <span className="tile-n">{num(s.totals.avgPerCampaignAllTime, lang)}</span>
              <span className="tile-l">{t('stats.avgAll')}</span>
            </div>
            <div className="tile">
              <span className="tile-n">
                {s.totals.asGm} / {s.totals.asPlayer}
              </span>
              <span className="tile-l">
                {t('stats.asGm')} / {t('stats.asPlayer')}
              </span>
            </div>
            <div className="tile">
              <span className="tile-n">{s.totals.oneShots}</span>
              <span className="tile-l">{t('stats.oneShots')}</span>
            </div>
          </div>
          <p className="muted small facts">
            {[
              s.totals.firstSession ? `${t('stats.first')}: ${fmtDate(s.totals.firstSession, lang)}` : null,
              s.totals.lastSession ? `${t('stats.last')}: ${fmtDate(s.totals.lastSession, lang)}` : null,
              s.totals.planned > 0 ? `${t('stats.planned')}: ${s.totals.planned}` : null,
              s.totals.cancelled > 0 ? `${t('stats.cancelled')}: ${s.totals.cancelled}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>

          <section className="panel-box" aria-labelledby="h-month">
            <h2 id="h-month">{t('stats.byMonth')}</h2>
            <Columns title={t('stats.byMonth')} labels={monthNames(lang)} values={s.byMonth} tip={(l, n) => t('stats.tip', { label: l, n })} />
          </section>

          <section className="panel-box" aria-labelledby="h-weekday">
            <h2 id="h-weekday">{t('stats.byWeekday')}</h2>
            <Columns title={t('stats.byWeekday')} labels={weekdayNames(lang)} values={s.byWeekday} tip={(l, n) => t('stats.tip', { label: l, n })} />
          </section>

          <section className="panel-box" aria-labelledby="h-system">
            <h2 id="h-system">{t('stats.bySystem')}</h2>
            <HBars
              rows={s.bySystem.map((r) => ({
                label: r.name ?? t('stats.noSystem'),
                value: r.sessions,
                extra: `${t('stats.colCampaigns')}: ${r.campaigns} · ${t('stats.colHours')}: ${num(r.hours, lang)}`,
              }))}
              tip={(l, n) => t('stats.tip', { label: l, n })}
            />
          </section>

          {s.campaigns.length > 0 && (
            <section className="panel-box" aria-labelledby="h-camps">
              <h2 id="h-camps">{t('stats.campaignsTable')}</h2>
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>{t('stats.colCampaign')}</th>
                      <th>{t('stats.colSystem')}</th>
                      <th className="num">{t('stats.colYear')}</th>
                      <th className="num">{t('stats.colAll')}</th>
                      <th>{t('stats.colRange')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.campaigns.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <Link to={`/campaigns/${c.id}`}>{c.name}</Link>
                        </td>
                        <td>{c.system ?? '–'}</td>
                        <td className="num">{c.inYear}</td>
                        <td className="num">{c.allTime}</td>
                        <td className="small">
                          {fmtDate(c.first, lang)} – {fmtDate(c.last, lang)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {s.coPlayers.length > 0 && (
            <section className="panel-box" aria-labelledby="h-co">
              <h2 id="h-co">{t('stats.coPlayers')}</h2>
              <HBars rows={s.coPlayers.map((p) => ({ label: p.name, value: p.sessions, extra: '' }))} tip={(l, n) => t('stats.tip', { label: l, n })} />
            </section>
          )}

          <details className="panel-box table-view">
            <summary>{t('stats.tableView')}</summary>
            <div className="table-wrap">
              <table className="data">
                <caption className="sr-only">{t('stats.byMonth')}</caption>
                <thead>
                  <tr>
                    <th>{t('stats.colMonth')}</th>
                    <th className="num">{t('stats.colSessions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {monthNames(lang).map((m, i) => (
                    <tr key={m}>
                      <td>{m}</td>
                      <td className="num">{s.byMonth[i]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <table className="data">
                <caption className="sr-only">{t('stats.byWeekday')}</caption>
                <thead>
                  <tr>
                    <th>{t('stats.colDay')}</th>
                    <th className="num">{t('stats.colSessions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {weekdayNames(lang, 'long').map((d, i) => (
                    <tr key={d}>
                      <td>{d}</td>
                      <td className="num">{s.byWeekday[i]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <table className="data">
                <caption className="sr-only">{t('stats.bySystem')}</caption>
                <thead>
                  <tr>
                    <th>{t('stats.colSystem')}</th>
                    <th className="num">{t('stats.colSessions')}</th>
                    <th className="num">{t('stats.colCampaigns')}</th>
                    <th className="num">{t('stats.colHours')}</th>
                  </tr>
                </thead>
                <tbody>
                  {s.bySystem.map((r) => (
                    <tr key={r.systemId ?? 'none'}>
                      <td>{r.name ?? t('stats.noSystem')}</td>
                      <td className="num">{r.sessions}</td>
                      <td className="num">{r.campaigns}</td>
                      <td className="num">{num(r.hours, lang)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </div>
  );
}
