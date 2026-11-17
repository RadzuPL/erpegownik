// HTTP checks of a running Erpegownik, used by scripts/smoke_test.sh against the built image
// and runnable by hand against any instance whose e-mail is off:
//
//   node scripts/smoke_test.mjs <base url> <admin e-mail> <admin password> [expected version]
//
// It registers a throw-away user, so run it only against an instance you do not mind adding one to.
import assert from 'node:assert/strict';

const [base, adminEmail, adminPassword, expectedVersion] = process.argv.slice(2);
if (!base || !adminEmail || !adminPassword) {
  console.error('usage: node scripts/smoke_test.mjs <base url> <admin e-mail> <admin password> [expected version]');
  process.exit(2);
}

class Client {
  cookie = '';
  async req(method, path, body) {
    const res = await fetch(base + path, {
      method,
      headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(this.cookie ? { cookie: this.cookie } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    for (const sc of res.headers.getSetCookie()) {
      const pair = sc.split(';')[0];
      const i = pair.indexOf('=');
      this.cookie = pair.slice(i + 1) === '' ? '' : pair;
    }
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      /* not JSON */
    }
    return { status: res.status, json, text, headers: res.headers };
  }
}

const step = async (name, fn) => {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (e) {
    console.error(`FAIL ${name}: ${e.message}`);
    process.exit(1);
  }
};

const anon = new Client();
const admin = new Client();
const user = new Client();
const email = `smoke-${Date.now()}@example.com`;
const password = 'smoke-user-password-1';

await step('health answers with the expected version', async () => {
  const r = await anon.req('GET', '/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  if (expectedVersion) assert.equal(r.json.version, expectedVersion);
  console.log(`     version ${r.json.version}`);
});

await step('web app is served with hashed assets', async () => {
  const r = await anon.req('GET', '/');
  assert.equal(r.status, 200);
  assert.match(r.text, /<div id="root">/);
  const asset = r.text.match(/\/assets\/main-[A-Za-z0-9_-]+\.js/)?.[0];
  assert.ok(asset, 'index.html does not reference the bundle');
  const js = await anon.req('GET', asset);
  assert.equal(js.status, 200);
  assert.match(js.headers.get('cache-control') ?? '', /immutable/);
  assert.equal((await anon.req('GET', '/calendar')).status, 200, 'SPA fallback');
  // the theme script is a file of its own, loaded in <head> (the CSP allows no inline script)
  assert.match(r.text, /<script src="\/theme\.js"><\/script>/);
  const theme = await anon.req('GET', '/theme.js');
  assert.equal(theme.status, 200);
  assert.match(theme.text, /ErpegownikTheme/);
});

await step('security headers are present', async () => {
  const r = await anon.req('GET', '/api/health');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.match(r.headers.get('content-security-policy') ?? '', /default-src 'self'/);
});

await step('admin logs in', async () => {
  const r = await admin.req('POST', '/api/auth/login', { email: adminEmail, password: adminPassword });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.user.role, 'admin');
  assert.equal((await admin.req('GET', '/api/auth/me')).json.user.email, adminEmail.toLowerCase());
});

await step('a new account has no systems and adds its own', async () => {
  assert.deepEqual((await admin.req('GET', '/api/systems')).json.systems, []);
  assert.equal((await admin.req('POST', '/api/systems', { name: 'Zew Cthulhu 7e' })).status, 201);
});

await step('the diary: a campaign, sessions, a busy day and the statistics', async () => {
  const system = (await admin.req('GET', '/api/systems')).json.systems.find((x) => x.name === 'Zew Cthulhu 7e').id;
  const camp = await admin.req('POST', '/api/campaigns', { name: 'Smoke', systemId: system, myRole: 'gm', people: [{ name: 'Ola', role: 'player' }] });
  assert.equal(camp.status, 201, camp.text);
  const cid = camp.json.campaign.id;
  const year = new Date().getFullYear();
  for (const date of [`${year}-01-10`, `${year}-02-14`]) {
    const s = await admin.req('POST', '/api/sessions', { campaignId: cid, date, durationMin: 240, status: 'played' });
    assert.equal(s.status, 201, s.text);
    assert.equal(s.json.session.systemId, system, 'a session takes the system of its campaign');
  }
  assert.equal((await admin.req('POST', '/api/sessions', { date: 'not-a-date' })).status, 400);
  assert.equal((await admin.req('POST', '/api/busy', { date: `${year}-03-01` })).status, 201);
  const stats = (await admin.req('GET', `/api/stats?year=${year}`)).json;
  assert.equal(stats.totals.played, 2);
  assert.equal(stats.totals.hours, 8);
  assert.equal(stats.totals.campaigns, 1);
  assert.equal(stats.bySystem[0].name, 'Zew Cthulhu 7e');
  assert.equal((await admin.req('DELETE', `/api/campaigns/${cid}?sessions=delete`)).status, 204);
  assert.equal((await admin.req('GET', '/api/sessions')).json.sessions.length, 0);
  for (const b of (await admin.req('GET', `/api/busy?from=${year}-01-01&to=${year}-12-31`)).json.busy) {
    assert.equal((await admin.req('DELETE', `/api/busy/${b.id}`)).status, 204);
  }
});

await step('sign in with Google is off without a client', async () => {
  assert.equal((await anon.req('GET', '/api/config')).json.googleEnabled, false);
  assert.equal((await anon.req('GET', '/api/auth/google/start')).status, 404);
});

await step('sign in with Discord is off without a client', async () => {
  assert.equal((await anon.req('GET', '/api/config')).json.discordEnabled, false);
  assert.equal((await anon.req('GET', '/api/auth/discord/start')).status, 404);
});

await step('an open session: link, a seat, the waiting list, the .ics', async () => {
  const mk = async (email) => {
    const made = await admin.req('POST', '/api/admin/users', { email, password: 'made-by-admin-pass-1' });
    assert.equal(made.status, 201);
    const c = new Client();
    assert.equal((await c.req('POST', '/api/auth/login', { email, password: 'made-by-admin-pass-1' })).status, 200);
    assert.equal((await c.req('PATCH', '/api/auth/me', { displayName: email.slice(0, 6) })).status, 200);
    return { c, id: made.json.user.id };
  };
  const stamp = Date.now();
  const one = await mk(`seat1-${stamp}@example.com`);
  const two = await mk(`seat2-${stamp}@example.com`);
  const s = await admin.req('POST', '/api/sessions', { date: '2031-05-01', time: '18:00', durationMin: 120, status: 'planned', title: 'Smoke open', capacity: 1, people: [] });
  assert.equal(s.status, 201);
  const sid = s.json.session.id;
  const link = (await admin.req('POST', `/api/sessions/${sid}/signup-link`, {})).json.signup.token;
  assert.equal((await anon.req('GET', `/api/open/${link}`)).json.seatsLeft, 1);
  assert.equal((await one.c.req('GET', '/api/open')).json.sessions.length, 0);
  assert.equal((await admin.req('POST', `/api/sessions/${sid}/signup-link`, { public: true })).json.signup.public, true);
  assert.equal((await one.c.req('GET', '/api/open')).json.sessions.some((x) => x.token === link), true);
  assert.equal((await one.c.req('POST', `/api/open/${link}/signup`, {})).json.mine.status, 'confirmed');
  assert.equal((await two.c.req('POST', `/api/open/${link}/signup`, {})).json.mine.status, 'waiting');
  const ics = await anon.req('GET', `/api/open/${link}/ics`);
  assert.equal(ics.status, 200);
  assert.ok(ics.text.includes('BEGIN:VCALENDAR'));
  assert.equal((await admin.req('DELETE', `/api/sessions/${sid}`)).status, 204);
  await admin.req('DELETE', `/api/admin/users/${one.id}`);
  await admin.req('DELETE', `/api/admin/users/${two.id}`);
});

await step('admin: the Settings page data and a hand-made account', async () => {
  const sys = (await admin.req('GET', '/api/admin/system')).json;
  assert.ok(sys.stats.users >= 1);
  assert.equal(sys.update.comparable, true, 'a release build can be compared with the latest release');
  assert.ok(sys.uptimeSec >= 0 && sys.startedAt);
  const made = `made-${Date.now()}@example.com`;
  const created = await admin.req('POST', '/api/admin/users', { email: made, password: 'made-by-admin-pass-1' });
  assert.equal(created.status, 201);
  assert.equal(created.json.user.status, 'active');
  const login = new Client();
  assert.equal((await login.req('POST', '/api/auth/login', { email: made, password: 'made-by-admin-pass-1' })).status, 200);
  assert.equal((await admin.req('DELETE', `/api/admin/users/${created.json.user.id}`)).status, 204);
});

await step('a new account waits for activation, then works', async () => {
  const reg = await anon.req('POST', '/api/auth/register', { email, password, locale: 'en' });
  assert.equal(reg.status, 200, reg.text);
  const early = await user.req('POST', '/api/auth/login', { email, password });
  assert.equal(early.status, 403);
  assert.equal(early.json.error, 'not_active');
  const row = (await admin.req('GET', '/api/admin/users')).json.users.find((u) => u.email === email);
  assert.ok(row && row.status === 'pending', 'the new user is not listed as pending');
  assert.equal((await admin.req('POST', `/api/admin/users/${row.id}/activate`)).status, 200);
  assert.equal((await user.req('POST', '/api/auth/login', { email, password })).status, 200);
  assert.equal((await user.req('GET', '/api/admin/users')).status, 403);
});

await step("one user cannot open another's session, and deleting the account removes the data", async () => {
  const id = (await admin.req('POST', '/api/sessions', { date: '2026-01-01', title: 'private' })).json.session.id;
  assert.equal((await user.req('GET', `/api/sessions/${id}`)).status, 404);
  assert.equal((await user.req('DELETE', `/api/sessions/${id}`)).status, 404);
  assert.equal((await admin.req('DELETE', `/api/sessions/${id}`)).status, 204);
  const mine = (await user.req('POST', '/api/sessions', { date: '2026-01-02' })).json.session.id;
  assert.ok(mine);
  assert.equal((await user.req('POST', '/api/auth/delete-account', { password: 'wrong-password-1' })).status, 400);
  assert.equal((await user.req('POST', '/api/auth/delete-account', { password })).status, 204);
  assert.equal((await user.req('GET', '/api/auth/me')).json.user, null);
  assert.equal((await new Client().req('POST', '/api/auth/login', { email, password })).status, 401);
});

console.log('smoke test (HTTP) passed');
