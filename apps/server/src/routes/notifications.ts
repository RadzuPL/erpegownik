import { HOUR, limit, type App } from '../context';
import { all, nowIso, one, run } from '../db';
import { HttpError, type Router } from '../http';
import { requireUser } from '../session';

interface NotificationRow {
  id: number;
  kind: string;
  data: string;
  created_at: string;
  read_at: string | null;
}

/** What happened to the user: the events of their campaigns and polls. The text is made in the browser from `kind` and `data`. */
export function registerNotificationRoutes(r: Router, app: App) {
  const unread = (userId: string): number => one<{ n: number }>(app.db, 'SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', userId)?.n ?? 0;

  r.add('GET', '/api/notifications', (ctx) => {
    const user = requireUser(app, ctx);
    const rows = all<NotificationRow>(app.db, 'SELECT id, kind, data, created_at, read_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 100', user.id);
    ctx.json(200, {
      unread: unread(user.id),
      notifications: rows.map((n) => ({ id: n.id, kind: n.kind, data: JSON.parse(n.data) as unknown, createdAt: n.created_at, read: n.read_at !== null })),
    });
  });

  r.add('GET', '/api/notifications/count', (ctx) => {
    const user = requireUser(app, ctx);
    ctx.json(200, { unread: unread(user.id) });
  });

  /** `{ids: [...]}` marks those as read, `{all: true}` all of them. */
  r.add('POST', '/api/notifications/read', (ctx) => {
    const user = requireUser(app, ctx);
    limit(app, `write:${user.id}`, 600, HOUR);
    const b = ctx.object();
    if (b['all'] === true) {
      run(app.db, 'UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', nowIso(), user.id);
    } else {
      const ids = b['ids'];
      if (!Array.isArray(ids) || ids.length > 200 || !ids.every((i) => Number.isInteger(i))) throw new HttpError(400, 'invalid_ids');
      for (const id of ids as number[]) run(app.db, 'UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL', nowIso(), id, user.id);
    }
    ctx.json(200, { unread: unread(user.id) });
  });
}
