import type { App } from './context';
import { nowIso, run } from './db';

export type NotificationKind = 'member_joined' | 'member_left' | 'member_removed' | 'poll_opened' | 'date_chosen' | 'announcement'
  | 'invited_campaign' | 'invited_session' | 'invitation_accepted' | 'friend_request' | 'friend_accepted' | 'signup_new' | 'signup_cancelled' | 'signup_removed' | 'signup_promoted' | 'signup_waitlisted' | 'friend_joined' | 'welcome_profile' | 'welcome_friends'
  | 'transfer_offered' | 'transfer_accepted' | 'transfer_declined' | 'campaign_role' | 'shared_card_set';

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

/**
 * What a new account is told first: to choose a display name (the others see it instead of the e-mail address) and where to decide
 * whether it can be found and to look for friends. Two items, because each one leads to the page it is about; the list shows the
 * later one first, so the name comes on top. Not sent to the administrator made at the first start: that is the person who set it up.
 */
export function welcome(app: App, userId: string): void {
  notify(app, [userId], 'welcome_friends', {});
  notify(app, [userId], 'welcome_profile', {});
}
