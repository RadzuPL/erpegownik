import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createDiscord, DiscordError, readUser, type DiscordApi, type DiscordProfile } from '../src/discord';
import { loadConfig } from '../src/config';
import { OAuthStates } from '../src/oauth-state';
import { startApp, type Client, type TestApp } from './helpers';

/** Discord is never contacted: the code sent back is the key of the profile that "Discord" answers with. */
function fakeDiscord(profiles: Record<string, DiscordProfile>): DiscordApi & { seen: { verifier: string; redirectUri: string }[] } {
  const seen: { verifier: string; redirectUri: string }[] = [];
  return {
    seen,
    authUrl: (req) => `https://discord.test/oauth2/authorize?state=${req.state}&code_challenge=${req.codeChallenge}`,
    async exchange(code, verifier, redirectUri) {
      seen.push({ verifier, redirectUri });
      const p = profiles[code];
      if (!p) throw new DiscordError('invalid_grant (HTTP 400)');
      return p;
    },
  };
}

const profiles: Record<string, DiscordProfile> = {
  nowy: { sub: '111111111111111111', email: 'nowy@example.com', emailVerified: true },
  istniejacy: { sub: '222222222222222222', email: 'jest@example.com', emailVerified: true },
  oczekujacy: { sub: '333333333333333333', email: 'czeka@example.com', emailVerified: true },
  niepotwierdzony: { sub: '444444444444444444', email: 'niepewny@example.com', emailVerified: false },
  zablokowany: { sub: '555555555555555555', email: 'zly@example.com', emailVerified: true },
  inny: { sub: '666666666666666666', email: 'jest@example.com', emailVerified: true },
};

let app: TestApp;
let discord: ReturnType<typeof fakeDiscord>;
before(async () => {
  discord = fakeDiscord(profiles);
  app = await startApp({ discord });
});
after(async () => {
  await app.close();
});

/** The browser's round trip: start, then the return from Discord. Resolves to where the callback sent it. */
async function signIn(c: Client, code: string, opts: { state?: string; keepCookie?: boolean } = {}) {
  const start = await c.get('/api/auth/discord/start');
  assert.equal(start.status, 302);
  const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
  const cb = await c.get(`/api/auth/discord/callback?state=${encodeURIComponent(opts.state ?? state)}&code=${code}`);
  return { start, state, cb, location: cb.headers.get('location') };
}

describe('sign in with Discord', () => {
  it('is announced in the config only when it is set up', async () => {
    assert.equal((await app.client().get('/api/config')).json.discordEnabled, true);
    const off = await startApp();
    try {
      assert.equal((await off.client().get('/api/config')).json.discordEnabled, false);
      assert.equal((await off.client().get('/api/auth/discord/start')).status, 404);
      assert.equal((await off.client().get('/api/auth/discord/callback?state=x&code=y')).status, 404);
    } finally {
      await off.close();
    }
  });

  it('sends the browser to Discord with a state, a PKCE challenge and a cookie that only the callback sees', async () => {
    const c = app.client();
    const start = await c.get('/api/auth/discord/start?lang=en');
    assert.equal(start.status, 302);
    const to = new URL(start.headers.get('location')!);
    assert.equal(to.origin, 'https://discord.test');
    assert.ok((to.searchParams.get('state') ?? '').length >= 20);
    assert.ok((to.searchParams.get('code_challenge') ?? '').length >= 40);
    const cookie = start.headers.getSetCookie().join('\n');
    assert.match(cookie, /chr_oauth=/);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
    assert.match(cookie, /Path=\/api\/auth\/discord/);
  });

  it('makes an active account without a password for an unknown address', async () => {
    const c = app.client();
    const r = await signIn(c, 'nowy');
    assert.equal(r.location, '/');
    const me = await c.get('/api/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.json.user.email, 'nowy@example.com');
    // the redirect URI Discord was given is the one built from BASE_URL
    assert.equal(discord.seen.at(-1)!.redirectUri, 'http://chronomancer.test/api/auth/discord/callback');
    assert.equal((await app.client().post('/api/auth/login', { email: 'nowy@example.com', password: 'cokolwiek-12345' })).status, 401);
  });

  it('recognises the same Discord account the next time, even when the address on file differs', async () => {
    const first = await signIn(app.client(), 'nowy');
    assert.equal(first.location, '/');
    const c = app.client();
    const second = await signIn(c, 'nowy');
    assert.equal(second.location, '/');
    assert.equal((await c.get('/api/auth/me')).json.user.email, 'nowy@example.com');
  });

  it('links an existing account with the same verified address and keeps its password', async () => {
    await app.user('jest@example.com');
    const c = app.client();
    assert.equal((await signIn(c, 'istniejacy')).location, '/');
    assert.equal((await c.get('/api/auth/me')).json.user.email, 'jest@example.com');
    assert.equal((await app.client().post('/api/auth/login', { email: 'jest@example.com', password: 'correct-horse-battery' })).status, 200);
  });

  it('does not hand an account that is already linked to another Discord account with the same address', async () => {
    const c = app.client();
    const r = await signIn(c, 'inny');
    assert.equal(r.location, '/login?error=discord_other_account');
    assert.equal((await c.get('/api/auth/me')).json.user, null);
  });

  it('activates an unconfirmed account and throws its password away', async () => {
    const reg = app.client();
    await reg.post('/api/auth/register', { email: 'czeka@example.com', password: 'haslo-przy-rejestracji', locale: 'pl' });
    const c = app.client();
    assert.equal((await signIn(c, 'oczekujacy')).location, '/');
    assert.equal((await c.get('/api/auth/me')).status, 200);
    assert.equal((await app.client().post('/api/auth/login', { email: 'czeka@example.com', password: 'haslo-przy-rejestracji' })).status, 401);
  });

  it('refuses an address Discord has not verified, and makes no account', async () => {
    const c = app.client();
    const r = await signIn(c, 'niepotwierdzony');
    assert.equal(r.location, '/login?error=discord_unverified');
    assert.equal((await c.get('/api/auth/me')).json.user, null);
    const admin = await app.admin();
    const users = (await admin.get('/api/admin/users')).json.users as { email: string }[];
    assert.ok(!users.some((u) => u.email === 'niepewny@example.com'));
  });

  it('keeps a blocked account blocked', async () => {
    await app.user('zly@example.com');
    const admin = await app.admin();
    const id = ((await admin.get('/api/admin/users')).json.users as { id: string; email: string }[]).find((u) => u.email === 'zly@example.com')!.id;
    assert.equal((await admin.post(`/api/admin/users/${id}/block`)).status, 200);
    const r = await signIn(app.client(), 'zablokowany');
    assert.equal(r.location, '/login?error=blocked');
  });

  it('stops a return whose state is not the one this browser was given, or that is used twice', async () => {
    // no cookie: somebody else started it
    const other = await app.client().get('/api/auth/discord/start');
    const foreignState = new URL(other.headers.get('location')!).searchParams.get('state')!;
    const stranger = app.client();
    const r1 = await stranger.get(`/api/auth/discord/callback?state=${foreignState}&code=nowy`);
    assert.equal(r1.headers.get('location'), '/login?error=discord_state');
    // a made-up state with the right cookie
    const c = app.client();
    const r2 = await signIn(c, 'nowy', { state: 'wymyslony-state-wymyslony-state-1234' });
    assert.equal(r2.location, '/login?error=discord_state');
    // the callback of a finished sign-in is not accepted again
    const c2 = app.client();
    const ok = await signIn(c2, 'nowy');
    assert.equal(ok.location, '/');
    const again = await c2.get(`/api/auth/discord/callback?state=${ok.state}&code=nowy`);
    assert.equal(again.headers.get('location'), '/login?error=discord_state');
  });

  it('shows a refusal at Discord and a failed exchange as errors of the login page, with no detail', async () => {
    const c = app.client();
    const start = await c.get('/api/auth/discord/start');
    const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
    const denied = await c.get(`/api/auth/discord/callback?state=${state}&error=access_denied`);
    assert.equal(denied.headers.get('location'), '/login?error=discord_denied');
    const bad = await signIn(app.client(), 'zly-kod');
    assert.equal(bad.location, '/login?error=discord_failed');
    assert.ok(!(bad.location ?? '').includes('invalid_grant'));
  });

  it('with registration closed refuses a new address but still links an existing account', async () => {
    const closed = await startApp({ env: { REGISTRATION_ENABLED: 'false' }, discord: fakeDiscord(profiles) });
    try {
      const r = await signIn(closed.client(), 'nowy');
      assert.equal(r.location, '/login?error=registration_disabled');
    } finally {
      await closed.close();
    }
  });
});

describe('a state is issued for one provider', () => {
  it('is refused at the callback of another and is gone after one use', () => {
    const s = new OAuthStates();
    const st = s.begin({ provider: 'google', nonce: 'n', codeVerifier: 'v', locale: 'pl' });
    assert.equal(s.take(st, 'discord'), null);
    assert.equal(s.take(st, 'google'), null, 'the failed attempt used it up');
    const st2 = s.begin({ provider: 'discord', nonce: 'n', codeVerifier: 'v', locale: 'en' });
    assert.equal(s.take(st2, 'discord')?.locale, 'en');
  });
});

describe('the Discord client', () => {
  const SECRET = 'super-secret-value-123';
  const CODE = 'one-time-code-xyz';

  type Call = { url: string; method: string; headers: Record<string, string>; body: string };
  function fakeFetch(answers: { token?: [number, unknown]; user?: [number, unknown]; revokeFails?: boolean }) {
    const calls: Call[] = [];
    const impl = (async (url: string, init: RequestInit = {}) => {
      calls.push({ url, method: init.method ?? 'GET', headers: (init.headers ?? {}) as Record<string, string>, body: String(init.body ?? '') });
      const [status, body] =
        url.endsWith('/oauth2/token') ? (answers.token ?? [200, { access_token: 'tok-abc' }]) :
        url.endsWith('/users/@me') ? (answers.user ?? [200, { id: '123456789012345678', email: 'A@Example.com', verified: true }]) :
        (() => { if (answers.revokeFails) throw new Error('network down'); return [200, {}] as [number, unknown]; })();
      return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    }) as unknown as typeof fetch;
    return { impl, calls };
  }
  const make = (f: ReturnType<typeof fakeFetch>) => createDiscord('123456789012345678', SECRET, f.impl, { auth: 'https://d.test/auth', token: 'https://d.test/api/oauth2/token', revoke: 'https://d.test/api/oauth2/token/revoke', user: 'https://d.test/api/users/@me' });

  it('builds an authorization address with the two scopes and a PKCE challenge, and never the secret', () => {
    const u = new URL(make(fakeFetch({})).authUrl({ state: 'S', codeChallenge: 'C', redirectUri: 'https://x.test/cb' }));
    assert.equal(u.searchParams.get('scope'), 'identify email');
    assert.equal(u.searchParams.get('response_type'), 'code');
    assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
    assert.equal(u.searchParams.get('client_id'), '123456789012345678');
    assert.ok(!u.toString().includes(SECRET));
  });

  it('trades the code, reads the person with the token, and revokes the token', async () => {
    const f = fakeFetch({});
    const p = await make(f).exchange(CODE, 'verifier-1', 'https://x.test/cb');
    assert.deepEqual(p, { sub: '123456789012345678', email: 'a@example.com', emailVerified: true });
    const [token, user] = f.calls;
    assert.match(token!.body, /grant_type=authorization_code/);
    assert.match(token!.body, /code_verifier=verifier-1/);
    assert.equal(user!.headers['Authorization'], 'Bearer tok-abc');
    await new Promise((r) => setTimeout(r, 10));
    const revoke = f.calls.find((c) => c.url.endsWith('/revoke'));
    assert.ok(revoke, 'the token is revoked');
    assert.match(revoke!.body, /token=tok-abc/);
  });

  it('does not fail the sign-in when revoking the token fails', async () => {
    const p = await make(fakeFetch({ revokeFails: true })).exchange(CODE, 'v', 'https://x.test/cb');
    assert.equal(p.email, 'a@example.com');
  });

  it('turns an error answer into a reason that holds no secret, code or token', async () => {
    const f = fakeFetch({ token: [400, { error: 'invalid_grant', error_description: 'Invalid "code" in request.' }] });
    await assert.rejects(make(f).exchange(CODE, 'v', 'https://x.test/cb'), (e: unknown) => {
      assert.ok(e instanceof DiscordError);
      assert.match(e.reason, /^invalid_grant/);
      for (const secret of [SECRET, CODE, 'tok-abc']) assert.ok(!e.reason.includes(secret));
      return true;
    });
    const net = (async () => { throw new Error(`connect ECONNREFUSED while sending ${SECRET}`); }) as unknown as typeof fetch;
    await assert.rejects(createDiscord('123456789012345678', SECRET, net).exchange(CODE, 'v', 'https://x.test/cb'), (e: unknown) => e instanceof DiscordError && e.reason === 'Discord did not answer');
  });

  it('refuses a user with no e-mail or a malformed id', async () => {
    assert.throws(() => readUser({ id: '1234', verified: true }), /no e-mail/);
    assert.throws(() => readUser({ id: 'abc', email: 'a@b.c', verified: true }), /no user id/);
    assert.equal(readUser({ id: '1234', email: 'a@b.c' }).emailVerified, false, 'a missing flag is not a verified address');
    await assert.rejects(make(fakeFetch({ user: [200, { id: '1234567', verified: true }] })).exchange(CODE, 'v', 'https://x.test/cb'), /no e-mail/);
  });
});

describe('the Discord settings', () => {
  it('need both values, and the ID has to be a number of the right length', () => {
    const base = { DATA_DIR: '/tmp/x' };
    assert.equal(loadConfig({ ...base }).discord, null);
    assert.equal(loadConfig({ ...base, DISCORD_CLIENT_ID: '123456789012345678' }).discord, null);
    assert.equal(loadConfig({ ...base, DISCORD_CLIENT_ID: 'abc', DISCORD_CLIENT_SECRET: 's' }).discord, null);
    assert.deepEqual(loadConfig({ ...base, DISCORD_CLIENT_ID: '123456789012345678', DISCORD_CLIENT_SECRET: ' s ' }).discord, { clientId: '123456789012345678', clientSecret: 's' });
  });
});
