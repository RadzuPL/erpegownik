import { parseSettings, type RollRequest, type RollResult } from '@chronomancer/engine';
import { limit, MIN, HOUR, type App } from '../context';
import { all, nowIso, one, run, type CharacterRow, type UserRow } from '../db';
import { HttpError, type Router } from '../http';
import { requireUser } from '../session';

/** Rows kept per session (and per the group "outside a session") of a campaign; the oldest go first. */
export const ROLLS_PER_GROUP = 300;
/** A row older than this many days is deleted (`purgeRolls`). */
export const ROLL_RETENTION_DAYS = 180;
/** How many rolls of one group the page of a campaign carries; the whole log of a session is on the page of the session. */
const CAMPAIGN_GROUP_ROLLS = 50;

interface RollRow {
  id: number;
  campaign_id: string;
  session_id: string | null;
  user_id: string | null;
  user_name: string;
  character_name: string;
  request: string;
  result: string;
  created_at: string;
}

const DAY_MS = 24 * HOUR;

/** The campaigns the card is put in by its owner (they may be the target of its rolls). */
export const pinnedCampaigns = (app: App, userId: string, cardId: string): Array<{ id: string; name: string }> =>
  all<{ id: string; name: string }>(
    app.db,
    `SELECT c.id, c.name FROM campaign_members m JOIN campaigns c ON c.id = m.campaign_id
     WHERE m.user_id = ? AND m.character_id = ? ORDER BY c.name`,
    userId,
    cardId,
  );

/** May this person read the log of the campaign: its owner and its members (accounts), nobody else. */
const mayRead = (app: App, userId: string, campaignId: string): boolean =>
  one(
    app.db,
    `SELECT 1 AS x FROM campaigns c WHERE c.id = ? AND (c.owner_id = ? OR c.id IN (SELECT campaign_id FROM campaign_members WHERE user_id = ?))`,
    campaignId,
    userId,
    userId,
  ) !== undefined;

/** The day the browser says it is (it knows its own clock and the app keeps no time zones), when that is plausible; else the server's UTC day. */
function dayOf(today: unknown): string {
  const utc = new Date().toISOString().slice(0, 10);
  if (typeof today !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return utc;
  const off = Math.abs(Date.parse(`${today}T00:00:00Z`) - Date.parse(`${utc}T00:00:00Z`));
  return Number.isNaN(off) || off > 2 * DAY_MS ? utc : today;
}

/**
 * Writes one roll of a card to the log of the campaign the card's settings name, when that is still allowed (the card is still in that
 * campaign). The session is the one of that campaign dated `today` (the earliest by time when there are two; a cancelled one is not
 * counted); with none the roll is kept "outside a session". Returns whether it was logged. Never throws: the roll counts either way.
 */
export function recordRoll(app: App, user: UserRow, card: CharacterRow, request: RollRequest, result: RollResult, today?: unknown): boolean {
  try {
    const campaignId = parseSettings(JSON.parse(card.settings) as unknown).logCampaign;
    if (!campaignId || !pinnedCampaigns(app, user.id, card.id).some((c) => c.id === campaignId)) return false;
    const day = dayOf(today);
    const session = one<{ id: string }>(
      app.db,
      "SELECT id FROM sessions_log WHERE campaign_id = ? AND date = ? AND status != 'cancelled' ORDER BY (time IS NULL), time, created_at LIMIT 1",
      campaignId,
      day,
    );
    const sessionId = session?.id ?? null;
    run(
      app.db,
      'INSERT INTO roll_log (campaign_id, session_id, user_id, user_name, character_name, request, result, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      campaignId,
      sessionId,
      user.id,
      user.display_name || one<{ name: string }>(app.db, 'SELECT name FROM campaign_members WHERE campaign_id = ? AND user_id = ?', campaignId, user.id)?.name || '',
      card.name,
      JSON.stringify(request),
      JSON.stringify(result),
      nowIso(),
    );
    // the group keeps its latest rows only
    run(
      app.db,
      `DELETE FROM roll_log WHERE campaign_id = ? AND session_id IS ? AND id <= (
         SELECT id FROM roll_log WHERE campaign_id = ? AND session_id IS ? ORDER BY id DESC LIMIT 1 OFFSET ?)`,
      campaignId,
      sessionId,
      campaignId,
      sessionId,
      ROLLS_PER_GROUP,
    );
    return true;
  } catch {
    return false;
  }
}

/** Deletes the rows older than the retention; run at the start and every day. */
export function purgeRolls(app: App, now = Date.now()): number {
  return run(app.db, 'DELETE FROM roll_log WHERE created_at < ?', new Date(now - ROLL_RETENTION_DAYS * DAY_MS).toISOString()).changes;
}

/** What the card's settings name, made safe: a campaign the card is no longer in is not a target. */
export function validTarget(app: App, userId: string, cardId: string, campaignId: string | null): string | null {
  return campaignId && pinnedCampaigns(app, userId, cardId).some((c) => c.id === campaignId) ? campaignId : null;
}

const shape = (row: RollRow, viewer: string) => ({
  id: row.id,
  at: row.created_at,
  // rows written before 2026-12-22 by an account without a name say "no name"; the page has its own words for that
  player: row.user_name === 'no name' ? '' : row.user_name,
  character: row.character_name,
  you: row.user_id === viewer,
  request: JSON.parse(row.request) as unknown,
  result: JSON.parse(row.result) as unknown,
});

export function registerRollLogRoutes(r: Router, app: App) {
  /** The campaigns a card of the signed-in person may send its rolls to: those it is put in. */
  r.add('GET', '/api/characters/:id/log-campaigns', (ctx) => {
    const user = requireUser(app, ctx);
    const id = ctx.params['id'] ?? '';
    if (!one(app.db, 'SELECT 1 AS x FROM characters WHERE id = ? AND owner_id = ?', id, user.id)) throw new HttpError(404, 'not_found');
    ctx.json(200, { campaigns: pinnedCampaigns(app, user.id, id) });
  });

  /** The whole log of one session (the latest rows first). */
  r.add('GET', '/api/sessions/:id/rolls', (ctx) => {
    const user = requireUser(app, ctx);
    limit(app, `rolllog:${user.id}`, 120, MIN);
    const s = one<{ id: string; campaign_id: string | null }>(app.db, 'SELECT id, campaign_id FROM sessions_log WHERE id = ?', ctx.params['id'] ?? '');
    if (!s || !s.campaign_id || !mayRead(app, user.id, s.campaign_id)) throw new HttpError(404, 'not_found');
    const rows = all<RollRow>(app.db, 'SELECT * FROM roll_log WHERE session_id = ? ORDER BY id DESC LIMIT ?', s.id, ROLLS_PER_GROUP);
    ctx.json(200, { rolls: rows.map((x) => shape(x, user.id)) });
  });

  /**
   * The log of a campaign: the latest sessions that have rolls (five by default, `?sessions=` up to 50), each with its latest rolls, and
   * the rolls made outside any session last.
   */
  r.add('GET', '/api/campaigns/:id/rolls', (ctx) => {
    const user = requireUser(app, ctx);
    limit(app, `rolllog:${user.id}`, 120, MIN);
    const campaignId = ctx.params['id'] ?? '';
    if (!mayRead(app, user.id, campaignId)) throw new HttpError(404, 'not_found');
    const asked = Number(ctx.url.searchParams.get('sessions'));
    const count = Number.isInteger(asked) && asked >= 1 ? Math.min(asked, 50) : 5;
    const sessions = all<{ id: string; date: string; time: string | null; title: string; n: number }>(
      app.db,
      `SELECT s.id, s.date, s.time, s.title, COUNT(*) AS n FROM roll_log r JOIN sessions_log s ON s.id = r.session_id
       WHERE r.campaign_id = ? GROUP BY s.id ORDER BY s.date DESC, s.time DESC LIMIT ?`,
      campaignId,
      count + 1,
    );
    const rollsOf = (sessionId: string | null) =>
      all<RollRow>(app.db, 'SELECT * FROM roll_log WHERE campaign_id = ? AND session_id IS ? ORDER BY id DESC LIMIT ?', campaignId, sessionId, CAMPAIGN_GROUP_ROLLS).map((x) => shape(x, user.id));
    type Group = { session: { id: string; date: string; time: string | null; title: string } | null; total: number; rolls: ReturnType<typeof rollsOf> };
    const groups: Group[] = sessions.slice(0, count).map((s) => ({ session: { id: s.id, date: s.date, time: s.time, title: s.title }, total: s.n, rolls: rollsOf(s.id) }));
    const outside = one<{ n: number }>(app.db, 'SELECT COUNT(*) AS n FROM roll_log WHERE campaign_id = ? AND session_id IS NULL', campaignId)?.n ?? 0;
    if (outside > 0) groups.push({ session: null, total: outside, rolls: rollsOf(null) });
    ctx.json(200, { groups, hasMore: sessions.length > count });
  });
}
