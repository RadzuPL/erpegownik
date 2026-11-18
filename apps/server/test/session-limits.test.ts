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

const named = async (email: string, name: string): Promise<Client> => {
  const c = await app.user(email);
  assert.equal((await c.req('PATCH', '/api/auth/me', { displayName: name })).status, 200);
  return c;
};
const idOf = async (c: Client) => (await c.get('/api/auth/me')).json.user.id as string;
const befriend = async (a: Client, b: Client) => {
  await b.req('PATCH', '/api/auth/me', { searchable: true });
  assert.equal((await a.post('/api/friends/requests', { userId: await idOf(b) })).status, 201);
  const id = (await b.get('/api/friends')).json.incoming[0].friendshipId;
  assert.equal((await b.post(`/api/friends/${id}/accept`, {})).status, 200);
  await b.req('PATCH', '/api/auth/me', { searchable: false });
};
const invite = async (owner: Client, friend: Client, sessionId: string) => {
  assert.equal((await owner.post(`/api/sessions/${sessionId}/invitations`, { userId: await idOf(friend) })).status, 201);
  const id = (await friend.get('/api/invitations')).json.invitations[0].id;
  assert.equal((await friend.post(`/api/invitations/${id}/accept`, {})).status, 200);
};
const session = (extra: Record<string, unknown>) => ({ date: '2031-06-01', time: '18:00', status: 'planned', myRole: 'gm', ...extra });

describe('taking a participant out of a session', () => {
  let gm: Client;
  let ola: Client;
  let kuba: Client;
  let sid: string;

  before(async () => {
    gm = await named('sl-gm@example.com', 'Mistrz');
    ola = await named('sl-ola@example.com', 'Ola');
    kuba = await named('sl-kuba@example.com', 'Kuba');
    await befriend(gm, ola);
    await befriend(gm, kuba);
    sid = (await gm.post('/api/sessions', session({ title: 'Pomyłka' }))).json.session.id;
    await invite(gm, ola, sid);
  });

  const rowOf = async (c: Client, who: string): Promise<{ rowId: number; canRemove: boolean }> => {
    const m = (await c.get(`/api/sessions/${sid}/cards`)).json.members.find((x: { userId: string }) => x.userId === who);
    return m;
  };

  it('offers the removal to the organiser only, and never for their own row', async () => {
    const olaId = await idOf(ola);
    const mine = (await gm.get(`/api/sessions/${sid}/cards`)).json.members;
    assert.equal(mine.find((x: { organiser: boolean }) => x.organiser).canRemove, false);
    assert.equal(mine.find((x: { userId: string }) => x.userId === olaId).canRemove, true);
    assert.equal((await ola.get(`/api/sessions/${sid}/cards`)).json.members.every((x: { canRemove: boolean }) => !x.canRemove), true);
  });

  it('refuses everybody else and the organiser\'s own row', async () => {
    const olaRow = (await rowOf(gm, await idOf(ola))).rowId;
    assert.equal((await ola.req('DELETE', `/api/sessions/${sid}/participants/${olaRow}`)).status, 404, 'a participant cannot remove');
    assert.equal((await kuba.req('DELETE', `/api/sessions/${sid}/participants/${olaRow}`)).status, 404, 'a stranger learns nothing');
    const ownRow = (await gm.get(`/api/sessions/${sid}/cards`)).json.members.find((x: { organiser: boolean }) => x.organiser).rowId;
    assert.equal((await gm.req('DELETE', `/api/sessions/${sid}/participants/${ownRow}`)).status, 404);
    assert.equal((await gm.req('DELETE', `/api/sessions/${sid}/participants/999999`)).status, 404);
  });

  it('takes the person out, so that the session is no longer theirs, and lets the organiser invite them again', async () => {
    const olaRow = (await rowOf(gm, await idOf(ola))).rowId;
    assert.equal((await gm.req('DELETE', `/api/sessions/${sid}/participants/${olaRow}`)).status, 200);
    assert.equal((await ola.get(`/api/sessions/${sid}`)).status, 404);
    assert.equal((await gm.get(`/api/sessions/${sid}/cards`)).json.members.length, 1);
    await invite(gm, ola, sid);
    assert.equal((await ola.get(`/api/sessions/${sid}`)).status, 200);
  });

  it('cancels a sign-up with the removal and moves the next person up', async () => {
    const s = (await gm.post('/api/sessions', session({ title: 'Zapisy', capacity: 1 }))).json.session.id as string;
    const token = (await gm.post(`/api/sessions/${s}/signup-link`, {})).json.signup.token as string;
    assert.equal((await ola.post(`/api/open/${token}/signup`, {})).status, 200);
    assert.equal((await kuba.post(`/api/open/${token}/signup`, {})).status, 200);
    const rows = (await gm.get(`/api/sessions/${s}/cards`)).json.members as Array<{ rowId: number | null; playerName: string }>;
    const target = rows.find((x) => x.playerName === 'Ola')!;
    assert.ok(target.rowId !== null);
    assert.equal((await gm.req('DELETE', `/api/sessions/${s}/participants/${target.rowId}`)).status, 200);
    const info = (await gm.get(`/api/sessions/${s}`)).json.signup;
    assert.deepEqual(info.entries.map((e: { name: string; status: string }) => [e.name, e.status]), [['Kuba', 'confirmed']]);
    const kinds = (await ola.get('/api/notifications')).json.notifications.map((n: { kind: string }) => n.kind);
    assert.ok(kinds.includes('signup_removed'));
  });
});

describe('a limit of sign-ups next to the limit of the session', () => {
  let gm: Client;
  let a: Client;
  let b: Client;
  let c: Client;
  let friend1: Client;
  let friend2: Client;
  let sid: string;
  let token: string;

  before(async () => {
    gm = await named('sl2-gm@example.com', 'Prowadząca');
    a = await named('sl2-a@example.com', 'Ala');
    b = await named('sl2-b@example.com', 'Bartek');
    c = await named('sl2-c@example.com', 'Celina');
    friend1 = await named('sl2-f1@example.com', 'Franek');
    friend2 = await named('sl2-f2@example.com', 'Gosia');
    await befriend(gm, friend1);
    await befriend(gm, friend2);
  });

  it('refuses a limit of sign-ups above the limit of the session', async () => {
    const r = await gm.post('/api/sessions', session({ capacity: 2, signupCapacity: 3 }));
    assert.equal(r.status, 400);
    assert.equal(r.json.error, 'signup_over_capacity');
  });

  it('keeps both numbers and counts two invited players apart from the two places of the link', async () => {
    const r = await gm.post('/api/sessions', session({ title: 'Cztery miejsca', capacity: 4, signupCapacity: 2 }));
    assert.equal(r.status, 201);
    assert.equal(r.json.session.capacity, 4);
    assert.equal(r.json.session.signupCapacity, 2);
    sid = r.json.session.id;
    token = (await gm.post(`/api/sessions/${sid}/signup-link`, {})).json.signup.token;
    await invite(gm, friend1, sid);
    await invite(gm, friend2, sid);
    const info = (await gm.get(`/api/sessions/${sid}`)).json.signup;
    assert.equal(info.capacity, 4);
    assert.equal(info.signupCapacity, 2);
    assert.equal(info.seats, 2);
    assert.equal(info.players, 2, 'the organiser is the game master, the two friends are the players');
    assert.equal((await a.get(`/api/open/${token}`)).json.seatsLeft, 2);
  });

  it('seats the first two and puts the third on the waiting list', async () => {
    for (const who of [a, b, c]) assert.equal((await who.post(`/api/open/${token}/signup`, {})).status, 200);
    const info = (await gm.get(`/api/sessions/${sid}`)).json.signup;
    assert.deepEqual(info.entries.map((e: { status: string }) => e.status), ['confirmed', 'confirmed', 'waiting']);
    assert.equal(info.players, 4);
    assert.equal(info.seats, 2);
  });

  it('gives the places that invitations left, when the limit of the session is the smaller number', async () => {
    const s = (await gm.post('/api/sessions', session({ title: 'Ciasno', capacity: 3, signupCapacity: 3 }))).json.session.id as string;
    const t = (await gm.post(`/api/sessions/${s}/signup-link`, {})).json.signup.token as string;
    await invite(gm, friend1, s);
    await invite(gm, friend2, s);
    assert.equal((await gm.get(`/api/sessions/${s}`)).json.signup.seats, 1, 'three places, two taken by friends');
    assert.equal((await a.post(`/api/open/${t}/signup`, {})).status, 200);
    assert.equal((await b.post(`/api/open/${t}/signup`, {})).status, 200);
    assert.deepEqual((await gm.get(`/api/sessions/${s}`)).json.signup.entries.map((e: { status: string }) => e.status), ['confirmed', 'waiting']);
  });

  it('still lets a limit of the session alone be the number of places of the sign-ups, as before', async () => {
    const s = (await gm.post('/api/sessions', session({ title: 'Jak dawniej', capacity: 1 }))).json.session.id as string;
    const t = (await gm.post(`/api/sessions/${s}/signup-link`, {})).json.signup.token as string;
    const info = (await gm.get(`/api/sessions/${s}`)).json.signup;
    assert.equal(info.signupCapacity, null);
    assert.equal(info.seats, 1);
    assert.equal((await a.get(`/api/open/${t}`)).json.seatsLeft, 1);
  });
});
