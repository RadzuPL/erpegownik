import { randomUUID } from 'node:crypto';
import { HOUR, limit, type App } from '../context';
import { MEMBER_CAMPAIGN, runsSession, VISIBLE_SESSION, visibleParams } from '../access';
import { all, nowIso, one, run, tx, type UserRow } from '../db';
import { HttpError, type Ctx, type Router } from '../http';
import { requireUser } from '../session';
import { dropSharedOf } from '../shared-cards';
import { announcementsOf, inviteOf } from './groups';
import { rebalance, signupInfo } from './signups';
import {
  CAMPAIGN_STATUSES,
  readDate,
  readEnum,
  readId,
  readInt,
  readPeople,
  readText,
  readTime,
  SESSION_STATUSES,
  type Person,
  type PersonRole,
} from '../validate';

/** Caps that keep an open registration from filling the disk (a long-running table of one user is far below them). */
export const MAX = { systems: 100, campaigns: 500, sessions: 20000 };

interface SessionRow {
  id: string;
  owner_id: string;
  campaign_id: string | null;
  campaign_name: string | null;
  system_id: string | null;
  system_name: string | null;
  date: string;
  time: string | null;
  duration_min: number | null;
  status: 'planned' | 'played' | 'cancelled';
  title: string;
  description: string;
  capacity: number | null;
  signup_capacity: number | null;
}

interface PersonRow {
  id: number;
  owner_key: string;
  user_id: string | null;
  name: string;
  display_name: string | null;
  alias: string | null;
  role: PersonRole;
}

/** An account taking part, as the others see it: a name the person gave in the campaign, else their display name, else nothing. */
export interface Member {
  id: number;
  name: string;
  role: PersonRole;
}

interface CampaignRow {
  id: string;
  owner_id: string;
  name: string;
  system_id: string | null;
  system_name: string | null;
  description: string;
  status: 'active' | 'paused' | 'finished';
  created_at: string;
  transfer_to: string | null;
}

const SESSION_SELECT = `
  SELECT s.id, s.owner_id, s.campaign_id, c.name AS campaign_name, COALESCE(c.system_id, s.system_id) AS system_id, sy.name AS system_name, s.date, s.time,
         s.duration_min, s.status, s.title, s.description, s.capacity, s.signup_capacity
  FROM sessions_log s
  LEFT JOIN campaigns c ON c.id = s.campaign_id
  LEFT JOIN systems sy ON sy.id = COALESCE(c.system_id, s.system_id)`;

export function registerDiaryRoutes(r: Router, app: App) {
  const write = (user: UserRow) => limit(app, `write:${user.id}`, 600, HOUR);

  const count = (sql: string, ...p: string[]): number => one<{ n: number }>(app.db, sql, ...p)?.n ?? 0;

  // ---------- systems ----------

  /** A system the user may use: one of their own (there is no shared list). */
  const systemUsable = (user: UserRow, id: string | null): string | null => {
    if (id === null) return null;
    const row = one<{ id: string }>(app.db, 'SELECT id FROM systems WHERE id = ? AND created_by = ?', id, user.id);
    if (!row) throw new HttpError(400, 'invalid_system');
    return row.id;
  };

  r.add('GET', '/api/systems', (ctx) => {
    const user = requireUser(app, ctx);
    const rows = all<{ id: string; name: string }>(app.db, 'SELECT id, name FROM systems WHERE created_by = ? ORDER BY name COLLATE NOCASE', user.id);
    ctx.json(200, { systems: rows });
  });

  r.add('POST', '/api/systems', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const name = readText(ctx.object()['name'], 60, 'invalid_name', { required: true });
    if (count('SELECT COUNT(*) AS n FROM systems WHERE created_by = ?', user.id) >= MAX.systems) throw new HttpError(409, 'too_many');
    const clash = one(app.db, 'SELECT 1 AS x FROM systems WHERE name = ? COLLATE NOCASE AND created_by = ?', name, user.id);
    if (clash) throw new HttpError(409, 'name_taken');
    const id = randomUUID();
    run(app.db, 'INSERT INTO systems (id, name, created_by) VALUES (?, ?, ?)', id, name, user.id);
    ctx.json(201, { system: { id, name } });
  });

  r.add('PUT', '/api/systems/:id', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const id = ctx.params['id'] ?? '';
    const row = one<{ id: string }>(app.db, 'SELECT id FROM systems WHERE id = ? AND created_by = ?', id, user.id);
    if (!row) throw new HttpError(404, 'not_found');
    const name = readText(ctx.object()['name'], 60, 'invalid_name', { required: true });
    const taken = one<{ x: number }>(
      app.db,
      'SELECT 1 AS x FROM systems WHERE name = ? COLLATE NOCASE AND id <> ? AND created_by = ?',
      name, id, user.id,
    );
    if (taken) throw new HttpError(409, 'name_taken');
    run(app.db, 'UPDATE systems SET name = ? WHERE id = ?', name, id);
    ctx.json(200, { system: { id, name } });
  });

  r.add('DELETE', '/api/systems/:id', (ctx) => {
    const user = requireUser(app, ctx);
    const id = ctx.params['id'] ?? '';
    const row = one<{ id: string }>(app.db, 'SELECT id FROM systems WHERE id = ? AND created_by = ?', id, user.id);
    if (!row) throw new HttpError(404, 'not_found');
    const used =
      count('SELECT COUNT(*) AS n FROM campaigns WHERE system_id = ?', id) + count('SELECT COUNT(*) AS n FROM sessions_log WHERE system_id = ?', id);
    if (used > 0) throw new HttpError(409, 'in_use');
    run(app.db, 'DELETE FROM systems WHERE id = ?', id);
    ctx.empty();
  });

  // ---------- people (campaign members and session participants) ----------

  /**
   * The people of one session or campaign. `people` are the names typed in by hand (the owner edits them), `members` the other accounts
   * (they come in through an invitation or a poll and are never touched by a save of the form), `myRole` is the role of the viewer.
   */
  const peopleOf = (table: 'session_participants' | 'campaign_members', key: 'session_id' | 'campaign_id', ids: string[], userId: string) => {
    const byId = new Map<string, { people: Person[]; members: Member[]; myRole: PersonRole; hasMe: boolean }>();
    for (const id of ids) byId.set(id, { people: [], members: [], myRole: 'player', hasMe: false });
    if (ids.length === 0) return byId;
    // for a session an account is called what it is called in the campaign of that session
    const alias =
      table === 'session_participants'
        ? `(SELECT cm.name FROM campaign_members cm JOIN sessions_log sl ON sl.campaign_id = cm.campaign_id WHERE sl.id = t.session_id AND cm.user_id = t.user_id)`
        : 'NULL';
    const rows = all<PersonRow>(
      app.db,
      `SELECT t.id, t.${key} AS owner_key, t.user_id, t.name, u.display_name, ${alias} AS alias, t.role
       FROM ${table} t LEFT JOIN users u ON u.id = t.user_id WHERE t.${key} IN (${ids.map(() => '?').join(',')}) ORDER BY t.id`,
      ...ids,
    );
    for (const p of rows) {
      const entry = byId.get(p.owner_key);
      if (!entry) continue;
      if (p.user_id === userId) {
        entry.myRole = p.role;
        entry.hasMe = true;
      } else if (p.user_id === null) entry.people.push({ name: p.name, role: p.role });
      else entry.members.push({ id: p.id, name: p.name || p.alias || p.display_name || '', role: p.role });
    }
    return byId;
  };

  /** Saves the form: the owner's own role and the names typed in. The accounts (members) stay as they are. */
  const replacePeople = (table: 'session_participants' | 'campaign_members', key: 'session_id' | 'campaign_id', id: string, user: UserRow, myRole: PersonRole, people: Person[]) => {
    const mine = one<{ id: number }>(app.db, `SELECT id FROM ${table} WHERE ${key} = ? AND user_id = ?`, id, user.id);
    if (mine) run(app.db, `UPDATE ${table} SET role = ? WHERE id = ?`, myRole, mine.id);
    else run(app.db, `INSERT INTO ${table} (${key}, user_id, name, role) VALUES (?, ?, '', ?)`, id, user.id, myRole);
    // a game master who becomes a player of their campaign no longer answers for a shared card of it (see `dropSharedOf`)
    if (table === 'campaign_members' && myRole !== 'gm') dropSharedOf(app, id, user.id);
    run(app.db, `DELETE FROM ${table} WHERE ${key} = ? AND user_id IS NULL`, id);
    for (const p of people) run(app.db, `INSERT INTO ${table} (${key}, user_id, name, role) VALUES (?, NULL, ?, ?)`, id, p.name, p.role);
  };

  // ---------- campaigns ----------

  const campaignView = (user: UserRow, rows: CampaignRow[]) => {
    const people = peopleOf('campaign_members', 'campaign_id', rows.map((c) => c.id), user.id);
    const totals = new Map(
      all<{ campaign_id: string; played: number; planned: number; cancelled: number; first: string | null; last: string | null }>(
        app.db,
        `SELECT campaign_id,
                SUM(status = 'played') AS played, SUM(status = 'planned') AS planned, SUM(status = 'cancelled') AS cancelled,
                MIN(CASE WHEN status = 'played' THEN date END) AS first, MAX(CASE WHEN status = 'played' THEN date END) AS last
         FROM sessions_log WHERE campaign_id IN (${rows.map(() => '?').join(',') || "''"}) GROUP BY campaign_id`,
        ...rows.map((c) => c.id),
      ).map((t) => [t.campaign_id, t]),
    );
    // the member row of the organiser, so that the others can tell who runs the campaign
    const ownerRows = new Map(
      all<{ campaign_id: string; id: number }>(
        app.db,
        `SELECT m.campaign_id, m.id FROM campaign_members m JOIN campaigns c ON c.id = m.campaign_id AND c.owner_id = m.user_id
         WHERE m.campaign_id IN (${rows.map(() => '?').join(',') || "''"})`,
        ...rows.map((c) => c.id),
      ).map((o) => [o.campaign_id, o.id]),
    );
    // an offer to hand the campaign over: the owner sees to whom (the member's row), the one it is offered to sees that it is theirs to answer
    const offered = new Map(
      all<{ campaign_id: string; id: number }>(
        app.db,
        `SELECT m.campaign_id, m.id FROM campaign_members m JOIN campaigns c ON c.id = m.campaign_id AND c.transfer_to = m.user_id
         WHERE m.campaign_id IN (${rows.map(() => '?').join(',') || "''"})`,
        ...rows.map((c) => c.id),
      ).map((o) => [o.campaign_id, o.id]),
    );
    return rows.map((c) => {
      const p = people.get(c.id)!;
      const t = totals.get(c.id);
      return {
        id: c.id,
        name: c.name,
        systemId: c.system_id,
        systemName: c.system_name,
        description: c.description,
        status: c.status,
        mine: c.owner_id === user.id,
        myRole: p.myRole,
        // the owner and the game masters write announcements; the game masters read the sheets of the players
        canRun: c.owner_id === user.id || p.myRole === 'gm',
        transferTo: c.owner_id === user.id ? (offered.get(c.id) ?? null) : null,
        offeredToMe: c.transfer_to === user.id,
        people: p.people,
        members: p.members.map((m) => ({ ...m, owner: m.id === ownerRows.get(c.id) })),
        played: t?.played ?? 0,
        planned: t?.planned ?? 0,
        cancelled: t?.cancelled ?? 0,
        firstPlayed: t?.first ?? null,
        lastPlayed: t?.last ?? null,
      };
    });
  };

  const CAMPAIGN_SELECT = `
    SELECT c.id, c.owner_id, c.name, c.system_id, sy.name AS system_name, c.description, c.status, c.created_at, c.transfer_to
    FROM campaigns c LEFT JOIN systems sy ON sy.id = c.system_id`;

  const ownedCampaign = (user: UserRow, id: string): CampaignRow => {
    const row = one<CampaignRow>(app.db, `${CAMPAIGN_SELECT} WHERE c.id = ? AND c.owner_id = ?`, id, user.id);
    if (!row) throw new HttpError(404, 'not_found');
    return row;
  };

  /** A campaign the user belongs to: their own or one they were invited to (read only). */
  const visibleCampaign = (user: UserRow, id: string): CampaignRow => {
    const row = one<CampaignRow>(app.db, `${CAMPAIGN_SELECT} WHERE c.id = ? AND ${MEMBER_CAMPAIGN}`, id, user.id);
    if (!row) throw new HttpError(404, 'not_found');
    return row;
  };

  const readCampaign = (user: UserRow, ctx: Ctx) => {
    const b = ctx.object();
    return {
      name: readText(b['name'], 80, 'invalid_name', { required: true }),
      systemId: systemUsable(user, readId(b['systemId'], 'invalid_system')),
      description: readText(b['description'], 2000, 'invalid_description', { multiline: true }),
      status: readEnum(b['status'], CAMPAIGN_STATUSES, 'invalid_status', 'active'),
      myRole: readEnum(b['myRole'], ['player', 'gm'] as const, 'invalid_role', 'player'),
      people: readPeople(b['people']),
    };
  };

  r.add('GET', '/api/campaigns', (ctx) => {
    const user = requireUser(app, ctx);
    const rows = all<CampaignRow>(app.db, `${CAMPAIGN_SELECT} WHERE ${MEMBER_CAMPAIGN} ORDER BY c.created_at DESC`, user.id);
    ctx.json(200, { campaigns: campaignView(user, rows) });
  });

  r.add('POST', '/api/campaigns', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const c = readCampaign(user, ctx);
    if (count('SELECT COUNT(*) AS n FROM campaigns WHERE owner_id = ?', user.id) >= MAX.campaigns) throw new HttpError(409, 'too_many');
    const id = randomUUID();
    tx(app.db, () => {
      run(app.db, 'INSERT INTO campaigns (id, owner_id, name, system_id, description, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', id, user.id, c.name, c.systemId, c.description, c.status, nowIso());
      replacePeople('campaign_members', 'campaign_id', id, user, c.myRole, c.people);
    });
    ctx.json(201, { campaign: campaignView(user, [ownedCampaign(user, id)])[0] });
  });

  r.add('GET', '/api/campaigns/:id', (ctx) => {
    const user = requireUser(app, ctx);
    const row = visibleCampaign(user, ctx.params['id'] ?? '');
    const sessions = all<SessionRow>(app.db, `${SESSION_SELECT} WHERE s.campaign_id = ? ORDER BY s.date DESC, COALESCE(s.time, '') DESC`, row.id);
    ctx.json(200, {
      campaign: campaignView(user, [row])[0],
      sessions: sessionView(user, sessions),
      announcements: announcementsOf(app, 'campaign_id', row.id, user.id),
      invite: row.owner_id === user.id ? inviteOf(app, row.id) : null,
    });
  });

  r.add('PUT', '/api/campaigns/:id', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const row = ownedCampaign(user, ctx.params['id'] ?? '');
    const c = readCampaign(user, ctx);
    tx(app.db, () => {
      run(app.db, 'UPDATE campaigns SET name = ?, system_id = ?, description = ?, status = ? WHERE id = ?', c.name, c.systemId, c.description, c.status, row.id);
      // the sessions follow the system of their campaign
      if (c.systemId !== null) run(app.db, 'UPDATE sessions_log SET system_id = ? WHERE campaign_id = ?', c.systemId, row.id);
      replacePeople('campaign_members', 'campaign_id', row.id, user, c.myRole, c.people);
    });
    ctx.json(200, { campaign: campaignView(user, [ownedCampaign(user, row.id)])[0] });
  });

  /** `?sessions=delete` removes the sessions of the campaign too; by default they stay as one-shots (the history is kept). */
  r.add('DELETE', '/api/campaigns/:id', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const row = ownedCampaign(user, ctx.params['id'] ?? '');
    tx(app.db, () => {
      if (ctx.url.searchParams.get('sessions') === 'delete') run(app.db, 'DELETE FROM sessions_log WHERE owner_id = ? AND campaign_id = ?', user.id, row.id);
      run(app.db, 'DELETE FROM campaigns WHERE id = ?', row.id);
    });
    ctx.empty();
  });

  // ---------- sessions ----------

  function sessionView(user: UserRow, rows: SessionRow[]) {
    const people = peopleOf('session_participants', 'session_id', rows.map((s) => s.id), user.id);
    // somebody who sees a session only through its campaign has the role they have in the campaign
    const campaignIds = [...new Set(rows.map((s) => s.campaign_id).filter((x): x is string => x !== null))];
    const campaignRoles = new Map<string, PersonRole>();
    if (campaignIds.length > 0) {
      for (const m of all<{ campaign_id: string; role: PersonRole }>(
        app.db,
        `SELECT campaign_id, role FROM campaign_members WHERE user_id = ? AND campaign_id IN (${campaignIds.map(() => '?').join(',')})`,
        user.id,
        ...campaignIds,
      )) campaignRoles.set(m.campaign_id, m.role);
    }
    // the sessions the viewer was away from (they stay on the list, marked)
    const away = new Set(
      rows.length === 0
        ? []
        : all<{ session_id: string }>(app.db, `SELECT session_id FROM session_absences WHERE user_id = ? AND session_id IN (${rows.map(() => '?').join(',')})`, user.id, ...rows.map((s) => s.id)).map((a) => a.session_id),
    );
    return rows.map((s) => {
      const p = people.get(s.id)!;
      const myRole = p.hasMe ? p.myRole : (campaignRoles.get(s.campaign_id ?? '') ?? 'player');
      return {
        id: s.id,
        mine: s.owner_id === user.id,
        campaignId: s.campaign_id,
        campaignName: s.campaign_name,
        systemId: s.system_id,
        systemName: s.system_name,
        date: s.date,
        time: s.time,
        durationMin: s.duration_min,
        status: s.status,
        title: s.title,
        description: s.description,
        capacity: s.capacity,
        signupCapacity: s.signup_capacity,
        absent: away.has(s.id),
        myRole,
        people: p.people,
        members: p.members,
      };
    });
  }

  const ownedSession = (user: UserRow, id: string): SessionRow => {
    const row = one<SessionRow>(app.db, `${SESSION_SELECT} WHERE s.id = ? AND s.owner_id = ?`, id, user.id);
    if (!row) throw new HttpError(404, 'not_found');
    return row;
  };

  /** A session the user may see: their own, one of a campaign they belong to, or one they are listed in (read only). */
  const visibleSession = (user: UserRow, id: string): SessionRow => {
    const row = one<SessionRow>(app.db, `${SESSION_SELECT} WHERE s.id = ? AND ${VISIBLE_SESSION}`, id, ...visibleParams(user.id));
    if (!row) throw new HttpError(404, 'not_found');
    return row;
  };

  const readSession = (user: UserRow, ctx: Ctx) => {
    const b = ctx.object();
    const campaignId = readId(b['campaignId'], 'invalid_campaign');
    let campaign: { id: string; system_id: string | null } | undefined;
    if (campaignId !== null) {
      campaign = one<{ id: string; system_id: string | null }>(app.db, 'SELECT id, system_id FROM campaigns WHERE id = ? AND owner_id = ?', campaignId, user.id);
      if (!campaign) throw new HttpError(400, 'invalid_campaign');
    }
    // a session of a campaign has the system of its campaign (what is sent is ignored); a one-shot, or a session of a campaign with no system, has its own
    const systemId = campaign?.system_id ?? systemUsable(user, readId(b['systemId'], 'invalid_system'));
    let myRole: PersonRole | undefined;
    if (b['myRole'] !== undefined) myRole = readEnum(b['myRole'], ['player', 'gm'] as const, 'invalid_role');
    if (myRole === undefined && campaign) {
      myRole = one<{ role: PersonRole }>(app.db, 'SELECT role FROM campaign_members WHERE campaign_id = ? AND user_id = ?', campaign.id, user.id)?.role;
    }
    const capacity = readInt(b['capacity'], 1, 200, 'invalid_capacity');
    const signupCapacity = readInt(b['signupCapacity'], 1, 200, 'invalid_capacity');
    // the places offered to sign-ups are a part of the places of the session, never more
    if (capacity !== null && signupCapacity !== null && signupCapacity > capacity) throw new HttpError(400, 'signup_over_capacity');
    return {
      campaignId: campaign?.id ?? null,
      systemId,
      date: readDate(b['date']),
      time: readTime(b['time']),
      durationMin: readInt(b['durationMin'], 1, 1440, 'invalid_duration'),
      status: readEnum(b['status'], SESSION_STATUSES, 'invalid_status', 'planned'),
      title: readText(b['title'], 120, 'invalid_title'),
      description: readText(b['description'], 4000, 'invalid_description', { multiline: true }),
      capacity,
      signupCapacity,
      myRole: myRole ?? 'player',
      people: readPeople(b['people']),
    };
  };

  r.add('GET', '/api/sessions', (ctx) => {
    const user = requireUser(app, ctx);
    const q = ctx.url.searchParams;
    const where = [VISIBLE_SESSION];
    const params: string[] = visibleParams(user.id);
    const from = q.get('from');
    const to = q.get('to');
    if (from) {
      where.push('s.date >= ?');
      params.push(readDate(from, 'invalid_range'));
    }
    if (to) {
      where.push('s.date <= ?');
      params.push(readDate(to, 'invalid_range'));
    }
    const campaign = q.get('campaign');
    if (campaign === 'none') where.push('s.campaign_id IS NULL');
    else if (campaign) {
      where.push('s.campaign_id = ?');
      params.push(campaign);
    }
    const system = q.get('system');
    if (system) {
      where.push('COALESCE(c.system_id, s.system_id) = ?');
      params.push(system);
    }
    const status = q.get('status');
    if (status) {
      where.push('s.status = ?');
      params.push(readEnum(status, SESSION_STATUSES, 'invalid_status'));
    }
    const order = q.get('order') === 'asc' ? 'ASC' : 'DESC';
    const rows = all<SessionRow>(app.db, `${SESSION_SELECT} WHERE ${where.join(' AND ')} ORDER BY s.date ${order}, COALESCE(s.time, '') ${order} LIMIT 1000`, ...params);
    ctx.json(200, { sessions: sessionView(user, rows) });
  });

  r.add('POST', '/api/sessions', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const s = readSession(user, ctx);
    if (count('SELECT COUNT(*) AS n FROM sessions_log WHERE owner_id = ?', user.id) >= MAX.sessions) throw new HttpError(409, 'too_many');
    const id = randomUUID();
    const now = nowIso();
    tx(app.db, () => {
      run(
        app.db,
        `INSERT INTO sessions_log (id, owner_id, campaign_id, system_id, date, time, duration_min, status, title, description, capacity, signup_capacity, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, user.id, s.campaignId, s.systemId, s.date, s.time, s.durationMin, s.status, s.title, s.description, s.capacity, s.signupCapacity, now, now,
      );
      replacePeople('session_participants', 'session_id', id, user, s.myRole, s.people);
    });
    ctx.json(201, { session: sessionView(user, [ownedSession(user, id)])[0] });
  });

  r.add('GET', '/api/sessions/:id', (ctx) => {
    const user = requireUser(app, ctx);
    const row = visibleSession(user, ctx.params['id'] ?? '');
    const mine = one<{ status: string }>(app.db, 'SELECT status FROM session_signups WHERE session_id = ? AND user_id = ?', row.id, user.id);
    ctx.json(200, {
      session: sessionView(user, [row])[0],
      announcements: announcementsOf(app, 'session_id', row.id, user.id),
      canAnnounce: runsSession(app, user.id, row.id),
      // the list of those who signed up is the organiser's alone
      signup: row.owner_id === user.id ? signupInfo(app, row.id) : null,
      mySignup: mine ? { status: mine.status } : null,
    });
  });

  r.add('PUT', '/api/sessions/:id', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const row = ownedSession(user, ctx.params['id'] ?? '');
    const s = readSession(user, ctx);
    tx(app.db, () => {
      run(
        app.db,
        `UPDATE sessions_log SET campaign_id = ?, system_id = ?, date = ?, time = ?, duration_min = ?, status = ?, title = ?, description = ?, capacity = ?, signup_capacity = ?, updated_at = ?
         WHERE id = ?`,
        s.campaignId, s.systemId, s.date, s.time, s.durationMin, s.status, s.title, s.description, s.capacity, s.signupCapacity, nowIso(), row.id,
      );
      replacePeople('session_participants', 'session_id', row.id, user, s.myRole, s.people);
      // a changed capacity moves people between the seats and the waiting list; the confirmed are seated again
      rebalance(app, row.id);
    });
    ctx.json(200, { session: sessionView(user, [ownedSession(user, row.id)])[0], signup: signupInfo(app, row.id) });
  });

  /** A quick change of the status alone (the "played" and "cancelled" buttons). */
  r.add('PATCH', '/api/sessions/:id', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const row = ownedSession(user, ctx.params['id'] ?? '');
    const status = readEnum(ctx.object()['status'], SESSION_STATUSES, 'invalid_status');
    run(app.db, 'UPDATE sessions_log SET status = ?, updated_at = ? WHERE id = ?', status, nowIso(), row.id);
    ctx.json(200, { session: sessionView(user, [ownedSession(user, row.id)])[0] });
  });

  r.add('DELETE', '/api/sessions/:id', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const row = ownedSession(user, ctx.params['id'] ?? '');
    run(app.db, 'DELETE FROM sessions_log WHERE id = ?', row.id);
    ctx.empty();
  });
}
