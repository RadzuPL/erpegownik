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
const kinds = async (c: Client): Promise<string[]> => (await c.get('/api/notifications')).json.notifications.map((n: { kind: string }) => n.kind);
/** Makes two accounts friends (the one asked has a findable profile). */
const befriend = async (a: Client, b: Client) => {
  await b.req('PATCH', '/api/auth/me', { searchable: true });
  assert.equal((await a.post('/api/friends/requests', { userId: await idOf(b) })).status, 201);
  const id = (await b.get('/api/friends')).json.incoming[0].friendshipId;
  assert.equal((await b.post(`/api/friends/${id}/accept`, {})).status, 200);
  await b.req('PATCH', '/api/auth/me', { searchable: false });
};

describe('invitations to a campaign', () => {
  let gm: Client;
  let friend: Client;
  let stranger: Client;
  let friendId: string;
  let strangerId: string;
  let campaign: string;
  let inv: number;

  before(async () => {
    gm = await named('gm6@example.com', 'Mistrz');
    friend = await named('friend6@example.com', 'Znajomy');
    stranger = await named('stranger6@example.com', 'Obcy');
    friendId = await idOf(friend);
    strangerId = await idOf(stranger);
    await befriend(gm, friend);
    campaign = (await gm.post('/api/campaigns', { name: 'Zaproszona' })).json.campaign.id;
  });

  it('lists the friends who can be invited, and only the owner sees them', async () => {
    const r = await gm.get(`/api/campaigns/${campaign}/invitations`);
    assert.deepEqual(r.json.candidates, [{ id: friendId, name: 'Znajomy' }], 'the stranger is no friend');
    assert.equal((await friend.get(`/api/campaigns/${campaign}/invitations`)).status, 404);
  });

  it('is sent to a friend only; anybody else answers like a missing account', async () => {
    assert.equal((await gm.post(`/api/campaigns/${campaign}/invitations`, { userId: strangerId })).status, 404);
    assert.equal((await gm.post(`/api/campaigns/${campaign}/invitations`, { userId: 'nobody' })).status, 404);
    assert.equal((await gm.post(`/api/campaigns/${campaign}/invitations`, {})).status, 400);
    assert.equal((await friend.post(`/api/campaigns/${campaign}/invitations`, { userId: friendId })).status, 404, 'only the owner invites');
    const r = await gm.post(`/api/campaigns/${campaign}/invitations`, { userId: friendId });
    assert.equal(r.status, 201);
    assert.equal(r.json.invitations.length, 1);
    assert.deepEqual(r.json.candidates, [], 'already invited');
    assert.equal((await gm.post(`/api/campaigns/${campaign}/invitations`, { userId: friendId })).status, 409);
    assert.deepEqual(await kinds(stranger), []);
  });

  it('shows the invited person the name of the campaign and who asks, and nothing of the campaign itself', async () => {
    assert.ok((await kinds(friend)).includes('invited_campaign'), 'told in the bell');
    const list = (await friend.get('/api/invitations')).json.invitations;
    assert.equal(list.length, 1);
    inv = list[0].id;
    assert.equal(list[0].kind, 'campaign');
    assert.equal(list[0].name, 'Zaproszona');
    assert.equal(list[0].from, 'Mistrz');
    assert.equal((await friend.get(`/api/campaigns/${campaign}`)).status, 404, 'not a member yet');
    assert.deepEqual((await stranger.get('/api/invitations')).json.invitations, []);
  });

  it('is accepted by the invited person only, and makes them a member', async () => {
    assert.equal((await stranger.post(`/api/invitations/${inv}/accept`, {})).status, 404);
    assert.equal((await gm.post(`/api/invitations/${inv}/accept`, {})).status, 404, 'the inviter cannot accept for them');
    const r = await friend.post(`/api/invitations/${inv}/accept`, {});
    assert.equal(r.status, 200);
    assert.equal(r.json.campaignId, campaign);
    assert.equal((await friend.get(`/api/campaigns/${campaign}`)).status, 200);
    assert.deepEqual((await friend.get('/api/invitations')).json.invitations, []);
    assert.ok((await kinds(gm)).includes('member_joined'));
    assert.equal((await friend.post(`/api/invitations/${inv}/accept`, {})).status, 404, 'used up');
    const again = await gm.get(`/api/campaigns/${campaign}/invitations`);
    assert.deepEqual(again.json.invitations, []);
    assert.deepEqual(again.json.candidates, [], 'a member is not a candidate');
    assert.equal((await gm.post(`/api/campaigns/${campaign}/invitations`, { userId: friendId })).status, 409);
  });

  it('can be declined or taken back, and nobody is told', async () => {
    const other = await named('other6@example.com', 'Inny');
    await befriend(gm, other);
    const c2 = (await gm.post('/api/campaigns', { name: 'Druga zaproszona' })).json.campaign.id;
    await gm.post(`/api/campaigns/${c2}/invitations`, { userId: await idOf(other) });
    const id = (await other.get('/api/invitations')).json.invitations[0].id;
    assert.equal((await friend.del(`/api/invitations/${id}`)).status, 404);
    assert.equal((await other.del(`/api/invitations/${id}`)).status, 204);
    assert.ok(!(await kinds(gm)).includes('invitation_accepted'));
    assert.equal((await other.get(`/api/campaigns/${c2}`)).status, 404);
    // again, and the organiser takes it back
    await gm.post(`/api/campaigns/${c2}/invitations`, { userId: await idOf(other) });
    const pending = (await gm.get(`/api/campaigns/${c2}/invitations`)).json.invitations[0].id;
    assert.equal((await gm.del(`/api/invitations/${pending}`)).status, 204);
    assert.deepEqual((await other.get('/api/invitations')).json.invitations, []);
  });

  it('needs a name of one’s own to be accepted, so that the members see who joined', async () => {
    const quiet = await named('quiet6@example.com', 'Cichy');
    await befriend(gm, quiet);
    const c3 = (await gm.post('/api/campaigns', { name: 'Trzecia' })).json.campaign.id;
    await gm.post(`/api/campaigns/${c3}/invitations`, { userId: await idOf(quiet) });
    const id = (await quiet.get('/api/invitations')).json.invitations[0].id;
    await quiet.req('PATCH', '/api/auth/me', { displayName: '' });
    assert.equal((await quiet.post(`/api/invitations/${id}/accept`, {})).status, 400);
    await quiet.req('PATCH', '/api/auth/me', { displayName: 'Cichy' });
    assert.equal((await quiet.post(`/api/invitations/${id}/accept`, {})).status, 200);
  });

  it('goes away with the friendship, with the campaign and with the account', async () => {
    const a = await named('a6@example.com', 'Ala');
    const b = await named('b6@example.com', 'Bela');
    await befriend(gm, a);
    await befriend(gm, b);
    const c4 = (await gm.post('/api/campaigns', { name: 'Czwarta' })).json.campaign.id;
    await gm.post(`/api/campaigns/${c4}/invitations`, { userId: await idOf(a) });
    await gm.post(`/api/campaigns/${c4}/invitations`, { userId: await idOf(b) });
    // the friendship ends: the invitation with it
    const fid = (await a.get('/api/friends')).json.friends[0].friendshipId;
    await a.del(`/api/friends/${fid}`);
    assert.deepEqual((await a.get('/api/invitations')).json.invitations, []);
    // the campaign is deleted
    assert.equal((await gm.del(`/api/campaigns/${c4}`)).status, 204);
    assert.deepEqual((await b.get('/api/invitations')).json.invitations, []);
  });
});

describe('invitations to a session', () => {
  let gm: Client;
  let friend: Client;
  let member: Client;
  let sid: string;

  before(async () => {
    gm = await named('gm7@example.com', 'Prowadzący');
    friend = await named('friend7@example.com', 'Gość');
    member = await named('member7@example.com', 'Członek');
    await befriend(gm, friend);
    await befriend(gm, member);
    sid = (await gm.post('/api/sessions', { date: '2031-05-01', time: '18:00', status: 'planned', title: 'Zaproszona sesja' })).json.session.id;
  });

  it('is sent for a planned session, and shows the date and who asks', async () => {
    const r = await gm.post(`/api/sessions/${sid}/invitations`, { userId: await idOf(friend) });
    assert.equal(r.status, 201);
    assert.equal((await friend.get(`/api/sessions/${sid}`)).status, 404, 'the session stays closed until accepted');
    const l = (await friend.get('/api/invitations')).json.invitations[0];
    assert.equal(l.kind, 'session');
    assert.equal(l.name, 'Zaproszona sesja');
    assert.equal(l.date, '2031-05-01');
    assert.equal(l.time, '18:00');
    assert.equal(l.from, 'Prowadzący');
    assert.ok((await kinds(friend)).includes('invited_session'));
    assert.equal((await member.post(`/api/sessions/${sid}/invitations`, { userId: await idOf(friend) })).status, 404, 'only the owner invites');
  });

  it('makes the invited person a player of the session when accepted, and tells the organiser', async () => {
    const id = (await friend.get('/api/invitations')).json.invitations[0].id;
    const r = await friend.post(`/api/invitations/${id}/accept`, {});
    assert.equal(r.status, 200);
    assert.equal(r.json.sessionId, sid);
    assert.equal((await friend.get(`/api/sessions/${sid}`)).status, 200);
    assert.ok((await kinds(gm)).includes('invitation_accepted'));
    const c = (await gm.get(`/api/sessions/${sid}/invitations`)).json;
    assert.deepEqual(c.candidates.map((p: { name: string }) => p.name), ['Członek']);
  });

  it('is not sent for a session that was played or cancelled, and an old one stops working', async () => {
    await gm.post(`/api/sessions/${sid}/invitations`, { userId: await idOf(member) });
    const id = (await member.get('/api/invitations')).json.invitations[0].id;
    assert.equal((await gm.put(`/api/sessions/${sid}`, { campaignId: null, systemId: null, date: '2031-05-01', time: '18:00', durationMin: null, status: 'played', title: 'Zaproszona sesja', description: '', capacity: null, myRole: 'gm', people: [] })).status, 200);
    assert.deepEqual((await member.get('/api/invitations')).json.invitations, [], 'a played session is no longer offered');
    assert.equal((await member.post(`/api/invitations/${id}/accept`, {})).status, 409);
    assert.equal((await gm.post(`/api/sessions/${sid}/invitations`, { userId: await idOf(member) })).status, 409);
  });
});
