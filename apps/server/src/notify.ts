import type { App } from './context';
import { nowIso, run } from './db';

export type NotificationKind = 'member_joined' | 'member_left' | 'member_removed' | 'poll_opened' | 'date_chosen' | 'announcement'
  | 'invited_campaign' | 'invited_session' | 'invitation_accepted' | 'friend_request' | 'friend_accepted' | 'signup_new' | 'signup_cancelled' | 'signup_removed' | 'signup_promoted' | 'signup_waitlisted';

/**
 * An event for somebody, kept in a table with a channel. Only `app` exists now; an e-mail or Discord channel would read the same rows,
 * so nothing here changes when it comes. `data` holds ids and names (what the text needs), never more.
 */
export function notify(app: App, userIds: Iterable<string>, kind: NotificationKind, data: Record<string, string | number | null>): void {
  const json = JSON.stringify(data);
  const now = nowIso();
  for (const id of new Set(userIds)) {
    run(app.db, "INSERT INTO notifications (user_id, kind, data, channel, created_at) VALUES (?, ?, ?, 'app', ?)", id, kind, json, now);
  }
}
