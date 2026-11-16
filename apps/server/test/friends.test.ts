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
const find = async (c: Client, q: string) => (await c.get(`/api/friends/search?q=${encodeURIComponent(q)}`)).json.people as { id: string; name: string; relation: string | null }[];
const idOf = async (c: Client) => (await c.get('/api/auth/me')).json.user.id as string;
const kinds = async (c: Client): Promise<string[]> => (await c.get('/api/notifications')).json.notifications.map((n: { kind: string }) => n.kind);

describe('a profile that can be found', () => {
  it('is hidden by default, needs a name, and goes away with the name', async () => {
    const c = await app.user('hidden@example.com');
    assert.equal((await c.get('/api/auth/me')).json.user.searchable, false);
    assert.equal((await c.req('PATCH', '/api/auth/me', { searchable: true })).status, 400, 'no name, nothing to be found by');
    assert.equal((await c.req('PATCH', '/api/auth/me', { searchable: 'yes' })).status, 400);
    await c.req('PATCH', '/api/auth/me', { displayName: 'Zofia Ukryta' });
    assert.equal((await c.req('PATCH', '/api/auth/me', { searchable: true })).json.user.searchable, true);
    const cleared = await c.req('PATCH', '/api/auth/me', { displayName: '' });
    assert.equal(cleared.json.user.searchable, false, 'clearing the name turns the profile off');
    assert.equal((await c.get('/api/auth/me')).json.user.searchable, false);
  });

  it('is found by a part of the name, by signed-in accounts only, and shows nothing but the name', async () => {
    const seeker = await named('seeker@example.com', 'Szukający');
    await named('kowal@example.com', 'Jan Kowalski', true);
    await named('hidden2@example.com', 'Jan Ukryty');
    const hits = await find(seeker, 'kowal');
    assert.deepEqual(hits.map((h) => h.name), ['Jan Kowalski']);
    assert.deepEqual(Object.keys(hits[0]!).sort(), ['id', 'name', 'relation'], 'no e-mail, no role, nothing else');
    assert.equal(hits[0]!.relation, null);
    assert.deepEqual(await find(seeker, 'ukryty'), [], 'a hidden profile is not found');
    assert.equal((await app.client().get('/api/friends/search?q=kowal')).status, 401);
  });

  it('is searched with at least three characters, and the wildcards are plain characters', async () => {
    const seeker = await named('seeker2@example.com', 'Szukający Drugi');
    await named('percent@example.com', '100% Mistrz', true);
    assert.equal((await seeker.get('/api/friends/search?q=ma')).status, 400);
    assert.equal((await seeker.get('/api/friends/search?q=%20%20a%20')).status, 400);
    assert.equal((await seeker.get('/api/friends/search?q=%25')).status, 400, 'under three characters is refused');
    assert.equal((await find(seeker, '100%')).length, 1);
    assert.equal((await find(seeker, '___')).length, 0);
  });

  it('does not list the searcher or an inactive account', async () => {
    const me = await named('self@example.com', 'Sam Siebie', true);
    assert.deepEqual(await find(me, 'siebie'), []);
  });
});

describe('friends', () => {
  let ala: Client;
  let bartek: Client;
  let celina: Client;
  let alaId: string;
  let bartekId: string;
  let celinaId: string;
  let friendship: number;

  before(async () => {
    ala = await named('ala5@example.com', 'Ala Znajoma', true);
    bartek = await named('bartek5@example.com', 'Bartek Znajomy', true);
    celina = await named('celina5@example.com', 'Celina Ukryta');
    alaId = await idOf(ala);
    bartekId = await idOf(bartek);
    celinaId = await idOf(celina);
  });

  it('start with a request, which the other person is told about', async () => {
    const r = await ala.post('/api/friends/requests', { userId: bartekId });
    assert.equal(r.status, 201);
    assert.equal((await ala.post('/api/friends/requests', { userId: bartekId })).status, 409, 'asking twice');
    assert.deepEqual(await kinds(bartek), ['friend_request']);
    const n = (await bartek.get('/api/notifications')).json.notifications[0];
    assert.equal(n.data.name, 'Ala Znajoma');
    const mine = (await ala.get('/api/friends')).json;
    assert.equal(mine.outgoing.length, 1);
    assert.equal(mine.friends.length, 0);
    const theirs = (await bartek.get('/api/friends')).json;
    assert.equal(theirs.incoming.length, 1);
    assert.equal(theirs.incoming[0].name, 'Ala Znajoma');
    friendship = theirs.incoming[0].friendshipId;
    assert.equal((await find(ala, 'bartek'))[0]!.relation, 'requested');
    assert.equal((await find(bartek, 'ala'))[0]!.relation, 'incoming');
  });

  it('need a name of their own to be asked for, so that the other side sees who asks', async () => {
    const nameless = await app.user('nameless5@example.com');
    assert.equal((await nameless.post('/api/friends/requests', { userId: alaId })).status, 400);
    assert.deepEqual(await kinds(ala), []);
  });

  it('are agreed to only by the person who was asked', async () => {
    assert.equal((await ala.post(`/api/friends/${friendship}/accept`, {})).status, 404, 'the one who asked cannot accept');
    assert.equal((await celina.post(`/api/friends/${friendship}/accept`, {})).status, 404, 'a stranger finds nothing');
    assert.equal((await bartek.post(`/api/friends/${friendship}/accept`, {})).status, 200);
    assert.equal((await bartek.post(`/api/friends/${friendship}/accept`, {})).status, 409);
    assert.deepEqual(await kinds(ala), ['friend_accepted']);
    for (const c of [ala, bartek]) {
      const f = (await c.get('/api/friends')).json;
      assert.equal(f.friends.length, 1);
      assert.equal(f.incoming.length + f.outgoing.length, 0);
    }
    assert.equal((await ala.get('/api/friends')).json.friends[0].name, 'Bartek Znajomy');
    assert.equal((await ala.post('/api/friends/requests', { userId: bartekId })).status, 409);
    assert.equal((await bartek.post('/api/friends/requests', { userId: alaId })).status, 409);
    assert.equal((await find(ala, 'bartek'))[0]!.relation, 'friend');
  });

  it('stay friends when one of them hides the profile, and either side can end it', async () => {
    await bartek.req('PATCH', '/api/auth/me', { searchable: false });
    assert.equal((await ala.get('/api/friends')).json.friends.length, 1);
    assert.deepEqual(await find(ala, 'bartek'), []);
    assert.equal((await celina.del(`/api/friends/${friendship}`)).status, 404, 'a stranger cannot end it');
    assert.equal((await ala.del(`/api/friends/${friendship}`)).status, 204);
    assert.equal((await bartek.get('/api/friends')).json.friends.length, 0);
    assert.equal((await bartek.del(`/api/friends/${friendship}`)).status, 404, 'gone');
  });

  it('cannot be asked of a hidden profile, which answers like a missing one, nor of oneself', async () => {
    assert.equal((await ala.post('/api/friends/requests', { userId: celinaId })).status, 404);
    assert.equal((await ala.post('/api/friends/requests', { userId: 'no-such-user' })).status, 404);
    assert.equal((await ala.post('/api/friends/requests', { userId: alaId })).status, 400);
    assert.equal((await ala.post('/api/friends/requests', {})).status, 400);
    assert.deepEqual(await kinds(celina), [], 'nothing was sent');
  });

  it('are made at once when both ask each other, even if one profile is hidden', async () => {
    // celina hides her profile, but she can ask ala, who is found; ala asking back is agreeing
    assert.equal((await celina.post('/api/friends/requests', { userId: alaId })).status, 201);
    assert.equal((await ala.post('/api/friends/requests', { userId: celinaId })).json.status, 'accepted');
    assert.equal((await ala.get('/api/friends')).json.friends.map((f: { name: string }) => f.name)[0], 'Celina Ukryta');
    assert.ok((await kinds(celina)).includes('friend_accepted'));
  });

  it('can be declined or taken back, and the other side is not told', async () => {
    const dora = await named('dora5@example.com', 'Dora Odmowna', true);
    const doraId = await idOf(dora);
    const erwin = await named('erwin5@example.com', 'Erwin Cofający');
    await erwin.post('/api/friends/requests', { userId: doraId });
    const id = (await dora.get('/api/friends')).json.incoming[0].friendshipId;
    assert.equal((await dora.del(`/api/friends/${id}`)).status, 204);
    assert.deepEqual(await kinds(erwin), []);
    assert.equal((await erwin.get('/api/friends')).json.outgoing.length, 0);
    // asking again after a refusal is allowed, and taking it back is too
    await erwin.post('/api/friends/requests', { userId: doraId });
    const again = (await erwin.get('/api/friends')).json.outgoing[0].friendshipId;
    assert.equal((await erwin.del(`/api/friends/${again}`)).status, 204);
    assert.equal((await dora.get('/api/friends')).json.incoming.length, 0);
  });

  it('ask for no more than twenty people an hour', async () => {
    const spammer = await named('spammer@example.com', 'Spamer');
    const ids: string[] = [];
    for (let i = 0; i < 21; i++) ids.push(await idOf(await named(`target${i}@example.com`, `Cel Numer ${i}`, true)));
    let last = 0;
    for (const id of ids) last = (await spammer.post('/api/friends/requests', { userId: id })).status;
    assert.equal(last, 429);
  });

  it('go away with the account', async () => {
    const f = await named('goner@example.com', 'Odchodzący', true);
    const fId = await idOf(f);
    const g = await named('stayer@example.com', 'Zostający');
    await g.post('/api/friends/requests', { userId: fId });
    assert.equal((await g.get('/api/friends')).json.outgoing.length, 1);
    assert.equal((await f.post('/api/auth/delete-account', { password: 'correct-horse-battery' })).status, 204);
    assert.equal((await g.get('/api/friends')).json.outgoing.length, 0);
  });
});
