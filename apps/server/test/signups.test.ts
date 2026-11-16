import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { startApp, type Client, type TestApp } from './helpers';
import { buildCalendar, fold } from '../src/ics';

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

const kinds = async (c: Client): Promise<string[]> => (await c.get('/api/notifications')).json.notifications.map((n: { kind: string }) => n.kind);

describe('open sessions: seats, sign-ups and the waiting list', () => {
  let gm: Client;
  let a: Client;
  let b: Client;
  let c: Client;
  let nameless: Client;
  let stranger: Client;
  let id: string;
  let token: string;

  before(async () => {
    gm = await named('gm3@example.com', 'Mistrz');
    a = await named('a3@example.com', 'Ala');
    b = await named('b3@example.com', 'Bartek');
    c = await named('c3@example.com', 'Celina');
    nameless = await app.user('nameless3@example.com');
    stranger = await named('stranger3@example.com', 'Obcy');
    const s = await gm.post('/api/sessions', { date: '2026-12-20', time: '18:00', durationMin: 180, status: 'planned', title: 'Otwarta', capacity: 2 });
    id = s.json.session.id;
  });

  it('has no link until the organiser opens one, and only the owner opens it', async () => {
    assert.equal((await a.post(`/api/sessions/${id}/signup-link`, {})).status, 404);
    assert.equal((await a.get('/api/open/nie-ma-takiego-tokenu-wcale')).status, 404);
    const r = await gm.post(`/api/sessions/${id}/signup-link`, {});
    assert.equal(r.status, 200);
    token = r.json.signup.token;
    assert.ok(token.length >= 40);
    // opening again keeps the link, renew replaces it
    assert.equal((await gm.post(`/api/sessions/${id}/signup-link`, {})).json.signup.token, token);
  });

  it('shows the page behind the link to anybody, with numbers and no names', async () => {
    const anon = app.client();
    const v = await anon.get(`/api/open/${token}`);
    assert.equal(v.status, 200);
    assert.equal(v.json.session.title, 'Otwarta');
    assert.equal(v.json.session.organiser, 'Mistrz');
    assert.equal(v.json.seatsLeft, 2);
    assert.equal(v.json.signedIn, false);
    assert.equal(JSON.stringify(v.json).includes('Ala'), false);
    assert.equal((await anon.post(`/api/open/${token}/signup`, {})).status, 401);
  });

  it('seats the first ones and puts the rest on the waiting list, in order', async () => {
    assert.equal((await a.post(`/api/open/${token}/signup`, {})).json.mine.status, 'confirmed');
    assert.equal((await b.post(`/api/open/${token}/signup`, {})).json.mine.status, 'confirmed');
    const third = await c.post(`/api/open/${token}/signup`, {});
    assert.equal(third.json.mine.status, 'waiting');
    assert.equal(third.json.mine.position, 1);
    assert.equal(third.json.seatsLeft, 0);
    // signing up twice changes nothing
    assert.equal((await a.post(`/api/open/${token}/signup`, {})).json.confirmed, 2);
    const info = (await gm.get(`/api/sessions/${id}`)).json.signup;
    assert.deepEqual(info.entries.map((e: { name: string; status: string }) => `${e.name}:${e.status}`), ['Ala:confirmed', 'Bartek:confirmed', 'Celina:waiting']);
    assert.ok((await kinds(gm)).includes('signup_new'));
  });

  it('makes a confirmed account a participant, so the session is in their calendar; a waiting one is not', async () => {
    assert.equal((await a.get(`/api/sessions/${id}`)).status, 200);
    assert.equal((await c.get(`/api/sessions/${id}`)).status, 404);
    assert.ok((await a.get('/api/sessions')).json.sessions.some((s: { id: string }) => s.id === id));
    assert.equal((await a.get(`/api/sessions/${id}`)).json.signup, null, 'the list of names is the organiser’s');
    assert.equal((await a.get(`/api/sessions/${id}`)).json.mySignup.status, 'confirmed');
  });

  it('refuses the organiser, a stranger without a name, and a closed session', async () => {
    assert.equal((await gm.post(`/api/open/${token}/signup`, {})).status, 409);
    assert.equal((await nameless.post(`/api/open/${token}/signup`, {})).status, 400);
    assert.equal((await nameless.get(`/api/open/${token}`)).json.needsName, true);
    const typed = await nameless.post(`/api/open/${token}/signup`, { name: 'Wpisana' });
    assert.equal(typed.json.mine.status, 'waiting');
    assert.equal(typed.json.mine.position, 2);
  });

  it('moves the next in line up when somebody leaves, and tells them', async () => {
    assert.equal((await a.del(`/api/open/${token}/signup`)).status, 200);
    assert.equal((await c.get(`/api/open/${token}`)).json.mine.status, 'confirmed');
    assert.ok((await kinds(c)).includes('signup_promoted'));
    assert.ok((await kinds(gm)).includes('signup_cancelled'));
    assert.equal((await c.get(`/api/sessions/${id}`)).status, 200);
    assert.equal((await a.get(`/api/sessions/${id}`)).status, 404, 'a seat given up is no longer a view');
    assert.equal((await nameless.get(`/api/open/${token}`)).json.mine.position, 1);
  });

  it('lets the organiser remove somebody, and checks that the sign-up belongs to the session', async () => {
    const other = await gm.post('/api/sessions', { date: '2026-12-21', status: 'planned' });
    const entries = (await gm.get(`/api/sessions/${id}`)).json.signup.entries as { id: number; name: string }[];
    const bartek = entries.find((e) => e.name === 'Bartek')!;
    assert.equal((await gm.del(`/api/sessions/${other.json.session.id}/signups/${bartek.id}`)).status, 404);
    assert.equal((await stranger.del(`/api/sessions/${id}/signups/${bartek.id}`)).status, 404);
    assert.equal((await gm.del(`/api/sessions/${id}/signups/${bartek.id}`)).status, 200);
    assert.ok((await kinds(b)).includes('signup_removed'));
    assert.equal((await nameless.get(`/api/open/${token}`)).json.mine.status, 'confirmed');
  });

  it('rebalances when the capacity changes', async () => {
    const cur = (await gm.get(`/api/sessions/${id}`)).json.session;
    const put = (capacity: number | null) => gm.put(`/api/sessions/${id}`, { campaignId: null, systemId: null, date: cur.date, time: cur.time, durationMin: cur.durationMin, status: 'planned', title: cur.title, description: '', capacity, myRole: 'gm', people: cur.people.map((p: { name: string; role: string; userId?: string | null }) => ({ name: p.name, role: p.role, userId: p.userId ?? null })) });
    let r = await put(1);
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.signup.confirmed, 1);
    assert.equal(r.json.signup.waiting, 1);
    assert.ok((await kinds(nameless)).includes('signup_waitlisted') || (await kinds(c)).includes('signup_waitlisted'));
    r = await put(null);
    assert.equal(r.json.signup.waiting, 0);
    assert.equal(r.json.signup.confirmed, 2);
  });

  it('closes the link without throwing the sign-ups away, and a renewed link replaces the old one', async () => {
    const renewed = await gm.post(`/api/sessions/${id}/signup-link`, { renew: true });
    assert.notEqual(renewed.json.signup.token, token);
    assert.equal((await a.get(`/api/open/${token}`)).status, 404);
    const fresh = renewed.json.signup.token;
    assert.equal((await a.get(`/api/open/${fresh}`)).status, 200);
    assert.equal((await gm.del(`/api/sessions/${id}/signup-link`)).json.signup.token, null);
    assert.equal((await a.get(`/api/open/${fresh}`)).status, 404);
    assert.equal((await gm.get(`/api/sessions/${id}`)).json.signup.confirmed, 2);
    // those who signed up can still cancel after the link was closed
    assert.equal((await c.del(`/api/sessions/${id}/my-signup`)).status, 204);
    assert.equal((await c.del(`/api/sessions/${id}/my-signup`)).status, 404);
  });

  it('does not open a played session', async () => {
    const s = await gm.post('/api/sessions', { date: '2026-01-02', status: 'played' });
    assert.equal((await gm.post(`/api/sessions/${s.json.session.id}/signup-link`, {})).status, 409);
  });

  it('passes the places on when an account is deleted', async () => {
    const s = await gm.post('/api/sessions', { date: '2026-12-30', status: 'planned', capacity: 1 });
    const sid = s.json.session.id;
    const link = (await gm.post(`/api/sessions/${sid}/signup-link`, {})).json.signup.token;
    const leaver = await named('leaver3@example.com', 'Odchodzący');
    const waiting = await named('waiting3@example.com', 'Czekający');
    await leaver.post(`/api/open/${link}/signup`, {});
    assert.equal((await waiting.post(`/api/open/${link}/signup`, {})).json.mine.status, 'waiting');
    const del = await leaver.post('/api/auth/delete-account', { password: 'correct-horse-battery' });
    assert.equal(del.status, 204, del.text);
    assert.equal((await waiting.get(`/api/open/${link}`)).json.mine.status, 'confirmed');
  });
});

describe('the list of open sessions', () => {
  let gm: Client;
  let viewer: Client;
  let hidden: string;
  let listed: string;
  let listedToken: string;

  const titles = async (c: Client): Promise<string[]> => (await c.get('/api/open')).json.sessions.map((x: { title: string }) => x.title);

  before(async () => {
    gm = await named('gm5@example.com', 'Mistrz Listy');
    viewer = await named('viewer5@example.com', 'Widz');
    hidden = (await gm.post('/api/sessions', { date: '2031-03-01', status: 'planned', title: 'Tylko z linkiem' })).json.session.id;
    listed = (await gm.post('/api/sessions', { date: '2031-03-02', time: '17:00', status: 'planned', title: 'Na liście', capacity: 3 })).json.session.id;
  });

  it('lists only the sessions that were made public, to anybody', async () => {
    assert.deepEqual((await app.client().get('/api/open')).json.sessions, [], 'a visitor may look, and nothing is listed yet');
    const link = await gm.post(`/api/sessions/${hidden}/signup-link`, {});
    assert.equal(link.json.signup.public, false);
    assert.deepEqual(await titles(viewer), []);
    const pub = await gm.post(`/api/sessions/${listed}/signup-link`, { public: true });
    assert.equal(pub.json.signup.public, true);
    listedToken = pub.json.signup.token;
    const list = (await viewer.get('/api/open')).json.sessions;
    assert.equal(list.length, 1);
    assert.equal(list[0].title, 'Na liście');
    assert.equal(list[0].organiser, 'Mistrz Listy');
    assert.equal(list[0].token, listedToken);
    assert.equal(list[0].seatsLeft, 3);
    assert.equal(list[0].own, false);
    assert.equal(JSON.stringify(list).includes('@'), false, 'no e-mail addresses');
    assert.equal((await gm.get('/api/open')).json.sessions[0].own, true);
  });

  it('shows a visitor without an account the list, but nothing about people: no names of those who signed up, no own or mine', async () => {
    assert.equal((await viewer.post(`/api/open/${listedToken}/signup`, {})).status, 200);
    const anon = await app.client().get('/api/open');
    assert.equal(anon.status, 200);
    assert.equal(anon.json.signedIn, false);
    assert.deepEqual(anon.json.mySignups, []);
    assert.equal(anon.json.sessions.length, 1);
    const item = anon.json.sessions[0];
    assert.equal(item.title, 'Na liście');
    assert.equal(item.confirmed, 1);
    assert.equal(item.seatsLeft, 2);
    assert.equal(item.own, false);
    assert.equal(item.mine, null);
    assert.equal(JSON.stringify(anon.json).includes('Widz'), false, 'the name of the person who signed up is not in the list');
    assert.equal(JSON.stringify(anon.json).includes('@'), false, 'no e-mail addresses');
    // signing up stays with accounts
    assert.equal((await app.client().post(`/api/open/${listedToken}/signup`, { name: 'Gość' })).status, 401);
    assert.equal((await viewer.del(`/api/open/${listedToken}/signup`)).status, 200);
    // a signed-in viewer still gets the old fields
    assert.equal((await viewer.get('/api/open')).json.signedIn, true);
  });

  it('keeps the choice when the link is opened again, changes it on request, and renewing the link keeps it', async () => {
    assert.equal((await gm.post(`/api/sessions/${listed}/signup-link`, {})).json.signup.public, true);
    const renewed = await gm.post(`/api/sessions/${listed}/signup-link`, { renew: true });
    assert.equal(renewed.json.signup.public, true);
    assert.notEqual(renewed.json.signup.token, listedToken);
    listedToken = renewed.json.signup.token;
    assert.equal((await gm.post(`/api/sessions/${listed}/signup-link`, { public: 'yes' })).status, 400);
    assert.equal((await gm.post(`/api/sessions/${listed}/signup-link`, { public: false })).json.signup.public, false);
    assert.deepEqual(await titles(viewer), []);
    assert.equal((await gm.post(`/api/sessions/${listed}/signup-link`, { public: true })).json.signup.public, true);
    assert.deepEqual(await titles(viewer), ['Na liście']);
  });

  it('shows who signed up in numbers and where the viewer stands, and only the owner can change it', async () => {
    assert.equal((await viewer.post(`/api/open/${listedToken}/signup`, {})).json.mine.status, 'confirmed');
    const item = (await viewer.get('/api/open')).json.sessions[0];
    assert.equal(item.mine, 'confirmed');
    assert.equal(item.confirmed, 1);
    assert.equal(item.seatsLeft, 2);
    assert.equal((await viewer.post(`/api/sessions/${listed}/signup-link`, { public: false })).status, 404);
  });

  it('tells the viewer where they stand in sessions they signed up for, listed or not', async () => {
    const solo = (await gm.post('/api/sessions', { date: '2031-04-01', status: 'planned', title: 'Mała', capacity: 1 })).json.session.id;
    const link = (await gm.post(`/api/sessions/${solo}/signup-link`, {})).json.signup.token;
    const first = await named('first5@example.com', 'Pierwszy');
    await first.post(`/api/open/${link}/signup`, {});
    assert.equal((await viewer.post(`/api/open/${link}/signup`, {})).json.mine.status, 'waiting');
    const mine = (await viewer.get('/api/open')).json.mySignups as { title: string; status: string; position: number | null; sessionId: string | null }[];
    const small = mine.find((x) => x.title === 'Mała')!;
    assert.equal(small.status, 'waiting');
    assert.equal(small.position, 1);
    assert.equal(small.sessionId, null, 'a waiting place does not open the session');
    assert.equal(mine.find((x) => x.title === 'Na liście')?.status, 'confirmed');
    assert.equal((await gm.get('/api/open')).json.mySignups.length, 0, 'the organiser has no sign-ups of their own here');
    assert.ok(!(await titles(viewer)).includes('Mała'), 'link only: not in the public list');
    await viewer.del(`/api/open/${link}/signup`);
  });

  it('drops a session off the list when sign-ups are closed, when it is no longer planned, or when it is in the past', async () => {
    const past = (await gm.post('/api/sessions', { date: '2020-05-05', status: 'planned', title: 'Dawna' })).json.session.id;
    await gm.post(`/api/sessions/${past}/signup-link`, { public: true });
    assert.deepEqual(await titles(viewer), ['Na liście']);
    await gm.del(`/api/sessions/${listed}/signup-link`);
    assert.deepEqual(await titles(viewer), []);
    const again = await gm.post(`/api/sessions/${listed}/signup-link`, {});
    assert.equal(again.json.signup.public, false, 'a new link starts as link only');
  });
});

describe('calendar export (.ics)', () => {
  let gm: Client;
  let player: Client;
  let stranger: Client;
  let sid: string;

  before(async () => {
    gm = await named('gm4@example.com', 'Mistrz Kalendarza');
    player = await named('p4@example.com', 'Gracz');
    stranger = await named('s4@example.com', 'Obcy Kalendarza');
    const s = await gm.post('/api/sessions', { date: '2026-12-05', time: '19:30', durationMin: 90, status: 'planned', title: 'Wieczór; z, przecinkiem', description: 'linia 1\nlinia 2', capacity: 5 });
    sid = s.json.session.id;
    // an account becomes a participant by signing up (or through a campaign), never by being typed in
    const link = (await gm.post(`/api/sessions/${sid}/signup-link`, {})).json.signup.token;
    assert.equal((await player.post(`/api/open/${link}/signup`, {})).status, 200);
    await gm.post('/api/sessions', { date: '2026-12-06', status: 'planned', title: 'Bez godziny' });
    await gm.post('/api/sessions', { date: '2020-01-01', status: 'planned', title: 'Dawno' });
  });

  it('exports one session with floating local time and an end from the duration', async () => {
    const r = await gm.get(`/api/sessions/${sid}/ics`);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type') ?? '', /text\/calendar/);
    assert.match(r.headers.get('content-disposition') ?? '', /attachment; filename="[\w.-]+\.ics"/);
    assert.ok(r.text.includes('\r\nDTSTART:20261205T193000\r\n'));
    assert.ok(r.text.includes('\r\nDTEND:20261205T210000\r\n'));
    assert.ok(r.text.includes('SUMMARY:Wieczór\\; z\\, przecinkiem'));
    assert.ok(r.text.includes('DESCRIPTION:linia 1\\nlinia 2'));
    assert.ok(!r.text.includes('TZID'), 'no time zones: only what was typed');
  });

  it('answers 404 to somebody who cannot see the session, 200 to a participant', async () => {
    assert.equal((await stranger.get(`/api/sessions/${sid}/ics`)).status, 404);
    assert.equal((await player.get(`/api/sessions/${sid}/ics`)).status, 200);
    assert.equal((await app.client().get(`/api/sessions/${sid}/ics`)).status, 401);
  });

  it('exports the planned sessions from a date on; all-day ones have a date and no time', async () => {
    const r = await gm.get('/api/calendar.ics?from=2026-12-01');
    assert.equal(r.status, 200);
    assert.equal(r.text.match(/BEGIN:VEVENT/g)?.length, 2);
    assert.ok(r.text.includes('DTSTART;VALUE=DATE:20261206'));
    assert.ok(r.text.includes('DTEND;VALUE=DATE:20261207'));
    assert.ok(!r.text.includes('Dawno'));
    assert.equal((await gm.get('/api/calendar.ics?from=jutro')).status, 400);
    assert.equal((await stranger.get('/api/calendar.ics?from=2026-12-01')).text.match(/BEGIN:VEVENT/g), null);
  });

  it('serves the .ics through the link of an open session', async () => {
    const link = (await gm.post(`/api/sessions/${sid}/signup-link`, {})).json.signup.token;
    const r = await app.client().get(`/api/open/${link}/ics`);
    assert.equal(r.status, 200);
    assert.ok(r.text.includes('BEGIN:VEVENT'));
  });
});

describe('the .ics text', () => {
  it('uses CRLF, escapes, and folds lines at 75 octets without cutting a character', () => {
    const text = buildCalendar([{ id: 'x', summary: 'ą'.repeat(60), description: 'a,b;c\\d', date: '2026-03-01', time: null, durationMin: null, status: 'cancelled', updatedAt: '2026-01-01T10:00:00.000Z' }], 'h');
    for (const line of text.split('\r\n')) assert.ok(Buffer.byteLength(line, 'utf8') <= 75, line);
    const unfolded = text.replace(/\r\n /g, '');
    assert.ok(unfolded.includes('SUMMARY:' + 'ą'.repeat(60)));
    assert.ok(unfolded.includes('DESCRIPTION:a\\,b\\;c\\\\d'));
    assert.ok(unfolded.includes('STATUS:CANCELLED'));
    assert.ok(text.endsWith('\r\n'));
    assert.equal(fold('short'), 'short');
  });
});
