import { HOUR, limit, type App } from '../context';
import { all, nowIso, one, run, tx, type UserRow } from '../db';
import { HttpError, type Router } from '../http';
import { notify } from '../notify';
import { requireUser } from '../session';
import { areFriends } from './friends';

/**
 * Invitations addressed to a friend: to a campaign, or to one session. Only the owner invites, only a friend can be invited, and the
 * invited person decides. Accepting does what the invitation link does (a member of the campaign) or what a sign-up does (a player
 * of the session). Until then the invited person sees the name of the campaign or the date of the session and who asks, nothing else:
 * the campaign or the session itself stays closed to them, as to any stranger (404).
 */

const MAX_MEMBERS = 50;
const MAX_PENDING = 50;

interface InvitationRow {
  id: number;
  campaign_id: string | null;
  session_id: string | null;
  inviter_id: string;
  invitee_id: string;
  created_at: string;
}

export function registerInvitationRoutes(r: Router, app: App) {
  const write = (user: UserRow) => limit(app, `write:${user.id}`, 600, HOUR);

  const ownedCampaign = (user: UserRow, id: string) => {
    const row = one<{ id: string; name: string }>(app.db, 'SELECT id, name FROM campaigns WHERE id = ? AND owner_id = ?', id, user.id);
    if (!row) throw new HttpError(404, 'not_found');
    return row;
  };
  const ownedSession = (user: UserRow, id: string) => {
    const row = one<{ id: string; title: string; campaign_id: string | null; campaign_name: string | null; date: string; time: string | null; status: string }>(
      app.db,
      `SELECT s.id, s.title, s.campaign_id, c.name AS campaign_name, s.date, s.time, s.status FROM sessions_log s
       LEFT JOIN campaigns c ON c.id = s.campaign_id WHERE s.id = ? AND s.owner_id = ?`,
      id,
      user.id,
    );
    if (!row) throw new HttpError(404, 'not_found');
    return row;
  };

  /** Friends of the user who are not yet in the campaign (`column` = campaign_id) or the session, and not yet invited. */
  const candidates = (user: UserRow, column: 'campaign_id' | 'session_id', id: string) =>
    all<{ id: string; display_name: string }>(
      app.db,
      `SELECT u.id, u.display_name FROM friendships f
       JOIN users u ON u.id = CASE WHEN f.requester_id = ?1 THEN f.addressee_id ELSE f.requester_id END
       WHERE f.status = 'accepted' AND (f.requester_id = ?1 OR f.addressee_id = ?1) AND u.status = 'active'
       AND u.id NOT IN (SELECT invitee_id FROM invitations WHERE ${column} = ?2)
       AND ${
         column === 'campaign_id'
           ? 'u.id NOT IN (SELECT user_id FROM campaign_members WHERE campaign_id = ?2 AND user_id IS NOT NULL)'
           : `u.id NOT IN (SELECT user_id FROM session_participants WHERE session_id = ?2 AND user_id IS NOT NULL)
              AND u.id NOT IN (SELECT user_id FROM campaign_members WHERE user_id IS NOT NULL AND campaign_id = (SELECT campaign_id FROM sessions_log WHERE id = ?2))`
       }
       ORDER BY u.display_name COLLATE NOCASE, u.id`,
      user.id,
      id,
    ).map((p) => ({ id: p.id, name: p.display_name }));

  const pending = (column: 'campaign_id' | 'session_id', id: string) =>
    all<{ id: number; invitee_id: string; display_name: string; created_at: string }>(
      app.db,
      `SELECT i.id, i.invitee_id, u.display_name, i.created_at FROM invitations i JOIN users u ON u.id = i.invitee_id WHERE i.${column} = ? ORDER BY i.id`,
      id,
    ).map((p) => ({ id: p.id, userId: p.invitee_id, name: p.display_name, createdAt: p.created_at }));

  const invite = (user: UserRow, column: 'campaign_id' | 'session_id', id: string, userId: unknown, label: { kind: 'invited_campaign' | 'invited_session'; data: Record<string, string | number | null> }) => {
    limit(app, `invite-friend:${user.id}`, 60, HOUR);
    if (typeof userId !== 'string' || userId.length > 64) throw new HttpError(400, 'invalid_body');
    // somebody who is not a friend (or does not exist) is not there to be invited
    if (!areFriends(app, user.id, userId)) throw new HttpError(404, 'not_found');
    if (!candidates(user, column, id).some((c) => c.id === userId)) {
      const already = one(app.db, `SELECT 1 AS x FROM invitations WHERE ${column} = ? AND invitee_id = ?`, id, userId);
      throw new HttpError(409, already ? 'already_invited' : 'already_member');
    }
    if (pending(column, id).length >= MAX_PENDING) throw new HttpError(409, 'too_many_invitations');
    tx(app.db, () => {
      run(app.db, `INSERT INTO invitations (${column}, inviter_id, invitee_id, created_at) VALUES (?, ?, ?, ?)`, id, user.id, userId, nowIso());
      notify(app, [userId], label.kind, { ...label.data, name: user.display_name });
    });
  };

  // ---------- the owner ----------

  r.add('GET', '/api/campaigns/:id/invitations', (ctx) => {
    const user = requireUser(app, ctx);
    const c = ownedCampaign(user, ctx.params['id'] ?? '');
    ctx.json(200, { invitations: pending('campaign_id', c.id), candidates: candidates(user, 'campaign_id', c.id) });
  });

  r.add('POST', '/api/campaigns/:id/invitations', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const c = ownedCampaign(user, ctx.params['id'] ?? '');
    const members = one<{ n: number }>(app.db, 'SELECT COUNT(*) AS n FROM campaign_members WHERE campaign_id = ? AND user_id IS NOT NULL', c.id)?.n ?? 0;
    if (members >= MAX_MEMBERS) throw new HttpError(409, 'campaign_full');
    invite(user, 'campaign_id', c.id, ctx.object()['userId'], { kind: 'invited_campaign', data: { campaign: c.name } });
    ctx.json(201, { invitations: pending('campaign_id', c.id), candidates: candidates(user, 'campaign_id', c.id) });
  });

  r.add('GET', '/api/sessions/:id/invitations', (ctx) => {
    const user = requireUser(app, ctx);
    const s = ownedSession(user, ctx.params['id'] ?? '');
    ctx.json(200, { invitations: pending('session_id', s.id), candidates: candidates(user, 'session_id', s.id) });
  });

  r.add('POST', '/api/sessions/:id/invitations', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const s = ownedSession(user, ctx.params['id'] ?? '');
    if (s.status !== 'planned') throw new HttpError(409, 'session_closed');
    invite(user, 'session_id', s.id, ctx.object()['userId'], {
      kind: 'invited_session',
      data: { session: s.campaign_name ? (s.title ? `${s.campaign_name}: ${s.title}` : s.campaign_name) : s.title, date: s.date, time: s.time },
    });
    ctx.json(201, { invitations: pending('session_id', s.id), candidates: candidates(user, 'session_id', s.id) });
  });

  // ---------- the invited person ----------

  const mine = (user: UserRow, id: unknown): InvitationRow => {
    const n = Number(id);
    const row = Number.isInteger(n) ? one<InvitationRow>(app.db, 'SELECT * FROM invitations WHERE id = ?', n) : undefined;
    if (!row || row.invitee_id !== user.id) throw new HttpError(404, 'not_found');
    return row;
  };

  /** What the invited person is shown. A target that is gone, already theirs, or no longer planned does not appear (and is tidied away). */
  r.add('GET', '/api/invitations', (ctx) => {
    const user = requireUser(app, ctx);
    const rows = all<InvitationRow & { inviter_name: string }>(
      app.db,
      `SELECT i.*, u.display_name AS inviter_name FROM invitations i JOIN users u ON u.id = i.inviter_id
       WHERE i.invitee_id = ? ORDER BY i.id DESC LIMIT 100`,
      user.id,
    );
    const out = [];
    for (const i of rows) {
      if (i.campaign_id) {
        const c = one<{ name: string; system_name: string | null }>(
          app.db,
          'SELECT c.name, sy.name AS system_name FROM campaigns c LEFT JOIN systems sy ON sy.id = c.system_id WHERE c.id = ?',
          i.campaign_id,
        );
        if (!c) continue;
        out.push({ id: i.id, kind: 'campaign', from: i.inviter_name, name: c.name, systemName: c.system_name, date: null, time: null, createdAt: i.created_at });
      } else if (i.session_id) {
        const s = one<{ title: string; campaign_name: string | null; system_name: string | null; date: string; time: string | null; status: string }>(
          app.db,
          `SELECT s.title, c.name AS campaign_name, sy.name AS system_name, s.date, s.time, s.status FROM sessions_log s
           LEFT JOIN campaigns c ON c.id = s.campaign_id LEFT JOIN systems sy ON sy.id = COALESCE(c.system_id, s.system_id) WHERE s.id = ?`,
          i.session_id,
        );
        if (!s || s.status !== 'planned') continue;
        const name = s.campaign_name ? (s.title ? `${s.campaign_name}: ${s.title}` : s.campaign_name) : s.title;
        out.push({ id: i.id, kind: 'session', from: i.inviter_name, name, systemName: s.system_name, date: s.date, time: s.time, createdAt: i.created_at });
      }
    }
    ctx.json(200, { invitations: out });
  });

  r.add('POST', '/api/invitations/:id/accept', (ctx) => {
    const user = requireUser(app, ctx);
    limit(app, `accept-invitation:${user.id}`, 60, HOUR);
    const i = mine(user, ctx.params['id']);
    // the other members see the name; an invited person without one is asked to set it first
    if (user.display_name === '') throw new HttpError(400, 'profile_name_required');
    if (i.campaign_id) {
      const c = one<{ id: string; name: string; owner_id: string }>(app.db, 'SELECT id, name, owner_id FROM campaigns WHERE id = ?', i.campaign_id);
      if (!c) throw new HttpError(404, 'not_found');
      const accounts = one<{ n: number }>(app.db, 'SELECT COUNT(*) AS n FROM campaign_members WHERE campaign_id = ? AND user_id IS NOT NULL', c.id)?.n ?? 0;
      const member = one(app.db, 'SELECT 1 AS x FROM campaign_members WHERE campaign_id = ? AND user_id = ?', c.id, user.id) !== undefined;
      if (!member && accounts >= MAX_MEMBERS) throw new HttpError(409, 'campaign_full');
      tx(app.db, () => {
        if (!member) {
          run(app.db, "INSERT INTO campaign_members (campaign_id, user_id, name, role) VALUES (?, ?, ?, 'player')", c.id, user.id, user.display_name);
          notify(app, [c.owner_id], 'member_joined', { campaignId: c.id, campaign: c.name, name: user.display_name });
        }
        run(app.db, 'DELETE FROM invitations WHERE id = ?', i.id);
      });
      ctx.json(200, { kind: 'campaign', campaignId: c.id, sessionId: null });
      return;
    }
    const s = one<{ id: string; owner_id: string; title: string; campaign_name: string | null; status: string }>(
      app.db,
      'SELECT s.id, s.owner_id, s.title, c.name AS campaign_name, s.status FROM sessions_log s LEFT JOIN campaigns c ON c.id = s.campaign_id WHERE s.id = ?',
      i.session_id,
    );
    if (!s) throw new HttpError(404, 'not_found');
    if (s.status !== 'planned') {
      run(app.db, 'DELETE FROM invitations WHERE id = ?', i.id);
      throw new HttpError(409, 'session_closed');
    }
    tx(app.db, () => {
      if (!one(app.db, 'SELECT 1 AS x FROM session_participants WHERE session_id = ? AND user_id = ?', s.id, user.id)) {
        run(app.db, "INSERT INTO session_participants (session_id, user_id, name, role) VALUES (?, ?, ?, 'player')", s.id, user.id, user.display_name);
        const session = s.campaign_name ? (s.title ? `${s.campaign_name}: ${s.title}` : s.campaign_name) : s.title;
        notify(app, [s.owner_id], 'invitation_accepted', { sessionId: s.id, session, name: user.display_name });
      }
      run(app.db, 'DELETE FROM invitations WHERE id = ?', i.id);
    });
    ctx.json(200, { kind: 'session', campaignId: null, sessionId: s.id });
  });

  // The invited person declines, or the one who invited takes it back. Nobody is told.
  r.add('DELETE', '/api/invitations/:id', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const n = Number(ctx.params['id']);
    const i = Number.isInteger(n) ? one<InvitationRow>(app.db, 'SELECT * FROM invitations WHERE id = ?', n) : undefined;
    if (!i || (i.invitee_id !== user.id && i.inviter_id !== user.id)) throw new HttpError(404, 'not_found');
    run(app.db, 'DELETE FROM invitations WHERE id = ?', i.id);
    ctx.empty();
  });
}
