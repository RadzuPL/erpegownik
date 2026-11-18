import type { App } from '../context';
import { COUNTED_SESSION, countedParams, ROLE_IN_SESSION, roleParams } from '../access';
import { all } from '../db';
import type { Router } from '../http';
import { requireUser } from '../session';

interface PlayedRow {
  id: string;
  date: string;
  duration_min: number | null;
  campaign_id: string | null;
  campaign_name: string | null;
  system_id: string | null;
  system_name: string | null;
  my_role: 'player' | 'gm';
}

export interface Stats {
  /** The year asked for; null means all years together. */
  year: number | null;
  /** Years that have at least one played session (newest first), always with the requested one. */
  years: number[];
  totals: {
    played: number;
    planned: number;
    cancelled: number;
    hours: number;
    /** Played sessions that have no duration, so that the hours are a lower bound. */
    withoutDuration: number;
    asGm: number;
    asPlayer: number;
    oneShots: number;
    campaigns: number;
    /** Hours per played session that has a duration; null when none has. */
    avgSessionHours: number | null;
    /** The month with the most played sessions (`YYYY-MM`) and how many; null with no sessions. */
    busiestMonth: { month: string; sessions: number } | null;
    /** Played sessions in the year / campaigns played in the year; null with no campaign. For all years it equals the all-time average. */
    avgPerCampaignInYear: number | null;
    /** The same campaigns counted over all their played sessions, not only those of the year. */
    avgPerCampaignAllTime: number | null;
    firstSession: string | null;
    lastSession: string | null;
  };
  bySystem: { systemId: string | null; name: string | null; sessions: number; campaigns: number; hours: number }[];
  /** Every year with played sessions, oldest first; always over all years, whatever year was asked for. */
  byYear: { year: number; sessions: number; hours: number }[];
  /** January to December. */
  byMonth: number[];
  /** Monday to Sunday. */
  byWeekday: number[];
  campaigns: { id: string; name: string; system: string | null; inYear: number; allTime: number; first: string; last: string }[];
  /** People met most often on a played session (only those typed in by name). */
  coPlayers: { name: string; sessions: number }[];
  /** People typed in by name as the game master of a session the user took part in, most sessions first. */
  gms: { name: string; sessions: number }[];
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

/**
 * Statistics are computed on request from the sessions the user took part in; nothing is stored separately.
 * `year` null = all years together.
 */
export function computeStats(app: App, userId: string, year: number | null): Stats {
  const yearSql = year === null ? '' : `AND substr(s.date, 1, 4) = ?`;
  const yearParams: string[] = year === null ? [] : [String(year)];
  const played = all<PlayedRow>(
    app.db,
    `SELECT s.id, s.date, s.duration_min, s.campaign_id, c.name AS campaign_name, COALESCE(c.system_id, s.system_id) AS system_id, sy.name AS system_name, ${ROLE_IN_SESSION} AS my_role
     FROM sessions_log s
     LEFT JOIN campaigns c ON c.id = s.campaign_id
     LEFT JOIN systems sy ON sy.id = COALESCE(c.system_id, s.system_id)
     WHERE ${COUNTED_SESSION} AND s.status = 'played' ${yearSql}
     ORDER BY s.date`,
    ...roleParams(userId),
    ...countedParams(userId),
    ...yearParams,
  );

  const statusCount = (status: string): number =>
    all<{ n: number }>(
      app.db,
      `SELECT COUNT(*) AS n FROM sessions_log s WHERE ${COUNTED_SESSION} AND s.status = ? ${yearSql}`,
      ...countedParams(userId),
      status,
      ...yearParams,
    )[0]?.n ?? 0;

  const yearRows = all<{ y: string }>(
    app.db,
    `SELECT DISTINCT substr(s.date, 1, 4) AS y FROM sessions_log s WHERE ${COUNTED_SESSION} AND s.status = 'played' ORDER BY y DESC`,
    ...countedParams(userId),
  );
  const years = [...new Set([...yearRows.map((r) => Number(r.y)), ...(year === null ? [] : [year])])].sort((a, b) => b - a);

  // sessions and hours of every year, so that the page can draw the years side by side
  const byYear = all<{ y: string; n: number; minutes: number }>(
    app.db,
    `SELECT substr(s.date, 1, 4) AS y, COUNT(*) AS n, COALESCE(SUM(s.duration_min), 0) AS minutes
     FROM sessions_log s WHERE ${COUNTED_SESSION} AND s.status = 'played' GROUP BY y ORDER BY y`,
    ...countedParams(userId),
  ).map((r) => ({ year: Number(r.y), sessions: r.n, hours: round1(r.minutes / 60) }));

  const byMonth = new Array<number>(12).fill(0);
  const byWeekday = new Array<number>(7).fill(0);
  let minutes = 0;
  let withoutDuration = 0;
  let asGm = 0;
  let oneShots = 0;
  const perMonth = new Map<string, number>();

  const systems = new Map<string, { systemId: string | null; name: string | null; sessions: number; campaigns: Set<string>; minutes: number }>();
  const campaignsInYear = new Map<string, { id: string; name: string; system: string | null; inYear: number; first: string; last: string }>();

  for (const s of played) {
    byMonth[Number(s.date.slice(5, 7)) - 1]!++;
    // getUTCDay: 0 = Sunday; shifted so that Monday is first
    const [y, m, d] = s.date.split('-').map(Number) as [number, number, number];
    byWeekday[(new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7]!++;
    if (s.duration_min === null) withoutDuration++;
    else minutes += s.duration_min;
    if (s.my_role === 'gm') asGm++;
    if (s.campaign_id === null) oneShots++;
    perMonth.set(s.date.slice(0, 7), (perMonth.get(s.date.slice(0, 7)) ?? 0) + 1);

    const key = s.system_id ?? '';
    const sys = systems.get(key) ?? { systemId: s.system_id, name: s.system_name, sessions: 0, campaigns: new Set<string>(), minutes: 0 };
    sys.sessions++;
    sys.minutes += s.duration_min ?? 0;
    if (s.campaign_id) sys.campaigns.add(s.campaign_id);
    systems.set(key, sys);

    if (s.campaign_id) {
      const c = campaignsInYear.get(s.campaign_id) ?? { id: s.campaign_id, name: s.campaign_name ?? '', system: s.system_name, inYear: 0, first: s.date, last: s.date };
      c.inYear++;
      if (s.date < c.first) c.first = s.date;
      if (s.date > c.last) c.last = s.date;
      campaignsInYear.set(s.campaign_id, c);
    }
  }

  // the length of a campaign is counted over all its played sessions, in any year
  const allTime = new Map<string, number>();
  const ids = [...campaignsInYear.keys()];
  if (ids.length > 0) {
    for (const row of all<{ campaign_id: string; n: number }>(
      app.db,
      `SELECT s.campaign_id, COUNT(*) AS n FROM sessions_log s
       WHERE ${COUNTED_SESSION} AND s.status = 'played' AND s.campaign_id IN (${ids.map(() => '?').join(',')}) GROUP BY s.campaign_id`,
      ...countedParams(userId),
      ...ids,
    )) {
      allTime.set(row.campaign_id, row.n);
    }
  }

  const campaigns = [...campaignsInYear.values()]
    .map((c) => ({ ...c, allTime: allTime.get(c.id) ?? c.inYear }))
    .sort((a, b) => b.inYear - a.inYear || b.allTime - a.allTime || a.name.localeCompare(b.name));
  // the sessions of campaigns inside the selection; for all years that is every campaign session
  const inCampaigns = played.length - oneShots;
  const allTimeSum = campaigns.reduce((sum, c) => sum + c.allTime, 0);
  let busiestMonth: { month: string; sessions: number } | null = null;
  for (const [month, sessions] of perMonth) {
    // the earlier month wins a tie, so the answer does not change with the order of the map
    if (busiestMonth === null || sessions > busiestMonth.sessions || (sessions === busiestMonth.sessions && month < busiestMonth.month)) {
      busiestMonth = { month, sessions };
    }
  }
  const withDuration = played.length - withoutDuration;

  // people typed in by name who sat at the table with the user on a played session of the selection
  const people = (gmOnly: boolean): { name: string; n: number }[] =>
    all<{ name: string; n: number }>(
      app.db,
      `SELECT o.name AS name, COUNT(DISTINCT s.id) AS n
       FROM sessions_log s
       JOIN session_participants o ON o.session_id = s.id AND o.user_id IS NULL AND o.name <> ''${gmOnly ? " AND o.role = 'gm'" : ''}
       WHERE ${COUNTED_SESSION} AND s.status = 'played' ${yearSql}
       GROUP BY o.name COLLATE NOCASE ORDER BY n DESC, o.name COLLATE NOCASE LIMIT 10`,
      ...countedParams(userId),
      ...yearParams,
    );
  const togetherRows = people(false);
  const gmRows = people(true);

  return {
    year,
    years,
    totals: {
      played: played.length,
      planned: statusCount('planned'),
      cancelled: statusCount('cancelled'),
      hours: round1(minutes / 60),
      avgSessionHours: withDuration > 0 ? round1(minutes / 60 / withDuration) : null,
      busiestMonth,
      withoutDuration,
      asGm,
      asPlayer: played.length - asGm,
      oneShots,
      campaigns: campaigns.length,
      avgPerCampaignInYear: campaigns.length > 0 ? round1(inCampaigns / campaigns.length) : null,
      avgPerCampaignAllTime: campaigns.length > 0 ? round1(allTimeSum / campaigns.length) : null,
      firstSession: played[0]?.date ?? null,
      lastSession: played[played.length - 1]?.date ?? null,
    },
    bySystem: [...systems.values()]
      .map((s) => ({ systemId: s.systemId, name: s.name, sessions: s.sessions, campaigns: s.campaigns.size, hours: round1(s.minutes / 60) }))
      .sort((a, b) => b.sessions - a.sessions || (a.name ?? '').localeCompare(b.name ?? '')),
    byYear,
    byMonth,
    byWeekday,
    campaigns,
    coPlayers: togetherRows.map((r) => ({ name: r.name, sessions: r.n })),
    gms: gmRows.map((r) => ({ name: r.name, sessions: r.n })),
  };
}

export function registerStatsRoutes(r: Router, app: App) {
  r.add('GET', '/api/stats', (ctx) => {
    const user = requireUser(app, ctx);
    const raw = ctx.url.searchParams.get('year');
    // `year=all` is every year together; no year at all is the current one
    const year = raw === 'all' ? null : raw === null || raw === '' ? new Date().getFullYear() : Number(raw);
    if (year !== null && (!Number.isInteger(year) || year < 1990 || year > 2100)) {
      ctx.json(400, { error: 'invalid_year' });
      return;
    }
    ctx.json(200, computeStats(app, user.id, year));
  });
}
