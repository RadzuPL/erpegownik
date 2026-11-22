import { randomUUID } from 'node:crypto';
import { HOUR, limit, type App } from '../context';
import { all, one, run, tx, type UserRow } from '../db';
import { HttpError, type Router } from '../http';
import { notify } from '../notify';
import { requireUser } from '../session';
import { dropSharedOf } from '../shared-cards';
import { MAX } from './diary';

/**
 * Handing a campaign over. The owner offers it to one of its members (an account, never a name typed in); the member sees the offer on the
 * page of the campaign and in the bell and answers. Nobody is given a campaign without saying yes, and the owner can take the offer back
 * until then. Accepting moves, in one transaction, everything that hangs on the owner: the campaign, its sessions, its polls and the game
 * system (systems are per account, so the new owner gets a copy of the one in use, or the one of the same name they already have). The old
 * owner stays a member of the campaign and a participant of its sessions, as a player, so everything remains visible to them and keeps
 * counting in their statistics; what they can no longer do is change it. The new owner can hand it back the same way.
 */

interface OfferRow {
  id: string;
  name: string;
  owner_id: string;
  transfer_to: string | null;
}

export function registerTransferRoutes(r: Router, app: App) {
  const write = (user: UserRow) => limit(app, `write:${user.id}`, 600, HOUR);

  /** The name a person goes by in a campaign: the one they gave there, else their display name, else nothing. */
  const nameIn = (campaignId: string, userId: string): string =>
    one<{ name: string }>(
      app.db,
      `SELECT COALESCE(NULLIF((SELECT cm.name FROM campaign_members cm WHERE cm.campaign_id = ? AND cm.user_id = u.id), ''), NULLIF(u.display_name, ''), '') AS name
       FROM users u WHERE u.id = ?`,
      campaignId,
      userId,
    )?.name ?? '';

  const count = (sql: string, ...params: string[]): number => one<{ n: number }>(app.db, sql, ...params)?.n ?? 0;

  /** The owner offers the campaign to one of its members, `memberId` being the member's row. A new offer replaces the old one. */
  r.add('POST', '/api/campaigns/:id/transfer', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const c = one<OfferRow>(app.db, 'SELECT id, name, owner_id, transfer_to FROM campaigns WHERE id = ? AND owner_id = ?', ctx.params['id'] ?? '', user.id);
    if (!c) throw new HttpError(404, 'not_found');
    const memberId = ctx.object()['memberId'];
    if (typeof memberId !== 'number' || !Number.isInteger(memberId)) throw new HttpError(400, 'invalid_body');
    // an account of the campaign that is not the owner, and that can sign in (a blocked or unconfirmed one is not given anything)
    const target = one<{ user_id: string }>(
      app.db,
      `SELECT m.user_id FROM campaign_members m JOIN users u ON u.id = m.user_id
       WHERE m.id = ? AND m.campaign_id = ? AND m.user_id <> ? AND u.status = 'active'`,
      memberId,
      c.id,
      user.id,
    );
    if (!target) throw new HttpError(404, 'not_found');
    // the same offer again changes nothing and tells nobody twice
    if (c.transfer_to !== target.user_id) {
      tx(app.db, () => {
        run(app.db, 'UPDATE campaigns SET transfer_to = ? WHERE id = ?', target.user_id, c.id);
        notify(app, [target.user_id], 'transfer_offered', { campaignId: c.id, campaign: c.name, name: nameIn(c.id, user.id) });
      });
    }
    ctx.json(200, { ok: true });
  });

  /**
   * Ends an offer: the owner takes it back (nobody is told; the offer just goes), or the person it was made to declines (the owner is told).
   * Anybody else gets 404.
   */
  r.add('DELETE', '/api/campaigns/:id/transfer', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const c = one<OfferRow>(
      app.db,
      'SELECT id, name, owner_id, transfer_to FROM campaigns WHERE id = ? AND transfer_to IS NOT NULL AND (owner_id = ? OR transfer_to = ?)',
      ctx.params['id'] ?? '',
      user.id,
      user.id,
    );
    if (!c) throw new HttpError(404, 'not_found');
    tx(app.db, () => {
      run(app.db, 'UPDATE campaigns SET transfer_to = NULL WHERE id = ?', c.id);
      if (c.transfer_to === user.id) notify(app, [c.owner_id], 'transfer_declined', { campaignId: c.id, campaign: c.name, name: nameIn(c.id, user.id) });
    });
    ctx.empty();
  });

  /** The person the campaign was offered to takes it over. */
  r.add('POST', '/api/campaigns/:id/transfer/accept', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const c = one<OfferRow & { system_id: string | null }>(
      app.db,
      'SELECT id, name, owner_id, transfer_to, system_id FROM campaigns WHERE id = ? AND transfer_to = ?',
      ctx.params['id'] ?? '',
      user.id,
    );
    if (!c) throw new HttpError(404, 'not_found');
    const mine = one<{ name: string; role: 'player' | 'gm' }>(app.db, 'SELECT name, role FROM campaign_members WHERE campaign_id = ? AND user_id = ?', c.id, user.id);
    if (!mine) throw new HttpError(404, 'not_found');
    const sessions = all<{ id: string; system_id: string | null }>(app.db, 'SELECT id, system_id FROM sessions_log WHERE campaign_id = ?', c.id);
    // the same caps as for something the person made themselves
    if (count('SELECT COUNT(*) AS n FROM campaigns WHERE owner_id = ?', user.id) >= MAX.campaigns) throw new HttpError(409, 'too_many');
    if (count('SELECT COUNT(*) AS n FROM sessions_log WHERE owner_id = ?', user.id) + sessions.length > MAX.sessions) throw new HttpError(409, 'too_many');
    const oldOwner = c.owner_id;

    tx(app.db, () => {
      // a game system belongs to the account that made it: the new owner uses the one they have under that name, or gets a copy
      const mapped = new Map<string, string | null>();
      const systemFor = (id: string | null): string | null => {
        if (id === null) return null;
        if (mapped.has(id)) return mapped.get(id) ?? null;
        let out: string | null = null;
        const sys = one<{ name: string; created_by: string | null }>(app.db, 'SELECT name, created_by FROM systems WHERE id = ?', id);
        if (sys) {
          if (sys.created_by === user.id) out = id;
          else {
            const have = one<{ id: string }>(app.db, 'SELECT id FROM systems WHERE created_by = ? AND name = ? COLLATE NOCASE', user.id, sys.name);
            if (have) out = have.id;
            else {
              if (count('SELECT COUNT(*) AS n FROM systems WHERE created_by = ?', user.id) >= MAX.systems) throw new HttpError(409, 'too_many');
              out = randomUUID();
              run(app.db, 'INSERT INTO systems (id, name, created_by) VALUES (?, ?, ?)', out, sys.name, user.id);
            }
          }
        }
        mapped.set(id, out);
        return out;
      };

      run(app.db, 'UPDATE campaigns SET owner_id = ?, transfer_to = NULL, system_id = ? WHERE id = ?', user.id, systemFor(c.system_id), c.id);
      run(app.db, 'UPDATE polls SET owner_id = ? WHERE campaign_id = ? AND owner_id = ?', user.id, c.id, oldOwner);
      // the old owner stays a player: the cards of theirs that the campaign shared are taken out, the new owner puts in their own
      dropSharedOf(app, c.id, oldOwner);
      // invitations addressed to friends were the old owner's to send (only a friend of the sender can be invited): the new owner sends their own
      run(app.db, 'DELETE FROM invitations WHERE campaign_id = ?', c.id);

      const typed = [mine.name, user.display_name].filter((n) => n !== '');
      for (const s of sessions) {
        // the sessions of a campaign were all made by its owner; an import batch is the old owner's to undo, so the tag goes
        run(app.db, 'UPDATE sessions_log SET owner_id = ?, system_id = ?, import_batch = NULL WHERE id = ?', user.id, systemFor(s.system_id), s.id);
        run(app.db, 'DELETE FROM invitations WHERE session_id = ?', s.id);
        // the new owner is a participant of every session, as the owner always is: a name typed in for them becomes them (and keeps its
        // role in that session), else a row of their own with their role in the campaign. Somebody who already has a row keeps it.
        if (one(app.db, 'SELECT 1 AS x FROM session_participants WHERE session_id = ? AND user_id = ?', s.id, user.id)) continue;
        let claimed = false;
        for (const n of typed) {
          const row = one<{ id: number }>(app.db, 'SELECT id FROM session_participants WHERE session_id = ? AND user_id IS NULL AND name = ? COLLATE NOCASE ORDER BY id', s.id, n);
          if (row) {
            run(app.db, "UPDATE session_participants SET user_id = ?, name = '' WHERE id = ?", user.id, row.id);
            claimed = true;
            break;
          }
        }
        if (!claimed) run(app.db, "INSERT INTO session_participants (session_id, user_id, name, role) VALUES (?, ?, '', ?)", s.id, user.id, mine.role);
      }
      notify(app, [oldOwner], 'transfer_accepted', { campaignId: c.id, campaign: c.name, name: nameIn(c.id, user.id) });
    });
    ctx.json(200, { campaignId: c.id });
  });
}
