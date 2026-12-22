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

describe('accounts', () => {
  it('answers health and config without a login', async () => {
    const c = app.client();
    assert.equal((await c.get('/api/health')).status, 200);
    const cfg = await c.get('/api/config');
    assert.equal(cfg.json.registrationEnabled, true);
    assert.equal(cfg.json.googleEnabled, false);
    // the privacy policy and the terms name whoever runs the instance: empty until the administrator sets it
    assert.deepEqual(cfg.json.operator, { name: '', email: '', proxy: 'cloudflare', mail: 'google' });
  });

  it('carries the page a new person was going to in the activation link, and only a page an invitation can lead to', async () => {
    const c = app.client();
    const linkFor = (to: string) => [...app.mailer.sent].reverse().find((x) => x.to === to)!.text;
    const reg = (email: string, next: unknown) => c.post('/api/auth/register', { email, password: 'long-enough-pass', locale: 'pl', next });
    assert.equal((await reg('next1@example.com', '/join/abc_DEF-123')).status, 200);
    assert.match(linkFor('next1@example.com'), /&next=%2Fjoin%2Fabc_DEF-123(\s|$)/);
    assert.equal((await c.post('/api/auth/resend-activation', { email: 'next1@example.com', locale: 'pl', next: '/s/xyz' })).status, 200);
    assert.match(linkFor('next1@example.com'), /&next=%2Fs%2Fxyz(\s|$)/);
    let i = 2;
    for (const bad of ['//evil.example/x', 'https://evil.example', '/join/a/../../x', '/join/a?b=c', '/admin/users', '/\\evil', '', 7, null]) {
      const mail = `next${i++}@example.com`;
      assert.equal((await app.client().post('/api/auth/register', { email: mail, password: 'long-enough-pass', locale: 'pl', next: bad })).status, 200);
      assert.ok(!linkFor(mail).includes('next='), String(bad));
    }
  });

  it('registers, activates by the e-mailed link and logs in', async () => {
    const c = await app.user('anna@example.com');
    const me = await c.get('/api/auth/me');
    assert.equal(me.json.user.email, 'anna@example.com');
    assert.equal(me.json.user.hasPassword, true);
  });

  it('keeps the API closed to anonymous clients', async () => {
    const c = app.client();
    for (const path of ['/api/sessions', '/api/campaigns', '/api/systems', '/api/busy', '/api/stats']) {
      assert.equal((await c.get(path)).status, 401, path);
    }
  });

  it('deletes the account with the password and everything that belonged to it', async () => {
    const c = await app.user('delete-me@example.com');
    const camp = await c.post('/api/campaigns', { name: 'Doomed', myRole: 'gm' });
    await c.post('/api/sessions', { campaignId: camp.json.campaign.id, date: '2026-03-01', status: 'played' });
    await c.post('/api/busy', { date: '2026-03-02' });

    assert.equal((await c.post('/api/auth/delete-account', { password: 'wrong-password-1' })).status, 400);
    assert.equal((await c.get('/api/auth/me')).json.user.email, 'delete-me@example.com');

    assert.equal((await c.post('/api/auth/delete-account', { password: 'correct-horse-battery' })).status, 204);
    assert.equal((await c.get('/api/auth/me')).json.user, null);
    const again = await c.post('/api/auth/login', { email: 'delete-me@example.com', password: 'correct-horse-battery' });
    assert.equal(again.status, 401);
  });

  it('refuses to delete the last administrator', async () => {
    const admin = await app.admin();
    const r = await admin.post('/api/auth/delete-account', { password: 'admin-password-123' });
    assert.equal(r.status, 409);
    assert.equal(r.json.error, 'last_admin');
  });
});

describe('systems', () => {
  let c: Client;
  before(async () => {
    c = await app.user('systems@example.com');
  });

  it('starts with an empty list of your own systems', async () => {
    const list = await c.get('/api/systems');
    assert.deepEqual(list.json.systems, []);
    const mine = await c.post('/api/systems', { name: 'Moja gra' });
    assert.equal(mine.status, 201);
    assert.equal((await c.post('/api/systems', { name: 'moja gra' })).status, 409, 'a name is taken only among your own');
    // somebody else may have a system of the same name: the lists are separate
    const other = await app.user('systems-same-name@example.com');
    assert.equal((await other.post('/api/systems', { name: 'Moja gra' })).status, 201);
    assert.equal((await other.get('/api/systems')).json.systems.length, 1);
  });

  it('keeps a private system private', async () => {
    const other = await app.user('systems-other@example.com');
    const before = await c.post('/api/systems', { name: 'Tylko moja' });
    const list = await other.get('/api/systems');
    assert.ok(!list.json.systems.some((s: { id: string }) => s.id === before.json.system.id));
    const camp = await other.post('/api/campaigns', { name: 'X', systemId: before.json.system.id });
    assert.equal(camp.status, 400);
  });

  it('does not delete a system that is in use', async () => {
    const sys = await c.post('/api/systems', { name: 'W użyciu' });
    await c.post('/api/sessions', { date: '2026-01-10', systemId: sys.json.system.id });
    const del = await c.del(`/api/systems/${sys.json.system.id}`);
    assert.equal(del.status, 409);
  });

  it('renames a system of yours, but not a name that is taken or somebody else\'s', async () => {
    const sys = await c.post('/api/systems', { name: 'Pomyłka' });
    const id = sys.json.system.id;
    assert.equal((await c.put(`/api/systems/${id}`, { name: 'Poprawka' })).json.system.name, 'Poprawka');
    assert.ok((await c.get('/api/systems')).json.systems.some((x: { name: string }) => x.name === 'Poprawka'));
    await c.post('/api/systems', { name: 'Zajęta' });
    assert.equal((await c.put(`/api/systems/${id}`, { name: 'zajęta' })).status, 409, 'a name of another of your systems');
    assert.equal((await c.put(`/api/systems/${id}`, { name: '  ' })).status, 400);
    assert.equal((await c.put('/api/systems/nie-ma-takiego', { name: 'Zmiana' })).status, 404);
    const other = await app.user('systems-other@example.com');
    assert.equal((await other.put(`/api/systems/${id}`, { name: 'Cudze' })).status, 404);
  });
});

describe('campaigns and sessions', () => {
  const sys: Record<string, string> = {};
  let c: Client;
  let other: Client;
  before(async () => {
    c = await app.user('diary@example.com');
    other = await app.user('diary-other@example.com');
    for (const name of ['Zew Cthulhu 7e', 'D&D 3.5e', 'Pathfinder 2e', 'D&D 5e']) sys[name] = (await c.post('/api/systems', { name })).json.system.id;
  });

  it('records a campaign with people typed in by hand', async () => {
    const r = await c.post('/api/campaigns', {
      name: 'Druga',
      systemId: sys['Zew Cthulhu 7e']!,
      myRole: 'player',
      description: 'Zew Cthulhu',
      people: [
        { name: 'Marek', role: 'gm' },
        { name: 'Kasia', role: 'player' },
      ],
    });
    assert.equal(r.status, 201);
    assert.equal(r.json.campaign.systemName, 'Zew Cthulhu 7e');
    assert.equal(r.json.campaign.myRole, 'player');
    assert.deepEqual(r.json.campaign.people.map((p: { name: string }) => p.name), ['Marek', 'Kasia']);
  });

  it('gives a session the system and the role of its campaign', async () => {
    const camp = await c.post('/api/campaigns', { name: 'Radolf', systemId: sys['D&D 3.5e']!, myRole: 'gm' });
    const s = await c.post('/api/sessions', { campaignId: camp.json.campaign.id, date: '2026-02-14', time: '18:00', durationMin: 240, status: 'played' });
    assert.equal(s.status, 201);
    assert.equal(s.json.session.systemName, 'D&D 3.5e');
    assert.equal(s.json.session.myRole, 'gm');
    assert.equal(s.json.session.campaignName, 'Radolf');
  });

  it('keeps the system of a session in step with its campaign', async () => {
    const camp = (await c.post('/api/campaigns', { name: 'Bez systemu' })).json.campaign;
    const s = (await c.post('/api/sessions', { campaignId: camp.id, date: '2026-03-01', systemId: sys['Pathfinder 2e']! })).json.session;
    assert.equal(s.systemName, 'Pathfinder 2e', 'a campaign with no system leaves the choice to the session');
    // the campaign gets a system: its sessions follow, whatever they had
    await c.put(`/api/campaigns/${camp.id}`, { name: 'Bez systemu', systemId: sys['Zew Cthulhu 7e']!, myRole: 'player', status: 'active' });
    assert.equal((await c.get(`/api/sessions/${s.id}`)).json.session.systemName, 'Zew Cthulhu 7e');
    // a system sent with a session of such a campaign is ignored, on a new one and on a change
    const other = (await c.post('/api/sessions', { campaignId: camp.id, date: '2026-03-08', systemId: sys['D&D 5e']! })).json.session;
    assert.equal(other.systemName, 'Zew Cthulhu 7e');
    const put = await c.put(`/api/sessions/${other.id}`, { campaignId: camp.id, date: '2026-03-08', systemId: sys['D&D 5e']!, status: 'planned' });
    assert.equal(put.json.session.systemName, 'Zew Cthulhu 7e');
    // the list can be filtered by it
    const list = (await c.get(`/api/sessions?system=${sys['Zew Cthulhu 7e']}`)).json.sessions;
    assert.ok(list.some((x: { id: string }) => x.id === other.id));
  });

  it('refuses nonsense', async () => {
    const bad = [
      { date: '2026-02-30' },
      { date: 'tomorrow' },
      { date: '2026-02-10', time: '25:00' },
      { date: '2026-02-10', status: 'maybe' },
      { date: '2026-02-10', durationMin: 0 },
      { date: '2026-02-10', people: [{ name: '<b>x</b>' }] },
      { date: '2026-02-10', campaignId: 'does-not-exist' },
    ];
    for (const body of bad) assert.equal((await c.post('/api/sessions', body)).status, 400, JSON.stringify(body));
  });

  it('updates, changes the status and deletes a session', async () => {
    const s = await c.post('/api/sessions', { date: '2026-04-01', title: 'Plan' });
    const id = s.json.session.id;
    assert.equal(s.json.session.status, 'planned');
    const done = await c.req('PATCH', `/api/sessions/${id}`, { status: 'played' });
    assert.equal(done.json.session.status, 'played');
    const put = await c.put(`/api/sessions/${id}`, { date: '2026-04-02', title: 'Po zmianie', status: 'played', people: [{ name: 'Ola', role: 'player' }] });
    assert.equal(put.json.session.date, '2026-04-02');
    assert.equal(put.json.session.people[0].name, 'Ola');
    assert.equal((await c.del(`/api/sessions/${id}`)).status, 204);
    assert.equal((await c.get(`/api/sessions/${id}`)).status, 404);
  });

  it('shows a user nobody else\'s data: 404, never 403', async () => {
    const camp = await c.post('/api/campaigns', { name: 'Prywatna' });
    const s = await c.post('/api/sessions', { date: '2026-05-05', campaignId: camp.json.campaign.id });
    for (const [method, path] of [
      ['GET', `/api/campaigns/${camp.json.campaign.id}`],
      ['DELETE', `/api/campaigns/${camp.json.campaign.id}`],
      ['GET', `/api/sessions/${s.json.session.id}`],
      ['DELETE', `/api/sessions/${s.json.session.id}`],
    ] as const) {
      assert.equal((await other.req(method, path)).status, 404, `${method} ${path}`);
    }
    assert.ok(!(await other.get('/api/sessions')).json.sessions.some((x: { id: string }) => x.id === s.json.session.id));
    // a session cannot be pinned to somebody else's campaign
    assert.equal((await other.post('/api/sessions', { date: '2026-05-06', campaignId: camp.json.campaign.id })).status, 400);
  });

  it('keeps the sessions of a deleted campaign unless told otherwise', async () => {
    const camp = await c.post('/api/campaigns', { name: 'Do usunięcia' });
    const a = await c.post('/api/sessions', { date: '2026-06-01', campaignId: camp.json.campaign.id });
    assert.equal((await c.del(`/api/campaigns/${camp.json.campaign.id}`)).status, 204);
    const kept = await c.get(`/api/sessions/${a.json.session.id}`);
    assert.equal(kept.status, 200);
    assert.equal(kept.json.session.campaignId, null);

    const camp2 = await c.post('/api/campaigns', { name: 'Do usunięcia 2' });
    const b = await c.post('/api/sessions', { date: '2026-06-02', campaignId: camp2.json.campaign.id });
    assert.equal((await c.del(`/api/campaigns/${camp2.json.campaign.id}?sessions=delete`)).status, 204);
    assert.equal((await c.get(`/api/sessions/${b.json.session.id}`)).status, 404);
  });

  it('filters the list by range and status', async () => {
    const x = await app.user('filter@example.com');
    await x.post('/api/sessions', { date: '2026-01-05', status: 'played' });
    await x.post('/api/sessions', { date: '2026-02-05', status: 'planned' });
    await x.post('/api/sessions', { date: '2026-03-05', status: 'played' });
    const range = await x.get('/api/sessions?from=2026-02-01&to=2026-03-31');
    assert.equal(range.json.sessions.length, 2);
    const played = await x.get('/api/sessions?status=played&order=asc');
    assert.deepEqual(played.json.sessions.map((s: { date: string }) => s.date), ['2026-01-05', '2026-03-05']);
  });
});

describe('busy slots', () => {
  it('marks a whole day or a range and removes it', async () => {
    const c = await app.user('busy@example.com');
    const day = await c.post('/api/busy', { date: '2026-07-01' });
    assert.equal(day.status, 201);
    assert.equal(day.json.busy.fromTime, null);
    const range = await c.post('/api/busy', { date: '2026-07-02', fromTime: '18:00', toTime: '22:00' });
    assert.equal(range.status, 201);
    assert.equal((await c.post('/api/busy', { date: '2026-07-03', fromTime: '18:00' })).status, 400);
    assert.equal((await c.post('/api/busy', { date: '2026-07-03', fromTime: '22:00', toTime: '18:00' })).status, 400);
    assert.equal((await c.get('/api/busy?from=2026-07-01&to=2026-07-31')).json.busy.length, 2);
    assert.equal((await c.del(`/api/busy/${day.json.busy.id}`)).status, 204);
    assert.equal((await c.get('/api/busy')).json.busy.length, 1);
    const other = await app.user('busy-other@example.com');
    assert.equal((await other.del(`/api/busy/${range.json.busy.id}`)).status, 404);
  });
});

describe('admin', () => {
  it('lists users for an administrator only', async () => {
    const user = await app.user('plain@example.com');
    assert.equal((await user.get('/api/admin/users')).status, 403);
    const admin = await app.admin();
    const list = await admin.get('/api/admin/users');
    assert.equal(list.status, 200);
    assert.ok(list.json.users.some((u: { email: string }) => u.email === 'plain@example.com'));
    assert.equal((await admin.get('/api/admin/system')).status, 200);
  });
});

describe('accounts that were never confirmed', () => {
  const DAY = 24 * 60 * 60 * 1000;

  it('are thrown away after a week, and only those', async () => {
    const mailApp = await startApp({ mail: true });
    try {
      const { purgeExpired, PENDING_DAYS } = await import('../src/routes/auth');
      assert.equal(PENDING_DAYS, 7);
      const c = mailApp.client();
      await c.post('/api/auth/register', { email: 'czekajaca@example.com', password: 'correct-horse-battery', locale: 'pl' });
      await mailApp.user('aktywna@example.com');
      const db = mailApp.running.app.db;
      const count = (email: string) => (db.prepare('SELECT COUNT(*) AS n FROM users WHERE email = ?').get(email) as { n: number }).n;

      assert.deepEqual(purgeExpired(mailApp.running.app, Date.now() + 6 * DAY), { pending: 0 });
      assert.equal(count('czekajaca@example.com'), 1);
      assert.deepEqual(purgeExpired(mailApp.running.app, Date.now() + 8 * DAY), { pending: 1 });
      assert.equal(count('czekajaca@example.com'), 0);
      assert.equal(count('aktywna@example.com'), 1);
      // the address can be used again: a new account is made (registration answers the same either way, so look at the table)
      await c.post('/api/auth/register', { email: 'czekajaca@example.com', password: 'correct-horse-battery', locale: 'pl' });
      assert.equal(count('czekajaca@example.com'), 1);
    } finally {
      await mailApp.close();
    }
  });

  it('are left for the administrator when the instance has no e-mail', async () => {
    const quiet = await startApp({ mail: false });
    try {
      const { purgeExpired } = await import('../src/routes/auth');
      await quiet.client().post('/api/auth/register', { email: 'czeka-na-admina@example.com', password: 'correct-horse-battery', locale: 'pl' });
      assert.deepEqual(purgeExpired(quiet.running.app, Date.now() + 30 * DAY), { pending: 0 });
      const n = (quiet.running.app.db.prepare('SELECT COUNT(*) AS n FROM users WHERE email = ?').get('czeka-na-admina@example.com') as { n: number }).n;
      assert.equal(n, 1);
    } finally {
      await quiet.close();
    }
  });
});
