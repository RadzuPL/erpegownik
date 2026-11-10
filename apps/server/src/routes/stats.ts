import type { App } from '../context';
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
  year: number;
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
    /** Played sessions in the year / campaigns played in the year; null with no campaign. */
    avgPerCampaignInYear: number | null;
    /** The same campaigns counted over all their played sessions, not only those of the year. */
    avgPerCampaignAllTime: number | null;
    firstSession: string | null;
    lastSession: string | null;
  };
  bySystem: { systemId: string | null; name: string | null; sessions: number; campaigns: number; hours: number }[];
  /** January to December. */
  byMonth: number[];
  /** Monday to Sunday. */
  byWeekday: number[];
  campaigns: { id: string; name: string; system: string | null; inYear: number; allTime: number; first: string; last: string }[];
  /** People met most often on a played session (only those typed in by name). */
  coPlayers: { name: string; sessions: number }[];
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Statistics are computed on request from the sessions the user took part in; nothing is stored separately. */
export function computeStats(app: App, userId: string, year: number): Stats {
  const played = all<PlayedRow>(
    app.db,
    `SELECT s.id, s.date, s.duration_min, s.campaign_id, c.name AS campaign_name, COALESCE(c.system_id, s.system_id) AS system_id, sy.name AS system_name, p.role AS my_role
     FROM session_participants p
     JOIN sessions_log s ON s.id = p.session_id
     LEFT JOIN campaigns c ON c.id = s.campaign_id
     LEFT JOIN systems sy ON sy.id = COALESCE(c.system_id, s.system_id)
     WHERE p.user_id = ? AND s.status = 'played' AND substr(s.date, 1, 4) = ?
     ORDER BY s.date`,
    userId,
    String(year),
  );

  const statusCount = (status: string): number =>
    all<{ n: number }>(
      app.db,
      `SELECT COUNT(*) AS n FROM session_participants p JOIN sessions_log s ON s.id = p.session_id
       WHERE p.user_id = ? AND s.status = ? AND substr(s.date, 1, 4) = ?`,
      userId,
      status,
      String(year),
    )[0]?.n ?? 0;

  const yearRows = all<{ y: string }>(
    app.db,
    `SELECT DISTINCT substr(s.date, 1, 4) AS y FROM session_participants p JOIN sessions_log s ON s.id = p.session_id
     WHERE p.user_id = ? AND s.status = 'played' ORDER BY y DESC`,
    userId,
  );
  const years = [...new Set([...yearRows.map((r) => Number(r.y)), year])].sort((a, b) => b - a);

  const byMonth = new Array<number>(12).fill(0);
  const byWeekday = new Array<number>(7).fill(0);
  let minutes = 0;
  let withoutDuration = 0;
  let asGm = 0;
  let oneShots = 0;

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
      `SELECT s.campaign_id, COUNT(*) AS n FROM session_participants p JOIN sessions_log s ON s.id = p.session_id
       WHERE p.user_id = ? AND s.status = 'played' AND s.campaign_id IN (${ids.map(() => '?').join(',')}) GROUP BY s.campaign_id`,
      userId,
      ...ids,
    )) {
      allTime.set(row.campaign_id, row.n);
    }
  }

  const campaigns = [...campaignsInYear.values()]
    .map((c) => ({ ...c, allTime: allTime.get(c.id) ?? c.inYear }))
    .sort((a, b) => b.inYear - a.inYear || b.allTime - a.allTime || a.name.localeCompare(b.name));
  const inCampaigns = played.length - oneShots;
  const allTimeSum = campaigns.reduce((sum, c) => sum + c.allTime, 0);

  // people typed in by name who sat at the table with the user on a played session of the year
  const togetherRows = all<{ name: string; n: number }>(
    app.db,
    `SELECT o.name AS name, COUNT(DISTINCT s.id) AS n
     FROM session_participants me
     JOIN sessions_log s ON s.id = me.session_id
     JOIN session_participants o ON o.session_id = s.id AND o.user_id IS NULL AND o.name <> ''
     WHERE me.user_id = ? AND s.status = 'played' AND substr(s.date, 1, 4) = ?
     GROUP BY o.name COLLATE NOCASE ORDER BY n DESC, o.name COLLATE NOCASE LIMIT 10`,
    userId,
    String(year),
  );

  return {
    year,
    years,
    totals: {
      played: played.length,
      planned: statusCount('planned'),
      cancelled: statusCount('cancelled'),
      hours: round1(minutes / 60),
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
    byMonth,
    byWeekday,
    campaigns,
    coPlayers: togetherRows.map((r) => ({ name: r.name, sessions: r.n })),
  };
}

export function registerStatsRoutes(r: Router, app: App) {
  r.add('GET', '/api/stats', (ctx) => {
    const user = requireUser(app, ctx);
    const raw = ctx.url.searchParams.get('year');
    const year = raw === null || raw === '' ? new Date().getFullYear() : Number(raw);
    if (!Number.isInteger(year) || year < 1990 || year > 2100) {
      ctx.json(400, { error: 'invalid_year' });
      return;
    }
    ctx.json(200, computeStats(app, user.id, year));
  });
}
