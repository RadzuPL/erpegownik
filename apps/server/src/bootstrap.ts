import { randomUUID } from 'node:crypto';
import { nowIso, one, run, type DB, type UserRow } from './db';
import { hashPassword } from './security';
import { NEW_ACCOUNT_UI } from './ui-prefs';

/** Creates (or repairs) the admin account named in ADMIN_EMAIL / ADMIN_PASSWORD. An existing password is never overwritten. */
export async function ensureAdmin(db: DB, email: string, password: string): Promise<'created' | 'repaired' | 'unchanged'> {
  const existing = one<UserRow>(db, 'SELECT * FROM users WHERE email = ?', email);
  if (!existing) {
    run(
      db,
      "INSERT INTO users (id, email, password_hash, role, status, locale, created_at, activated_at, ui) VALUES (?, ?, ?, 'admin', 'active', 'pl', ?, ?, ?)",
      randomUUID(),
      email,
      await hashPassword(password),
      nowIso(),
      nowIso(),
      NEW_ACCOUNT_UI,
    );
    return 'created';
  }
  if (existing.role !== 'admin' || existing.status !== 'active') {
    run(
      db,
      "UPDATE users SET role = 'admin', status = 'active', activated_at = COALESCE(activated_at, ?) WHERE id = ?",
      nowIso(),
      existing.id,
    );
    return 'repaired';
  }
  return 'unchanged';
}

export function hasActiveAdmin(db: DB): boolean {
  return (one<{ n: number }>(db, "SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND status = 'active'")?.n ?? 0) > 0;
}
