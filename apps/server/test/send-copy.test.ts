import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { startApp, type Client, type TestApp } from './helpers';

let app: TestApp;
before(async () => {
  app = await startApp();
});
after(async () => {
  await app.close();
});

const named = async (email: string, name: string, searchable = false): Promise<Client> => {
  const c = await app.user(email);
  assert.equal((await c.req('PATCH', '/api/auth/me', { displayName: name })).status, 200);
  if (searchable) assert.equal((await c.req('PATCH', '/api/auth/me', { searchable: true })).status, 200);
  return c;
};
const idOf = async (c: Client) => (await c.get('/api/auth/me')).json.user.id as string;

describe('a copy of a sheet: who can be picked', () => {
  let me: Client;
  let friend: Client;
  let mate: Client;
  let findable: Client;
  let hidden: Client;
  let card: string;
  const ids: Record<string, string> = {};

  before(async () => {
    me = await named('sc-me@example.com', 'Mistrzyni');
    friend = await named('sc-friend@example.com', 'Zofia Znajoma');
    mate = await named('sc-mate@example.com', 'Marek z Kampanii');
    findable = await named('sc-find@example.com', 'Fabian Widoczny', true);
    hidden = await named('sc-hidden@example.com', 'Hubert Ukryty');
    for (const [k, c] of Object.entries({ me, friend, mate, findable, hidden })) ids[k] = await idOf(c);
    // a friend through the friend link (works whatever the profile says)
    const link = (await friend.post('/api/friend-link', {})).json.link.token as string;
    assert.equal((await me.post(`/api/friend-link/${link}/accept`, {})).status, 200);
    // a mate through a campaign
    const camp = (await me.post('/api/campaigns', { name: 'Druga', myRole: 'gm', people: [] })).json.campaign.id as string;
    const token = (await me.post(`/api/campaigns/${camp}/invite`)).json.invite.token as string;
    assert.equal((await mate.post(`/api/invites/${token}/accept`, {})).json.joined, true);
    card = (await me.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id;
  });

  it('lists friends first, then people from the campaigns, with names only', async () => {
    const r = (await me.get('/api/characters/recipients')).json;
    assert.deepEqual(r.friends, [{ id: ids.friend, name: 'Zofia Znajoma' }]);
    assert.deepEqual(r.campaigns, [{ id: ids.mate, name: 'Marek z Kampanii' }]);
    assert.ok(!JSON.stringify(r).includes('@'), 'no e-mail address');
    assert.equal((await app.client().get('/api/characters/recipients')).status, 401);
    // somebody who is a friend is not listed twice
    const c2 = (await me.post('/api/campaigns', { name: 'Trzecia', myRole: 'gm', people: [] })).json.campaign.id as string;
    const t2 = (await me.post(`/api/campaigns/${c2}/invite`)).json.invite.token as string;
    assert.equal((await friend.post(`/api/invites/${t2}/accept`, {})).json.joined, true);
    const again = (await me.get('/api/characters/recipients')).json;
    assert.deepEqual(again.campaigns.map((p: { id: string }) => p.id), [ids.mate]);
  });

  it('sends to a friend, a campaign mate and somebody who agreed to be found, by id', async () => {
    for (const k of ['friend', 'mate', 'findable'] as const) {
      const r = await me.post(`/api/characters/${card}/send`, { userId: ids[k] });
      assert.equal(r.status, 200, k);
      assert.ok(r.json.name, k);
    }
    const got = (await findable.get('/api/characters')).json.characters;
    assert.equal(got.length, 1);
    assert.equal(got[0].receivedFrom, 'Mistrzyni');
  });

  it('does not send to a stranger who is not findable, by id; the e-mail still works', async () => {
    assert.equal((await me.post(`/api/characters/${card}/send`, { userId: ids.hidden })).status, 404);
    assert.equal((await me.post(`/api/characters/${card}/send`, { userId: 'no-such-user' })).status, 404);
    assert.equal((await me.post(`/api/characters/${card}/send`, { email: 'SC-hidden@example.com' })).status, 200);
    assert.equal((await hidden.get('/api/characters')).json.characters.length, 1);
  });

  it('is only for the owner of the sheet', async () => {
    assert.equal((await friend.post(`/api/characters/${card}/send`, { userId: ids.me })).status, 404);
  });
});
