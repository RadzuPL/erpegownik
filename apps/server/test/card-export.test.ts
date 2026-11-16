import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { startApp, type Client, type TestApp } from './helpers';

/** A 1x1 PNG. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==', 'base64');

const VALUES = {
  name: 'Harvey Walters',
  str: 50,
  con: 60,
  description: 'Detektyw',
  major_wound: true,
  weapons: [{ weapon: 'Colt', normal: 60, damage: '1D10' }],
};

describe('export and import of a card', () => {
  let app: TestApp;
  let owner: Client;
  let card: string;

  const exportOf = async (c: Client, id: string, notes = false) => {
    const res = await c.get(`/api/characters/${id}/export${notes ? '?notes=1' : ''}`);
    assert.equal(res.status, 200);
    return res;
  };

  before(async () => {
    app = await startApp();
    owner = await app.user('export-owner@example.com');
    card = (await owner.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id;
    await owner.put(`/api/characters/${card}`, { values: VALUES });
    await owner.put(`/api/characters/${card}/settings`, { settings: { roll: { mode: 'local' }, rules: { spendLuck: false, maxDice: 2 } } });
    assert.equal((await owner.put(`/api/characters/${card}/avatar`, { data: PNG.toString('base64') })).status, 200);
    const first = await owner.post(`/api/characters/${card}/notes`, { title: '2026-11-02', body: 'Pierwsza sesja.' });
    assert.equal(first.status, 201);
    await owner.post(`/api/characters/${card}/notes`, { title: '2026-11-09 Dom Wardów', body: 'Klucz był pod dywanem.\n\nDruga linia.' });
  });
  after(() => app.close());

  it('exports only to the owner', async () => {
    assert.equal((await app.client().get(`/api/characters/${card}/export`)).status, 401);
    const other = await app.user('export-other@example.com');
    assert.equal((await other.get(`/api/characters/${card}/export`)).status, 404);
    // an administrator reads every card, but the notes are the owner's alone, so the file is too
    const admin = await app.admin();
    assert.equal((await admin.get(`/api/characters/${card}/export`)).status, 404);
  });

  it('writes the card, its rules and its picture, and leaves out where the rolls go and who owns it', async () => {
    const res = await exportOf(owner, card);
    const file = res.json;
    assert.deepEqual(Object.keys(file).sort(), ['app', 'exportedAt', 'format', 'formatVersion', 'name', 'picture', 'rules', 'template', 'values']);
    assert.equal(file.format, 'erpegownik-card');
    assert.equal(file.formatVersion, 1);
    assert.deepEqual(file.template.id, 'coc7-modern');
    assert.deepEqual(file.values, VALUES);
    assert.deepEqual(file.rules, { spendLuck: false, maxDice: 2, explodeTens: false });
    assert.equal(file.picture.data, PNG.toString('base64'));
    assert.equal(file.name, 'Harvey Walters');
    assert.ok(!res.text.includes('export-owner@example.com'), 'no e-mail address in the file');
    assert.equal(res.headers.get('content-disposition'), 'attachment; filename="Harvey Walters.erpegownik.json"');
  });

  it('adds the notes only when asked, newest first', async () => {
    assert.equal((await exportOf(owner, card)).json.notes, undefined);
    const withNotes = (await exportOf(owner, card, true)).json;
    assert.deepEqual(withNotes.notes.map((n: { title: string }) => n.title), ['2026-11-09 Dom Wardów', '2026-11-02']);
    assert.equal(withNotes.notes[0].body, 'Klucz był pod dywanem.\n\nDruga linia.');
    assert.ok(withNotes.notes[0].createdAt);
  });

  it('makes a safe, plain file name of any card name', async () => {
    const nameOf = async (name: string) => {
      const id = (await owner.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id;
      if (name !== '') await owner.put(`/api/characters/${id}`, { values: { name } });
      return (await exportOf(owner, id)).headers.get('content-disposition');
    };
    assert.equal(await nameOf('../../etc/pass"wd Zażółć'), 'attachment; filename="etcpasswd Zazolc.erpegownik.json"');
    assert.equal(await nameOf('Łukasz Gęślą'), 'attachment; filename="Lukasz Gesla.erpegownik.json"');
    assert.equal(await nameOf('  a   b  '), 'attachment; filename="a b.erpegownik.json"');
    assert.equal(await nameOf('Иван'), 'attachment; filename="card.erpegownik.json"');
    assert.equal(await nameOf(''), 'attachment; filename="card.erpegownik.json"');
    assert.equal(await nameOf('x'.repeat(100)), `attachment; filename="${'x'.repeat(60)}.erpegownik.json"`);
  });

  it('imports into a NEW card, with or without notes, and leaves the original alone', async () => {
    const taker = await app.user('export-taker@example.com');
    const before = (await taker.get('/api/characters')).json.characters.length;

    const plain = await taker.post('/api/characters/import', (await exportOf(owner, card)).json);
    assert.equal(plain.status, 201);
    assert.equal(plain.json.notes, 0);
    const id = plain.json.character.id as string;
    assert.notEqual(id, card);
    const got = (await taker.get(`/api/characters/${id}`)).json.character;
    assert.deepEqual(got.values, VALUES);
    assert.equal(got.name, 'Harvey Walters');
    assert.equal(got.templateId, 'coc7-modern');
    assert.equal(got.access, 'owner');
    assert.deepEqual(got.settings.rules, { spendLuck: false, maxDice: 2, explodeTens: false });
    assert.equal(got.settings.roll.mode, 'local');
    assert.equal(got.rev, 0);
    assert.deepEqual((await taker.get(`/api/characters/${id}/notes`)).json.notes, []);
    const pic = await taker.req('GET', `/api/characters/${id}/avatar`);
    assert.equal(pic.status, 200);

    const full = await taker.post('/api/characters/import', (await exportOf(owner, card, true)).json);
    assert.equal(full.status, 201);
    assert.equal(full.json.notes, 2);
    const notes = (await taker.get(`/api/characters/${full.json.character.id}/notes`)).json.notes;
    assert.deepEqual(notes.map((n: { title: string }) => n.title), ['2026-11-09 Dom Wardów', '2026-11-02']);
    assert.equal(notes[0].body, 'Klucz był pod dywanem.\n\nDruga linia.');

    assert.equal((await taker.get('/api/characters')).json.characters.length, before + 2);
    // the card it came from is as it was, notes included
    assert.equal((await owner.get(`/api/characters/${card}/notes`)).json.notes.length, 2);
    assert.deepEqual((await owner.get(`/api/characters/${card}`)).json.character.values, VALUES);
  });

  it('imports into the account that exported it, as one more card (a backup that can be restored)', async () => {
    const count = (await owner.get('/api/characters')).json.characters.length;
    const again = await owner.post('/api/characters/import', (await exportOf(owner, card, true)).json);
    assert.equal(again.status, 201);
    assert.equal((await owner.get('/api/characters')).json.characters.length, count + 1);
    assert.equal((await owner.get(`/api/characters/${card}`)).json.character.values.name, 'Harvey Walters');
  });

  it('refuses what is not a card file, a file from the future, or one with something wrong in it', async () => {
    const good = (await exportOf(owner, card, true)).json;
    const post = (body: unknown) => owner.post('/api/characters/import', body);
    const refusal = async (body: unknown, status: number, error: string) => {
      const r = await post(body);
      assert.equal(r.status, status, `${error}: ${r.text}`);
      assert.equal(r.json.error, error);
    };
    await refusal({}, 400, 'invalid_import');
    await refusal({ ...good, format: 'something-else' }, 400, 'invalid_import');
    await refusal({ ...good, values: 'nope' }, 400, 'invalid_import');
    await refusal({ ...good, template: { id: 'coc7-modern' } }, 400, 'invalid_import');
    await refusal({ ...good, formatVersion: 2 }, 400, 'unsupported_format');
    await refusal({ ...good, template: { id: 'no-such-sheet', version: 1 } }, 400, 'unknown_template');
    await refusal({ ...good, template: { ...good.template, version: 999 } }, 409, 'template_newer');
    await refusal({ ...good, values: { ...good.values, str: 'strong' } }, 400, 'invalid_values');
    await refusal({ ...good, picture: { mime: 'image/png', data: '***' } }, 400, 'invalid_avatar');
    await refusal({ ...good, picture: { mime: 'image/png', data: Buffer.from('<svg onload=alert(1)>').toString('base64') } }, 415, 'avatar_type');
    await refusal({ ...good, notes: [{ title: 'x'.repeat(101), body: '' }] }, 400, 'invalid_note');
    await refusal({ ...good, notes: [{ title: 'ok', body: 'x'.repeat(50_001) }] }, 400, 'invalid_note');
    await refusal({ ...good, notes: Array.from({ length: 301 }, () => ({ title: 'n', body: '' })) }, 400, 'invalid_note');
    assert.equal((await app.client().post('/api/characters/import', good)).status, 401);
  });

  it('does not take over a time that is not a time, nor an id, an owner or a Discord target from the file', async () => {
    const good = (await exportOf(owner, card)).json;
    const smuggled = {
      ...good,
      id: 'attacker-chosen',
      ownerId: 'someone-else',
      settings: { roll: { mode: 'discord', guildId: '111111111111111111', channelId: '222222222222222222' } },
      notes: [{ title: 'dated', body: '', createdAt: 'yesterday-ish', updatedAt: '2020-01-02T03:04:05Z' }],
    };
    const r = await owner.post('/api/characters/import', smuggled);
    assert.equal(r.status, 201);
    assert.notEqual(r.json.character.id, 'attacker-chosen');
    const got = (await owner.get(`/api/characters/${r.json.character.id}`)).json.character;
    assert.equal(got.settings.roll.mode, 'local');
    const note = (await owner.get(`/api/characters/${r.json.character.id}/notes`)).json.notes[0];
    assert.ok(!Number.isNaN(Date.parse(note.createdAt)));
    assert.equal(note.updatedAt, '2020-01-02T03:04:05.000Z');
  });

  it('accepts a file with big notes (more than the 1 MB of an ordinary request) and refuses an enormous one', async () => {
    const good = (await exportOf(owner, card)).json;
    const big = { ...good, notes: Array.from({ length: 30 }, (_, i) => ({ title: `note ${i}`, body: 'x'.repeat(50_000) })) };
    const ok = await owner.post('/api/characters/import', big);
    assert.equal(ok.status, 201, ok.text.slice(0, 200));
    assert.equal(ok.json.notes, 30);
    const huge = await owner.post('/api/characters/import', { ...good, values: { name: 'x'.repeat(17_000_000) } });
    assert.equal(huge.status, 413);
  });

  it('limits how fast files can be imported', async () => {
    const quick = await app.user('export-quick@example.com');
    const file = (await exportOf(owner, card)).json;
    const statuses: number[] = [];
    for (let i = 0; i < 31; i++) statuses.push((await quick.post('/api/characters/import', file)).status);
    assert.equal(statuses.filter((x) => x === 201).length, 30);
    assert.equal(statuses[30], 429);
  });

  it('stops at the limit of cards', async () => {
    const full = await app.user('export-full@example.com');
    const file = (await exportOf(owner, card)).json;
    for (let i = 0; i < 200; i++) assert.equal((await full.post('/api/characters', { templateId: 'coc7-modern' })).status, 201);
    const r = await full.post('/api/characters/import', file);
    assert.equal(r.status, 409);
    assert.equal(r.json.error, 'character_limit');
  });
});
