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

/** Horizontal bars for a ranking with names too long for a column label. With `slice` a bar wears the colour of its slice of the pie beside it. */
function HBars(props: {
  rows: { label: string; value: number; extra: string; slice?: string }[];
  tip(label: string, n: number): string;
  /** The slice pointed at: the other rows step back. */
  active?: string | null;
  onActive?(slice: string | null): void;
}) {
  const max = Math.max(1, ...props.rows.map((r) => r.value));
  return (
    <ul className="hbars">
      {props.rows.map((r) => (
        <li
          key={r.label}
          className={props.active && r.slice !== props.active ? 'dim' : undefined}
          tabIndex={0}
          data-tip={props.tip(r.label, r.value)}
          onMouseEnter={() => props.onActive?.(r.slice ?? null)}
          onMouseLeave={() => props.onActive?.(null)}
          onFocus={() => props.onActive?.(r.slice ?? null)}
          onBlur={() => props.onActive?.(null)}
        >
          <span className="hbar-label">{r.label}</span>
          <span className="hbar-track">
            <span className={`hbar-fill${r.slice ? ` pie-${r.slice}` : ''}`} style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
          <span className="hbar-val">{r.value}</span>
          <span className="hbar-extra muted small">{r.extra}</span>
        </li>
      ))}
    </ul>
  );
}

/** Slices with a colour of their own; what is left over goes into one grey slice. */
const PIE_COLOURS = 6;

/** The colour class of the row at `i` in a ranking: `1` to `6`, then `rest`. */
const sliceOf = (i: number): string => (i < PIE_COLOURS ? String(i + 1) : 'rest');

/** The outline of a slice from `from` to `to` (parts of the whole, clockwise from the top) in a circle of radius 100. */
function slicePath(from: number, to: number): string {
  const at = (part: number) => `${(100 * Math.sin(2 * Math.PI * part)).toFixed(3)} ${(-100 * Math.cos(2 * Math.PI * part)).toFixed(3)}`;
  return `M0 0L${at(from)}A100 100 0 ${to - from > 0.5 ? 1 : 0} 1 ${at(to)}Z`;
}

/** The share of each slice in the whole. The names stand in the bars beside it, in the same colours. */
function Pie(props: { title: string; slices: { slice: string; value: number; tip: string }[]; active: string | null; onActive(slice: string | null): void }) {
  const total = props.slices.reduce((sum, s) => sum + s.value, 0);
  let sum = 0;
  return (
    <div className="pie" data-tip={props.slices.find((s) => s.slice === props.active)?.tip}>
      <svg viewBox="-102 -102 204 204" role="img" aria-label={`${props.title}: ${props.slices.map((s) => s.tip).join(', ')}`}>
        {props.slices.map((s) => {
          const from = sum / total;
          sum += s.value;
          return (
            <path
              key={s.slice}
              className={`pie-${s.slice}${props.active && props.active !== s.slice ? ' dim' : ''}`}
              d={slicePath(from, sum / total)}
              onMouseEnter={() => props.onActive(s.slice)}
              onMouseLeave={() => props.onActive(null)}
            />
          );
        })}
      </svg>
    </div>
  );
}

/** Sessions by game system: the pie shows the shares, the bars the names and numbers. One system alone is no split, so it gets no pie. */
function SystemSplit(props: { rows: StatsData['bySystem'] }) {
  const { t, lang } = useI18n();
  const [active, setActive] = useState<string | null>(null);
  const total = props.rows.reduce((sum, r) => sum + r.sessions, 0);
  const share = (n: number): string => (n / total).toLocaleString(lang === 'pl' ? 'pl-PL' : 'en-GB', { style: 'percent', maximumFractionDigits: n / total < 0.01 ? 1 : 0 });
  const withPie = props.rows.length > 1;
  const name = (r: StatsData['bySystem'][number]): string => r.name ?? t('stats.noSystem');
  const rest = props.rows.slice(PIE_COLOURS);
  const restSessions = rest.reduce((sum, r) => sum + r.sessions, 0);
  const restLabel = rest.length === 1 ? name(rest[0]!) : t('stats.otherSystems', { n: rest.length });
  const slices = props.rows.slice(0, PIE_COLOURS).map((r, i) => ({ slice: sliceOf(i), value: r.sessions, tip: `${name(r)}: ${r.sessions} (${share(r.sessions)})` }));
  if (rest.length > 0) slices.push({ slice: 'rest', value: restSessions, tip: `${restLabel}: ${restSessions} (${share(restSessions)})` });

  const bars = (
    <HBars
      rows={props.rows.map((r, i) => ({
        label: name(r),
        value: r.sessions,
        slice: withPie ? sliceOf(i) : undefined,
        extra: `${withPie ? `${share(r.sessions)} · ` : ''}${t('stats.colCampaigns')}: ${r.campaigns} · ${t('stats.colHours')}: ${num(r.hours, lang)}`,
      }))}
      tip={(l, n) => (withPie ? `${l}: ${n} (${share(n)})` : t('stats.tip', { label: l, n }))}
      active={active}
      onActive={setActive}
    />
  );
  if (!withPie) return bars;
  return (
    <div className="pie-split">
      <div>
        <Pie title={t('stats.bySystem')} slices={slices} active={active} onActive={setActive} />
        {rest.length > 1 && (
          <p className="pie-note muted small">
            <span className="pie-key pie-rest" />
            {restLabel}: {restSessions} ({share(restSessions)})
          </p>
        )}
      </div>
      {bars}
    </div>
  );
}

export function Stats() {
  const { t, lang } = useI18n();
  const [year, setYear] = useState<number | 'all' | null>(null);
  const stats = useFetch<StatsData>(`/api/stats${year === null ? '' : `?year=${year}`}`);
  const s = stats.data;
  // the server answers year null for "all years together"
  const allYears = s?.year === null;
  const yearOptions = !s ? [] : s.year === null || s.years.includes(s.year) ? s.years : [s.year, ...s.years];
  const busiest = s?.totals.busiestMonth ?? null;

  return (
    <div className="page">
      <div className="page-head">
        <h1>{t('stats.title')}</h1>
        {s && (
          <label className="form-field inline">
            <span>{t('stats.year')}</span>
            <select name="year" value={s.year === null ? 'all' : s.year} onChange={(e) => setYear(e.target.value === 'all' ? 'all' : Number(e.target.value))}>
              <option value="all">{t('stats.allYears')}</option>
              {yearOptions.map((y) => (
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
          <p className="muted">{s.year === null ? t('stats.emptyAll') : t('stats.empty', { year: s.year })}</p>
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
            {!allYears && (
              <div className="tile">
                <span className="tile-n">{num(s.totals.avgPerCampaignInYear, lang)}</span>
                <span className="tile-l">{t('stats.avgYear')}</span>
              </div>
            )}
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
            <div className="tile">
              <span className="tile-n">{num(s.totals.avgSessionHours, lang)}</span>
              <span className="tile-l">{t('stats.avgHours')}</span>
            </div>
            {busiest && (
              <div className="tile">
                <span className="tile-n">
                  {monthNames(lang)[Number(busiest.month.slice(5, 7)) - 1]} {busiest.month.slice(0, 4)}
                </span>
                <span className="tile-l">{t('stats.busiest')}</span>
                <span className="tile-note muted small">{t('stats.busiestN', { n: busiest.sessions })}</span>
              </div>
            )}
          </div>
          <p className="muted small facts">
            {[
              s.totals.firstSession ? `${t(allYears ? 'stats.firstAll' : 'stats.first')}: ${fmtDate(s.totals.firstSession, lang)}` : null,
              s.totals.lastSession ? `${t(allYears ? 'stats.lastAll' : 'stats.last')}: ${fmtDate(s.totals.lastSession, lang)}` : null,
              s.totals.planned > 0 ? `${t('stats.planned')}: ${s.totals.planned}` : null,
              s.totals.cancelled > 0 ? `${t('stats.cancelled')}: ${s.totals.cancelled}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>

          {allYears && s.byYear.length > 1 && (
            <section className="panel-box" aria-labelledby="h-year">
              <h2 id="h-year">{t('stats.byYear')}</h2>
              <Columns title={t('stats.byYear')} labels={s.byYear.map((y) => String(y.year))} values={s.byYear.map((y) => y.sessions)} tip={(l, n) => t('stats.tip', { label: l, n })} />
            </section>
          )}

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
            <SystemSplit rows={s.bySystem} />
          </section>

          {s.campaigns.length > 0 && (
            <section className="panel-box" aria-labelledby="h-camps">
              <h2 id="h-camps">{t(allYears ? 'stats.campaignsTableAll' : 'stats.campaignsTable')}</h2>
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>{t('stats.colCampaign')}</th>
                      <th>{t('stats.colSystem')}</th>
                      {!allYears && <th className="num">{t('stats.colYear')}</th>}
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
                        {!allYears && <td className="num">{c.inYear}</td>}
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

          {s.gms.length > 0 && (
            <section className="panel-box" aria-labelledby="h-gms">
              <h2 id="h-gms">{t('stats.gms')}</h2>
              <HBars rows={s.gms.map((p) => ({ label: p.name, value: p.sessions, extra: '' }))} tip={(l, n) => t('stats.tip', { label: l, n })} />
            </section>
          )}

          <details className="panel-box table-view">
            <summary>{t('stats.tableView')}</summary>
            <div className="table-wrap">
              {allYears && (
                <table className="data">
                  <caption className="sr-only">{t('stats.byYear')}</caption>
                  <thead>
                    <tr>
                      <th>{t('stats.year')}</th>
                      <th className="num">{t('stats.colSessions')}</th>
                      <th className="num">{t('stats.colHours')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.byYear.map((y) => (
                      <tr key={y.year}>
                        <td>{y.year}</td>
                        <td className="num">{y.sessions}</td>
                        <td className="num">{num(y.hours, lang)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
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
