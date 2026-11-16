import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { startApp, type Client, type TestApp } from './helpers';

describe('notes of a card', () => {
  let app: TestApp;
  let admin: Client;
  let owner: Client;
  let gm: Client;
  let other: Client;
  let card: string;
  let campaign: string;

  before(async () => {
    app = await startApp();
    admin = await app.admin();
    owner = await app.user('notes-owner@example.com');
    gm = await app.user('notes-gm@example.com');
    other = await app.user('notes-other@example.com');
    card = (await owner.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id;
    campaign = (await admin.post('/api/campaigns', { name: 'Notatki' })).json.campaign.id;
    const idOf = async (c: Client) => (await c.get('/api/auth/me')).json.user.id as string;
    await admin.post(`/api/campaigns/${campaign}/members`, { userId: await idOf(owner) });
    await admin.post(`/api/campaigns/${campaign}/members`, { userId: await idOf(gm) });
    await admin.req('PATCH', `/api/campaigns/${campaign}/members/${await idOf(gm)}`, { role: 'gm' });
    await owner.req('PUT', `/api/campaigns/${campaign}/character`, { characterId: card });
  });
  after(() => app.close());

  it('keeps notes: a title and a text each, newest first', async () => {
    assert.deepEqual((await owner.get(`/api/characters/${card}/notes`)).json.notes, []);
    const a = await owner.post(`/api/characters/${card}/notes`, { title: '2026-11-02', body: '' });
    assert.equal(a.status, 201);
    assert.equal(a.json.note.title, '2026-11-02');
    const b = await owner.post(`/api/characters/${card}/notes`, { title: '2026-11-09 Dom Wardów', body: 'Znaleźliśmy klucz.\n\nDruga linia.' });
    const list = (await owner.get(`/api/characters/${card}/notes`)).json.notes;
    assert.deepEqual(list.map((n: { id: string }) => n.id), [b.json.note.id, a.json.note.id]);
    assert.equal(list[0].body, 'Znaleźliśmy klucz.\n\nDruga linia.');
  });

  it('changes a note and leaves what is not sent alone; deletes it', async () => {
    const id = (await owner.post(`/api/characters/${card}/notes`, { title: 'x', body: 'y' })).json.note.id;
    assert.equal((await owner.put(`/api/characters/${card}/notes/${id}`, { body: 'nowa treść' })).status, 200);
    let n = (await owner.get(`/api/characters/${card}/notes`)).json.notes.find((x: { id: string }) => x.id === id);
    assert.deepEqual([n.title, n.body], ['x', 'nowa treść']);
    await owner.put(`/api/characters/${card}/notes/${id}`, { title: 'tytuł' });
    n = (await owner.get(`/api/characters/${card}/notes`)).json.notes.find((x: { id: string }) => x.id === id);
    assert.deepEqual([n.title, n.body], ['tytuł', 'nowa treść']);
    assert.equal((await owner.del(`/api/characters/${card}/notes/${id}`)).status, 204);
    assert.equal((await owner.del(`/api/characters/${card}/notes/${id}`)).status, 404);
  });

  it('refuses a change from an out-of-date window instead of overwriting the newer text', async () => {
    const made = (await owner.post(`/api/characters/${card}/notes`, { title: 'wspólna', body: 'start' })).json.note;
    assert.equal(made.rev, 0);
    const url = `/api/characters/${card}/notes/${made.id}`;

    // window A saves with the number it loaded; the answer carries the next one
    const a1 = await owner.put(url, { body: 'z okna A', rev: made.rev });
    assert.equal(a1.status, 200);
    assert.equal(a1.json.rev, 1);
    const a2 = await owner.put(url, { body: 'z okna A, dalej', rev: a1.json.rev });
    assert.equal(a2.json.rev, 2);

    // window B still holds the number it loaded: refused, nothing written
    const b = await owner.put(url, { title: 'z okna B', body: 'z okna B', rev: made.rev });
    assert.equal(b.status, 409);
    assert.equal(b.json.error, 'note_changed');
    const after = (await owner.get(url)).json.note;
    assert.deepEqual([after.title, after.body, after.rev], ['wspólna', 'z okna A, dalej', 2]);

    // B loads the note, gets the current number and may save
    assert.equal((await owner.put(url, { body: 'z okna B', rev: after.rev })).json.rev, 3);

    // no number: the last one wins, as before; a number that is not one is refused
    assert.equal((await owner.put(url, { body: 'bez numeru' })).json.rev, 4);
    assert.equal((await owner.put(url, { body: 'x', rev: 'cztery' })).json.error, 'invalid_revision');
    assert.equal((await owner.put(url, { body: 'x', rev: -1 })).json.error, 'invalid_revision');
    assert.equal((await owner.get(url)).json.note.body, 'bez numeru');
  });

  it('reads one note, for the owner only', async () => {
    const id = (await owner.post(`/api/characters/${card}/notes`, { title: 'jedna', body: 'tekst' })).json.note.id;
    assert.equal((await owner.get(`/api/characters/${card}/notes/${id}`)).json.note.body, 'tekst');
    for (const who of [gm, other, admin]) assert.equal((await who.get(`/api/characters/${card}/notes/${id}`)).status, 404);
    assert.equal((await owner.get(`/api/characters/${card}/notes/nie-ma-takiej`)).status, 404);
  });

  it('checks what comes in', async () => {
    assert.equal((await owner.post(`/api/characters/${card}/notes`, { title: 'x'.repeat(101) })).json.error, 'invalid_note');
    assert.equal((await owner.post(`/api/characters/${card}/notes`, { body: 'x'.repeat(50_001) })).json.error, 'invalid_note');
    assert.equal((await owner.post(`/api/characters/${card}/notes`, { title: 5 })).json.error, 'invalid_note');
    assert.equal((await owner.post(`/api/characters/${card}/notes`, { title: 'x'.repeat(100), body: 'y'.repeat(50_000) })).status, 201);
  });

  it('nobody else reads, writes or deletes them: not another user, not a GM of the campaign, not an administrator', async () => {
    const id = (await owner.post(`/api/characters/${card}/notes`, { title: 'tajne', body: 'tylko dla mnie' })).json.note.id;
    for (const who of [other, gm, admin]) {
      assert.equal((await who.get(`/api/characters/${card}/notes`)).status, 404);
      assert.equal((await who.post(`/api/characters/${card}/notes`, { title: 'x' })).status, 404);
      assert.equal((await who.put(`/api/characters/${card}/notes/${id}`, { body: 'x' })).status, 404);
      assert.equal((await who.del(`/api/characters/${card}/notes/${id}`)).status, 404);
    }
    assert.equal((await app.client().get(`/api/characters/${card}/notes`)).status, 401);
    // the GM and the administrator do read the card itself, and the card carries no notes
    for (const who of [gm, admin]) {
      const seen = JSON.stringify((await who.get(`/api/characters/${card}`)).json);
      assert.equal(seen.includes('tylko dla mnie'), false);
    }
    // a note is reached by its card only
    const mine = (await owner.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id;
    assert.equal((await owner.put(`/api/characters/${mine}/notes/${id}`, { body: 'x' })).status, 404);
  });

  it('a copy of the card does not take the notes along, and deleting the card deletes them', async () => {
    await owner.post(`/api/characters/${card}/notes`, { title: 'prywatne', body: 'x' });
    const email = 'notes-recipient@example.com';
    await app.user(email);
    assert.equal((await owner.post(`/api/characters/${card}/send`, { email })).status, 200);
    const recipient = app.client();
    await recipient.post('/api/auth/login', { email, password: 'long-enough-password-1' }).catch(() => undefined);
    const gone = (await owner.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id;
    await owner.post(`/api/characters/${gone}/notes`, { title: 't' });
    await owner.del(`/api/characters/${gone}`);
    const { DatabaseSync } = await import('node:sqlite');
    const { join } = await import('node:path');
    const db = new DatabaseSync(join(app.dir, 'data', 'chronomancer.sqlite'), { readOnly: true });
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM character_notes WHERE character_id = ?').get(gone) as { n: number }).n, 0);
    const copies = db.prepare("SELECT id FROM characters WHERE received_from != ''").all() as Array<{ id: string }>;
    for (const c of copies) assert.equal((db.prepare('SELECT COUNT(*) AS n FROM character_notes WHERE character_id = ?').get(c.id) as { n: number }).n, 0);
    assert.ok(copies.length >= 1);
    db.close();
  });
});
