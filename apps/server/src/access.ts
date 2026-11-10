/**
 * Who may read a session. Everything that changes data goes through the owner's checks in the routes; reading is decided here,
 * in one place: the owner, a member of the campaign the session belongs to, and an account listed as a participant of it.
 * Anyone else gets 404, never 403.
 */

/** `s` is `sessions_log`; three `?`, see `visibleParams`. */
export const VISIBLE_SESSION = `(s.owner_id = ? OR s.campaign_id IN (SELECT campaign_id FROM campaign_members WHERE user_id = ?) OR s.id IN (SELECT session_id FROM session_participants WHERE user_id = ?))`;

export const visibleParams = (userId: string): string[] => [userId, userId, userId];

/** The role of the user in session `s`: their own row of the session, else their role in the campaign, else a player. Two `?`. */
export const ROLE_IN_SESSION = `COALESCE((SELECT role FROM session_participants WHERE session_id = s.id AND user_id = ?), (SELECT role FROM campaign_members WHERE campaign_id = s.campaign_id AND user_id = ?), 'player')`;

export const roleParams = (userId: string): string[] => [userId, userId];

/** The campaigns the user belongs to (the owner always has a row of their own). `c` is `campaigns`; one `?`. */
export const MEMBER_CAMPAIGN = `c.id IN (SELECT campaign_id FROM campaign_members WHERE user_id = ?)`;
