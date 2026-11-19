import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { startApp, type TestApp } from './helpers';

let app: TestApp;
before(async () => {
  app = await startApp();
});
after(async () => {
  await app.close();
});

const values = { name: 'Harvey Udostępniony', str: 55, description: 'Detektyw z Arkham' };

const newCard = async (owner: Awaited<ReturnType<TestApp['user']>>) => (await owner.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id as string;

describe('the read-only links to a sheet (a snapshot and a live one)', () => {
  it('lets anybody read the sheet, and nothing but the typed values and the template', async () => {
    const owner = await app.user('share-owner@example.com');
    await owner.req('PATCH', '/api/auth/me', { displayName: 'Sekretny Właściciel' });
    const id = await newCard(owner);
    await owner.put(`/api/characters/${id}`, { values });
    await owner.post(`/api/characters/${id}/notes`, { title: 'Tajna notatka', body: 'Nikt tego nie ma zobaczyć' });
    const none = (await owner.get(`/api/characters/${id}/links`)).json.links;
    assert.deepEqual(none, { snapshot: null, live: null });

    const made = await owner.post(`/api/characters/${id}/links`, { kind: 'snapshot' });
    assert.equal(made.status, 201);
    const token = made.json.links.snapshot.token as string;
    assert.ok(token.length >= 40);
    assert.equal(made.json.links.snapshot.outdated, false);
    assert.equal(made.json.links.live, null);

    // a visitor with no account and no cookie
    const visitor = app.client();
    const got = await visitor.get(`/api/shared/${token}`);
    assert.equal(got.status, 200);
    assert.equal(got.json.character.name, 'Harvey Udostępniony');
    assert.equal(got.json.character.values.str, 55);
    assert.equal(got.json.character.live, false);
    assert.equal(got.json.template.id, 'coc7-modern');
    assert.equal(got.json.labels.pl.str, 'S');
    assert.ok(got.json.system.name.pl, 'the names of the system, for a visitor who has no catalog');
    const text = JSON.stringify(got.json);
    for (const hidden of ['Tajna notatka', 'Nikt tego nie ma zobaczyć', 'Sekretny Właściciel', 'share-owner@example.com', id]) assert.ok(!text.includes(hidden), `${hidden} must not be shown`);
    assert.equal(got.json.character.settings, undefined);
  });

  it('keeps a snapshot while the sheet changes, says so, and takes it again on request with the same link', async () => {
    const owner = await app.user('share-refresh@example.com');
    const id = await newCard(owner);
    await owner.put(`/api/characters/${id}`, { values });
    const token = (await owner.post(`/api/characters/${id}/links`, { kind: 'snapshot' })).json.links.snapshot.token as string;
    await new Promise((r) => setTimeout(r, 5));
    await owner.put(`/api/characters/${id}`, { values: { ...values, str: 80, name: 'Harvey Zmieniony' } });

    assert.equal((await app.client().get(`/api/shared/${token}`)).json.character.values.str, 55, 'the snapshot did not move');
    assert.equal((await owner.get(`/api/characters/${id}/links`)).json.links.snapshot.outdated, true);

    const refreshed = await owner.put(`/api/characters/${id}/links/snapshot`, {});
    assert.equal(refreshed.status, 200);
    assert.equal(refreshed.json.links.snapshot.token, token, 'the link is the same');
    assert.equal(refreshed.json.links.snapshot.outdated, false);
    const again = (await app.client().get(`/api/shared/${token}`)).json.character;
    assert.equal(again.values.str, 80);
    assert.equal(again.name, 'Harvey Zmieniony');
  });

  it('shows a live link the sheet as it is now, every time', async () => {
    const owner = await app.user('share-live@example.com');
    const id = await newCard(owner);
    await owner.put(`/api/characters/${id}`, { values });
    const made = await owner.post(`/api/characters/${id}/links`, { kind: 'live' });
    assert.equal(made.status, 201);
    const token = made.json.links.live.token as string;
    assert.equal(made.json.links.snapshot, null);

    const first = (await app.client().get(`/api/shared/${token}`)).json.character;
    assert.equal(first.live, true);
    assert.equal(first.takenAt, null);
    assert.equal(first.values.str, 55);
    await owner.put(`/api/characters/${id}`, { values: { ...values, str: 80 } });
    assert.equal((await app.client().get(`/api/shared/${token}`)).json.character.values.str, 80, 'no refresh needed');
    assert.ok([404, 405].includes((await owner.put(`/api/characters/${id}/links/live`, {})).status), 'a live link has nothing to refresh');
  });

  it('has both kinds at once, one of each per sheet, and turning one off kills it for good', async () => {
    const owner = await app.user('share-off@example.com');
    const id = await newCard(owner);
    assert.equal((await owner.put(`/api/characters/${id}/links/snapshot`, {})).status, 404, 'nothing to refresh');
    const snap = (await owner.post(`/api/characters/${id}/links`, { kind: 'snapshot' })).json.links.snapshot.token as string;
    const live = (await owner.post(`/api/characters/${id}/links`, { kind: 'live' })).json.links.live.token as string;
    assert.notEqual(snap, live);
    assert.equal((await owner.post(`/api/characters/${id}/links`, { kind: 'snapshot' })).json.error, 'already_shared');
    assert.equal((await owner.post(`/api/characters/${id}/links`, { kind: 'live' })).json.error, 'already_shared');
    assert.equal((await owner.post(`/api/characters/${id}/links`, { kind: 'other' })).status, 400);

    const off = await owner.del(`/api/characters/${id}/links/live`);
    assert.equal(off.status, 200);
    assert.equal(off.json.links.live, null);
    assert.equal(off.json.links.snapshot.token, snap, 'the other link is untouched');
    assert.equal((await app.client().get(`/api/shared/${live}`)).status, 404);
    assert.equal((await app.client().get(`/api/shared/${snap}`)).status, 200);

    const next = (await owner.post(`/api/characters/${id}/links`, { kind: 'live' })).json.links.live.token as string;
    assert.notEqual(next, live, 'a new link is a new token');
    assert.equal((await app.client().get(`/api/shared/${live}`)).status, 404, 'the old one stays dead');
    assert.equal((await app.client().get(`/api/shared/${next}`)).status, 200);
  });

  it('is the owner’s alone to make, see or turn off: for anybody else the sheet does not exist', async () => {
    const owner = await app.user('share-mine@example.com');
    const stranger = await app.user('share-stranger@example.com');
    const id = await newCard(owner);
    const token = (await owner.post(`/api/characters/${id}/links`, { kind: 'live' })).json.links.live.token as string;
    for (const [method, path, body] of [
      ['GET', 'links', undefined],
      ['POST', 'links', { kind: 'live' }],
      ['PUT', 'links/snapshot', {}],
      ['DELETE', 'links/live', undefined],
    ] as const) {
      assert.equal((await stranger.req(method, `/api/characters/${id}/${path}`, body)).status, 404, `${method} ${path}`);
    }
    assert.equal((await app.client().post(`/api/characters/${id}/links`, { kind: 'live' })).status, 401);
    assert.equal((await app.client().get(`/api/characters/${id}/links`)).status, 401);
    assert.equal((await app.client().get(`/api/shared/${token}`)).status, 200, 'the stranger’s attempts changed nothing');
  });

  it('serves the picture of the sheet to anybody with the link, and nothing without one', async () => {
    const owner = await app.user('share-pic@example.com');
    const id = await newCard(owner);
    const token = (await owner.post(`/api/characters/${id}/links`, { kind: 'live' })).json.links.live.token as string;
    assert.equal((await app.client().get(`/api/shared/${token}/avatar`)).status, 404, 'no picture yet');
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    assert.equal((await owner.req('PUT', `/api/characters/${id}/avatar`, { data: png.toString('base64') })).status, 200);
    const pic = await fetch(`${app.url}/api/shared/${token}/avatar`);
    assert.equal(pic.status, 200);
    assert.equal(pic.headers.get('content-type'), 'image/png');
    assert.equal((await app.client().get(`/api/shared/nope/avatar`)).status, 404);
    assert.ok((await app.client().get(`/api/shared/${token}`)).json.character.avatarVersion);
  });

  it('answers 404 to an unknown or a made-up link', async () => {
    const v = app.client();
    assert.equal((await v.get('/api/shared/nope')).status, 404);
    assert.equal((await v.get(`/api/shared/${'a'.repeat(43)}`)).status, 404);
  });

  it('dies with the sheet and with the account', async () => {
    const owner = await app.user('share-gone@example.com');
    const a = await newCard(owner);
    const b = await newCard(owner);
    const ta = (await owner.post(`/api/characters/${a}/links`, { kind: 'live' })).json.links.live.token as string;
    const tb = (await owner.post(`/api/characters/${b}/links`, { kind: 'snapshot' })).json.links.snapshot.token as string;
    assert.equal((await owner.del(`/api/characters/${a}`)).status, 204);
    assert.equal((await app.client().get(`/api/shared/${ta}`)).status, 404);
    assert.equal((await app.client().get(`/api/shared/${tb}`)).status, 200);
    assert.equal((await owner.post('/api/auth/delete-account', { password: 'correct-horse-battery' })).status, 204);
    assert.equal((await app.client().get(`/api/shared/${tb}`)).status, 404);
  });

  it('is not indexed by search engines', async () => {
    const owner = await app.user('share-robots@example.com');
    const id = await newCard(owner);
    const token = (await owner.post(`/api/characters/${id}/links`, { kind: 'live' })).json.links.live.token as string;
    const api = await fetch(`${app.url}/api/shared/${token}`);
    assert.match(api.headers.get('x-robots-tag') ?? '', /noindex/);
    const page = await fetch(`${app.url}/v/${token}`);
    assert.match(page.headers.get('x-robots-tag') ?? '', /noindex/);
  });
});
