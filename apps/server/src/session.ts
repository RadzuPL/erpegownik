import { parseUi, type UiPrefs } from './ui-prefs';
import type { App } from './context';
import { nowIso, one, run, type Locale, type UserRow } from './db';
import { HttpError, type Ctx } from './http';
import { newToken, NO_PASSWORD, sha256 } from './security';

export const COOKIE = 'erp_session';

export interface PublicUser {
  id: string;
  email: string;
  role: UserRow['role'];
  status: UserRow['status'];
  locale: Locale;
  /** The name other people see instead of the e-mail address; '' when not set. */
  displayName: string;
  /** False for an account that only signs in with Google (it sets a password through "forgot password"). */
  hasPassword: boolean;
  /** Whether other signed-in people can find this account by its name (off until the user turns it on). */
  searchable: boolean;
  /** How the person likes the screen laid out (the height of the text areas of the sheets). */
  ui: UiPrefs;
  /** The version of the picture of the account (the time it was set), null when there is none. */
  avatarVersion: string | null;
}

export const publicUser = (u: UserRow): PublicUser => ({
  id: u.id,
  email: u.email,
  role: u.role,
  status: u.status,
  locale: u.locale,
  displayName: u.display_name,
  hasPassword: u.password_hash !== NO_PASSWORD,
  searchable: u.searchable === 1,
  ui: parseUi(u.ui),
  avatarVersion: u.avatar_at ?? null,
});

function cookie(app: App, value: string, maxAgeSec: number): string {
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${app.config.secureCookies ? '; Secure' : ''}`;
}

export function startSession(app: App, ctx: Ctx, userId: string): void {
  const token = newToken();
  const maxAge = app.config.sessionDays * 24 * 60 * 60;
  const now = Date.now();
  run(
    app.db,
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)',
    sha256(token),
    userId,
    new Date(now).toISOString(),
    new Date(now + maxAge * 1000).toISOString(),
    (ctx.req.headers['user-agent'] ?? '').slice(0, 300),
  );
  ctx.setCookie(cookie(app, token, maxAge));
}

export function endSession(app: App, ctx: Ctx): void {
  const token = ctx.cookies[COOKIE];
  if (token) run(app.db, 'DELETE FROM sessions WHERE token_hash = ?', sha256(token));
  ctx.setCookie(cookie(app, '', 0));
}

/** The logged-in, active user of this request, or null. */
export function sessionUser(app: App, ctx: Ctx): UserRow | null {
  const token = ctx.cookies[COOKIE];
  if (!token) return null;
  const hash = sha256(token);
  const row = one<UserRow & { session_expires: string }>(
    app.db,
    'SELECT u.*, s.expires_at AS session_expires FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?',
    hash,
  );
  if (!row) return null;
  if (row.session_expires <= nowIso() || row.status !== 'active') {
    run(app.db, 'DELETE FROM sessions WHERE token_hash = ?', hash);
    return null;
  }
  return row;
}

export function requireUser(app: App, ctx: Ctx): UserRow {
  const u = sessionUser(app, ctx);
  if (!u) throw new HttpError(401, 'unauthorized');
  return u;
}

export function requireAdmin(app: App, ctx: Ctx): UserRow {
  const u = requireUser(app, ctx);
  if (u.role !== 'admin') throw new HttpError(403, 'forbidden');
  return u;
}
