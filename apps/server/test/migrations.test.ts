import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS, openDb, SEED_SYSTEMS } from '../src/db';

describe('migrations', () => {
  it('build the database from nothing and are idempotent', () => {
    const dir = mkdtempSync(join(tmpdir(), 'chronomancer-mig-'));
    try {
      const file = join(dir, 'x.sqlite');
      openDb(file).close();
      const db = openDb(file);
      const v = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
      assert.equal(v, MIGRATIONS.length);
      const n = (db.prepare('SELECT COUNT(*) AS n FROM systems WHERE created_by IS NULL').get() as { n: number }).n;
      assert.equal(n, SEED_SYSTEMS.length);
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keep a participant when the account it points at goes, as an anonymous row', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON');
    for (const m of MIGRATIONS) db.exec(m);
    const now = new Date().toISOString();
    db.exec(`INSERT INTO users (id, email, password_hash, created_at) VALUES ('a', 'a@x.pl', 'h', '${now}'), ('b', 'b@x.pl', 'h', '${now}')`);
    db.exec(`INSERT INTO sessions_log (id, owner_id, date, created_at, updated_at) VALUES ('s', 'a', '2026-01-01', '${now}', '${now}')`);
    db.exec(`INSERT INTO session_participants (session_id, user_id, name, role) VALUES ('s', 'a', '', 'gm'), ('s', 'b', '', 'player')`);
    db.exec(`DELETE FROM users WHERE id = 'b'`);
    const rows = db.prepare('SELECT user_id FROM session_participants WHERE session_id = ? ORDER BY id').all('s') as { user_id: string | null }[];
    assert.deepEqual(rows.map((r) => r.user_id), ['a', null]);
    // deleting the owner takes the session and its participants with it
    db.exec(`DELETE FROM users WHERE id = 'a'`);
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM sessions_log').get() as { n: number }).n, 0);
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM session_participants').get() as { n: number }).n, 0);
  });
});
