import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { one } from '../src/db';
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
const kinds = async (c: Client): Promise<string[]> => (await c.get('/api/notifications')).json.notifications.map((n: { kind: string }) => n.kind);
const makeLink = async (c: Client) => (await c.post('/api/friend-link', {})).json.link.token as string;

describe('the friend link', () => {
  it('is made by an account with a name, can be shown again, renewed and turned off', async () => {
    const c = await app.user('nolink@example.com');
    assert.equal((await c.get('/api/friend-link')).json.link, null);
    assert.equal((await c.post('/api/friend-link', {})).status, 400, 'the page behind the link says who invites: a name is needed');
    await c.req('PATCH', '/api/auth/me', { displayName: 'Ula Linkowa' });
    const first = await makeLink(c);
    assert.ok(first.length >= 40);
    assert.equal((await c.get('/api/friend-link')).json.link.token, first, 'shown again as it was');
    const second = await makeLink(c);
    assert.notEqual(second, first);
    const other = await named('stranger-link@example.com', 'Obcy Linku');
    assert.equal((await other.get(`/api/friend-link/${first}`)).status, 404, 'the old link stopped working');
    assert.equal((await other.get(`/api/friend-link/${second}`)).status, 200);
    assert.equal((await c.del('/api/friend-link')).status, 204);
    assert.equal((await c.get('/api/friend-link')).json.link, null);
    assert.equal((await other.get(`/api/friend-link/${second}`)).status, 404);
    assert.equal((await app.client().get('/api/friend-link')).status, 401);
    assert.equal((await app.client().post('/api/friend-link', {})).status, 401);
  });

  it('shows who invites, to a signed-in person only, and never an e-mail address', async () => {
    const owner = await named('owner-link@example.com', 'Olek Zapraszający');
    const token = await makeLink(owner);
    assert.equal((await app.client().get(`/api/friend-link/${token}`)).status, 401);
    const guest = await named('guest-link@example.com', 'Gosia Gość');
    const r = await guest.get(`/api/friend-link/${token}`);
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.from.name, 'Olek Zapraszający');
    assert.equal(r.json.relation, null);
    assert.equal(r.json.needsName, false);
    assert.ok(!r.text.includes('owner-link@'), 'no e-mail address');
    assert.equal((await owner.get(`/api/friend-link/${token}`)).json.relation, 'self');
    assert.equal((await guest.get('/api/friend-link/not-a-link')).status, 404);
    const nameless = await app.user('nameless-link@example.com');
    assert.equal((await nameless.get(`/api/friend-link/${token}`)).json.needsName, true);
  });

  it('makes two friends at once, also when the owner hides the profile, and tells the owner', async () => {
    const owner = await named('hidden-owner@example.com', 'Hania Ukryta');
    const token = await makeLink(owner);
    const guest = await named('joiner@example.com', 'Janek Dołączający');
    const r = await guest.post(`/api/friend-link/${token}/accept`, {});
    assert.equal(r.status, 200);
    assert.equal(r.json.status, 'accepted');
    assert.deepEqual((await guest.get('/api/friends')).json.friends.map((p: { name: string }) => p.name), ['Hania Ukryta']);
    assert.deepEqual((await owner.get('/api/friends')).json.friends.map((p: { name: string }) => p.name), ['Janek Dołączający']);
    assert.ok((await kinds(owner)).includes('friend_joined'));
    assert.ok(!(await kinds(guest)).includes('friend_joined'), 'the newcomer is not told about their own click');
    assert.equal((await guest.post(`/api/friend-link/${token}/accept`, {})).status, 409, 'already friends');
    assert.equal((await guest.get(`/api/friend-link/${token}`)).json.relation, 'friend');
    // the link stays: a third person can use it too
    const third = await named('third-link@example.com', 'Trzeci Gracz');
    assert.equal((await third.post(`/api/friend-link/${token}/accept`, {})).status, 200);
    assert.equal((await owner.get('/api/friends')).json.friends.length, 2);
  });

  it('needs a name of one’s own and is refused for one’s own link and for a dead owner', async () => {
    const owner = await named('owner2-link@example.com', 'Ola Druga');
    const token = await makeLink(owner);
    const nameless = await app.user('nameless2-link@example.com');
    assert.equal((await nameless.post(`/api/friend-link/${token}/accept`, {})).status, 400);
    assert.equal((await owner.post(`/api/friend-link/${token}/accept`, {})).status, 400, 'not one’s own link');
    assert.equal((await app.client().post(`/api/friend-link/${token}/accept`, {})).status, 401);
    assert.equal((await owner.get('/api/friends')).json.friends.length, 0);
    // clearing the name makes the link useless: nobody could tell who invites
    await owner.req('PATCH', '/api/auth/me', { displayName: '' });
    const guest = await named('late-link@example.com', 'Spóźniony');
    assert.equal((await guest.get(`/api/friend-link/${token}`)).status, 404);
    assert.equal((await guest.post(`/api/friend-link/${token}/accept`, {})).status, 404);
  });

  it('accepts an open request between the two instead of making a second one', async () => {
    const owner = await named('owner3-link@example.com', 'Ewa Trzecia', true);
    const asker = await named('asker-link@example.com', 'Adam Pytający');
    await asker.post('/api/friends/requests', { userId: await idOf(owner) });
    assert.equal((await owner.get('/api/friends')).json.incoming.length, 1);
    const token = await makeLink(owner);
    assert.equal((await asker.get(`/api/friend-link/${token}`)).json.relation, 'requested');
    assert.equal((await asker.post(`/api/friend-link/${token}/accept`, {})).status, 200);
    const f = (await owner.get('/api/friends')).json;
    assert.equal(f.incoming.length, 0);
    assert.equal(f.friends.length, 1);
    assert.equal(
      one<{ n: number }>(app.running.app.db, "SELECT COUNT(*) AS n FROM friendships WHERE status = 'accepted'")!.n >= 1,
      true,
    );
  });

  it('goes away with the account', async () => {
    const owner = await named('gone-link@example.com', 'Znikający');
    await makeLink(owner);
    const id = await idOf(owner);
    assert.equal((await owner.post('/api/auth/delete-account', { password: 'correct-horse-battery' })).status, 204);
    assert.equal(one(app.running.app.db, 'SELECT 1 AS x FROM friend_links WHERE user_id = ?', id), undefined);
  });
});

describe('what a new account is told', () => {
  it('gets two notifications, the name first, whichever way the account was made', async () => {
    const registered = await app.newcomer('welcome-reg@example.com');
    const list = (await registered.get('/api/notifications')).json;
    assert.deepEqual(list.notifications.map((n: { kind: string }) => n.kind), ['welcome_profile', 'welcome_friends']);
    assert.equal(list.unread, 2);
    const admin = await app.admin();
    const made = await admin.post('/api/admin/users', { email: 'welcome-adm@example.com', password: 'tymczasowe-haslo-4', role: 'user', locale: 'pl' });
    assert.equal(made.status, 201);
    const c = app.client();
    assert.equal((await c.post('/api/auth/login', { email: 'welcome-adm@example.com', password: 'tymczasowe-haslo-4' })).status, 200);
    assert.deepEqual((await kinds(c)), ['welcome_profile', 'welcome_friends']);
  });

  it('is told once: reading them keeps them, and nothing is added at the next sign-in', async () => {
    const c = await app.newcomer('welcome-once@example.com');
    await c.post('/api/notifications/read', { all: true });
    await c.post('/api/auth/logout', {});
    await c.post('/api/auth/login', { email: 'welcome-once@example.com', password: 'correct-horse-battery' });
    const r = (await c.get('/api/notifications')).json;
    assert.equal(r.notifications.length, 2);
    assert.equal(r.unread, 0);
  });
});
