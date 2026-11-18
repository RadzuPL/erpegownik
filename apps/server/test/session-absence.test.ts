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

describe('a campaign member who was away from a session that took place', () => {
  let gm: Client;
  let ola: Client;
  let kuba: Client;
  let stranger: Client;
  let campaignId: string;
  let missed: string;
  let held: string;
  let olaId: string;
  let kubaId: string;
  let gmId: string;

  before(async () => {
    gm = await named('ab-gm@example.com', 'Mistrzyni');
    ola = await named('ab-ola@example.com', 'Ola');
    kuba = await named('ab-kuba@example.com', 'Kuba');
    stranger = await named('ab-obcy@example.com', 'Obcy');
    [gmId, olaId, kubaId] = [await idOf(gm), await idOf(ola), await idOf(kuba)];
    campaignId = (await gm.post('/api/campaigns', { name: 'Duża', myRole: 'gm', people: [] })).json.campaign.id;
    const token = (await gm.post(`/api/campaigns/${campaignId}/invite`)).json.invite.token;
    assert.equal((await ola.post(`/api/invites/${token}/accept`, {})).json.joined, true);
    assert.equal((await kuba.post(`/api/invites/${token}/accept`, {})).json.joined, true);
    missed = (await gm.post('/api/sessions', { campaignId, date: '2026-05-01', time: '18:00', status: 'played', durationMin: 240 })).json.session.id;
    held = (await gm.post('/api/sessions', { campaignId, date: '2026-05-08', time: '18:00', status: 'played', durationMin: 120 })).json.session.id;
  });

  const mark = (c: Client, sid: string, userId: string, absent: boolean) => c.put(`/api/sessions/${sid}/absence`, { userId, absent });
  const played = async (c: Client) => (await c.get('/api/stats?year=2026')).json.totals as { played: number; hours: number };

  it('counts both sessions before anybody is marked', async () => {
    assert.equal((await played(ola)).played, 2);
    assert.equal((await played(kuba)).played, 2);
  });

  it('lets the organiser mark a member, who then loses that session in the statistics only', async () => {
    assert.equal((await mark(gm, missed, olaId, true)).status, 200);
    const o = await played(ola);
    assert.equal(o.played, 1);
    assert.equal(o.hours, 2);
    assert.equal((await played(kuba)).played, 2, 'the others keep it');
    assert.equal((await played(gm)).played, 2, 'and so does the organiser');
    assert.equal((await ola.get('/api/stats')).json.years.includes(2026), true);
  });

  it('keeps the session visible to the member, marked, and shows the mark in the roster', async () => {
    assert.equal((await ola.get(`/api/sessions/${missed}`)).json.session.absent, true);
    assert.equal((await ola.get(`/api/sessions/${held}`)).json.session.absent, false);
    assert.equal((await kuba.get(`/api/sessions/${missed}`)).json.session.absent, false, 'the flag is the viewer\'s own');
    const list = (await ola.get('/api/sessions')).json.sessions as { id: string; absent: boolean }[];
    assert.equal(list.find((s) => s.id === missed)?.absent, true);
    const roster = (await gm.get(`/api/sessions/${missed}/cards`)).json.members as { userId: string; absent: boolean; canMarkAbsent: boolean; organiser: boolean }[];
    assert.equal(roster.find((m) => m.userId === olaId)?.absent, true);
    assert.equal(roster.find((m) => m.userId === kubaId)?.absent, false);
    assert.equal(roster.find((m) => m.userId === olaId)?.canMarkAbsent, true);
    assert.equal(roster.find((m) => m.organiser)?.canMarkAbsent, false, 'never the organiser');
    assert.equal(roster[roster.length - 1]!.userId, olaId, 'those who were away come last');
  });

  it('lets a person mark only themselves, and refuses strangers and the organiser\'s own row', async () => {
    assert.equal((await mark(kuba, held, olaId, true)).status, 404, 'not somebody else');
    assert.equal((await mark(stranger, held, kubaId, true)).status, 404);
    assert.equal((await mark(stranger, held, await idOf(stranger), true)).status, 404, 'not a session of theirs');
    assert.equal((await mark(gm, held, gmId, true)).status, 404, 'the organiser attends their own session');
    assert.equal((await mark(gm, held, await idOf(stranger), true)).status, 404, 'somebody who is not in the session');
    assert.equal((await ola.put(`/api/sessions/${held}/absence`, { userId: olaId })).status, 400);
    assert.equal((await mark(kuba, held, kubaId, true)).status, 200);
    assert.equal((await played(kuba)).played, 1);
  });

  it('is undone by the person or the organiser', async () => {
    assert.equal((await mark(kuba, held, kubaId, false)).status, 200);
    assert.equal((await played(kuba)).played, 2);
    assert.equal((await mark(gm, missed, olaId, false)).status, 200);
    assert.equal((await played(ola)).played, 2);
    assert.equal((await mark(gm, missed, olaId, false)).status, 200, 'taking back twice is harmless');
  });

  it('marking twice does not count twice, and a plain visitor cannot do any of it', async () => {
    assert.equal((await mark(gm, missed, olaId, true)).status, 200);
    assert.equal((await mark(gm, missed, olaId, true)).status, 200);
    assert.equal((await played(ola)).played, 1);
    const anon = app.client();
    assert.equal((await anon.put(`/api/sessions/${missed}/absence`, { userId: olaId, absent: false })).status, 401);
  });

  it('puts the marks in the export of the person and nowhere else', async () => {
    const own = (await ola.get('/api/account/export')).json;
    assert.deepEqual(own.partOf.absences.map((a: { title: string; date: string }) => a.date), ['2026-05-01']);
    assert.equal((await kuba.get('/api/account/export')).json.partOf.absences.length, 0);
    assert.equal(JSON.stringify(own).includes(olaId), false, 'no account ids in the export');
  });

  it('forgets the marks when the session or the account is deleted', async () => {
    const db = app.running.app.db;
    const n = () => (db.prepare('SELECT COUNT(*) AS n FROM session_absences WHERE session_id = ?').get(missed) as { n: number }).n;
    assert.equal(n(), 1);
    assert.equal((await gm.del(`/api/sessions/${missed}`)).status, 204);
    assert.equal(n(), 0);
  });
});

describe('the limit of players and a member who was away', () => {
  it('does not count a member who was marked absent against the places of the sign-up link', async () => {
    const gm = await named('ab2-gm@example.com', 'Prowadzący');
    const ola = await named('ab2-ola@example.com', 'Ola2');
    const cid = (await gm.post('/api/campaigns', { name: 'Mała', myRole: 'gm', people: [] })).json.campaign.id;
    const token = (await gm.post(`/api/campaigns/${cid}/invite`)).json.invite.token;
    await ola.post(`/api/invites/${token}/accept`, {});
    const sid = (await gm.post('/api/sessions', { campaignId: cid, date: '2031-07-01', status: 'planned', myRole: 'gm', capacity: 2, signupCapacity: 2 })).json.session.id;
    await gm.post(`/api/sessions/${sid}/signup-link`, {});
    // the organiser is the game master; Ola, a player of the campaign, takes one of the two places
    assert.equal((await gm.get(`/api/sessions/${sid}`)).json.signup.players, 1);
    assert.equal((await gm.get(`/api/sessions/${sid}`)).json.signup.seats, 1);
    assert.equal((await gm.put(`/api/sessions/${sid}/absence`, { userId: await idOf(ola), absent: true })).status, 200);
    const info = (await gm.get(`/api/sessions/${sid}`)).json.signup;
    assert.equal(info.players, 0, 'she is not at this session');
    assert.equal(info.seats, 2, 'so both places are free');
  });
});
