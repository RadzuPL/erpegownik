import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { upgradeValues, upgradeCard } from '@chronomancer/engine';
import { MIGRATIONS, openDb } from '../src/db';

describe('migrations', () => {
  it('build the database from nothing and are idempotent', () => {
    const dir = mkdtempSync(join(tmpdir(), 'chronomancer-mig-'));
    try {
      const file = join(dir, 'x.sqlite');
      openDb(file).close();
      const db = openDb(file);
      const v = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
      assert.equal(v, MIGRATIONS.length);
      const n = (db.prepare('SELECT COUNT(*) AS n FROM systems').get() as { n: number }).n;
      assert.equal(n, 0, 'no shared list: a new database has no systems');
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

  it('give everyone who used the old shared list a copy of the system, and remove the list', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON');
    for (const m of MIGRATIONS.slice(0, 3)) db.exec(m);
    const now = new Date().toISOString();
    db.exec(`INSERT INTO users (id, email, password_hash, created_at) VALUES ('a', 'a@x.pl', 'h', '${now}'), ('b', 'b@x.pl', 'h', '${now}'), ('c', 'c@x.pl', 'h', '${now}')`);
    db.exec(`INSERT INTO systems (id, name, created_by) VALUES ('own-a', 'Moja gra', 'a')`);
    db.exec(`INSERT INTO campaigns (id, owner_id, name, system_id, created_at) VALUES ('ca', 'a', 'Druga', 'seed-4', '${now}'), ('cb', 'b', 'Inna', 'seed-4', '${now}')`);
    db.exec(`INSERT INTO sessions_log (id, owner_id, campaign_id, system_id, date, created_at, updated_at) VALUES
      ('s1', 'a', 'ca', 'seed-4', '2026-01-01', '${now}', '${now}'), ('s2', 'a', NULL, 'seed-1', '2026-01-02', '${now}', '${now}'),
      ('s3', 'b', NULL, 'own-a', '2026-01-03', '${now}', '${now}'), ('s4', 'c', NULL, NULL, '2026-01-04', '${now}', '${now}')`);
    db.exec(MIGRATIONS[3]!);
    const q = (sql: string) => db.prepare(sql).all() as Record<string, string | null>[];
    assert.equal((q('SELECT 1 FROM systems WHERE created_by IS NULL')).length, 0, 'the shared rows are gone');
    const mine = (u: string) => q(`SELECT id, name FROM systems WHERE created_by = '${u}' ORDER BY name`);
    assert.deepEqual(mine('a').map((x) => x.name), ['D&D 5e', 'Moja gra', 'Zew Cthulhu 7e']);
    assert.deepEqual(mine('b').map((x) => x.name), ['Zew Cthulhu 7e']);
    assert.deepEqual(mine('c'), [], 'someone who used none gets none');
    const cz = (u: string) => mine(u).find((x) => x.name === 'Zew Cthulhu 7e')!.id;
    assert.notEqual(cz('a'), cz('b'), 'each owner has a copy of their own');
    assert.equal(q(`SELECT system_id FROM campaigns WHERE id = 'ca'`)[0]!['system_id'], cz('a'));
    assert.equal(q(`SELECT system_id FROM campaigns WHERE id = 'cb'`)[0]!['system_id'], cz('b'));
    assert.equal(q(`SELECT system_id FROM sessions_log WHERE id = 's1'`)[0]!['system_id'], cz('a'));
    assert.equal(q(`SELECT system_id FROM sessions_log WHERE id = 's2'`)[0]!['system_id'], mine('a').find((x) => x.name === 'D&D 5e')!.id);
    assert.equal(q(`SELECT system_id FROM sessions_log WHERE id = 's3'`)[0]!['system_id'], 'own-a', 'own systems are left alone');
    assert.equal(q(`SELECT system_id FROM sessions_log WHERE id = 's4'`)[0]!['system_id'], null);
  });

  it('add the character sheets (migration 9) to a database that already has diaries, and keep them as they were', () => {
    const dir = mkdtempSync(join(tmpdir(), 'chronomancer-mig9-'));
    try {
      const file = join(dir, 'old.sqlite');
      const old = new DatabaseSync(file);
      old.exec('PRAGMA foreign_keys = ON');
      for (const m of MIGRATIONS.slice(0, 8)) old.exec(m);
      old.exec('PRAGMA user_version = 8');
      const now = new Date().toISOString();
      old.exec(`INSERT INTO users (id, email, password_hash, role, status, created_at) VALUES ('u1', 'a@x.pl', 'h', 'admin', 'active', '${now}'), ('u2', 'b@x.pl', 'h', 'user', 'active', '${now}')`);
      old.exec(`INSERT INTO campaigns (id, owner_id, name, created_at) VALUES ('c1', 'u2', 'Druga', '${now}')`);
      old.exec(`INSERT INTO campaign_members (campaign_id, user_id, name, role) VALUES ('c1', 'u2', '', 'gm')`);
      old.close();

      const db = openDb(file);
      db.exec('PRAGMA foreign_keys = ON');
      const columns = (db.prepare('PRAGMA table_info(users)').all() as { name: string }[]).map((c) => c.name);
      assert.ok(!columns.includes('discord_allowed'), 'the switch for Discord rolls is gone (migration 14)');
      assert.deepEqual((db.prepare('SELECT id FROM users ORDER BY id').all() as { id: string }[]).map((u) => u.id), ['u1', 'u2']);
      assert.equal((db.prepare("SELECT character_id FROM campaign_members WHERE campaign_id = 'c1'").get() as { character_id: string | null }).character_id, null);
      // a card can be pinned, and dies with its owner while the member row stays
      db.exec(`INSERT INTO characters (id, owner_id, template_id, template_version, created_at, updated_at) VALUES ('k1', 'u2', 'coc7-modern', 1, '${now}', '${now}')`);
      db.exec(`INSERT INTO character_notes (id, character_id, created_at, updated_at) VALUES ('n1', 'k1', '${now}', '${now}')`);
      db.exec("UPDATE campaign_members SET character_id = 'k1' WHERE campaign_id = 'c1'");
      db.exec("DELETE FROM characters WHERE id = 'k1'");
      assert.equal((db.prepare("SELECT character_id FROM campaign_members WHERE campaign_id = 'c1'").get() as { character_id: string | null }).character_id, null);
      assert.equal((db.prepare('SELECT COUNT(*) AS n FROM character_notes').get() as { n: number }).n, 0);
      assert.equal((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, MIGRATIONS.length);
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('turns the typed notes of the Graal and Mage sheets into notes of the sheet (migration 26) and leaves the others alone', () => {
    const dir = mkdtempSync(join(tmpdir(), 'chronomancer-mig26-'));
    try {
      const file = join(dir, 'old.sqlite');
      const old = new DatabaseSync(file);
      old.exec('PRAGMA foreign_keys = ON');
      for (const m of MIGRATIONS.slice(0, 25)) old.exec(m);
      old.exec('PRAGMA user_version = 25');
      const now = new Date().toISOString();
      old.exec(`INSERT INTO users (id, email, password_hash, role, status, created_at) VALUES ('u1', 'a@x.pl', 'h', 'user', 'active', '${now}')`);
      const card = (id: string, template: string, data: object) =>
        old.prepare('INSERT INTO characters (id, owner_id, template_id, template_version, data, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?)').run(id, 'u1', template, JSON.stringify(data), now, now);
      card('g1', 'graal-sheet', { notes: 'Dług u kowala', equipment: 'Miecz' });
      card('g2', 'graal-sheet', { notes: '   ' });
      card('m1', 'mage-handbook', { notes: 'Zeszyt Marii' });
      card('c1', 'coc7-modern', { notes: 'to zostaje' });
      old.close();

      const db = openDb(file);
      const notes = db.prepare('SELECT character_id, title, body FROM character_notes ORDER BY character_id').all() as { character_id: string; title: string; body: string }[];
      assert.deepEqual(notes.map((n) => [n.character_id, n.body]), [['g1', 'Dług u kowala'], ['m1', 'Zeszyt Marii']]);
      assert.ok(notes.every((n) => n.title !== ''));
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('moves the Mage health ticks and experience to template version 4 (migration 28), the same way as upgradeValues, and leaves the others alone', () => {
    const dir = mkdtempSync(join(tmpdir(), 'chronomancer-mig28-'));
    try {
      const file = join(dir, 'old.sqlite');
      const old = new DatabaseSync(file);
      old.exec('PRAGMA foreign_keys = ON');
      for (const m of MIGRATIONS.slice(0, 27)) old.exec(m);
      old.exec('PRAGMA user_version = 27');
      const now = new Date().toISOString();
      old.exec(`INSERT INTO users (id, email, password_hash, role, status, created_at) VALUES ('u1', 'a@x.pl', 'h', 'user', 'active', '${now}')`);
      const card = (id: string, template: string, data: object) =>
        old.prepare('INSERT INTO characters (id, owner_id, template_id, template_version, data, created_at, updated_at) VALUES (?, ?, ?, 3, ?, ?, ?)').run(id, 'u1', template, JSON.stringify(data), now, now);
      const rayan = { name: 'Rayan Morgan', hl_1: true, hl_2: true, hl_3: true, hl_4: true, hl_5: true, hl_6: true, experience: 22, arete: 3, quintessence: 2, paradox: 2 };
      card('m1', 'mage-handbook', rayan);
      card('m2', 'mage-handbook', { name: 'Zdrowy', hl_3: true });
      card('m3', 'mage-handbook', { name: 'Nic' });
      card('c1', 'coc7-modern', { name: 'Harvey', experience: 5, hl_1: true });
      old.prepare("INSERT INTO character_links (token, character_id, kind, template_id, template_version, data, taken_at, created_at) VALUES ('t1', 'm1', 'snapshot', 'mage-handbook', 3, ?, ?, ?)").run(JSON.stringify(rayan), now, now);
      old.close();

      const db = openDb(file);
      const data = (id: string) => JSON.parse((db.prepare('SELECT data FROM characters WHERE id = ?').get(id) as { data: string }).data);
      const m1 = data('m1');
      assert.deepEqual(m1, { name: 'Rayan Morgan', arete: 3, quintessence: 2, paradox: 2, health: [2, 2, 2, 2, 2, 2, 0], xp_total: 22 });
      // the same as the engine does to an old card file, up to the trailing empty boxes
      assert.deepEqual({ ...upgradeValues('mage-handbook', 3, rayan), health: m1.health.slice(0, 6) }, { ...m1, health: m1.health.slice(0, 6) });
      assert.deepEqual(data('m2'), { name: 'Zdrowy', health: [0, 0, 2, 0, 0, 0, 0] });
      assert.deepEqual(data('m3'), { name: 'Nic' });
      assert.deepEqual(data('c1'), { name: 'Harvey', experience: 5, hl_1: true });
      const row = db.prepare("SELECT template_version, rev FROM characters WHERE id = 'm1'").get() as { template_version: number; rev: number };
      assert.equal(row.template_version, 6, 'migrations 29 and 30 follow');
      assert.equal(row.rev, 2, 'a window open on the old sheet gets a conflict instead of saving over it');
      const link = JSON.parse((db.prepare("SELECT data FROM character_links WHERE token = 't1'").get() as { data: string }).data);
      assert.deepEqual(link.health, [2, 2, 2, 2, 2, 2, 0]);
      assert.equal(link.xp_total, 22);
      assert.equal(link.hl_1, undefined);
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('moves the Mage Avatar box into the Backgrounds and the foci notes into a note (migration 29), spelled Avatar (migration 30), the same way as upgradeCard', () => {
    const dir = mkdtempSync(join(tmpdir(), 'chronomancer-mig29-'));
    try {
      const file = join(dir, 'old.sqlite');
      const old = new DatabaseSync(file);
      old.exec('PRAGMA foreign_keys = ON');
      for (const m of MIGRATIONS.slice(0, 28)) old.exec(m);
      old.exec('PRAGMA user_version = 28');
      const now = new Date().toISOString();
      old.exec(`INSERT INTO users (id, email, password_hash, role, status, created_at) VALUES ('u1', 'a@x.pl', 'h', 'user', 'active', '${now}')`);
      const card = (id: string, template: string, data: object) =>
        old.prepare('INSERT INTO characters (id, owner_id, template_id, template_version, data, created_at, updated_at) VALUES (?, ?, ?, 4, ?, ?, ?)').run(id, 'u1', template, JSON.stringify(data), now, now);
      const bg = [{ bg_name: 'Mentor', bg_rating: 2 }];
      const cards: Record<string, object> = {
        // a new row at the end of the Backgrounds
        a1: { name: 'Nowy wiersz', avatar_desc: 'Dynamiczny, płomień', foci: 'Różdżka i księga', backgrounds: bg, specialties: 'Okultyzm: runy' },
        // an Avatar row with no description gets the text, its dots stay
        a2: { name: 'Jest wiersz', avatar_desc: 'Cichy głos', backgrounds: [...bg, { bg_name: ' awatar ', bg_rating: 3 }] },
        // no table yet
        a3: { name: 'Bez tabeli', avatar_desc: 'Lustro' },
        // too long for a row: a note
        a4: { name: 'Długi', avatar_desc: 'x'.repeat(5001), backgrounds: bg },
        // empty boxes vanish
        a5: { name: 'Puste', avatar_desc: '  ', foci: '' },
        // a full table with no Avatar row: a note
        a6: { name: 'Pełna', avatar_desc: 'Brak miejsca', backgrounds: Array.from({ length: 100 }, (_, i) => ({ bg_name: `T${i}` })) },
      };
      for (const [id, d] of Object.entries(cards)) card(id, 'mage-handbook', d);
      card('c1', 'coc7-modern', { name: 'Harvey', foci: 'zostaje', avatar_desc: 'zostaje' });
      old.prepare("INSERT INTO character_links (token, character_id, kind, template_id, template_version, data, taken_at, created_at) VALUES ('t1', 'a1', 'snapshot', 'mage-handbook', 4, ?, ?, ?)").run(JSON.stringify(cards['a1']), now, now);
      old.close();

      const db = openDb(file);
      const data = (id: string) => JSON.parse((db.prepare('SELECT data FROM characters WHERE id = ?').get(id) as { data: string }).data);
      const notes = (id: string) => db.prepare('SELECT title, body FROM character_notes WHERE character_id = ? ORDER BY title').all(id).map((r) => ({ ...(r as object) }));
      for (const [id, d] of Object.entries(cards)) {
        const up = upgradeCard('mage-handbook', 4, d as Record<string, unknown>);
        assert.deepEqual(data(id), up.values, `${id}: the same as upgradeCard`);
        assert.deepEqual(notes(id), [...up.notes].sort((x, y) => x.title.localeCompare(y.title)), `${id}: the same notes as upgradeCard`);
      }
      assert.deepEqual(data('a1'), { name: 'Nowy wiersz', backgrounds: [...bg, { bg_name: 'Avatar', bg_description: 'Dynamiczny, płomień' }], specialties: 'Okultyzm: runy' });
      assert.deepEqual(notes('a1'), [{ title: 'Rekwizyty (notatki z karty)', body: 'Różdżka i księga' }]);
      assert.deepEqual(data('a2').backgrounds[1], { bg_name: 'Avatar', bg_rating: 3, bg_description: 'Cichy głos' });
      assert.equal(data('a2').backgrounds.length, 2);
      assert.deepEqual(data('a3').backgrounds, [{ bg_name: 'Avatar', bg_description: 'Lustro' }]);
      assert.deepEqual(data('a4'), { name: 'Długi', backgrounds: bg });
      assert.equal((notes('a4')[0] as { body: string }).body.length, 5001);
      assert.deepEqual(data('a5'), { name: 'Puste' });
      assert.deepEqual(notes('a5'), []);
      assert.equal(data('a6').backgrounds.length, 100);
      assert.deepEqual(notes('a6'), [{ title: 'Awatar (z karty)', body: 'Brak miejsca' }]);
      assert.deepEqual(data('c1'), { name: 'Harvey', foci: 'zostaje', avatar_desc: 'zostaje' });
      const row = db.prepare("SELECT template_version, rev FROM characters WHERE id = 'a1'").get() as { template_version: number; rev: number };
      assert.equal(row.template_version, 6);
      assert.equal(row.rev, 2, 'moved by 29, renamed by 30');
      const plain = db.prepare("SELECT template_version, rev FROM characters WHERE id = 'a5'").get() as { template_version: number; rev: number };
      assert.deepEqual({ ...plain }, { template_version: 6, rev: 1 }, 'a sheet with no Avatar row is not counted as changed by 30');
      const link = JSON.parse((db.prepare("SELECT data FROM character_links WHERE token = 't1'").get() as { data: string }).data);
      assert.deepEqual(link.backgrounds, [...bg, { bg_name: 'Avatar', bg_description: 'Dynamiczny, płomień' }]);
      assert.equal(link.foci, undefined);
      assert.equal(link.avatar_desc, undefined);
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('moves the Delta Green sheet to template version 2 (migration 31), the same way as upgradeCard', () => {
    const dir = mkdtempSync(join(tmpdir(), 'chronomancer-mig31-'));
    try {
      const file = join(dir, 'old.sqlite');
      const old = new DatabaseSync(file);
      old.exec('PRAGMA foreign_keys = ON');
      for (const m of MIGRATIONS.slice(0, 30)) old.exec(m);
      old.exec('PRAGMA user_version = 30');
      const now = new Date().toISOString();
      old.exec(`INSERT INTO users (id, email, password_hash, role, status, created_at) VALUES ('u1', 'a@x.pl', 'h', 'user', 'active', '${now}')`);
      const card = (id: string, template: string, data: object) =>
        old.prepare('INSERT INTO characters (id, owner_id, template_id, template_version, data, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?)').run(id, 'u1', template, JSON.stringify(data), now, now);
      const cards: Record<string, object> = {
        // adapted to violence: three boxes; the player becomes a note; the recruitment text goes after the notes
        d1: { name: 'Reyes', player: 'Ola', violence_adapted: true, violence_2: true, details: 'Notatki', recruitment: 'Bo musiał' },
        // no notes yet: the recruitment text alone; helplessness not adapted stays as it was
        d2: { name: 'Holt', recruitment: 'Długi', helpless_adapted: false, helpless_1: true },
        // both do not fit 20000 characters: a note
        d3: { name: 'Długi', details: 'x'.repeat(19999), recruitment: 'Za długie' },
        // empty boxes vanish
        d4: { name: 'Puste', player: ' ', recruitment: '' },
      };
      for (const [id, d] of Object.entries(cards)) card(id, 'deltagreen-agent', d);
      card('c1', 'coc7-modern', { name: 'Harvey', player: 'zostaje', recruitment: 'zostaje' });
      old.prepare("INSERT INTO character_links (token, character_id, kind, template_id, template_version, data, taken_at, created_at) VALUES ('t1', 'd1', 'snapshot', 'deltagreen-agent', 1, ?, ?, ?)").run(JSON.stringify(cards['d1']), now, now);
      old.close();

      const db = openDb(file);
      const data = (id: string) => JSON.parse((db.prepare('SELECT data FROM characters WHERE id = ?').get(id) as { data: string }).data);
      const notes = (id: string) => db.prepare('SELECT title, body FROM character_notes WHERE character_id = ? ORDER BY title').all(id).map((r) => ({ ...(r as object) }));
      for (const [id, d] of Object.entries(cards)) {
        const up = upgradeCard('deltagreen-agent', 1, d as Record<string, unknown>);
        assert.deepEqual(data(id), up.values, `${id}: the same as upgradeCard`);
        assert.deepEqual(notes(id), [...up.notes].sort((x, y) => x.title.localeCompare(y.title)), `${id}: the same notes as upgradeCard`);
      }
      assert.deepEqual(data('d1'), { name: 'Reyes', violence_1: true, violence_2: true, violence_3: true, details: 'Notatki\n\nBo musiał' });
      assert.deepEqual(notes('d1'), [{ title: 'Gracz (z karty)', body: 'Ola' }]);
      assert.deepEqual(data('d2'), { name: 'Holt', helpless_1: true, details: 'Długi' });
      assert.equal(data('d3').details.length, 19999);
      assert.deepEqual(notes('d3'), [{ title: 'Dlaczego Agent został zwerbowany (z karty)', body: 'Za długie' }]);
      assert.deepEqual(data('d4'), { name: 'Puste' });
      assert.deepEqual(data('c1'), { name: 'Harvey', player: 'zostaje', recruitment: 'zostaje' });
      assert.deepEqual({ ...(db.prepare("SELECT template_version, rev FROM characters WHERE id = 'd1'").get() as object) }, { template_version: 2, rev: 1 });
      const snap = db.prepare("SELECT template_version, data FROM character_links WHERE token = 't1'").get() as { template_version: number; data: string };
      assert.equal(snap.template_version, 2);
      assert.deepEqual(JSON.parse(snap.data), { name: 'Reyes', violence_1: true, violence_2: true, violence_3: true, details: 'Notatki\n\nBo musiał' });
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('moves the Vaesen character sheet to template version 3 (migration 33), the same way as upgradeCard', () => {
    const dir = mkdtempSync(join(tmpdir(), 'chronomancer-mig33-'));
    try {
      const file = join(dir, 'old.sqlite');
      const old = new DatabaseSync(file);
      old.exec('PRAGMA foreign_keys = ON');
      for (const m of MIGRATIONS.slice(0, 32)) old.exec(m);
      old.exec('PRAGMA user_version = 32');
      const now = new Date().toISOString();
      old.exec(`INSERT INTO users (id, email, password_hash, role, status, created_at) VALUES ('u1', 'a@x.pl', 'h', 'user', 'active', '${now}')`);
      const card = (id: string, template: string, data: object) =>
        old.prepare('INSERT INTO characters (id, owner_id, template_id, template_version, data, created_at, updated_at) VALUES (?, ?, ?, 2, ?, ?, ?)').run(id, 'u1', template, JSON.stringify(data), now, now);
      const many = Array.from({ length: 101 }, (_, i) => `Przewaga ${i + 1}`).join('\n');
      const cards: Record<string, object> = {
        // a line is a row; Gifts and Flaws become a note; Availability goes
        v1: {
          name: 'Otto',
          talents: 'Błogosławieństwo\r\n\n  Spowiednik  ',
          advantages: 'Anioł mnie pobłogosławił',
          gifts_flaws: 'Dar: Uzdrowiciel, Medycyna +3',
          gear: [{ gear_item: 'Wino', gear_mod: 1, gear_avail: 2 }],
          weapons: [{ weapon: 'Rewolwer', damage: '2', weapon_avail: 3 }],
        },
        // more than 100 lines, and a line longer than a cell: the whole text is a note too
        v2: { name: 'Długi', advantages: many, talents: 'x'.repeat(501) },
        // empty boxes become empty tables, missing ones stay missing
        v3: { name: 'Pusta', talents: ' ', gifts_flaws: '' },
      };
      for (const [id, d] of Object.entries(cards)) card(id, 'vaesen-character', d);
      card('c1', 'coc7-modern', { name: 'Harvey', talents: 'zostaje' });
      old.prepare("INSERT INTO character_links (token, character_id, kind, template_id, template_version, data, taken_at, created_at) VALUES ('t1', 'v1', 'snapshot', 'vaesen-character', 2, ?, ?, ?)").run(JSON.stringify(cards['v1']), now, now);
      old.close();

      const db = openDb(file);
      const data = (id: string) => JSON.parse((db.prepare('SELECT data FROM characters WHERE id = ?').get(id) as { data: string }).data);
      const notes = (id: string) => db.prepare('SELECT title, body FROM character_notes WHERE character_id = ? ORDER BY title').all(id).map((r) => ({ ...(r as object) }));
      for (const [id, d] of Object.entries(cards)) {
        const up = upgradeCard('vaesen-character', 2, d as Record<string, unknown>);
        assert.deepEqual(data(id), up.values, `${id}: the same as upgradeCard`);
        assert.deepEqual(notes(id), [...up.notes].sort((x, y) => x.title.localeCompare(y.title)), `${id}: the same notes as upgradeCard`);
      }
      const v1 = {
        name: 'Otto',
        talents: [{ talent_name: 'Błogosławieństwo' }, { talent_name: 'Spowiednik' }],
        advantages: [{ adv_name: 'Anioł mnie pobłogosławił' }],
        gear: [{ gear_item: 'Wino', gear_mod: 1 }],
        weapons: [{ weapon: 'Rewolwer', damage: '2' }],
      };
      assert.deepEqual(data('v1'), v1);
      assert.deepEqual(notes('v1'), [{ title: 'Dary i Skazy (z karty)', body: 'Dar: Uzdrowiciel, Medycyna +3' }]);
      assert.equal(data('v2').advantages.length, 100);
      assert.equal(data('v2').talents[0].talent_name.length, 500);
      assert.deepEqual(notes('v2').map((n) => (n as { title: string }).title), ['Przewagi (z karty)', 'Talenty (z karty)']);
      assert.deepEqual(data('v3'), { name: 'Pusta', talents: [] });
      assert.deepEqual(data('c1'), { name: 'Harvey', talents: 'zostaje' });
      assert.deepEqual({ ...(db.prepare("SELECT template_version, rev FROM characters WHERE id = 'v1'").get() as object) }, { template_version: 3, rev: 1 });
      const snap = db.prepare("SELECT template_version, data FROM character_links WHERE token = 't1'").get() as { template_version: number; data: string };
      assert.equal(snap.template_version, 3);
      assert.deepEqual(JSON.parse(snap.data), v1);
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
