import { HOUR, limit, type App } from '../context';
import { all, nowIso, one, run, tx, type UserRow } from '../db';
import { HttpError, type Ctx, type Router } from '../http';
import { buildCalendar } from '../ics';
import { notify } from '../notify';
import { newToken } from '../security';
import { requireUser, sessionUser } from '../session';
import { readText } from '../validate';

/**
 * Sign-ups for a session. The organiser opens a link; a signed-in account takes a seat, or a place on the waiting list.
 * Who is confirmed is a function of the order of the sign-ups and of the capacity (the first `capacity` are confirmed),
 * so raising the capacity, lowering it, or somebody leaving all go through one function, `rebalance`. The number of places is
 * `signupSeats`: the limit of sign-ups of the session, and never more than the places of the session that nobody else has taken.
 * A confirmed account is a participant of the session (a row of `session_participants`), so the session shows in their
 * calendar and in their statistics like any other; a waiting one is not.
 */

export type SignupStatus = 'confirmed' | 'waiting';

interface SessionRow {
  id: string;
  owner_id: string;
  campaign_name: string | null;
  title: string;
  description: string;
  system_name: string | null;
  date: string;
  time: string | null;
  duration_min: number | null;
  status: 'planned' | 'played' | 'cancelled';
  capacity: number | null;
  signup_capacity: number | null;
  signup_token: string | null;
  visibility: string;
  updated_at: string;
  owner_name: string | null;
}

const SELECT = `SELECT s.id, s.owner_id, c.name AS campaign_name, s.title, s.description, sy.name AS system_name, s.date, s.time, s.duration_min,
                       s.status, s.capacity, s.signup_capacity, s.signup_token, s.visibility, s.updated_at, u.display_name AS owner_name
                FROM sessions_log s
                LEFT JOIN campaigns c ON c.id = s.campaign_id
                LEFT JOIN systems sy ON sy.id = COALESCE(c.system_id, s.system_id)
                JOIN users u ON u.id = s.owner_id`;

/** "Campaign: Session", only the campaign, only the title; empty for a one-shot with no title (the web app writes its own word). */
export const sessionLabel = (s: { campaign_name: string | null; title: string }): string =>
  s.campaign_name ? (s.title ? `${s.campaign_name}: ${s.title}` : s.campaign_name) : s.title;

const displayName = (u: UserRow): string => u.display_name || '';

interface SignupRow {
  id: number;
  user_id: string;
  name: string;
  status: SignupStatus;
  created_at: string;
  avatar_at?: string | null;
}

const signupsOf = (app: App, sessionId: string): SignupRow[] =>
  all<SignupRow>(
    app.db,
    'SELECT g.id, g.user_id, g.name, g.status, g.created_at, u.avatar_at FROM session_signups g JOIN users u ON u.id = g.user_id WHERE g.session_id = ? ORDER BY g.id',
    sessionId,
  );

/** The person is a participant of the session exactly while they are confirmed. */
function seat(app: App, sessionId: string, userId: string, name: string): void {
  if (!one(app.db, 'SELECT 1 AS x FROM session_participants WHERE session_id = ? AND user_id = ?', sessionId, userId)) {
    run(app.db, "INSERT INTO session_participants (session_id, user_id, name, role) VALUES (?, ?, ?, 'player')", sessionId, userId, name);
  }
}
const unseat = (app: App, sessionId: string, userId: string): void => {
  run(app.db, "DELETE FROM session_participants WHERE session_id = ? AND user_id = ? AND role = 'player'", sessionId, userId);
};

/** The players of a session that are not there through the sign-ups (invited, typed in, members of its campaign) and those who are. */
export function playersOf(app: App, sessionId: string): { others: number; confirmed: number } {
  const rows = one<{ n: number }>(
    app.db,
    `SELECT COUNT(*) AS n FROM session_participants p
     WHERE p.session_id = ? AND p.role = 'player'
       AND (p.user_id IS NULL OR (p.user_id NOT IN (SELECT user_id FROM session_signups WHERE session_id = p.session_id)
                                  AND p.user_id NOT IN (SELECT user_id FROM session_absences WHERE session_id = p.session_id)))`,
    sessionId,
  )?.n ?? 0;
  // a member of the campaign is in each of its sessions, with no row of their own
  const viaCampaign = one<{ n: number }>(
    app.db,
    `SELECT COUNT(*) AS n FROM campaign_members m JOIN sessions_log s ON s.campaign_id = m.campaign_id
     WHERE s.id = ? AND m.role = 'player' AND m.user_id IS NOT NULL
       AND m.user_id NOT IN (SELECT user_id FROM session_participants WHERE session_id = s.id AND user_id IS NOT NULL)
       AND m.user_id NOT IN (SELECT user_id FROM session_signups WHERE session_id = s.id)
       AND m.user_id NOT IN (SELECT user_id FROM session_absences WHERE session_id = s.id)`,
    sessionId,
  )?.n ?? 0;
  const confirmed = one<{ n: number }>(app.db, "SELECT COUNT(*) AS n FROM session_signups WHERE session_id = ? AND status = 'confirmed'", sessionId)?.n ?? 0;
  return { others: rows + viaCampaign, confirmed };
}

/**
 * The places that sign-ups can take, null = no limit. With a limit of sign-ups of its own, that number, but no more than what is left
 * of the limit of the session after the others (a session of 4 with 3 invited has one place for the link, whatever the limit says).
 * With no limit of sign-ups the limit of the session counts for the sign-ups alone, as it did before there were two.
 */
export function signupSeats(app: App, s: { id: string; capacity: number | null; signup_capacity: number | null }): number | null {
  if (s.signup_capacity === null) return s.capacity;
  if (s.capacity === null) return s.signup_capacity;
  return Math.max(0, Math.min(s.signup_capacity, s.capacity - playersOf(app, s.id).others));
}

/**
 * Makes the statuses agree with the order and the capacity, and tells the people whose place changed. Call it after a sign-up was
 * removed and after the capacity changed; a new sign-up is inserted with the right status and does not need it.
 */
export function rebalance(app: App, sessionId: string): void {
  const s = one<SessionRow>(app.db, `${SELECT} WHERE s.id = ?`, sessionId);
  if (!s) return;
  const seats = signupSeats(app, s);
  signupsOf(app, sessionId).forEach((row, i) => {
    const want: SignupStatus = seats === null || i < seats ? 'confirmed' : 'waiting';
    if (want === 'confirmed') seat(app, sessionId, row.user_id, row.name);
    else unseat(app, sessionId, row.user_id);
    if (want !== row.status) {
      run(app.db, 'UPDATE session_signups SET status = ? WHERE id = ?', want, row.id);
      notify(app, [row.user_id], want === 'confirmed' ? 'signup_promoted' : 'signup_waitlisted', {
        sessionId,
        session: sessionLabel(s),
        date: s.date,
        time: s.time,
        token: s.signup_token,
      });
    }
  });
}

/** Takes the account out of every sign-up (it is being deleted): their seats go to the next in line. Call inside a transaction. */
export function leaveAll(app: App, userId: string): void {
  const sessions = all<{ session_id: string }>(app.db, 'SELECT session_id FROM session_signups WHERE user_id = ?', userId);
  for (const { session_id } of sessions) {
    unseat(app, session_id, userId);
    run(app.db, 'DELETE FROM session_signups WHERE session_id = ? AND user_id = ?', session_id, userId);
    rebalance(app, session_id);
  }
}

export interface SignupInfo {
  /** The sign-up link's token while sign-ups are open, else null. */
  token: string | null;
  /** Listed on the page of open sessions, for every signed-in account (otherwise only people with the link get in). */
  public: boolean;
  /** The limit of players of the session, as typed. */
  capacity: number | null;
  /** The limit of sign-ups, as typed. */
  signupCapacity: number | null;
  /** The places sign-ups can really take now (`signupSeats`), null = no limit. */
  seats: number | null;
  /** Players of the session in all: those who came through the sign-ups and the others. */
  players: number;
  confirmed: number;
  waiting: number;
  entries: { id: number; userId: string; avatarVersion: string | null; name: string; status: SignupStatus; createdAt: string }[];
}

/** What the organiser sees: the link and everybody who signed up, in order. */
export function signupInfo(app: App, sessionId: string): SignupInfo {
  const s = one<{ id: string; capacity: number | null; signup_capacity: number | null; signup_token: string | null; visibility: string }>(
    app.db,
    'SELECT id, capacity, signup_capacity, signup_token, visibility FROM sessions_log WHERE id = ?',
    sessionId,
  );
  const rows = signupsOf(app, sessionId);
  const { others, confirmed: seated } = playersOf(app, sessionId);
  return {
    token: s?.signup_token ?? null,
    public: s?.signup_token != null && s.visibility === 'public',
    capacity: s?.capacity ?? null,
    signupCapacity: s?.signup_capacity ?? null,
    seats: s ? signupSeats(app, s) : null,
    players: others + seated,
    confirmed: rows.filter((x) => x.status === 'confirmed').length,
    waiting: rows.filter((x) => x.status === 'waiting').length,
    entries: rows.map((x) => ({ id: x.id, userId: x.user_id, avatarVersion: x.avatar_at ?? null, name: x.name, status: x.status, createdAt: x.created_at })),
  };
}

/** The own sign-up of a user is cancelled; the first on the waiting list moves up. */
function cancelOwn(app: App, s: SessionRow, user: UserRow): void {
  tx(app.db, () => {
    const mine = one<SignupRow>(app.db, 'SELECT id, user_id, name, status, created_at FROM session_signups WHERE session_id = ? AND user_id = ?', s.id, user.id);
    if (!mine) throw new HttpError(404, 'not_found');
    unseat(app, s.id, user.id);
    run(app.db, 'DELETE FROM session_signups WHERE id = ?', mine.id);
    rebalance(app, s.id);
    notify(app, [s.owner_id], 'signup_cancelled', { sessionId: s.id, session: sessionLabel(s), name: mine.name || displayName(user) });
  });
}

export function registerSignupRoutes(r: Router, app: App) {
  const write = (user: UserRow) => limit(app, `write:${user.id}`, 600, HOUR);

  const owned = (user: UserRow, id: string): SessionRow => {
    const row = one<SessionRow>(app.db, `${SELECT} WHERE s.id = ? AND s.owner_id = ?`, id, user.id);
    if (!row) throw new HttpError(404, 'not_found');
    return row;
  };

  // ---------- the organiser ----------

  /** Opens sign-ups (makes the link) or, with `renew`, replaces the link with a new one. Only a planned session can be open. */
  r.add('POST', '/api/sessions/:id/signup-link', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const s = owned(user, ctx.params['id'] ?? '');
    if (s.status !== 'planned') throw new HttpError(409, 'session_not_planned');
    const body = ctx.object();
    const renew = body['renew'] === true;
    if (body['public'] !== undefined && typeof body['public'] !== 'boolean') throw new HttpError(400, 'invalid_body');
    // `public` says who may find the link: true = listed for every signed-in account, false = only those who were given it.
    // Left out, the choice stays as it was (a new link starts as link only).
    const visibility = typeof body['public'] === 'boolean' ? (body['public'] ? 'public' : 'link') : s.signup_token ? s.visibility : 'link';
    if (!s.signup_token || renew) {
      run(app.db, 'UPDATE sessions_log SET signup_token = ?, visibility = ?, updated_at = ? WHERE id = ?', newToken(), visibility, nowIso(), s.id);
    } else if (visibility !== s.visibility) {
      run(app.db, 'UPDATE sessions_log SET visibility = ?, updated_at = ? WHERE id = ?', visibility, nowIso(), s.id);
    }
    ctx.json(200, { signup: signupInfo(app, s.id) });
  });

  /** Closes sign-ups: the link stops working. Those who signed up stay. */
  r.add('DELETE', '/api/sessions/:id/signup-link', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const s = owned(user, ctx.params['id'] ?? '');
    run(app.db, "UPDATE sessions_log SET signup_token = NULL, visibility = 'private', updated_at = ? WHERE id = ?", nowIso(), s.id);
    ctx.json(200, { signup: signupInfo(app, s.id) });
  });

  r.add('DELETE', '/api/sessions/:id/signups/:signupId', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const s = owned(user, ctx.params['id'] ?? '');
    const sid = Number(ctx.params['signupId']);
    tx(app.db, () => {
      const row = Number.isInteger(sid) ? one<SignupRow>(app.db, 'SELECT id, user_id, name, status, created_at FROM session_signups WHERE id = ? AND session_id = ?', sid, s.id) : undefined;
      if (!row) throw new HttpError(404, 'not_found');
      unseat(app, s.id, row.user_id);
      run(app.db, 'DELETE FROM session_signups WHERE id = ?', row.id);
      rebalance(app, s.id);
      notify(app, [row.user_id], 'signup_removed', { sessionId: s.id, session: sessionLabel(s), date: s.date, time: s.time });
    });
    ctx.json(200, { signup: signupInfo(app, s.id) });
  });

  // ---------- somebody who signed up ----------

  /** Cancels the own sign-up, also when the link has been closed since. */
  r.add('DELETE', '/api/sessions/:id/my-signup', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const s = one<SessionRow>(app.db, `${SELECT} WHERE s.id = ?`, ctx.params['id'] ?? '');
    if (!s) throw new HttpError(404, 'not_found');
    cancelOwn(app, s, user);
    ctx.empty();
  });

  // ---------- the list of open sessions ----------

  /**
   * The sessions whose organisers chose to list them: planned, from today on, with sign-ups open. Visible to everybody, signed in or not.
   * The token of each is part of the answer, as the link itself would be. Only the organiser's display name is shown, never an address.
   */
  r.add('GET', '/api/open', (ctx) => {
    // anybody may look, signed in or not: a session is listed only because its organiser ticked the box, and the list holds no names
    // of the people who signed up. A visitor gets no "mine", no "own" and no sign-ups of their own: those need an account.
    const user = sessionUser(app, ctx);
    limit(app, user ? `openlist:user:${user.id}` : `openlist:ip:${ctx.ip}`, 300, HOUR);
    const today = new Date().toISOString().slice(0, 10);
    const rows = all<SessionRow>(
      app.db,
      `${SELECT} WHERE s.signup_token IS NOT NULL AND s.visibility = 'public' AND s.status = 'planned' AND s.date >= ? ORDER BY s.date, COALESCE(s.time, '') LIMIT 200`,
      today,
    );
    // where the viewer stands in sessions of other people they signed up for, listed or not: a place on a waiting list shows nowhere else
    const mine = !user ? [] : all<SessionRow & { signup_id: number; signup_status: SignupStatus }>(
      app.db,
      `SELECT s.id, s.owner_id, c.name AS campaign_name, s.title, s.description, sy.name AS system_name, s.date, s.time, s.duration_min,
              s.status, s.capacity, s.signup_capacity, s.signup_token, s.visibility, s.updated_at, u.display_name AS owner_name, g.id AS signup_id, g.status AS signup_status
       FROM session_signups g
       JOIN sessions_log s ON s.id = g.session_id
       LEFT JOIN campaigns c ON c.id = s.campaign_id
       LEFT JOIN systems sy ON sy.id = COALESCE(c.system_id, s.system_id)
       JOIN users u ON u.id = s.owner_id
       WHERE g.user_id = ? AND s.owner_id != ? AND s.status = 'planned' AND s.date >= ?
       ORDER BY s.date, COALESCE(s.time, '') LIMIT 200`,
      user.id,
      user.id,
      today,
    );
    ctx.json(200, {
      signedIn: user !== null,
      mySignups: mine.map((s) => {
        const people = signupsOf(app, s.id);
        const confirmed = people.filter((x) => x.status === 'confirmed').length;
        return {
          sessionId: s.signup_status === 'confirmed' ? s.id : null,
          token: s.signup_token,
          campaignName: s.campaign_name,
          title: s.title,
          systemName: s.system_name,
          date: s.date,
          time: s.time,
          durationMin: s.duration_min,
          organiser: s.owner_name ?? '',
          status: s.signup_status,
          position: s.signup_status === 'waiting' ? people.filter((x) => x.status === 'waiting' && x.id <= s.signup_id).length : null,
          capacity: signupSeats(app, s),
          confirmed,
        };
      }),
      sessions: rows.map((s) => {
        const people = signupsOf(app, s.id);
        const confirmed = people.filter((x) => x.status === 'confirmed').length;
        const mine = user ? people.find((x) => x.user_id === user.id) : undefined;
        const seats = signupSeats(app, s);
        return {
          token: s.signup_token,
          campaignName: s.campaign_name,
          title: s.title,
          systemName: s.system_name,
          date: s.date,
          time: s.time,
          durationMin: s.duration_min,
          organiser: s.owner_name ?? '',
          capacity: seats,
          confirmed,
          waiting: people.length - confirmed,
          seatsLeft: seats === null ? null : Math.max(0, seats - confirmed),
          own: user !== null && s.owner_id === user.id,
          mine: mine ? mine.status : null,
        };
      }),
    });
  });

  // ---------- the page behind the link ----------

  const byToken = (token: string): SessionRow => {
    const row = token.length >= 20 && token.length <= 100 ? one<SessionRow>(app.db, `${SELECT} WHERE s.signup_token = ?`, token) : undefined;
    if (!row) throw new HttpError(404, 'invalid_signup_link');
    return row;
  };

  /** What anybody holding the link sees. The names of the others stay with the organiser: only the numbers are shown. */
  const openView = (s: SessionRow, viewer: UserRow | null) => {
    const rows = signupsOf(app, s.id);
    const confirmed = rows.filter((x) => x.status === 'confirmed').length;
    const mine = viewer ? rows.find((x) => x.user_id === viewer.id) : undefined;
    const waitingPosition = mine?.status === 'waiting' ? rows.filter((x) => x.status === 'waiting' && x.id <= mine.id).length : null;
    const seats = signupSeats(app, s);
    return {
      session: {
        campaignName: s.campaign_name,
        title: s.title,
        description: s.description,
        systemName: s.system_name,
        date: s.date,
        time: s.time,
        durationMin: s.duration_min,
        status: s.status,
        capacity: seats,
        organiser: s.owner_name ?? '',
      },
      open: s.status === 'planned',
      confirmed,
      waiting: rows.length - confirmed,
      seatsLeft: seats === null ? null : Math.max(0, seats - confirmed),
      signedIn: viewer !== null,
      own: viewer?.id === s.owner_id,
      needsName: viewer !== null && displayName(viewer) === '',
      mine: mine ? { status: mine.status, position: waitingPosition } : null,
    };
  };

  r.add('GET', '/api/open/:token', (ctx) => {
    limit(app, `open:ip:${ctx.ip}`, 300, HOUR);
    const s = byToken(ctx.params['token'] ?? '');
    ctx.json(200, openView(s, sessionUser(app, ctx)));
  });

  r.add('POST', '/api/open/:token/signup', (ctx) => {
    const user = requireUser(app, ctx);
    limit(app, `signup:user:${user.id}`, 60, HOUR);
    limit(app, `signup:ip:${ctx.ip}`, 120, HOUR);
    const s = byToken(ctx.params['token'] ?? '');
    if (s.owner_id === user.id) throw new HttpError(409, 'own_session');
    if (s.status !== 'planned') throw new HttpError(409, 'session_not_planned');
    const name = readText(ctx.object()['name'], 40, 'invalid_name') || displayName(user);
    if (name === '') throw new HttpError(400, 'name_required');
    tx(app.db, () => {
      if (one(app.db, 'SELECT 1 AS x FROM session_signups WHERE session_id = ? AND user_id = ?', s.id, user.id)) return;
      const taken = one<{ n: number }>(app.db, "SELECT COUNT(*) AS n FROM session_signups WHERE session_id = ? AND status = 'confirmed'", s.id)?.n ?? 0;
      const seats = signupSeats(app, s);
      const status: SignupStatus = seats === null || taken < seats ? 'confirmed' : 'waiting';
      run(app.db, 'INSERT INTO session_signups (session_id, user_id, name, status, created_at) VALUES (?, ?, ?, ?, ?)', s.id, user.id, name, status, nowIso());
      if (status === 'confirmed') seat(app, s.id, user.id, name);
      notify(app, [s.owner_id], 'signup_new', { sessionId: s.id, session: sessionLabel(s), name, status });
    });
    ctx.json(200, openView(s, user));
  });

  r.add('DELETE', '/api/open/:token/signup', (ctx) => {
    const user = requireUser(app, ctx);
    limit(app, `signup:user:${user.id}`, 60, HOUR);
    const s = byToken(ctx.params['token'] ?? '');
    cancelOwn(app, s, user);
    ctx.json(200, openView(s, user));
  });

  /** The .ics of the session for somebody who has the link (they may not see the session otherwise). */
  r.add('GET', '/api/open/:token/ics', (ctx) => {
    limit(app, `open:ip:${ctx.ip}`, 300, HOUR);
    const s = byToken(ctx.params['token'] ?? '');
    sendIcs(ctx, app, [s]);
  });
}

/** Writes the answer of an .ics export: ASCII file name, no caching (the data can change). */
export function sendIcs(ctx: Ctx, app: App, sessions: SessionRow[], file = `erpegownik-${sessions[0]?.date ?? 'sessions'}.ics`): void {
  const host = new URL(app.config.baseUrl).host;
  const body = buildCalendar(
    sessions.map((s) => ({
      id: s.id,
      summary: sessionLabel(s) || 'RPG',
      description: [s.description, s.system_name ?? ''].filter(Boolean).join('\n'),
      date: s.date,
      time: s.time,
      durationMin: s.duration_min,
      status: s.status,
      updatedAt: s.updated_at,
    })),
    host,
  );
  ctx.bytes(200, Buffer.from(body, 'utf8'), 'text/calendar; charset=utf-8', {
    'Content-Disposition': `attachment; filename="${file.replace(/[^\w.-]/g, '_')}"`,
    'Cache-Control': 'no-store',
  });
}

export { SELECT as SESSION_ICS_SELECT };
export type { SessionRow as IcsSessionRow };
