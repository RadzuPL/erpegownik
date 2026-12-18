import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { MAX_TAGS_PER_CARD } from '../src/routes/card-tags';
import { startApp, type Client, type TestApp } from './helpers';

let app: TestApp;
before(async () => {
  app = await startApp();
});
after(async () => {
  await app.close();
});

type Listed = { characters: Array<{ id: string; tags: string[]; campaigns: Array<{ id: string; name: string }> }>; tags: Array<{ id: string; name: string }> };
const list = async (c: Client): Promise<Listed> => (await c.get('/api/characters')).json as Listed;
const card = async (c: Client, name: string): Promise<string> => {
  const id = (await c.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id as string;
  assert.equal((await c.put(`/api/characters/${id}`, { values: { name } })).status, 200);
  return id;
};

describe('tags of character sheets', () => {
  let ola: Client;
  let kuba: Client;
  let a: string;
  let b: string;

  before(async () => {
    ola = await app.user('tags-ola@example.com');
    kuba = await app.user('tags-kuba@example.com');
    a = await card(ola, 'Harvey');
    b = await card(ola, 'Zofia');
  });

  it('a sheet gets tags by name; a new name makes a tag, letter case does not make a second one', async () => {
    const r = await ola.put(`/api/characters/${a}/tags`, { tags: ['Kampania Wrocław', 'Aktywne', 'aktywne '] });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.tags.map((t: { name: string }) => t.name), ['Aktywne', 'Kampania Wrocław']);
    assert.equal(r.json.cardTags.length, 2);
    // the second sheet reuses the tag with another spelling (Polish letters fold too)
    const r2 = await ola.put(`/api/characters/${b}/tags`, { tags: ['AKTYWNE', 'NPC do recyklingu', 'kampania WROCŁAW'] });
    assert.equal(r2.json.tags.length, 3);
    const l = await list(ola);
    const byName = Object.fromEntries(l.tags.map((t) => [t.name, t.id]));
    assert.deepEqual(new Set(l.characters.find((c) => c.id === a)!.tags), new Set([byName['Aktywne'], byName['Kampania Wrocław']]));
    assert.equal(l.characters.find((c) => c.id === b)!.tags.length, 3);
  });

  it('the set given is the set kept: a tag left out goes off the sheet, but the tag stays', async () => {
    await ola.put(`/api/characters/${a}/tags`, { tags: ['Aktywne'] });
    const l = await list(ola);
    assert.equal(l.characters.find((c) => c.id === a)!.tags.length, 1);
    assert.ok(l.tags.some((t) => t.name === 'Kampania Wrocław'));
  });

  it('tags are per account: somebody else sees none and cannot touch the sheet or the tag', async () => {
    assert.deepEqual((await list(kuba)).tags, []);
    assert.equal((await kuba.put(`/api/characters/${a}/tags`, { tags: ['Moje'] })).status, 404);
    const tag = (await list(ola)).tags[0]!;
    assert.equal((await kuba.req('PATCH', `/api/card-tags/${tag.id}`, { name: 'x' })).status, 404);
    assert.equal((await kuba.del(`/api/card-tags/${tag.id}`)).status, 404);
    assert.equal((await app.client().get('/api/card-tags')).status, 401);
    // the same name in another account is that account's own tag
    const k = await card(kuba, 'Kubowa');
    const mine = await kuba.put(`/api/characters/${k}/tags`, { tags: ['Aktywne'] });
    assert.notEqual(mine.json.tags[0].id, (await list(ola)).tags.find((t) => t.name === 'Aktywne')!.id);
  });

  it('rename keeps the sheets, a taken name is refused, delete takes the tag off every sheet', async () => {
    const tags = (await list(ola)).tags;
    const active = tags.find((t) => t.name === 'Aktywne')!;
    const npc = tags.find((t) => t.name === 'NPC do recyklingu')!;
    assert.equal((await ola.req('PATCH', `/api/card-tags/${npc.id}`, { name: 'aktywne' })).status, 409);
    const ren = await ola.req('PATCH', `/api/card-tags/${active.id}`, { name: 'W grze' });
    assert.equal(ren.status, 200);
    assert.ok((await list(ola)).characters.find((c) => c.id === a)!.tags.includes(active.id));
    assert.equal((await ola.del(`/api/card-tags/${active.id}`)).status, 200);
    const l = await list(ola);
    assert.ok(l.characters.every((c) => !c.tags.includes(active.id)));
    assert.ok(!l.tags.some((t) => t.id === active.id));
  });

  it('POST makes an empty tag, or answers the one that exists', async () => {
    const made = await ola.post('/api/card-tags', { name: 'Na później' });
    assert.equal(made.status, 201);
    const again = await ola.post('/api/card-tags', { name: 'na PÓŹNIEJ' });
    assert.equal(again.status, 200);
    assert.equal(again.json.tag.id, made.json.tag.id);
  });

  it('bad names and too many tags are refused', async () => {
    assert.equal((await ola.put(`/api/characters/${a}/tags`, { tags: [''] })).status, 400);
    assert.equal((await ola.put(`/api/characters/${a}/tags`, { tags: ['x'.repeat(31)] })).status, 400);
    assert.equal((await ola.put(`/api/characters/${a}/tags`, { tags: 'Aktywne' })).status, 400);
    const many = Array.from({ length: MAX_TAGS_PER_CARD + 1 }, (_, i) => `t${i}`);
    assert.equal((await ola.put(`/api/characters/${a}/tags`, { tags: many })).status, 409);
  });

  it('the list says which campaigns a sheet is put into', async () => {
    const c = await ola.post('/api/campaigns', { name: 'Zima', myRole: 'player', people: [] });
    const campaignId = c.json.campaign.id as string;
    assert.equal((await ola.put(`/api/campaigns/${campaignId}/character`, { characterId: b })).status, 200);
    const l = await list(ola);
    assert.deepEqual(l.characters.find((x) => x.id === b)!.campaigns, [{ id: campaignId, name: 'Zima' }]);
    assert.deepEqual(l.characters.find((x) => x.id === a)!.campaigns, []);
  });

  it('deleting a sheet removes its links; the user export lists the tags', async () => {
    const t = await card(ola, 'Tymczasowa');
    await ola.put(`/api/characters/${t}/tags`, { tags: ['Do usunięcia'] });
    assert.equal((await ola.del(`/api/characters/${t}`)).status, 204);
    const d = (await ola.get('/api/account/export')).json;
    const gone = d.cardTags.find((x: { name: string }) => x.name === 'Do usunięcia');
    assert.deepEqual(gone.cards, []);
    assert.deepEqual(d.cardTags.find((x: { name: string }) => x.name === 'NPC do recyklingu').cards, ['Zofia']);
  });
});
