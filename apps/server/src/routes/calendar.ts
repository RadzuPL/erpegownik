import { randomUUID } from 'node:crypto';
import { HOUR, limit, type App } from '../context';
import { all, one, run } from '../db';
import { HttpError, type Router } from '../http';
import { requireUser } from '../session';
import { readDate, readTime } from '../validate';

const MAX_BUSY = 5000;

interface BusyRow {
  id: string;
  date: string;
  from_time: string | null;
  to_time: string | null;
}

/** Busy slots: a date and, optionally, a time range. Nothing else is kept (no description of what the time is for). */
export function registerCalendarRoutes(r: Router, app: App) {
  r.add('GET', '/api/busy', (ctx) => {
    const user = requireUser(app, ctx);
    const q = ctx.url.searchParams;
    const where = ['user_id = ?'];
    const params: string[] = [user.id];
    if (q.get('from')) {
      where.push('date >= ?');
      params.push(readDate(q.get('from'), 'invalid_range'));
    }
    if (q.get('to')) {
      where.push('date <= ?');
      params.push(readDate(q.get('to'), 'invalid_range'));
    }
    const rows = all<BusyRow>(app.db, `SELECT id, date, from_time, to_time FROM busy_slots WHERE ${where.join(' AND ')} ORDER BY date, COALESCE(from_time, '')`, ...params);
    ctx.json(200, { busy: rows.map((b) => ({ id: b.id, date: b.date, fromTime: b.from_time, toTime: b.to_time })) });
  });

  r.add('POST', '/api/busy', (ctx) => {
    const user = requireUser(app, ctx);
    limit(app, `write:${user.id}`, 600, HOUR);
    const b = ctx.object();
    const date = readDate(b['date']);
    const fromTime = readTime(b['fromTime']);
    const toTime = readTime(b['toTime']);
    // either the whole day (no times) or a range with both ends
    if ((fromTime === null) !== (toTime === null)) throw new HttpError(400, 'invalid_time');
    if (fromTime !== null && toTime !== null && toTime <= fromTime) throw new HttpError(400, 'invalid_time');
    if ((one<{ n: number }>(app.db, 'SELECT COUNT(*) AS n FROM busy_slots WHERE user_id = ?', user.id)?.n ?? 0) >= MAX_BUSY) throw new HttpError(409, 'too_many');
    const id = randomUUID();
    run(app.db, 'INSERT INTO busy_slots (id, user_id, date, from_time, to_time) VALUES (?, ?, ?, ?, ?)', id, user.id, date, fromTime, toTime);
    ctx.json(201, { busy: { id, date, fromTime, toTime } });
  });

  r.add('DELETE', '/api/busy/:id', (ctx) => {
    const user = requireUser(app, ctx);
    const n = run(app.db, 'DELETE FROM busy_slots WHERE id = ? AND user_id = ?', ctx.params['id'] ?? '', user.id).changes;
    if (n === 0) throw new HttpError(404, 'not_found');
    ctx.empty();
  });
}
