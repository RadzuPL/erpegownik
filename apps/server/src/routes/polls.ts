import { randomUUID } from 'node:crypto';
import { VISIBLE_SESSION, visibleParams } from '../access';
import { HOUR, limit, type App } from '../context';
import { all, nowIso, one, run, tx, type UserRow } from '../db';
import { HttpError, type Ctx, type Router } from '../http';
import { notify } from '../notify';
import { newToken, sha256 } from '../security';
import { sessionUser, requireUser } from '../session';
import { readDate, readEnum, readId, readInt, readText, readTime, type PersonRole } from '../validate';

/**
 * Polls for a date. The link of a poll (`token`) is a capability, like a link to an unlisted document: it lets somebody see the poll and vote.
 * It is stored as it is (the owner has to be able to copy it again), unlike the tokens of an account. A guest who votes under a signature
 * gets a secret of their own, kept only as a hash, with which they can change their own vote and nobody else's.
 */

const MAX_POLLS = 200;
const MAX_OPTIONS = 20;
const MAX_VOTES = 200;
export const GUEST_RETENTION_DAYS = 30;
const ANSWERS = ['yes', 'maybe', 'no'] as const;
type Answer = (typeof ANSWERS)[number];

interface PollRow {
  id: string;
  owner_id: string;
  campaign_id: string | null;
  campaign_name: string | null;
  token: string;
  title: string;
  description: string;
  allow_guests: number;
  status: 'open' | 'closed';
  chosen_option_id: string | null;
  session_id: string | null;
  created_at: string;
  closed_at: string | null;
  owner_name: string;
}

const POLL_SELECT = `
  SELECT p.id, p.owner_id, p.campaign_id, c.name AS campaign_name, p.token, p.title, p.description, p.allow_guests, p.status,
         p.chosen_option_id, p.session_id, p.created_at, p.closed_at,
         COALESCE(NULLIF((SELECT cm.name FROM campaign_members cm WHERE cm.campaign_id = p.campaign_id AND cm.user_id = p.owner_id), ''), NULLIF(u.display_name, ''), '') AS owner_name
  FROM polls p LEFT JOIN campaigns c ON c.id = p.campaign_id LEFT JOIN users u ON u.id = p.owner_id`;

const minutes = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** Deletes what must not live on: guests and "deleted user" votes of polls closed long ago, and old read notifications. */
export function purge(app: App, now = Date.now()): { votes: number; notifications: number } {
  const polls = new Date(now - GUEST_RETENTION_DAYS * 24 * HOUR).toISOString();
  const votes = run(app.db, 'DELETE FROM poll_votes WHERE user_id IS NULL AND poll_id IN (SELECT id FROM polls WHERE status = ? AND closed_at < ?)', 'closed', polls).changes;
  const notifications = run(app.db, 'DELETE FROM notifications WHERE read_at IS NOT NULL AND read_at < ?', new Date(now - 90 * 24 * HOUR).toISOString()).changes;
  return { votes, notifications };
}

export function registerPollRoutes(r: Router, app: App) {
  const write = (user: UserRow) => limit(app, `write:${user.id}`, 600, HOUR);

  const ownedPoll = (user: UserRow, id: string): PollRow => {
    const row = one<PollRow>(app.db, `${POLL_SELECT} WHERE p.id = ? AND p.owner_id = ?`, id, user.id);
    if (!row) throw new HttpError(404, 'not_found');
    return row;
  };

  const pollByToken = (token: string): PollRow => {
    const row = one<PollRow>(app.db, `${POLL_SELECT} WHERE p.token = ?`, token);
    if (!row) throw new HttpError(404, 'not_found');
    return row;
  };

  const isMember = (userId: string, campaignId: string | null): boolean =>
    campaignId !== null && one(app.db, 'SELECT 1 AS x FROM campaign_members WHERE campaign_id = ? AND user_id = ?', campaignId, userId) !== undefined;

  /** Where the date of an option clashes with something the viewer has: a busy slot or a session of theirs. Only for a signed-in viewer. */
  const conflictsFor = (userId: string, options: { id: string; date: string; time: string | null }[]): Record<string, 'busy' | 'session'> => {
    const out: Record<string, 'busy' | 'session'> = {};
    const dates = [...new Set(options.map((o) => o.date))];
    if (dates.length === 0) return out;
    const marks = dates.map(() => '?').join(',');
    const busy = all<{ date: string; from_time: string | null; to_time: string | null }>(app.db, `SELECT date, from_time, to_time FROM busy_slots WHERE user_id = ? AND date IN (${marks})`, userId, ...dates);
    const sessions = all<{ date: string; time: string | null }>(
      app.db,
      `SELECT s.date, s.time FROM sessions_log s WHERE ${VISIBLE_SESSION} AND s.status = 'planned' AND s.date IN (${marks})`,
      ...visibleParams(userId),
      ...dates,
    );
    for (const o of options) {
      const b = busy.some((x) => x.date === o.date && (x.from_time === null || (o.time !== null && x.from_time <= o.time && o.time < (x.to_time ?? '24:00'))));
      if (b) {
        out[o.id] = 'busy';
        continue;
      }
      const s = sessions.some((x) => x.date === o.date && (x.time === null || o.time === null || Math.abs(minutes(x.time) - minutes(o.time)) < 180));
      if (s) out[o.id] = 'session';
    }
    return out;
  };

  /** The poll as one viewer sees it: the options, everybody's answers, and the viewer's own vote. */
  const detail = (poll: PollRow, viewer: UserRow | null, guestHash: string | null) => {
    const options = all<{ id: string; date: string; time: string | null }>(app.db, 'SELECT id, date, time FROM poll_options WHERE poll_id = ? ORDER BY position', poll.id);
    const answers = all<{ vote_id: string; option_id: string; answer: Answer }>(
      app.db,
      'SELECT a.vote_id, a.option_id, a.answer FROM poll_answers a JOIN poll_votes v ON v.id = a.vote_id WHERE v.poll_id = ?',
      poll.id,
    );
    const byVote = new Map<string, Record<string, Answer>>();
    for (const a of answers) (byVote.get(a.vote_id) ?? byVote.set(a.vote_id, {}).get(a.vote_id)!)[a.option_id] = a.answer;
    const votes = all<{ id: string; user_id: string | null; guest_name: string; guest_token_hash: string | null; display_name: string | null; alias: string | null }>(
      app.db,
      `SELECT v.id, v.user_id, v.guest_name, v.guest_token_hash, u.display_name,
              (SELECT cm.name FROM campaign_members cm WHERE cm.campaign_id = ? AND cm.user_id = v.user_id) AS alias
       FROM poll_votes v LEFT JOIN users u ON u.id = v.user_id WHERE v.poll_id = ? ORDER BY v.created_at, v.rowid`,
      poll.campaign_id,
      poll.id,
    ).map((v) => ({
      id: v.id,
      name: v.user_id ? v.alias || v.display_name || '' : v.guest_name,
      guest: v.user_id === null,
      mine: (viewer !== null && v.user_id === viewer.id) || (guestHash !== null && v.guest_token_hash === guestHash),
      answers: byVote.get(v.id) ?? {},
    }));
    const owner = viewer !== null && poll.owner_id === viewer.id;
    const member = viewer !== null && (owner || isMember(viewer.id, poll.campaign_id));
    return {
      id: poll.id,
      title: poll.title,
      description: poll.description,
      status: poll.status,
      allowGuests: poll.allow_guests === 1,
      campaignId: member ? poll.campaign_id : null,
      campaignName: poll.campaign_name,
      ownerName: poll.owner_name,
      owner,
      token: member ? poll.token : null,
      chosenOptionId: poll.chosen_option_id,
      sessionId: member ? poll.session_id : null,
      createdAt: poll.created_at,
      options,
      votes,
      conflicts: viewer ? conflictsFor(viewer.id, options) : {},
    };
  };

  const guestHashOf = (ctx: Ctx): string | null => {
    const t = ctx.req.headers['x-guest-token'];
    return typeof t === 'string' && t.length >= 20 && t.length <= 100 ? sha256(t) : null;
  };

  // ---------- the owner ----------

  r.add('GET', '/api/polls', (ctx) => {
    const user = requireUser(app, ctx);
    const rows = all<PollRow & { options: number; votes: number }>(
      app.db,
      `SELECT * FROM (
         ${POLL_SELECT.replace('FROM polls p', ', (SELECT COUNT(*) FROM poll_options o WHERE o.poll_id = p.id) AS options, (SELECT COUNT(*) FROM poll_votes v WHERE v.poll_id = p.id) AS votes FROM polls p')}
       ) WHERE owner_id = ? OR campaign_id IN (SELECT campaign_id FROM campaign_members WHERE user_id = ?)
       ORDER BY (status = 'open') DESC, created_at DESC LIMIT 200`,
      user.id,
      user.id,
    );
    ctx.json(200, {
      polls: rows.map((p) => ({
        id: p.id,
        token: p.token,
        title: p.title,
        status: p.status,
        mine: p.owner_id === user.id,
        campaignId: p.campaign_id,
        campaignName: p.campaign_name,
        ownerName: p.owner_name,
        options: p.options,
        votes: p.votes,
        createdAt: p.created_at,
      })),
    });
  });

  r.add('POST', '/api/polls', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const b = ctx.object();
    const title = readText(b['title'], 80, 'invalid_poll_title', { required: true });
    const description = readText(b['description'], 1000, 'invalid_description', { multiline: true });
    const allowGuests = b['allowGuests'] === undefined ? true : b['allowGuests'] === true;
    const campaignId = readId(b['campaignId'], 'invalid_campaign');
    let campaignName = '';
    if (campaignId !== null) {
      const c = one<{ name: string }>(app.db, 'SELECT name FROM campaigns WHERE id = ? AND owner_id = ?', campaignId, user.id);
      if (!c) throw new HttpError(400, 'invalid_campaign');
      campaignName = c.name;
    }
    if (!Array.isArray(b['options']) || b['options'].length < 2 || b['options'].length > MAX_OPTIONS) throw new HttpError(400, 'invalid_options');
    const options: { date: string; time: string | null }[] = [];
    for (const o of b['options'] as unknown[]) {
      if (typeof o !== 'object' || o === null) throw new HttpError(400, 'invalid_options');
      const date = readDate((o as Record<string, unknown>)['date'], 'invalid_options');
      const time = readTime((o as Record<string, unknown>)['time'], 'invalid_options');
      if (options.some((x) => x.date === date && x.time === time)) throw new HttpError(400, 'invalid_options');
      options.push({ date, time });
    }
    options.sort((a, c) => (a.date + (a.time ?? '')).localeCompare(c.date + (c.time ?? '')));
    if ((one<{ n: number }>(app.db, 'SELECT COUNT(*) AS n FROM polls WHERE owner_id = ?', user.id)?.n ?? 0) >= MAX_POLLS) throw new HttpError(409, 'too_many');
    const id = randomUUID();
    const token = newToken();
    tx(app.db, () => {
      run(app.db, 'INSERT INTO polls (id, owner_id, campaign_id, token, title, description, allow_guests, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', id, user.id, campaignId, token, title, description, allowGuests ? 1 : 0, nowIso());
      options.forEach((o, i) => run(app.db, 'INSERT INTO poll_options (id, poll_id, date, time, position) VALUES (?, ?, ?, ?, ?)', randomUUID(), id, o.date, o.time, i));
      if (campaignId !== null) {
        const members = all<{ user_id: string }>(app.db, 'SELECT user_id FROM campaign_members WHERE campaign_id = ? AND user_id IS NOT NULL AND user_id <> ?', campaignId, user.id);
        notify(app, members.map((m) => m.user_id), 'poll_opened', { pollId: id, token, title, campaign: campaignName });
      }
    });
    ctx.json(201, { poll: { id, token } });
  });

  r.add('PUT', '/api/polls/:id', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const p = ownedPoll(user, ctx.params['id'] ?? '');
    const b = ctx.object();
    const title = readText(b['title'], 80, 'invalid_poll_title', { required: true });
    const description = readText(b['description'], 1000, 'invalid_description', { multiline: true });
    run(app.db, 'UPDATE polls SET title = ?, description = ?, allow_guests = ? WHERE id = ?', title, description, b['allowGuests'] === false ? 0 : 1, p.id);
    ctx.empty();
  });

  r.add('DELETE', '/api/polls/:id', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const p = ownedPoll(user, ctx.params['id'] ?? '');
    run(app.db, 'DELETE FROM polls WHERE id = ?', p.id);
    ctx.empty();
  });

  /** The owner picks the date. By default that makes a planned session, which lands in the calendars of the campaign members. */
  r.add('POST', '/api/polls/:id/close', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const p = ownedPoll(user, ctx.params['id'] ?? '');
    if (p.status !== 'open') throw new HttpError(409, 'poll_closed');
    const b = ctx.object();
    const optionId = readId(b['optionId'], 'invalid_option');
    const option = optionId ? one<{ id: string; date: string; time: string | null }>(app.db, 'SELECT id, date, time FROM poll_options WHERE id = ? AND poll_id = ?', optionId, p.id) : undefined;
    if (!option) throw new HttpError(400, 'invalid_option');
    const createSession = b['createSession'] !== false;
    const time = b['time'] === undefined ? option.time : readTime(b['time']);
    const durationMin = readInt(b['durationMin'], 1, 1440, 'invalid_duration');
    let sessionId: string | null = null;
    tx(app.db, () => {
      if (createSession) {
        sessionId = randomUUID();
        const campaign = p.campaign_id ? one<{ system_id: string | null }>(app.db, 'SELECT system_id FROM campaigns WHERE id = ?', p.campaign_id) : undefined;
        const role: PersonRole = (p.campaign_id ? one<{ role: PersonRole }>(app.db, 'SELECT role FROM campaign_members WHERE campaign_id = ? AND user_id = ?', p.campaign_id, user.id)?.role : undefined) ?? 'gm';
        const now = nowIso();
        run(
          app.db,
          `INSERT INTO sessions_log (id, owner_id, campaign_id, system_id, date, time, duration_min, status, title, description, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'planned', ?, '', ?, ?)`,
          sessionId, user.id, p.campaign_id, campaign?.system_id ?? null, option.date, time, durationMin, p.campaign_id ? '' : p.title, now, now,
        );
        run(app.db, "INSERT INTO session_participants (session_id, user_id, name, role) VALUES (?, ?, '', ?)", sessionId, user.id, role);
        if (!p.campaign_id) {
          // a poll with no campaign: the people who said yes sit at the table (accounts as accounts, guests by their signature)
          const yes = all<{ user_id: string | null; guest_name: string }>(
            app.db,
            `SELECT v.user_id, v.guest_name FROM poll_votes v JOIN poll_answers a ON a.vote_id = v.id AND a.option_id = ? AND a.answer = 'yes'
             WHERE v.poll_id = ? AND (v.user_id IS NULL OR v.user_id <> ?) ORDER BY v.created_at`,
            option.id, p.id, user.id,
          );
          for (const v of yes) {
            if (v.user_id) run(app.db, "INSERT INTO session_participants (session_id, user_id, name, role) VALUES (?, ?, '', 'player')", sessionId, v.user_id);
            else if (v.guest_name) run(app.db, "INSERT INTO session_participants (session_id, user_id, name, role) VALUES (?, NULL, ?, 'player')", sessionId, v.guest_name);
          }
        }
      }
      run(app.db, "UPDATE polls SET status = 'closed', chosen_option_id = ?, session_id = ?, closed_at = ? WHERE id = ?", option.id, sessionId, nowIso(), p.id);
      const to = p.campaign_id
        ? all<{ user_id: string }>(app.db, 'SELECT user_id FROM campaign_members WHERE campaign_id = ? AND user_id IS NOT NULL AND user_id <> ?', p.campaign_id, user.id).map((m) => m.user_id)
        : all<{ user_id: string }>(app.db, 'SELECT user_id FROM poll_votes WHERE poll_id = ? AND user_id IS NOT NULL AND user_id <> ?', p.id, user.id).map((m) => m.user_id);
      notify(app, to, 'date_chosen', { pollId: p.id, token: p.token, title: p.title, date: option.date, time, sessionId, campaignId: p.campaign_id, campaign: p.campaign_name });
    });
    ctx.json(200, { sessionId });
  });

  // ---------- the link: look and vote ----------

  r.add('GET', '/api/polls/link/:token', (ctx) => {
    limit(app, `poll:ip:${ctx.ip}`, 300, HOUR);
    const viewer = sessionUser(app, ctx);
    const poll = pollByToken(ctx.params['token'] ?? '');
    if (poll.allow_guests === 0 && viewer === null) {
      ctx.json(200, { needsLogin: true, title: poll.title });
      return;
    }
    ctx.json(200, { poll: detail(poll, viewer, guestHashOf(ctx)) });
  });

  const readAnswers = (ctx: Ctx, poll: PollRow): Map<string, Answer> => {
    const raw = ctx.object()['answers'];
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new HttpError(400, 'invalid_answers');
    const ids = new Set(all<{ id: string }>(app.db, 'SELECT id FROM poll_options WHERE poll_id = ?', poll.id).map((o) => o.id));
    const out = new Map<string, Answer>();
    for (const [k, v] of Object.entries(raw)) {
      if (!ids.has(k)) throw new HttpError(400, 'invalid_answers');
      out.set(k, readEnum(v, ANSWERS, 'invalid_answers'));
    }
    return out;
  };

  const saveAnswers = (voteId: string, answers: Map<string, Answer>) => {
    run(app.db, 'DELETE FROM poll_answers WHERE vote_id = ?', voteId);
    for (const [option, answer] of answers) run(app.db, 'INSERT INTO poll_answers (vote_id, option_id, answer) VALUES (?, ?, ?)', voteId, option, answer);
    run(app.db, 'UPDATE poll_votes SET updated_at = ? WHERE id = ?', nowIso(), voteId);
  };

  r.add('PUT', '/api/polls/link/:token/vote', (ctx) => {
    limit(app, `vote:ip:${ctx.ip}`, 120, HOUR);
    const viewer = sessionUser(app, ctx);
    const poll = pollByToken(ctx.params['token'] ?? '');
    if (poll.status !== 'open') throw new HttpError(409, 'poll_closed');
    const answers = readAnswers(ctx, poll);
    const count = one<{ n: number }>(app.db, 'SELECT COUNT(*) AS n FROM poll_votes WHERE poll_id = ?', poll.id)?.n ?? 0;
    let guestToken: string | null = null;

    tx(app.db, () => {
      if (viewer) {
        const mine = one<{ id: string }>(app.db, 'SELECT id FROM poll_votes WHERE poll_id = ? AND user_id = ?', poll.id, viewer.id);
        if (mine) return saveAnswers(mine.id, answers);
        if (count >= MAX_VOTES) throw new HttpError(409, 'poll_full');
        const id = randomUUID();
        run(app.db, 'INSERT INTO poll_votes (id, poll_id, user_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', id, poll.id, viewer.id, nowIso(), nowIso());
        return saveAnswers(id, answers);
      }
      if (poll.allow_guests === 0) throw new HttpError(401, 'unauthorized');
      const name = readText(ctx.object()['name'], 40, 'invalid_name', { required: true });
      const hash = guestHashOf(ctx);
      const mine = hash ? one<{ id: string }>(app.db, 'SELECT id FROM poll_votes WHERE poll_id = ? AND guest_token_hash = ?', poll.id, hash) : undefined;
      const clash = one<{ id: string }>(app.db, 'SELECT id FROM poll_votes WHERE poll_id = ? AND user_id IS NULL AND guest_name = ? COLLATE NOCASE', poll.id, name);
      if (clash && clash.id !== mine?.id) throw new HttpError(409, 'name_taken');
      if (mine) {
        run(app.db, 'UPDATE poll_votes SET guest_name = ? WHERE id = ?', name, mine.id);
        return saveAnswers(mine.id, answers);
      }
      if (count >= MAX_VOTES) throw new HttpError(409, 'poll_full');
      limit(app, `guestvote:ip:${ctx.ip}`, 30, HOUR);
      guestToken = newToken();
      const id = randomUUID();
      run(app.db, 'INSERT INTO poll_votes (id, poll_id, user_id, guest_name, guest_token_hash, created_at, updated_at) VALUES (?, ?, NULL, ?, ?, ?, ?)', id, poll.id, name, sha256(guestToken), nowIso(), nowIso());
      return saveAnswers(id, answers);
    });
    ctx.json(200, { guestToken, poll: detail(poll, viewer, guestToken ? sha256(guestToken) : guestHashOf(ctx)) });
  });

  r.add('DELETE', '/api/polls/link/:token/vote', (ctx) => {
    limit(app, `vote:ip:${ctx.ip}`, 120, HOUR);
    const viewer = sessionUser(app, ctx);
    const poll = pollByToken(ctx.params['token'] ?? '');
    if (poll.status !== 'open') throw new HttpError(409, 'poll_closed');
    const hash = guestHashOf(ctx);
    const n = viewer
      ? run(app.db, 'DELETE FROM poll_votes WHERE poll_id = ? AND user_id = ?', poll.id, viewer.id).changes
      : hash
        ? run(app.db, 'DELETE FROM poll_votes WHERE poll_id = ? AND guest_token_hash = ?', poll.id, hash).changes
        : 0;
    if (n === 0) throw new HttpError(404, 'not_found');
    ctx.empty();
  });
}
