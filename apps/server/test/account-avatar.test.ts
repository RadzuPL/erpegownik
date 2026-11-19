import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { DiscordError, type DiscordApi, type DiscordProfile } from '../src/discord';
import { GoogleError, type GoogleApi, type GoogleProfile } from '../src/google';
import { createPictureFetcher, discordPictureUrl, googlePictureUrl, PictureError, pictureAllowed, type PictureFetcher } from '../src/picture-import';
import { startApp, type Client, type TestApp } from './helpers';

/** A 1x1 PNG. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==', 'base64');
const GIF = Buffer.from('R0lGODlhAQABAAAAACw=', 'base64');
const b64 = (b: Buffer): string => b.toString('base64');

/** The pretend Google and Discord answer with a profile that names a picture; the pretend fetcher serves what is registered for that address. */
const pictures = new Map<string, Buffer | PictureError>();
const fetchPicture: PictureFetcher = async (url) => {
  const found = pictures.get(url);
  if (found instanceof PictureError) throw found;
  if (!found) throw new PictureError('picture_unavailable');
  return { mime: 'image/png', bytes: found };
};

const googleProfiles: Record<string, GoogleProfile> = {
  g1: { sub: 'g-sub-1', email: 'g1@example.com', emailVerified: true, name: 'G', picture: 'https://lh3.googleusercontent.com/a/one=s256-c' },
  g2: { sub: 'g-sub-2', email: 'g2@example.com', emailVerified: true, name: 'G', picture: '' },
};
const google: GoogleApi = {
  authUrl: (req) => `https://google.test/auth?state=${req.state}`,
  async exchange(code) {
    const p = googleProfiles[code];
    if (!p) throw new GoogleError('invalid_grant (HTTP 400)');
    return p;
  },
};
const discordProfiles: Record<string, DiscordProfile> = {
  d1: { sub: '800000000000000001', email: 'd1@example.com', emailVerified: true, picture: 'https://cdn.discordapp.com/avatars/800000000000000001/' + 'a'.repeat(32) + '.webp?size=256' },
  big: { sub: '800000000000000002', email: 'd2@example.com', emailVerified: true, picture: 'https://cdn.discordapp.com/avatars/800000000000000002/' + 'b'.repeat(32) + '.webp?size=256' },
  link: { sub: '800000000000000003', email: '', emailVerified: false, picture: 'https://cdn.discordapp.com/avatars/800000000000000003/' + 'c'.repeat(32) + '.webp?size=256' },
};
const discord: DiscordApi = {
  authUrl: (req) => `https://discord.test/auth?state=${req.state}`,
  async exchange(code) {
    const p = discordProfiles[code];
    if (!p) throw new DiscordError('invalid_grant (HTTP 400)');
    return p;
  },
};

let app: TestApp;
before(async () => {
  pictures.set('https://lh3.googleusercontent.com/a/one=s256-c', PNG);
  pictures.set(discordProfiles['d1']!.picture!, PNG);
  pictures.set(discordProfiles['big']!.picture!, new PictureError('avatar_too_large'));
  pictures.set(discordProfiles['link']!.picture!, PNG);
  app = await startApp({ google, discord, fetchPicture });
});
after(async () => {
  await app.close();
});

const named = async (email: string, name: string): Promise<Client> => {
  const c = await app.user(email);
  assert.equal((await c.req('PATCH', '/api/auth/me', { displayName: name })).status, 200);
  return c;
};
const idOf = async (c: Client): Promise<string> => (await c.get('/api/auth/me')).json.user.id as string;

describe('the picture of an account', () => {
  it('is set, read back with its version, replaced and removed by its owner', async () => {
    const c = await named('av-own@example.com', 'Własny Av');
    assert.equal((await c.get('/api/auth/me')).json.user.avatarVersion, null);
    const id = await idOf(c);
    assert.equal((await c.get(`/api/users/${id}/avatar`)).status, 404, 'no picture yet');

    const put = await c.put('/api/account/avatar', { data: b64(PNG) });
    assert.equal(put.status, 200);
    const version = put.json.avatarVersion as string;
    assert.ok(version);
    assert.equal((await c.get('/api/auth/me')).json.user.avatarVersion, version);
    const got = await c.get(`/api/users/${id}/avatar`);
    assert.equal(got.status, 200);
    assert.equal(got.headers.get('content-type'), 'image/png');
    assert.equal(got.headers.get('etag'), `"${version}"`);
    assert.match(got.headers.get('cache-control') ?? '', /private/);

    assert.equal((await c.del('/api/account/avatar')).status, 200);
    assert.equal((await c.get('/api/auth/me')).json.user.avatarVersion, null);
    assert.equal((await c.get(`/api/users/${id}/avatar`)).status, 404);
  });

  it('refuses what is not a PNG, a JPEG or a WebP, what is not base64 and what is too big', async () => {
    const c = await named('av-bad@example.com', 'Zły Av');
    assert.equal((await c.put('/api/account/avatar', { data: b64(GIF) })).status, 415);
    assert.equal((await c.put('/api/account/avatar', { data: b64(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')) })).status, 415);
    assert.equal((await c.put('/api/account/avatar', { data: 'to nie jest base64!' })).status, 400);
    assert.equal((await c.put('/api/account/avatar', {})).status, 400);
    const big = Buffer.concat([PNG, Buffer.alloc(310_000, 1)]);
    assert.equal((await c.put('/api/account/avatar', { data: b64(big) })).status, 413);
    assert.equal((await app.client().put('/api/account/avatar', { data: b64(PNG) })).status, 401);
  });

  it('is seen wherever the name of the person is, and by nobody else', async () => {
    const owner = await named('av-vis-o@example.com', 'Widoczny Av');
    const ownerId = await idOf(owner);
    assert.equal((await owner.put('/api/account/avatar', { data: b64(PNG) })).status, 200);
    const stranger = await named('av-vis-s@example.com', 'Obcy Av');
    const mate = await named('av-vis-m@example.com', 'Kolega Av');
    const friend = await named('av-vis-f@example.com', 'Znajomy Av');
    const admin = await app.admin();

    assert.equal((await stranger.get(`/api/users/${ownerId}/avatar`)).status, 404);
    assert.equal((await app.client().get(`/api/users/${ownerId}/avatar`)).status, 401);
    assert.equal((await admin.get(`/api/users/${ownerId}/avatar`)).status, 200);

    // one campaign
    const campaignId = (await owner.post('/api/campaigns', { name: 'Kampania Av', myRole: 'gm', people: [] })).json.campaign.id as string;
    const token = (await owner.post(`/api/campaigns/${campaignId}/invite`)).json.invite.token as string;
    assert.equal((await mate.post(`/api/invites/${token}/accept`, {})).json.joined, true);
    assert.equal((await mate.get(`/api/users/${ownerId}/avatar`)).status, 200);
    assert.equal((await owner.get(`/api/users/${await idOf(mate)}/avatar`)).status, 404, 'the other one has no picture, which is a 404 too');
    assert.equal((await stranger.get(`/api/users/${ownerId}/avatar`)).status, 404, 'a campaign of somebody else does not count');

    // a friendship (a request is enough: the name is shown to the one who is asked); a hidden profile cannot be asked, so this one is findable
    assert.equal((await owner.req('PATCH', '/api/auth/me', { searchable: true })).status, 200);
    assert.equal((await friend.post('/api/friends/requests', { userId: ownerId })).status < 300, true);
    assert.equal((await friend.get(`/api/users/${ownerId}/avatar`)).status, 200);
  });

  it('is listed with its version for the people of a campaign and of a session', async () => {
    const owner = await named('av-list-o@example.com', 'Lista Av');
    const mate = await named('av-list-m@example.com', 'Lista Dwa');
    assert.equal((await mate.put('/api/account/avatar', { data: b64(PNG) })).status, 200);
    const campaignId = (await owner.post('/api/campaigns', { name: 'Lista Av', myRole: 'gm', people: [] })).json.campaign.id as string;
    const token = (await owner.post(`/api/campaigns/${campaignId}/invite`)).json.invite.token as string;
    await mate.post(`/api/invites/${token}/accept`, {});
    const members = (await owner.get(`/api/campaigns/${campaignId}/cards`)).json.members as { playerName: string; accountAvatar: string | null }[];
    assert.ok(members.find((m) => m.playerName === 'Lista Dwa')!.accountAvatar);
    assert.equal(members.find((m) => m.playerName === 'Lista Av')!.accountAvatar, null);
  });

  it('goes with the account into the data file, and is gone with the account', async () => {
    const c = await named('av-exp@example.com', 'Eksport Av');
    assert.equal((await c.put('/api/account/avatar', { data: b64(PNG) })).status, 200);
    const file = (await c.get('/api/account/export')).json;
    assert.equal(file.account.picture.type, 'image/png');
    assert.equal(file.account.picture.data, b64(PNG));
    const id = await idOf(c);
    const del = await c.post('/api/auth/delete-account', { password: 'correct-horse-battery' });
    assert.equal(del.status, 204);
    const left = app.running.app.db.prepare('SELECT COUNT(*) AS n FROM user_avatars WHERE user_id = ?').get(id) as { n: number };
    assert.equal(left.n, 0);
  });
});

describe('the address of a provider picture', () => {
  it('lets only the hosts of Google and Discord through, over https and without credentials or a port', () => {
    assert.equal(pictureAllowed('https://lh3.googleusercontent.com/a/x=s96-c'), true);
    assert.equal(pictureAllowed('https://cdn.discordapp.com/avatars/1/abc.png'), true);
    for (const bad of ['http://lh3.googleusercontent.com/x', 'https://evil.example/x', 'https://googleusercontent.com.evil.example/x', 'https://user@lh3.googleusercontent.com/x', 'https://lh3.googleusercontent.com:8443/x', 'https://cdn.discordapp.com.evil.example/x', 'javascript:alert(1)', 'not a url', 'https://127.0.0.1/x']) {
      assert.equal(pictureAllowed(bad), false, bad);
    }
  });

  it('asks Google for a 256 px square and builds Discord’s address only from a real avatar hash', () => {
    assert.equal(googlePictureUrl('https://lh3.googleusercontent.com/a/ACg8=s96-c'), 'https://lh3.googleusercontent.com/a/ACg8=s256-c');
    assert.equal(googlePictureUrl('https://evil.example/a=s96-c'), '');
    assert.equal(googlePictureUrl(42), '');
    const hash = 'f'.repeat(32);
    assert.equal(discordPictureUrl('123', hash), `https://cdn.discordapp.com/avatars/123/${hash}.webp?size=256`);
    assert.equal(discordPictureUrl('123', `a_${hash}`), `https://cdn.discordapp.com/avatars/123/a_${hash}.png?size=256`);
    assert.equal(discordPictureUrl('123', null), '');
    assert.equal(discordPictureUrl('123', '../../etc/passwd'), '');
    assert.equal(discordPictureUrl('12/3', hash), '');
  });
});

describe('the fetcher of provider pictures', () => {
  const reply = (body: Uint8Array | string, init: ResponseInit = {}) => (async () => new Response(body as ConstructorParameters<typeof Response>[0], { status: 200, ...init })) as unknown as typeof fetch;
  const URL_OK = 'https://cdn.discordapp.com/avatars/1/' + 'a'.repeat(32) + '.webp?size=256';

  it('returns the bytes and the type found in them, never the one the server names', async () => {
    const got = await createPictureFetcher(reply(PNG, { headers: { 'content-type': 'text/html' } }))(URL_OK);
    assert.equal(got.mime, 'image/png');
    assert.deepEqual([...got.bytes], [...PNG]);
  });

  it('refuses a foreign host without asking, an answer that is not a picture, one that is too big and an error', async () => {
    let asked = 0;
    const counting = (async () => {
      asked++;
      return new Response(PNG, { status: 200 });
    }) as unknown as typeof fetch;
    await assert.rejects(() => createPictureFetcher(counting)('https://evil.example/x.png'), (e) => e instanceof PictureError && e.reason === 'picture_host');
    assert.equal(asked, 0);
    await assert.rejects(() => createPictureFetcher(reply(GIF))(URL_OK), (e) => e instanceof PictureError && e.reason === 'avatar_type');
    await assert.rejects(() => createPictureFetcher(reply(Buffer.concat([PNG, Buffer.alloc(310_000)])))(URL_OK), (e) => e instanceof PictureError && e.reason === 'avatar_too_large');
    await assert.rejects(() => createPictureFetcher(reply(PNG, { headers: { 'content-length': '999999' } }))(URL_OK), (e) => e instanceof PictureError && e.reason === 'avatar_too_large');
    await assert.rejects(() => createPictureFetcher(reply('no', { status: 404 }))(URL_OK), (e) => e instanceof PictureError && e.reason === 'picture_unavailable');
    const down = (async () => {
      throw new Error('network down at secret-host');
    }) as unknown as typeof fetch;
    await assert.rejects(() => createPictureFetcher(down)(URL_OK), (e) => e instanceof PictureError && e.reason === 'picture_unavailable' && !e.message.includes('secret-host'));
  });
});

/**
 * The round trip of a browser: start (at `startPath`), then the return from the provider. As in a real browser the session cookie
 * and the state cookie travel together; `opts.cookie` is the session the return arrives with (default: the one the start had).
 */
async function roundTrip(c: Client, startPath: string, provider: 'google' | 'discord', code: string, opts: { cookie?: string } = {}) {
  const session = c.cookie;
  const start = await c.get(startPath);
  c.cookie = session;
  assert.equal(start.status, 302);
  const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
  const oauth = start.headers.getSetCookie().map((x) => x.split(';')[0]!).find((x) => x.startsWith('erp_oauth='))!;
  const cb = await c.req('GET', `/api/auth/${provider}/callback?state=${encodeURIComponent(state)}&code=${code}`, undefined, { cookie: [opts.cookie ?? session, oauth].filter(Boolean).join('; ') });
  // a sign-in made a session: keep it, like the browser would
  const made = cb.headers.getSetCookie().map((x) => x.split(';')[0]!).find((x) => x.startsWith('erp_session='));
  c.cookie = made ?? session;
  return { start, state, location: cb.headers.get('location') };
}

describe('the picture comes along when an account is made with Google or Discord', () => {
  it('takes it at the first sign-in, and not at the next ones', async () => {
    const c = app.client();
    assert.equal((await roundTrip(c, '/api/auth/google/start', 'google', 'g1')).location, '/');
    const me = (await c.get('/api/auth/me')).json.user;
    assert.ok(me.avatarVersion, 'the first sign-in took the picture');
    assert.equal((await c.get(`/api/users/${me.id}/avatar`)).status, 200);

    // the person removes it; signing in again does not bring it back
    assert.equal((await c.del('/api/account/avatar')).status, 200);
    const again = app.client();
    assert.equal((await roundTrip(again, '/api/auth/google/start', 'google', 'g1')).location, '/');
    assert.equal((await again.get('/api/auth/me')).json.user.avatarVersion, null);
  });

  it('makes the account without a picture when the provider has none or the picture cannot be fetched', async () => {
    const c1 = app.client();
    assert.equal((await roundTrip(c1, '/api/auth/google/start', 'google', 'g2')).location, '/');
    assert.equal((await c1.get('/api/auth/me')).json.user.avatarVersion, null);
    const c2 = app.client();
    assert.equal((await roundTrip(c2, '/api/auth/discord/start', 'discord', 'big')).location, '/');
    assert.equal((await c2.get('/api/auth/me')).json.user.avatarVersion, null, 'the account exists, just with no picture');
    const c3 = app.client();
    assert.equal((await roundTrip(c3, '/api/auth/discord/start', 'discord', 'd1')).location, '/');
    assert.ok((await c3.get('/api/auth/me')).json.user.avatarVersion);
  });
});

describe('the buttons on the account page', () => {
  it('take the Discord picture for the signed-in account without linking anything', async () => {
    const c = await named('av-dc@example.com', 'Przycisk Dc');
    const r = await roundTrip(c, '/api/account/discord/avatar', 'discord', 'link');
    assert.equal(r.location, '/account?avatar=ok');
    assert.ok((await c.get('/api/auth/me')).json.user.avatarVersion);
    const ids = app.running.app.db.prepare("SELECT COUNT(*) AS n FROM identities WHERE subject = '800000000000000003'").get() as { n: number };
    assert.equal(ids.n, 0, 'nothing was linked');
  });

  it('take the Google picture, and say why when it did not work', async () => {
    const c = await named('av-gg@example.com', 'Przycisk Gg');
    assert.equal((await roundTrip(c, '/api/account/google/avatar', 'google', 'g1')).location, '/account?avatar=ok');
    assert.ok((await c.get('/api/auth/me')).json.user.avatarVersion);

    const none = await named('av-gn@example.com', 'Przycisk Gn');
    assert.equal((await roundTrip(none, '/api/account/google/avatar', 'google', 'g2')).location, '/account?avatar_error=picture_none');
    const failed = await named('av-gf@example.com', 'Przycisk Gf');
    assert.equal((await roundTrip(failed, '/api/account/discord/avatar', 'discord', 'big')).location, '/account?avatar_error=avatar_too_large');
    const bad = await named('av-gb@example.com', 'Przycisk Gb');
    assert.equal((await roundTrip(bad, '/api/account/google/avatar', 'google', 'zly-kod')).location, '/account?avatar_error=google_failed');
  });

  it('are for a signed-in person, and only the one who started them can finish them', async () => {
    assert.equal((await app.client().get('/api/account/google/avatar')).status, 401);
    assert.equal((await app.client().get('/api/account/discord/avatar')).status, 401);
    const starter = await named('av-st@example.com', 'Startuje');
    const other = await named('av-ot@example.com', 'Inny');
    // started by one, finished with the session of another, or with none
    assert.equal((await roundTrip(starter, '/api/account/discord/avatar', 'discord', 'link', { cookie: other.cookie })).location, '/account?avatar_error=unauthorized');
    assert.equal((await roundTrip(starter, '/api/account/google/avatar', 'google', 'g1', { cookie: '' })).location, '/account?avatar_error=unauthorized');
    assert.equal((await starter.get('/api/auth/me')).json.user.avatarVersion, null);
    assert.equal((await other.get('/api/auth/me')).json.user.avatarVersion, null);
  });
});
