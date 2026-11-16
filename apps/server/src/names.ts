import { all, type DB } from './db';

/**
 * Display names are unique across all accounts, so that a name always means one person (team dice shows it beside the
 * character). Two names are the same when they differ only in capitals or in the spaces between words. The accounts are few,
 * so the check just goes through all of them.
 */
export const nameKey = (name: string): string => name.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();

/** Is this display name held by an account? `exceptUserId`: the account that is asking does not count. */
export function accountNameTaken(db: DB, name: string, opts: { exceptUserId?: string } = {}): boolean {
  const wanted = nameKey(name);
  if (wanted === '') return false;
  const rows = all<{ id: string; display_name: string }>(db, "SELECT id, display_name FROM users WHERE display_name <> ''");
  for (const row of rows) {
    if (row.id === opts.exceptUserId) continue;
    if (nameKey(row.display_name) === wanted) return true;
  }
  return false;
}
