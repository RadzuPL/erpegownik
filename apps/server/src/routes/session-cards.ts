import { HOUR, limit, type App } from '../context';
import { all, one, run, type UserRow } from '../db';
import { HttpError, type Ctx, type Router } from '../http';
import { requireUser } from '../session';
import { ROLE_IN_SESSION, roleParams, VISIBLE_SESSION, visibleParams } from '../access';

interface SessionBrief {
  id: string;
  owner_id: string;
  campaign_id: string | null;
}

interface EntryRow {
  row_id: number | null;
  user_id: string;
  role: 'player' | 'gm';
  name: string;
  display_name: string | null;
  pick: string | null;
  camp_pick: string | null;
}

interface CharRow {
  id: string;
  name: string;
  template_id: string | null;
  data: string | null;
  avatar_at: string | null;
}

/**
 * The characters of a session. Everybody who may see the session (`access.ts`) sees who plays what: the name of the character, the
 * name of the player, the picture. Whoever is a game master of the session (their own role in it, else their role in its campaign)
 * opens the whole card, read only, and so does its owner. A participant brings a card of their own to the session; a member of the
 * campaign of the session who has no row of their own uses the card they put into the campaign (`campaign-cards.ts`), and so does a
 * participant who picked nothing for this session. The organiser can make an account that is in the session a game master of it,
 * which gives that person the read access to the cards of the players, nothing else of the session. The cards a person did not
 * bring, and the notes of a card, stay hidden as everywhere (`accessTo`).
 */
export function registerSessionCardRoutes(r: Router, app: App) {
  const write = (user: UserRow) => limit(app, `write:${user.id}`, 600, HOUR);

  /** The session if the viewer may see it, else 404 (a stranger learns nothing). */
  const visible = (user: UserRow, ctx: Ctx): SessionBrief => {
    const row = one<SessionBrief>(
      app.db,
      `SELECT s.id, s.owner_id, s.campaign_id FROM sessions_log s WHERE s.id = ? AND ${VISIBLE_SESSION}`,
      ctx.params['id'] ?? '',
      ...visibleParams(user.id),
    );
    if (!row) throw new HttpError(404, 'not_found');
    return row;
  };

  const characterOf = (id: string | null, ownerId: string): CharRow | undefined =>
    id === null
      ? undefined
      : one<CharRow>(
          app.db,
          `SELECT ch.id, ch.name, ch.template_id, ch.data, (SELECT updated_at FROM character_avatars a WHERE a.character_id = ch.id) AS avatar_at
           FROM characters ch WHERE ch.id = ? AND ch.owner_id = ?`,
          id,
          ownerId,
        );

  /** What the player wrote in the field *player* of the card, if anything. */
  const typedPlayer = (data: string | null): string => {
    if (!data) return '';
    try {
      const v = (JSON.parse(data) as Record<string, unknown>)['player'];
      return typeof v === 'string' ? v.trim() : '';
    } catch {
      return ''; // a card that does not read shows the account name
    }
  };

  r.add('GET', '/api/sessions/:id/cards', (ctx) => {
    const user = requireUser(app, ctx);
    const s = visible(user, ctx);
    const myRole = one<{ role: 'player' | 'gm' }>(app.db, `SELECT ${ROLE_IN_SESSION} AS role FROM sessions_log s WHERE s.id = ?`, ...roleParams(user.id), s.id)?.role ?? 'player';
    const gm = myRole === 'gm';
    const isOwner = s.owner_id === user.id;

    // accounts that are in the session itself: the organiser, people who accepted an invitation or signed up, people of a poll
    const own = all<EntryRow>(
      app.db,
      `SELECT p.id AS row_id, p.user_id, p.role, p.name, u.display_name, p.character_id AS pick,
              (SELECT cm.character_id FROM campaign_members cm JOIN sessions_log sl ON sl.campaign_id = cm.campaign_id
               WHERE sl.id = p.session_id AND cm.user_id = p.user_id) AS camp_pick
       FROM session_participants p LEFT JOIN users u ON u.id = p.user_id
       WHERE p.session_id = ? AND p.user_id IS NOT NULL ORDER BY p.id`,
      s.id,
    );
    // members of the campaign see the session through it and need no row of their own
    const viaCampaign = s.campaign_id
      ? all<EntryRow>(
          app.db,
          `SELECT NULL AS row_id, m.user_id, m.role, m.name, u.display_name, NULL AS pick, m.character_id AS camp_pick
           FROM campaign_members m LEFT JOIN users u ON u.id = m.user_id
           WHERE m.campaign_id = ? AND m.user_id IS NOT NULL
             AND m.user_id NOT IN (SELECT user_id FROM session_participants WHERE session_id = ? AND user_id IS NOT NULL)
           ORDER BY m.id`,
          s.campaign_id,
          s.id,
        )
      : [];

    const entries = [...own, ...viaCampaign].map((e) => {
      const fromSession = characterOf(e.pick, e.user_id);
      const ch = fromSession ?? characterOf(e.camp_pick, e.user_id);
      const you = e.user_id === user.id;
      return {
        userId: e.user_id,
        rowId: e.row_id,
        role: e.role,
        you,
        organiser: e.user_id === s.owner_id,
        playerName: (ch && typedPlayer(ch.data)) || e.name || e.display_name || '',
        // an account with a row of its own chooses on the session page; the others choose in the campaign
        canPick: you && e.row_id !== null,
        canSetRole: isOwner && e.row_id !== null && e.user_id !== s.owner_id,
        character: ch
          ? {
              id: ch.id,
              name: ch.name,
              templateId: ch.template_id,
              avatarVersion: ch.avatar_at,
              fromCampaign: fromSession === undefined,
              // the whole card: its owner or a game master of the session (the server decides again when it is opened)
              canOpen: you || gm,
            }
          : null,
      };
    });
    // the game masters first, then the order in which they came
    entries.sort((a, b) => Number(b.role === 'gm') - Number(a.role === 'gm'));
    ctx.json(200, { myRole, campaignId: s.campaign_id, members: entries });
  });

  /** A participant brings one of their own cards to the session, or takes it out with null. */
  r.add('PUT', '/api/sessions/:id/character', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const s = visible(user, ctx);
    const id = ctx.object()['characterId'];
    if (id !== null && typeof id !== 'string') throw new HttpError(400, 'invalid_body');
    const row = one<{ id: number }>(app.db, 'SELECT id FROM session_participants WHERE session_id = ? AND user_id = ?', s.id, user.id);
    // somebody who sees the session only through its campaign puts the card into the campaign, which is the card of all its sessions
    if (!row) throw new HttpError(409, 'pick_in_campaign');
    if (id !== null && !one(app.db, 'SELECT 1 FROM characters WHERE id = ? AND owner_id = ?', id, user.id)) throw new HttpError(404, 'not_found');
    run(app.db, 'UPDATE session_participants SET character_id = ? WHERE id = ?', id, row.id);
    ctx.json(200, { ok: true });
  });

  /** The organiser makes an account of the session a game master of it, or a player again. */
  r.add('PUT', '/api/sessions/:id/participants/:rowId/role', (ctx) => {
    const user = requireUser(app, ctx);
    write(user);
    const s = visible(user, ctx);
    if (s.owner_id !== user.id) throw new HttpError(404, 'not_found');
    const role = ctx.object()['role'];
    if (role !== 'player' && role !== 'gm') throw new HttpError(400, 'invalid_body');
    const n = Number(ctx.params['rowId']);
    const row = Number.isInteger(n)
      ? one<{ id: number; user_id: string | null }>(app.db, 'SELECT id, user_id FROM session_participants WHERE id = ? AND session_id = ?', n, s.id)
      : undefined;
    // only an account, and never the organiser's own row (that role is changed in the form of the session)
    if (!row || row.user_id === null || row.user_id === s.owner_id) throw new HttpError(404, 'not_found');
    run(app.db, 'UPDATE session_participants SET role = ? WHERE id = ?', role, row.id);
    ctx.json(200, { ok: true });
  });
}
