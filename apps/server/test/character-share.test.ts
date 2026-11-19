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

describe('the read-only link to a snapshot of a sheet', () => {
  it('lets anybody read the snapshot, and nothing but the typed values', async () => {
    const owner = await app.user('share-owner@example.com');
    await owner.req('PATCH', '/api/auth/me', { displayName: 'Sekretny Właściciel' });
    const id = (await owner.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id as string;
    await owner.put(`/api/characters/${id}`, { values });
    await owner.post(`/api/characters/${id}/notes`, { title: 'Tajna notatka', body: 'Nikt tego nie ma zobaczyć' });
    assert.equal((await owner.get(`/api/characters/${id}/share`)).json.share, null);

    const made = await owner.post(`/api/characters/${id}/share`, {});
    assert.equal(made.status, 201);
    const token = made.json.share.token as string;
    assert.ok(token.length >= 40);
    assert.equal(made.json.share.outdated, false);

    // a visitor with no account and no cookie
    const visitor = app.client();
    const got = await visitor.get(`/api/shared/${token}`);
    assert.equal(got.status, 200);
    assert.equal(got.json.character.name, 'Harvey Udostępniony');
    assert.equal(got.json.character.values.str, 55);
    assert.equal(got.json.template.id, 'coc7-modern');
    assert.equal(got.json.labels.pl.str, 'S');
    const text = JSON.stringify(got.json);
    for (const hidden of ['Tajna notatka', 'Nikt tego nie ma zobaczyć', 'Sekretny Właściciel', 'share-owner@example.com', id]) assert.ok(!text.includes(hidden), `${hidden} must not be shown`);
    assert.equal(got.json.character.settings, undefined);
  });

  it('keeps the snapshot while the sheet changes, says so, and takes it again on request with the same link', async () => {
    const owner = await app.user('share-refresh@example.com');
    const id = (await owner.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id as string;
    await owner.put(`/api/characters/${id}`, { values });
    const token = (await owner.post(`/api/characters/${id}/share`, {})).json.share.token as string;
    await new Promise((r) => setTimeout(r, 5));
    await owner.put(`/api/characters/${id}`, { values: { ...values, str: 80, name: 'Harvey Zmieniony' } });

    assert.equal((await app.client().get(`/api/shared/${token}`)).json.character.values.str, 55, 'the snapshot did not move');
    assert.equal((await owner.get(`/api/characters/${id}/share`)).json.share.outdated, true);

    const refreshed = await owner.put(`/api/characters/${id}/share`, {});
    assert.equal(refreshed.status, 200);
    assert.equal(refreshed.json.share.token, token, 'the link is the same');
    assert.equal(refreshed.json.share.outdated, false);
    const again = (await app.client().get(`/api/shared/${token}`)).json.character;
    assert.equal(again.values.str, 80);
    assert.equal(again.name, 'Harvey Zmieniony');
  });

  it('has one link per sheet, and turning it off kills it for good', async () => {
    const owner = await app.user('share-off@example.com');
    const id = (await owner.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id as string;
    assert.equal((await owner.put(`/api/characters/${id}/share`, {})).status, 404, 'nothing to refresh');
    const token = (await owner.post(`/api/characters/${id}/share`, {})).json.share.token as string;
    assert.equal((await owner.post(`/api/characters/${id}/share`, {})).json.error, 'already_shared');

    const off = await owner.del(`/api/characters/${id}/share`);
    assert.equal(off.status, 200);
    assert.equal(off.json.share, null);
    assert.equal((await app.client().get(`/api/shared/${token}`)).status, 404);

    const next = (await owner.post(`/api/characters/${id}/share`, {})).json.share.token as string;
    assert.notEqual(next, token, 'a new link is a new token');
    assert.equal((await app.client().get(`/api/shared/${token}`)).status, 404, 'the old one stays dead');
    assert.equal((await app.client().get(`/api/shared/${next}`)).status, 200);
  });

  it('is the owner’s alone to make, see or turn off: for anybody else the sheet does not exist', async () => {
    const owner = await app.user('share-mine@example.com');
    const stranger = await app.user('share-stranger@example.com');
    const id = (await owner.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id as string;
    const token = (await owner.post(`/api/characters/${id}/share`, {})).json.share.token as string;
    for (const [method, body] of [['GET', undefined], ['POST', {}], ['PUT', {}], ['DELETE', undefined]] as const) {
      assert.equal((await stranger.req(method, `/api/characters/${id}/share`, body)).status, 404, method);
    }
    assert.equal((await app.client().post(`/api/characters/${id}/share`, {})).status, 401);
    assert.equal((await app.client().get(`/api/characters/${id}/share`)).status, 401);
    assert.equal((await app.client().get(`/api/shared/${token}`)).status, 200, 'the stranger’s attempts changed nothing');
  });

  it('answers 404 to an unknown or a made-up link', async () => {
    const v = app.client();
    assert.equal((await v.get('/api/shared/nope')).status, 404);
    assert.equal((await v.get(`/api/shared/${'a'.repeat(43)}`)).status, 404);
  });

  it('dies with the sheet and with the account', async () => {
    const owner = await app.user('share-gone@example.com');
    const a = (await owner.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id as string;
    const b = (await owner.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id as string;
    const ta = (await owner.post(`/api/characters/${a}/share`, {})).json.share.token as string;
    const tb = (await owner.post(`/api/characters/${b}/share`, {})).json.share.token as string;
    assert.equal((await owner.del(`/api/characters/${a}`)).status, 204);
    assert.equal((await app.client().get(`/api/shared/${ta}`)).status, 404);
    assert.equal((await app.client().get(`/api/shared/${tb}`)).status, 200);
    assert.equal((await owner.post('/api/auth/delete-account', { password: 'correct-horse-battery' })).status, 204);
    assert.equal((await app.client().get(`/api/shared/${tb}`)).status, 404);
  });

  it('is not indexed by search engines', async () => {
    const owner = await app.user('share-robots@example.com');
    const id = (await owner.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id as string;
    const token = (await owner.post(`/api/characters/${id}/share`, {})).json.share.token as string;
    const api = await fetch(`${app.url}/api/shared/${token}`);
    assert.match(api.headers.get('x-robots-tag') ?? '', /noindex/);
    const page = await fetch(`${app.url}/v/${token}`);
    assert.match(page.headers.get('x-robots-tag') ?? '', /noindex/);
  });
});
