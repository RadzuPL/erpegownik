import { randomUUID } from 'node:crypto';
import { HOUR, limit, type App } from '../context';
import { all, nowIso, one, run, tx, type UserRow } from '../db';
import { HttpError, type Ctx, type Router } from '../http';
import { requireUser } from '../session';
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
const MAX = { systems: 100, campaigns: 500, sessions: 20000 };

interface SessionRow {
  id: string;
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
}

interface PersonRow {
  owner_key: string;
  user_id: string | null;
  name: string;
  role: PersonRole;
}

interface CampaignRow {
  id: string;
  name: string;
  system_id: string | null;
  system_name: string | null;
  description: string;
  status: 'active' | 'paused' | 'finished';
  created_at: string;
}

const SESSION_SELECT = `
  SELECT s.id, s.campaign_id, c.name AS campaign_name, COALESCE(c.system_id, s.system_id) AS system_id, sy.name AS system_name, s.date, s.time,
         s.duration_min, s.status, s.title, s.description, s.capacity
  FROM sessions_log s
  LEFT JOIN campaigns c ON c.id = s.campaign_id
  LEFT JOIN systems sy ON sy.id = COALESCE(c.system_id, s.system_id)`;

export function registerDiaryRoutes(r: Router, app: App) {
  const write = (user: UserRow) => limit(app, `write:${user.id}`, 600, HOUR);

  const count = (sql: string, ...p: string[]): number => one<{ n: number }>(app.db, sql, ...p)?.n ?? 0;

  // ---------- systems ----------

  /** A system the user may use: a shared one or one of their own. */
  const systemUsable = (user: UserRow, id: string | null): string | null => {
    if (id === null) return null;
    const row = one<{ id: string }>(app.db, 'SELECT id FROM systems WHERE id = ? AND (created_by IS NULL OR created_by = ?)', id, user.id);
    if (!row) throw new HttpError(400, 'invalid_system');
    return row.id;
  };

  r.add('GET', '/api/systems', (ctx) => {
    const user = requireUser(app, ctx);
    const rows = all<{ id: string; name: string; created_by: string | null }>(
      app.db,
      'SELECT id, name, created_by FROM systems WHERE created_by IS NULL OR created_by = ? ORDER BY name COLLATE NOCASE',
      user.id,
    );
    ctx.json(200, { systems: rows.map((s) => ({ id: s.id, name: s.name, mine: s.created_by !== null })) });
  });

  r.add('POST', '/api/systems', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const name = readText(ctx.object()['name'], 60, 'invalid_name', { required: true });
    if (count('SELECT COUNT(*) AS n FROM systems WHERE created_by = ?', user.id) >= MAX.systems) throw new HttpError(409, 'too_many');
    const clash = one(
      app.db,
      'SELECT 1 AS x FROM systems WHERE name = ? COLLATE NOCASE AND (created_by IS NULL OR created_by = ?)',
      name,
      user.id,
    );
    if (clash) throw new HttpError(409, 'name_taken');
    const id = randomUUID();
    run(app.db, 'INSERT INTO systems (id, name, created_by) VALUES (?, ?, ?)', id, name, user.id);
    ctx.json(201, { system: { id, name, mine: true } });
  });

  r.add('PUT', '/api/systems/:id', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const id = ctx.params['id'] ?? '';
    // only the user's own systems can be renamed; the shared list is not theirs
    const row = one<{ id: string }>(app.db, 'SELECT id FROM systems WHERE id = ? AND created_by = ?', id, user.id);
    if (!row) throw new HttpError(404, 'not_found');
    const name = readText(ctx.object()['name'], 60, 'invalid_name', { required: true });
    const taken = one<{ x: number }>(
      app.db,
      'SELECT 1 AS x FROM systems WHERE name = ? COLLATE NOCASE AND id <> ? AND (created_by IS NULL OR created_by = ?)',
      name, id, user.id,
    );
    if (taken) throw new HttpError(409, 'name_taken');
    run(app.db, 'UPDATE systems SET name = ? WHERE id = ?', name, id);
    ctx.json(200, { system: { id, name, mine: true } });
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

  /** The people of one session or campaign other than the owner's own row, and the owner's role. */
  const peopleOf = (table: 'session_participants' | 'campaign_members', key: 'session_id' | 'campaign_id', ids: string[], userId: string) => {
    const byId = new Map<string, { people: Person[]; myRole: PersonRole }>();
    for (const id of ids) byId.set(id, { people: [], myRole: 'player' });
    if (ids.length === 0) return byId;
    const rows = all<PersonRow>(
      app.db,
      `SELECT ${key} AS owner_key, user_id, name, role FROM ${table} WHERE ${key} IN (${ids.map(() => '?').join(',')}) ORDER BY id`,
      ...ids,
    );
    for (const p of rows) {
      const entry = byId.get(p.owner_key);
      if (!entry) continue;
      if (p.user_id === userId) entry.myRole = p.role;
      else entry.people.push({ name: p.name, role: p.role });
    }
    return byId;
  };

  const replacePeople = (table: 'session_participants' | 'campaign_members', key: 'session_id' | 'campaign_id', id: string, user: UserRow, myRole: PersonRole, people: Person[]) => {
    run(app.db, `DELETE FROM ${table} WHERE ${key} = ?`, id);
    run(app.db, `INSERT INTO ${table} (${key}, user_id, name, role) VALUES (?, ?, '', ?)`, id, user.id, myRole);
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
         FROM sessions_log WHERE owner_id = ? AND campaign_id IS NOT NULL GROUP BY campaign_id`,
        user.id,
      ).map((t) => [t.campaign_id, t]),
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
        myRole: p.myRole,
        people: p.people,
        played: t?.played ?? 0,
        planned: t?.planned ?? 0,
        cancelled: t?.cancelled ?? 0,
        firstPlayed: t?.first ?? null,
        lastPlayed: t?.last ?? null,
      };
    });
  };

  const CAMPAIGN_SELECT = `
    SELECT c.id, c.name, c.system_id, sy.name AS system_name, c.description, c.status, c.created_at
    FROM campaigns c LEFT JOIN systems sy ON sy.id = c.system_id`;

  const ownedCampaign = (user: UserRow, id: string): CampaignRow => {
    const row = one<CampaignRow>(app.db, `${CAMPAIGN_SELECT} WHERE c.id = ? AND c.owner_id = ?`, id, user.id);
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
    const rows = all<CampaignRow>(app.db, `${CAMPAIGN_SELECT} WHERE c.owner_id = ? ORDER BY c.created_at DESC`, user.id);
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
    const row = ownedCampaign(user, ctx.params['id'] ?? '');
    const sessions = all<SessionRow>(app.db, `${SESSION_SELECT} WHERE s.owner_id = ? AND s.campaign_id = ? ORDER BY s.date DESC, COALESCE(s.time, '') DESC`, user.id, row.id);
    ctx.json(200, { campaign: campaignView(user, [row])[0], sessions: sessionView(user, sessions) });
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
    return rows.map((s) => {
      const p = people.get(s.id)!;
      return {
        id: s.id,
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
        myRole: p.myRole,
        people: p.people,
      };
    });
  }

  const ownedSession = (user: UserRow, id: string): SessionRow => {
    const row = one<SessionRow>(app.db, `${SESSION_SELECT} WHERE s.id = ? AND s.owner_id = ?`, id, user.id);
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
    return {
      campaignId: campaign?.id ?? null,
      systemId,
      date: readDate(b['date']),
      time: readTime(b['time']),
      durationMin: readInt(b['durationMin'], 1, 1440, 'invalid_duration'),
      status: readEnum(b['status'], SESSION_STATUSES, 'invalid_status', 'planned'),
      title: readText(b['title'], 120, 'invalid_title'),
      description: readText(b['description'], 4000, 'invalid_description', { multiline: true }),
      capacity: readInt(b['capacity'], 1, 200, 'invalid_capacity'),
      myRole: myRole ?? 'player',
      people: readPeople(b['people']),
    };
  };

  r.add('GET', '/api/sessions', (ctx) => {
    const user = requireUser(app, ctx);
    const q = ctx.url.searchParams;
    const where = ['s.owner_id = ?'];
    const params: string[] = [user.id];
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
        `INSERT INTO sessions_log (id, owner_id, campaign_id, system_id, date, time, duration_min, status, title, description, capacity, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, user.id, s.campaignId, s.systemId, s.date, s.time, s.durationMin, s.status, s.title, s.description, s.capacity, now, now,
      );
      replacePeople('session_participants', 'session_id', id, user, s.myRole, s.people);
    });
    ctx.json(201, { session: sessionView(user, [ownedSession(user, id)])[0] });
  });

  r.add('GET', '/api/sessions/:id', (ctx) => {
    const user = requireUser(app, ctx);
    ctx.json(200, { session: sessionView(user, [ownedSession(user, ctx.params['id'] ?? '')])[0] });
  });

  r.add('PUT', '/api/sessions/:id', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const row = ownedSession(user, ctx.params['id'] ?? '');
    const s = readSession(user, ctx);
    tx(app.db, () => {
      run(
        app.db,
        `UPDATE sessions_log SET campaign_id = ?, system_id = ?, date = ?, time = ?, duration_min = ?, status = ?, title = ?, description = ?, capacity = ?, updated_at = ?
         WHERE id = ?`,
        s.campaignId, s.systemId, s.date, s.time, s.durationMin, s.status, s.title, s.description, s.capacity, nowIso(), row.id,
      );
      replacePeople('session_participants', 'session_id', row.id, user, s.myRole, s.people);
    });
    ctx.json(200, { session: sessionView(user, [ownedSession(user, row.id)])[0] });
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
