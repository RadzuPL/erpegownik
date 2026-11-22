import { api, type NotificationItem } from '../api';
import { fmtDate } from '../dates';
import { useI18n, type TKey } from '../i18n';
import { Link } from '../router';
import { useFetch } from '../ui';

/** Where a notification leads, as a path inside the app. */
function target(n: NotificationItem): string | null {
  const d = n.data;
  switch (n.kind) {
    case 'member_joined':
    case 'member_left':
      return d['campaignId'] ? `/campaigns/${d['campaignId']}?tab=people` : null;
    case 'member_removed':
      return null;
    case 'transfer_offered':
    case 'transfer_accepted':
    case 'campaign_role':
    case 'shared_card_set':
      return d['campaignId'] ? `/campaigns/${d['campaignId']}` : null;
    case 'transfer_declined':
      return d['campaignId'] ? `/campaigns/${d['campaignId']}?tab=people` : null;
    case 'poll_opened':
      return d['token'] ? `/p/${d['token']}` : null;
    case 'date_chosen':
      return d['sessionId'] ? `/sessions/${d['sessionId']}` : d['token'] ? `/p/${d['token']}` : null;
    case 'signup_new':
    case 'signup_cancelled':
    case 'signup_promoted':
    case 'signup_waitlisted':
      return d['sessionId'] ? `/sessions/${d['sessionId']}` : null;
    case 'signup_removed':
      return null;
    case 'friend_request':
    case 'friend_accepted':
    case 'friend_joined':
    case 'welcome_friends':
      return '/friends';
    case 'welcome_profile':
      return '/account';
    case 'invited_campaign':
    case 'invited_session':
      return '/open';
    case 'invitation_accepted':
      return d['sessionId'] ? `/sessions/${d['sessionId']}?tab=people` : null;
    case 'announcement':
      return d['sessionId'] ? `/sessions/${d['sessionId']}?tab=announcements` : d['campaignId'] ? `/campaigns/${d['campaignId']}?tab=announcements` : null;
  }
}

export function Notifications() {
  const { t, lang, date } = useI18n();
  const list = useFetch<{ notifications: NotificationItem[]; unread: number }>('/api/notifications');
  const items = list.data?.notifications ?? [];
  const hasUnread = (list.data?.unread ?? 0) > 0;

  /** Opening a notification reads that one; the rest stay as they were until they are opened or all are marked. */
  function markRead(ids: number[] | 'all') {
    const body = ids === 'all' ? { all: true } : { ids };
    void api('POST', '/api/notifications/read', body).then(() => {
      if (list.data) {
        const set = new Set(ids === 'all' ? list.data.notifications.map((n) => n.id) : ids);
        const notifications = list.data.notifications.map((n) => (set.has(n.id) ? { ...n, read: true } : n));
        list.setData({ notifications, unread: notifications.filter((n) => !n.read).length });
      }
      window.dispatchEvent(new Event('erpegownik:notifications'));
    });
  }

  function text(n: NotificationItem): string {
    const d = n.data;
    const vars: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(d)) vars[k] = v ?? '';
    if (n.kind === 'signup_new') vars['state'] = t(d['status'] === 'waiting' ? 'notif.state.waiting' : 'notif.state.confirmed');
    if (n.kind === 'signup_promoted' || n.kind === 'signup_waitlisted' || n.kind === 'signup_removed') {
      vars['when'] = `${fmtDate(String(d['date']), lang)}${d['time'] ? ` · ${String(d['time'])}` : ''}`;
    }
    if (n.kind === 'invited_session') vars['when'] = `${fmtDate(String(d['date']), lang)}${d['time'] ? ` · ${String(d['time'])}` : ''}`;
    if (n.kind === 'date_chosen') {
      vars['when'] = `${fmtDate(String(d['date']), lang)}${d['time'] ? ` · ${String(d['time'])}` : ''}`;
    }
    if (n.kind === 'member_joined' || n.kind === 'member_left') vars['name'] = String(d['name'] || t('people.unnamed'));
    if (n.kind === 'campaign_role') vars['role'] = t(d['role'] === 'gm' ? 'role.gm' : 'role.player');
    if (n.kind === 'transfer_offered' || n.kind === 'transfer_accepted' || n.kind === 'transfer_declined') vars['name'] = String(d['name'] || t('people.unnamed'));
    if (n.kind === 'poll_opened') vars['campaign'] = String(d['campaign'] ?? '');
    return t(`notif.${n.kind}` as TKey, vars);
  }

  return (
    <div className="page narrow">
      <div className="page-head">
        <h1>{t('notif.title')}</h1>
        {hasUnread && (
          <button type="button" className="btn sm" onClick={() => markRead('all')}>
            {t('notif.markAll')}
          </button>
        )}
      </div>
      {list.error && <p className="msg error" role="alert">{list.error}</p>}
      {list.data && items.length === 0 && <p className="muted">{t('notif.empty')}</p>}
      <ul className="notif-list">
        {items.map((n) => {
          const to = target(n);
          return (
            <li key={n.id} className={n.read ? '' : 'unread'}>
              {to ? (
                <Link to={to} onNavigate={() => (n.read ? undefined : markRead([n.id]))}>
                  {text(n)}
                </Link>
              ) : (
                <span>{text(n)}</span>
              )}
              {!n.read && !to && (
                <button type="button" className="btn sm" onClick={() => markRead([n.id])}>
                  {t('notif.markOne')}
                </button>
              )}
              <span className="muted small">{date(n.createdAt)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
