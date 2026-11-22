/**
 * Who may read a session. Everything that changes data goes through the owner's checks in the routes; reading is decided here,
 * in one place: the owner, a member of the campaign the session belongs to, and an account listed as a participant of it.
 * Anyone else gets 404, never 403.
 */

import type { App } from './context';
import { all, one, type CharacterRow, type UserRow } from './db';

/** `s` is `sessions_log`; three `?`, see `visibleParams`. */
export const VISIBLE_SESSION = `(s.owner_id = ? OR s.campaign_id IN (SELECT campaign_id FROM campaign_members WHERE user_id = ?) OR s.id IN (SELECT session_id FROM session_participants WHERE user_id = ?))`;

export const visibleParams = (userId: string): string[] => [userId, userId, userId];

/**
 * The sessions that count for the user (statistics): the visible ones, except those where they were marked absent (`session_absences`).
 * The organiser or the person themselves marks it; the session stays on their list and in their calendar. Four `?`, see `countedParams`.
 */
export const COUNTED_SESSION = `(${VISIBLE_SESSION} AND s.id NOT IN (SELECT session_id FROM session_absences WHERE user_id = ?))`;

export const countedParams = (userId: string): string[] => [...visibleParams(userId), userId];

/** The role of the user in session `s`: their own row of the session, else their role in the campaign, else a player. Two `?`. */
export const ROLE_IN_SESSION = `COALESCE((SELECT role FROM session_participants WHERE session_id = s.id AND user_id = ?), (SELECT role FROM campaign_members WHERE campaign_id = s.campaign_id AND user_id = ?), 'player')`;

export const roleParams = (userId: string): string[] => [userId, userId];

/** The campaigns the user belongs to (the owner always has a row of their own). `c` is `campaigns`; one `?`. */
export const MEMBER_CAMPAIGN = `c.id IN (SELECT campaign_id FROM campaign_members WHERE user_id = ?)`;

/**
 * Who runs a campaign: its owner (all of the administration) and the game masters of it (a member whose role is `gm`: the
 * announcements, the sheets of the players). An account is a game master of a campaign without owning it.
 */
export function runsCampaign(app: App, userId: string, campaignId: string): boolean {
  return (
    one(
      app.db,
      `SELECT 1 AS x FROM campaigns c
       WHERE c.id = ? AND (c.owner_id = ? OR EXISTS (SELECT 1 FROM campaign_members m WHERE m.campaign_id = c.id AND m.user_id = ? AND m.role = 'gm'))`,
      campaignId,
      userId,
      userId,
    ) !== undefined
  );
}

/** May speak in a session (announcements): the person can see it and is its organiser or its game master (`ROLE_IN_SESSION`). */
export function runsSession(app: App, userId: string, sessionId: string): boolean {
  return (
    one(
      app.db,
      `SELECT 1 AS x FROM sessions_log s WHERE s.id = ? AND ${VISIBLE_SESSION} AND (s.owner_id = ? OR ${ROLE_IN_SESSION} = 'gm')`,
      sessionId,
      ...visibleParams(userId),
      userId,
      ...roleParams(userId),
    ) !== undefined
  );
}

// ---------- character sheets ----------

/**
 * Who may see what of a card.
 *  - owner: everything, and the only one who changes anything;
 *  - admin: everything, read only;
 *  - gm: everything, read only, for a card that a member of a campaign of theirs put in, or a participant of a session of theirs
 *    brought (the game master of the session: its role, or the role in its campaign);
 *  - member: a player of such a campaign or session: the name of the character, the name of the player and the picture, nothing else;
 *  - editor: a member of a campaign whose game master put the card in as the shared card of its kind (`campaign_shared_cards`): the whole
 *    card, and its values may be changed (nothing else of it: not its notes, settings, picture or links, which stay with the owner).
 */
export type Access = 'owner' | 'editor' | 'admin' | 'gm' | 'member';

export const AVATAR_AT = '(SELECT updated_at FROM character_avatars a WHERE a.character_id = characters.id) AS avatar_at';

export function accessTo(app: App, user: UserRow, cardId: string): { card: CharacterRow; access: Access } | undefined {
  const card = one<CharacterRow>(app.db, `SELECT *, ${AVATAR_AT} FROM characters WHERE id = ?`, cardId);
  if (!card) return undefined;
  if (card.owner_id === user.id) return { card, access: 'owner' };
  // before the administrator: an administrator who plays in the campaign edits the shared card like everybody else
  if (isSharedWith(app, cardId, user.id)) return { card, access: 'editor' };
  if (user.role === 'admin') return { card, access: 'admin' };
  const mine = all<{ role: string }>(
    app.db,
    `SELECT me.role FROM campaign_members pin
     JOIN campaign_members me ON me.campaign_id = pin.campaign_id
     WHERE pin.character_id = ? AND me.user_id = ?`,
    cardId,
    user.id,
  );
  // a card a participant brought to a session (migration 17): read by the people of that session, the whole of it by its GMs
  const inSessions = all<{ role: string }>(
    app.db,
    `SELECT ${ROLE_IN_SESSION} AS role
     FROM session_participants pin JOIN sessions_log s ON s.id = pin.session_id
     WHERE pin.character_id = ? AND pin.user_id = ? AND ${VISIBLE_SESSION}`,
    ...roleParams(user.id),
    cardId,
    card.owner_id,
    ...visibleParams(user.id),
  );
  const roles = [...mine, ...inSessions];
  if (roles.length === 0) return undefined;
  return { card, access: roles.some((m) => m.role === 'gm') ? 'gm' : 'member' };
}

/** The card is the shared card of a campaign that `userId` is a member of (a game master as well as a player). */
export function isSharedWith(app: App, cardId: string, userId: string): boolean {
  return (
    one(
      app.db,
      `SELECT 1 AS x FROM campaign_shared_cards s JOIN campaign_members m ON m.campaign_id = s.campaign_id WHERE s.character_id = ? AND m.user_id = ?`,
      cardId,
      userId,
    ) !== undefined
  );
}

/** The template has a section its card shows to the people of the campaign or the session (`public` in the template): the basics of a character. */
export function hasPublicSection(app: App, templateId: string): boolean {
  return app.catalog.templates.get(templateId)?.template.sections.some((sec) => sec.public) ?? false;
}

/** The card as a whole (not just its public profile) may be read. */
export const mayReadCard = (access: Access): boolean => access !== 'member';

/** The values of the card may be changed: by its owner and by the members of a campaign it is shared with. */
export const mayEditCard = (access: Access): boolean => access === 'owner' || access === 'editor';

// ---------- the picture of an account ----------

/**
 * May `viewer` see the picture of the account `target`? Wherever the name of that person is shown to the viewer, the picture
 * is too, and nowhere else: themselves, an administrator, a friend or somebody with a pending request or invitation between them,
 * people of one campaign or one session (a campaign member counts as being in every session of it), the organiser of a session and
 * the people who signed up for it. `?1` is the viewer, `?2` the person.
 */
export function mayViewAccount(app: App, viewer: UserRow, target: string): boolean {
  if (viewer.id === target || viewer.role === 'admin') return true;
  return (
    one(
      app.db,
      `SELECT 1 AS x WHERE
         EXISTS (SELECT 1 FROM friendships WHERE (requester_id = ?1 AND addressee_id = ?2) OR (requester_id = ?2 AND addressee_id = ?1))
      OR EXISTS (SELECT 1 FROM invitations WHERE (inviter_id = ?1 AND invitee_id = ?2) OR (inviter_id = ?2 AND invitee_id = ?1))
      OR EXISTS (SELECT 1 FROM campaign_members a JOIN campaign_members b ON b.campaign_id = a.campaign_id WHERE a.user_id = ?1 AND b.user_id = ?2)
      OR EXISTS (SELECT 1 FROM session_participants a JOIN session_participants b ON b.session_id = a.session_id WHERE a.user_id = ?1 AND b.user_id = ?2)
      OR EXISTS (SELECT 1 FROM sessions_log s JOIN session_participants p ON p.session_id = s.id
                 WHERE (s.owner_id = ?1 AND p.user_id = ?2) OR (s.owner_id = ?2 AND p.user_id = ?1))
      OR EXISTS (SELECT 1 FROM sessions_log s JOIN campaign_members m ON m.campaign_id = s.campaign_id
                 WHERE (s.owner_id = ?1 AND m.user_id = ?2) OR (s.owner_id = ?2 AND m.user_id = ?1))
      OR EXISTS (SELECT 1 FROM session_participants p JOIN sessions_log s ON s.id = p.session_id JOIN campaign_members m ON m.campaign_id = s.campaign_id
                 WHERE (p.user_id = ?1 AND m.user_id = ?2) OR (p.user_id = ?2 AND m.user_id = ?1))
      OR EXISTS (SELECT 1 FROM session_signups g JOIN sessions_log s ON s.id = g.session_id
                 WHERE (s.owner_id = ?1 AND g.user_id = ?2) OR (s.owner_id = ?2 AND g.user_id = ?1))`,
      viewer.id,
      target,
    ) !== undefined
  );
}

/** Two accounts are in one campaign. */
export function shareCampaign(app: App, a: string, b: string): boolean {
  return (
    (one<{ n: number }>(
      app.db,
      'SELECT COUNT(*) AS n FROM campaign_members x JOIN campaign_members y ON y.campaign_id = x.campaign_id WHERE x.user_id = ? AND y.user_id = ?',
      a,
      b,
    )?.n ?? 0) > 0
  );
}
