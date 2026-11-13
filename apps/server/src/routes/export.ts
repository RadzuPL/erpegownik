import { HOUR, limit, type App } from '../context';
import { all, one } from '../db';
import { HttpError, type Router } from '../http';
import { requireUser } from '../session';
import { VISIBLE_SESSION, visibleParams } from '../access';
import { SESSION_ICS_SELECT, sendIcs, type IcsSessionRow } from './signups';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_EVENTS = 2000;

/** Export of the diary to a calendar: one session, or the planned ones. Only what the user may see; no import of anything, by decision. */
export function registerExportRoutes(r: Router, app: App) {
  r.add('GET', '/api/sessions/:id/ics', (ctx) => {
    const user = requireUser(app, ctx);
    limit(app, `export:user:${user.id}`, 120, HOUR);
    const s = one<IcsSessionRow>(app.db, `${SESSION_ICS_SELECT} WHERE s.id = ? AND ${VISIBLE_SESSION}`, ctx.params['id'] ?? '', ...visibleParams(user.id));
    if (!s) throw new HttpError(404, 'not_found');
    sendIcs(ctx, app, [s]);
  });

  /** The planned sessions of the user from a date on (default: today), optionally up to `to`. */
  r.add('GET', '/api/calendar.ics', (ctx) => {
    const user = requireUser(app, ctx);
    limit(app, `export:user:${user.id}`, 120, HOUR);
    const q = ctx.url.searchParams;
    const from = q.get('from') ?? new Date().toISOString().slice(0, 10);
    const to = q.get('to');
    if (!DATE.test(from) || (to !== null && !DATE.test(to))) throw new HttpError(400, 'invalid_date');
    const rows = all<IcsSessionRow>(
      app.db,
      `${SESSION_ICS_SELECT} WHERE ${VISIBLE_SESSION} AND s.status = 'planned' AND s.date >= ? ${to ? 'AND s.date <= ?' : ''} ORDER BY s.date, COALESCE(s.time, '') LIMIT ${MAX_EVENTS}`,
      ...visibleParams(user.id),
      from,
      ...(to ? [to] : []),
    );
    sendIcs(ctx, app, rows, 'chronomancer-plan.ics');
  });
}
