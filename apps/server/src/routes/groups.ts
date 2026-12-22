import { randomUUID } from 'node:crypto';
import { HOUR, limit, type App } from '../context';
import { all, nowIso, one, run, tx, type UserRow } from '../db';
import { runsCampaign, runsSession } from '../access';
import { HttpError, type Router } from '../http';
import { accountNameTaken } from '../names';
import { notify } from '../notify';
import { dropSharedOf } from '../shared-cards';
import { newToken } from '../security';
import { requireUser, sessionUser } from '../session';
import { readText } from '../validate';

/** The people of one campaign: accounts that came in through an invitation, and the announcements of the organiser. */

const INVITE_DAYS = 14;
const MAX_MEMBERS = 50;
const MAX_ANNOUNCEMENTS = 200;

export interface Announcement {
  id: string;
  text: string;
  createdAt: string;
  /** When its author last corrected it; null when it never was. */
  editedAt: string | null;
  author: string;
  campaignId: string | null;
  sessionId: string | null;
  /** The viewer may delete it: its author, and the owner of the campaign or of the session it is on. */
  canDelete: boolean;
  /** The viewer may correct it: its author, for as long as they may still announce there. */
  canEdit: boolean;
}

export function announcementsOf(app: App, column: 'campaign_id' | 'session_id', id: string, viewerId: string): Announcement[] {
  return all<{ id: string; text: string; created_at: string; edited_at: string | null; author: string; campaign_id: string | null; session_id: string | null; author_id: string | null; camp_owner: string | null; sess_owner: string | null }>(
    app.db,
    `SELECT a.id, a.text, a.created_at, a.edited_at, a.campaign_id, a.session_id, a.author_id, c.owner_id AS camp_owner, s.owner_id AS sess_owner,
            COALESCE(NULLIF((SELECT cm.name FROM campaign_members cm WHERE cm.campaign_id = a.campaign_id AND cm.user_id = a.author_id), ''), NULLIF(u.display_name, ''), '') AS author
     FROM announcements a LEFT JOIN users u ON u.id = a.author_id
     LEFT JOIN campaigns c ON c.id = a.campaign_id LEFT JOIN sessions_log s ON s.id = a.session_id
     WHERE a.${column} = ? ORDER BY a.created_at DESC, a.rowid DESC LIMIT 50`,
    id,
  ).map((a) => ({
    id: a.id,
    text: a.text,
    createdAt: a.created_at,
    editedAt: a.edited_at,
    author: a.author,
    campaignId: a.campaign_id,
    sessionId: a.session_id,
    canDelete: a.author_id === viewerId || a.camp_owner === viewerId || a.sess_owner === viewerId,
    canEdit: a.author_id === viewerId && (a.campaign_id ? runsCampaign(app, viewerId, a.campaign_id) : a.session_id ? runsSession(app, viewerId, a.session_id) : false),
  }));
}

/** The invitation link of a campaign, for its owner: the token (it is the secret of the link) and when it stops working. */
export function inviteOf(app: App, campaignId: string): { token: string; expiresAt: string } | null {
  const row = one<{ token: string; expires_at: string }>(app.db, 'SELECT token, expires_at FROM campaign_invites WHERE campaign_id = ? AND expires_at > ?', campaignId, nowIso());
  return row ? { token: row.token, expiresAt: row.expires_at } : null;
}

export function registerGroupRoutes(r: Router, app: App) {
  const write = (user: UserRow) => limit(app, `write:${user.id}`, 600, HOUR);

  const ownedCampaign = (user: UserRow, id: string) => {
    const row = one<{ id: string; name: string }>(app.db, 'SELECT id, name FROM campaigns WHERE id = ? AND owner_id = ?', id, user.id);
    if (!row) throw new HttpError(404, 'not_found');
    return row;
  };

  /** The accounts of a campaign other than `exceptUserId`. */
  const memberIds = (campaignId: string, exceptUserId: string): string[] =>
    all<{ user_id: string }>(app.db, 'SELECT user_id FROM campaign_members WHERE campaign_id = ? AND user_id IS NOT NULL AND user_id <> ?', campaignId, exceptUserId).map((m) => m.user_id);

  const displayName = (user: UserRow): string => user.display_name || '';

  // ---------- the invitation link ----------

  r.add('POST', '/api/campaigns/:id/invite', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const c = ownedCampaign(user, ctx.params['id'] ?? '');
    // one link per campaign: asking again makes a new one and the old one stops working
    const token = newToken();
    const expiresAt = new Date(Date.now() + INVITE_DAYS * 24 * HOUR).toISOString();
    run(
      app.db,
      `INSERT INTO campaign_invites (campaign_id, token, created_at, expires_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(campaign_id) DO UPDATE SET token = excluded.token, created_at = excluded.created_at, expires_at = excluded.expires_at`,
      c.id,
      token,
      nowIso(),
      expiresAt,
    );
    ctx.json(200, { invite: { token, expiresAt } });
  });

  r.add('DELETE', '/api/campaigns/:id/invite', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const c = ownedCampaign(user, ctx.params['id'] ?? '');
    run(app.db, 'DELETE FROM campaign_invites WHERE campaign_id = ?', c.id);
    ctx.empty();
  });

  const invitation = (token: string) => {
    const row = one<{ campaign_id: string; name: string; owner_id: string; system_name: string | null }>(
      app.db,
      `SELECT c.id AS campaign_id, c.name, c.owner_id, sy.name AS system_name
       FROM campaign_invites i JOIN campaigns c ON c.id = i.campaign_id LEFT JOIN systems sy ON sy.id = c.system_id
       WHERE i.token = ? AND i.expires_at > ?`,
      token,
      nowIso(),
    );
    if (!row) throw new HttpError(404, 'invalid_invite');
    return row;
  };

  // Anybody with the link sees who invites and to what, so that a person without an account knows why they are asked to make one. The
  // names of the people of the campaign (`claimable`) are for a signed-in person only.
  r.add('GET', '/api/invites/:token', (ctx) => {
    const user = sessionUser(app, ctx);
    limit(app, `invite:ip:${ctx.ip}`, 120, HOUR);
    const inv = invitation(ctx.params['token'] ?? '');
    const owner = one<{ display_name: string }>(app.db, 'SELECT display_name FROM users WHERE id = ?', inv.owner_id);
    const campaign = { name: inv.name, systemName: inv.system_name, ownerName: owner?.display_name ?? '' };
    if (!user) {
      ctx.json(200, { signedIn: false, campaign, alreadyMember: false, claimable: [], needsName: false });
      return;
    }
    const already = one(app.db, 'SELECT 1 AS x FROM campaign_members WHERE campaign_id = ? AND user_id = ?', inv.campaign_id, user.id) !== undefined;
    // the names the organiser typed in: the new member can say "this is me" instead of being listed twice
    const claimable = all<{ id: number; name: string; role: string }>(
      app.db,
      "SELECT id, name, role FROM campaign_members WHERE campaign_id = ? AND user_id IS NULL AND name <> '' ORDER BY id",
      inv.campaign_id,
    );
    ctx.json(200, {
      signedIn: true,
      campaign: { id: inv.campaign_id, ...campaign },
      alreadyMember: already,
      claimable,
      needsName: displayName(user) === '',
    });
  });

  r.add('POST', '/api/invites/:token/accept', (ctx) => {
    const user = requireUser(app, ctx);
    limit(app, `accept:user:${user.id}`, 30, HOUR);
    const inv = invitation(ctx.params['token'] ?? '');
    const b = ctx.object();
    const existing = one(app.db, 'SELECT 1 AS x FROM campaign_members WHERE campaign_id = ? AND user_id = ?', inv.campaign_id, user.id);
    if (existing) {
      ctx.json(200, { campaignId: inv.campaign_id, joined: false });
      return;
    }
    const accounts = one<{ n: number }>(app.db, 'SELECT COUNT(*) AS n FROM campaign_members WHERE campaign_id = ? AND user_id IS NOT NULL', inv.campaign_id)?.n ?? 0;
    if (accounts >= MAX_MEMBERS) throw new HttpError(409, 'campaign_full');
    let name = readText(b['name'], 40, 'invalid_name');
    let claim: number | null = null;
    if (b['claim'] !== undefined && b['claim'] !== null) {
      if (typeof b['claim'] !== 'number' || !Number.isInteger(b['claim'])) throw new HttpError(400, 'invalid_claim');
      claim = b['claim'];
    }
    if (claim === null && name === '' && displayName(user) === '') throw new HttpError(400, 'name_required');
    tx(app.db, () => {
      if (claim !== null) {
        const row = one<{ name: string }>(app.db, 'SELECT name FROM campaign_members WHERE id = ? AND campaign_id = ? AND user_id IS NULL', claim, inv.campaign_id);
        if (!row) throw new HttpError(409, 'claim_gone');
        if (name === '') name = row.name;
        run(app.db, 'UPDATE campaign_members SET user_id = ?, name = ? WHERE id = ?', user.id, name, claim);
      } else {
        run(app.db, "INSERT INTO campaign_members (campaign_id, user_id, name, role) VALUES (?, ?, ?, 'player')", inv.campaign_id, user.id, name);
      }
      // an account without a name takes the one the person joins with, so that nobody has to give it again; a name of somebody else stays theirs
      if (displayName(user) === '' && name !== '' && !accountNameTaken(app.db, name, { exceptUserId: user.id })) {
        run(app.db, 'UPDATE users SET display_name = ? WHERE id = ?', name, user.id);
      }
      run(app.db, 'DELETE FROM invitations WHERE campaign_id = ? AND invitee_id = ?', inv.campaign_id, user.id);
      notify(app, [inv.owner_id], 'member_joined', { campaignId: inv.campaign_id, campaign: inv.name, name: name || displayName(user) });
    });
    ctx.json(200, { campaignId: inv.campaign_id, joined: true });
  });

  // ---------- members ----------

  /** A member leaves a campaign they were invited to. The owner cannot leave their own campaign (they delete it). */
  r.add('POST', '/api/campaigns/:id/leave', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const row = one<{ id: string; name: string; owner_id: string }>(
      app.db,
      'SELECT c.id, c.name, c.owner_id FROM campaigns c JOIN campaign_members m ON m.campaign_id = c.id AND m.user_id = ? WHERE c.id = ?',
      user.id,
      ctx.params['id'] ?? '',
    );
    if (!row) throw new HttpError(404, 'not_found');
    if (row.owner_id === user.id) throw new HttpError(409, 'owner_cannot_leave');
    tx(app.db, () => {
      const mine = one<{ name: string }>(app.db, 'SELECT name FROM campaign_members WHERE campaign_id = ? AND user_id = ?', row.id, user.id);
      run(app.db, 'DELETE FROM campaign_members WHERE campaign_id = ? AND user_id = ?', row.id, user.id);
      run(app.db, 'UPDATE campaigns SET transfer_to = NULL WHERE id = ? AND transfer_to = ?', row.id, user.id);
      dropSharedOf(app, row.id, user.id);
      notify(app, [row.owner_id], 'member_left', { campaignId: row.id, campaign: row.name, name: mine?.name || displayName(user) });
    });
    ctx.empty();
  });

  r.add('DELETE', '/api/campaigns/:id/members/:memberId', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const c = ownedCampaign(user, ctx.params['id'] ?? '');
    const member = one<{ id: number; user_id: string }>(
      app.db,
      'SELECT id, user_id FROM campaign_members WHERE id = ? AND campaign_id = ? AND user_id IS NOT NULL AND user_id <> ?',
      Number(ctx.params['memberId']),
      c.id,
      user.id,
    );
    if (!member) throw new HttpError(404, 'not_found');
    tx(app.db, () => {
      run(app.db, 'DELETE FROM campaign_members WHERE id = ?', member.id);
      run(app.db, 'UPDATE campaigns SET transfer_to = NULL WHERE id = ? AND transfer_to = ?', c.id, member.user_id);
      dropSharedOf(app, c.id, member.user_id);
      notify(app, [member.user_id], 'member_removed', { campaignId: null, campaign: c.name });
    });
    ctx.empty();
  });

  /**
   * The owner makes an account of the campaign a game master of it, or a player again. A game master reads the sheets of the players and
   * writes announcements; nothing else of the administration. It is a role of the campaign, not of the owner: the owner may be a player,
   * and the game master an account that does not own anything. The owner's own role is changed in the form of the campaign. A role in a
   * session's own row (`session_participants`) still beats this one, and the played sessions are not rewritten: the history stays as it was.
   */
  r.add('PUT', '/api/campaigns/:id/members/:memberId/role', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const c = ownedCampaign(user, ctx.params['id'] ?? '');
    const role = ctx.object()['role'];
    if (role !== 'player' && role !== 'gm') throw new HttpError(400, 'invalid_body');
    const member = one<{ id: number; user_id: string; role: string }>(
      app.db,
      'SELECT id, user_id, role FROM campaign_members WHERE id = ? AND campaign_id = ? AND user_id IS NOT NULL AND user_id <> ?',
      Number(ctx.params['memberId']),
      c.id,
      user.id,
    );
    if (!member) throw new HttpError(404, 'not_found');
    if (member.role !== role) {
      tx(app.db, () => {
        run(app.db, 'UPDATE campaign_members SET role = ? WHERE id = ?', role, member.id);
        if (role !== 'gm') dropSharedOf(app, c.id, member.user_id);
        notify(app, [member.user_id], 'campaign_role', { campaignId: c.id, campaign: c.name, role });
      });
    }
    ctx.json(200, { ok: true });
  });

  // ---------- announcements ----------

  const readAnnouncement = (ctx: import('../http').Ctx): string => readText(ctx.object()['text'], 1000, 'invalid_text', { required: true, multiline: true });
  const excerpt = (text: string): string => (text.length > 80 ? `${text.slice(0, 79)}…` : text);

  /** A campaign the user may announce in: its owner or a game master of it; anybody else gets 404. */
  const runCampaign = (user: UserRow, id: string): { id: string; name: string } => {
    const row = one<{ id: string; name: string }>(app.db, 'SELECT id, name FROM campaigns WHERE id = ?', id);
    if (!row || !runsCampaign(app, user.id, row.id)) throw new HttpError(404, 'not_found');
    return row;
  };

  r.add('POST', '/api/campaigns/:id/announcements', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const c = runCampaign(user, ctx.params['id'] ?? '');
    const text = readAnnouncement(ctx);
    if ((one<{ n: number }>(app.db, 'SELECT COUNT(*) AS n FROM announcements WHERE campaign_id = ?', c.id)?.n ?? 0) >= MAX_ANNOUNCEMENTS) throw new HttpError(409, 'too_many');
    const id = randomUUID();
    tx(app.db, () => {
      run(app.db, 'INSERT INTO announcements (id, campaign_id, session_id, author_id, text, created_at) VALUES (?, ?, NULL, ?, ?, ?)', id, c.id, user.id, text, nowIso());
      notify(app, memberIds(c.id, user.id), 'announcement', { campaignId: c.id, sessionId: null, where: c.name, text: excerpt(text) });
    });
    ctx.json(201, { announcements: announcementsOf(app, 'campaign_id', c.id, user.id) });
  });

  r.add('POST', '/api/sessions/:id/announcements', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const s = one<{ id: string; campaign_id: string | null; title: string; campaign_name: string | null; date: string }>(
      app.db,
      'SELECT s.id, s.campaign_id, s.title, c.name AS campaign_name, s.date FROM sessions_log s LEFT JOIN campaigns c ON c.id = s.campaign_id WHERE s.id = ?',
      ctx.params['id'] ?? '',
    );
    // the organiser of the session or its game master (the role in the session, else in its campaign)
    if (!s || !runsSession(app, user.id, s.id)) throw new HttpError(404, 'not_found');
    const text = readAnnouncement(ctx);
    if ((one<{ n: number }>(app.db, 'SELECT COUNT(*) AS n FROM announcements WHERE session_id = ?', s.id)?.n ?? 0) >= MAX_ANNOUNCEMENTS) throw new HttpError(409, 'too_many');
    const id = randomUUID();
    tx(app.db, () => {
      run(app.db, 'INSERT INTO announcements (id, campaign_id, session_id, author_id, text, created_at) VALUES (?, NULL, ?, ?, ?, ?)', id, s.id, user.id, text, nowIso());
      const to = s.campaign_id
        ? memberIds(s.campaign_id, user.id)
        : all<{ user_id: string }>(app.db, 'SELECT user_id FROM session_participants WHERE session_id = ? AND user_id IS NOT NULL AND user_id <> ?', s.id, user.id).map((p) => p.user_id);
      const label = [s.campaign_name, s.title].filter(Boolean).join(': ') || s.date;
      notify(app, to, 'announcement', { campaignId: s.campaign_id, sessionId: s.id, where: label, text: excerpt(text) });
    });
    ctx.json(201, { announcements: announcementsOf(app, 'session_id', s.id, user.id) });
  });

  /** A correction of the text: only its author, and only while they may still announce there. Nobody is notified again. */
  r.add('PUT', '/api/announcements/:id', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const row = one<{ id: string; campaign_id: string | null; session_id: string | null; author_id: string | null }>(
      app.db,
      'SELECT id, campaign_id, session_id, author_id FROM announcements WHERE id = ?',
      ctx.params['id'] ?? '',
    );
    const allowed = row && row.author_id === user.id && (row.campaign_id ? runsCampaign(app, user.id, row.campaign_id) : row.session_id ? runsSession(app, user.id, row.session_id) : false);
    if (!row || !allowed) throw new HttpError(404, 'not_found');
    const text = readAnnouncement(ctx);
    run(app.db, 'UPDATE announcements SET text = ?, edited_at = ? WHERE id = ?', text, nowIso(), row.id);
    ctx.json(200, row.campaign_id ? { announcements: announcementsOf(app, 'campaign_id', row.campaign_id, user.id) } : { announcements: announcementsOf(app, 'session_id', row.session_id!, user.id) });
  });

  r.add('DELETE', '/api/announcements/:id', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const row = one<{ id: string }>(
      app.db,
      `SELECT a.id FROM announcements a LEFT JOIN campaigns c ON c.id = a.campaign_id LEFT JOIN sessions_log s ON s.id = a.session_id
       WHERE a.id = ? AND (c.owner_id = ? OR s.owner_id = ? OR a.author_id = ?)`,
      ctx.params['id'] ?? '',
      user.id,
      user.id,
      user.id,
    );
    if (!row) throw new HttpError(404, 'not_found');
    run(app.db, 'DELETE FROM announcements WHERE id = ?', row.id);
    ctx.empty();
  });
}
