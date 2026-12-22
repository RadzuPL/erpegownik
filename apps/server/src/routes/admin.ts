import type { App } from '../context';
import { all, nowIso, one, run, type UserRow } from '../db';
import { DiceBotError } from '../dicebot';
import { HttpError, type Ctx, type Router } from '../http';
import { requireAdmin } from '../session';
import { HOUR, limit } from '../context';
import { randomUUID } from 'node:crypto';
import { statSync } from 'node:fs';
import { welcome } from '../notify';
import { hashPassword } from '../security';
import { asLocale, issueToken, readEmail, readPassword, resetLink, sendActivation } from './auth';
import { inviteFor } from './dicebot';
import { NEW_ACCOUNT_UI } from '../ui-prefs';

/** Size of the database file in megabytes, with one decimal; 0 when it cannot be read. */
function databaseMb(file: string): number {
  try {
    return Math.round((statSync(file).size / (1024 * 1024)) * 10) / 10;
  } catch {
    return 0;
  }
}

const LIST_SQL = `
  SELECT u.id, u.email, u.display_name, u.role, u.status, u.locale, u.created_at, u.activated_at, u.last_login_at,
         (SELECT COUNT(*) FROM sessions_log s WHERE s.owner_id = u.id) AS sessions,
         (SELECT COUNT(*) FROM campaigns c WHERE c.owner_id = u.id) AS campaigns,
         (SELECT COUNT(*) FROM characters c WHERE c.owner_id = u.id) AS characters
  FROM users u`;

export function registerAdminRoutes(r: Router, app: App) {
  const view = (id: string) => one(app.db, `${LIST_SQL} WHERE u.id = ?`, id);

  const target = (ctx: Ctx): UserRow => {
    const u = one<UserRow>(app.db, 'SELECT * FROM users WHERE id = ?', ctx.params['id'] ?? '');
    if (!u) throw new HttpError(404, 'not_found');
    return u;
  };

  /** True when some other active admin would remain after removing `userId` from the admin group. */
  const otherAdminExists = (userId: string): boolean =>
    (one<{ n: number }>(
      app.db,
      "SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND status = 'active' AND id != ?",
      userId,
    )?.n ?? 0) > 0;

  const notSelf = (admin: UserRow, t: UserRow) => {
    if (admin.id === t.id) throw new HttpError(409, 'cannot_modify_self');
  };

  /** Every card there is, with its owner: an administrator sees all of them (read only; the owner alone changes a card). */
  r.add('GET', '/api/admin/characters', (ctx) => {
    requireAdmin(app, ctx);
    const rows = all<{ id: string; name: string; template_id: string; updated_at: string; owner_id: string; email: string; display_name: string; avatar_at: string | null }>(
      app.db,
      `SELECT c.id, c.name, c.template_id, c.updated_at, c.owner_id, u.email, u.display_name,
              (SELECT updated_at FROM character_avatars a WHERE a.character_id = c.id) AS avatar_at
       FROM characters c JOIN users u ON u.id = c.owner_id ORDER BY c.updated_at DESC LIMIT 2000`,
    );
    ctx.json(200, {
      characters: rows.map((c) => ({ id: c.id, name: c.name, templateId: c.template_id, updatedAt: c.updated_at, ownerId: c.owner_id, ownerEmail: c.email, ownerName: c.display_name, avatarVersion: c.avatar_at })),
    });
  });

  /** What the admin Settings page shows: the version, the uptime, the dice bot, the load of the container and a few numbers. */
  r.add('GET', '/api/admin/system', async (ctx) => {
    requireAdmin(app, ctx);
    const n = (sql: string) => one<{ n: number }>(app.db, sql)?.n ?? 0;
    let bot: { status: 'off' | 'ready' | 'unauthorized' | 'unavailable'; name?: string } = { status: 'off' };
    if (app.dicebot) {
      try {
        bot = { status: 'ready', name: (await app.dicebot.me()).name };
      } catch (e) {
        bot = { status: e instanceof DiceBotError && e.code === 'discord_unauthorized' ? 'unauthorized' : 'unavailable' };
      }
    }
    ctx.json(200, {
      version: app.config.version,
      startedAt: new Date(Date.now() - Math.round(process.uptime()) * 1000).toISOString(),
      uptimeSec: Math.round(process.uptime()),
      update: app.updates.status(),
      bot: { ...bot, inviteUrl: await inviteFor(app) },
      load: app.load.snapshot(),
      stats: {
        users: n('SELECT COUNT(*) AS n FROM users'),
        usersActive: n("SELECT COUNT(*) AS n FROM users WHERE status = 'active'"),
        usersPending: n("SELECT COUNT(*) AS n FROM users WHERE status = 'pending'"),
        usersBlocked: n("SELECT COUNT(*) AS n FROM users WHERE status = 'blocked'"),
        admins: n("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND status = 'active'"),
        campaigns: n('SELECT COUNT(*) AS n FROM campaigns'),
        sessions: n('SELECT COUNT(*) AS n FROM sessions_log'),
        sessionsPlayed: n("SELECT COUNT(*) AS n FROM sessions_log WHERE status = 'played'"),
        sessionsPlanned: n("SELECT COUNT(*) AS n FROM sessions_log WHERE status = 'planned'"),
        polls: n('SELECT COUNT(*) AS n FROM polls'),
        pollsOpen: n("SELECT COUNT(*) AS n FROM polls WHERE status = 'open'"),
        cards: n('SELECT COUNT(*) AS n FROM characters'),
        friendships: n("SELECT COUNT(*) AS n FROM friendships WHERE status = 'accepted'"),
        rooms: app.rooms.size,
        databaseMb: databaseMb(app.config.dbFile),
      },
    });
  });

  /** The "check now" button on the Settings page. */
  r.add('POST', '/api/admin/update-check', async (ctx) => {
    const admin = requireAdmin(app, ctx);
    limit(app, `update-check:${admin.id}`, 30, HOUR);
    ctx.json(200, { update: await app.updates.checkNow() });
  });

  /** Creates an account by hand: active at once, no e-mail needed. The admin hands the password over. */
  r.add('POST', '/api/admin/users', async (ctx) => {
    const admin = requireAdmin(app, ctx);
    limit(app, `admin-create:${admin.id}`, 60, HOUR);
    const email = readEmail(ctx);
    const password = readPassword(ctx);
    const body = ctx.object();
    const role = body['role'] === 'admin' ? 'admin' : 'user';
    if (one(app.db, 'SELECT 1 AS x FROM users WHERE email = ?', email)) throw new HttpError(409, 'email_taken');
    const id = randomUUID();
    const now = nowIso();
    run(
      app.db,
      "INSERT INTO users (id, email, password_hash, role, status, locale, created_at, activated_at, ui) VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?)",
      id,
      email,
      await hashPassword(password),
      role,
      asLocale(body['locale']),
      now,
      now,
      NEW_ACCOUNT_UI,
    );
    welcome(app, id);
    ctx.json(201, { user: view(id) });
  });

  r.add('GET', '/api/admin/users', (ctx) => {
    requireAdmin(app, ctx);
    ctx.json(200, { users: all(app.db, `${LIST_SQL} ORDER BY u.created_at DESC`) });
  });

  r.add('POST', '/api/admin/users/:id/activate', (ctx) => {
    requireAdmin(app, ctx);
    const t = target(ctx);
    if (t.status !== 'pending') throw new HttpError(409, 'not_pending');
    run(app.db, "UPDATE users SET status = 'active', activated_at = COALESCE(activated_at, ?) WHERE id = ?", nowIso(), t.id);
    ctx.json(200, { user: view(t.id) });
  });

  r.add('POST', '/api/admin/users/:id/block', (ctx) => {
    const admin = requireAdmin(app, ctx);
    const t = target(ctx);
    notSelf(admin, t);
    if (t.status === 'blocked') throw new HttpError(409, 'already_blocked');
    if (t.role === 'admin' && !otherAdminExists(t.id)) throw new HttpError(409, 'last_admin');
    run(app.db, "UPDATE users SET status = 'blocked' WHERE id = ?", t.id);
    run(app.db, 'DELETE FROM sessions WHERE user_id = ?', t.id);
    ctx.json(200, { user: view(t.id) });
  });

  r.add('POST', '/api/admin/users/:id/unblock', (ctx) => {
    requireAdmin(app, ctx);
    const t = target(ctx);
    if (t.status !== 'blocked') throw new HttpError(409, 'not_blocked');
    run(app.db, "UPDATE users SET status = 'active', activated_at = COALESCE(activated_at, ?) WHERE id = ?", nowIso(), t.id);
    ctx.json(200, { user: view(t.id) });
  });

  r.add('POST', '/api/admin/users/:id/role', (ctx) => {
    const admin = requireAdmin(app, ctx);
    const t = target(ctx);
    notSelf(admin, t);
    const role = ctx.object()['role'];
    if (role !== 'user' && role !== 'admin') throw new HttpError(400, 'invalid_role');
    if (role === 'user' && t.role === 'admin' && !otherAdminExists(t.id)) throw new HttpError(409, 'last_admin');
    run(app.db, 'UPDATE users SET role = ? WHERE id = ?', role, t.id);
    ctx.json(200, { user: view(t.id) });
  });

  r.add('POST', '/api/admin/users/:id/resend-activation', async (ctx) => {
    requireAdmin(app, ctx);
    const t = target(ctx);
    if (t.status !== 'pending') throw new HttpError(409, 'not_pending');
    if (!app.mailer.enabled) throw new HttpError(409, 'mail_disabled');
    await sendActivation(app, t);
    ctx.json(200, { ok: true });
  });

  /** Lets the admin hand a reset link over personally (useful when e-mail is not configured). */
  r.add('POST', '/api/admin/users/:id/reset-link', (ctx) => {
    requireAdmin(app, ctx);
    const t = target(ctx);
    if (t.status === 'blocked') throw new HttpError(409, 'blocked');
    const token = issueToken(app, t.id, 'reset', HOUR);
    ctx.json(200, { url: resetLink(app, token) });
  });

  r.add('DELETE', '/api/admin/users/:id', (ctx) => {
    const admin = requireAdmin(app, ctx);
    const t = target(ctx);
    notSelf(admin, t);
    if (t.role === 'admin' && t.status === 'active' && !otherAdminExists(t.id)) throw new HttpError(409, 'last_admin');
    run(app.db, 'DELETE FROM users WHERE id = ?', t.id);
    ctx.empty();
  });
}
