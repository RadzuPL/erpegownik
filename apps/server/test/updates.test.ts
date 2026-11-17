import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { compareVersions, parseVersion, UpdateChecker, type FetchLike } from '../src/updates';
import { startApp, type TestApp } from './helpers';

interface Call {
  url: string;
  headers: Record<string, string>;
}

/** A GitHub that answers from a script and remembers what it was asked. */
function fakeGithub(reply: { status?: number; body?: unknown; etag?: string; throws?: boolean } | (() => { status?: number; body?: unknown; etag?: string; throws?: boolean })) {
  const calls: Call[] = [];
  const doFetch: FetchLike = async (url, init) => {
    calls.push({ url, headers: init.headers });
    const r = typeof reply === 'function' ? reply() : reply;
    if (r.throws) throw new Error('network down');
    return {
      status: r.status ?? 200,
      headers: { get: (n) => (n.toLowerCase() === 'etag' ? (r.etag ?? null) : null) },
      text: async () => (typeof r.body === 'string' ? r.body : JSON.stringify(r.body ?? {})),
    };
  };
  return { calls, doFetch };
}

const release = (tag: string, extra: Record<string, unknown> = {}) => ({ tag_name: tag, html_url: `https://github.com/RadzuPL/erpegownik/releases/tag/${tag}`, ...extra });

describe('version numbers', () => {
  it('reads three numbers with or without a v, and nothing else', () => {
    assert.deepEqual(parseVersion('1.2.3'), [1, 2, 3]);
    assert.deepEqual(parseVersion('v10.0.41'), [10, 0, 41]);
    for (const bad of ['dev', '1.2', '1.2.3-rc1', 'latest', '']) assert.equal(parseVersion(bad), null, bad);
  });

  it('compares number by number, not as text', () => {
    assert.ok(compareVersions([1, 10, 0], [1, 9, 9]) > 0);
    assert.ok(compareVersions([0, 2, 0], [0, 10, 0]) < 0);
    assert.equal(compareVersions([1, 2, 3], [1, 2, 3]), 0);
  });
});

describe('the update check', () => {
  it('says an update is there when the latest release is newer', async () => {
    const gh = fakeGithub({ body: release('v1.4.0'), etag: '"abc"' });
    const u = new UpdateChecker('1.3.9', true, gh.doFetch, () => 1_000_000);
    assert.equal(u.status().checkedAt, null);
    const s = await u.checkNow();
    assert.equal(s.latest, '1.4.0');
    assert.equal(s.available, true);
    assert.equal(s.url, 'https://github.com/RadzuPL/erpegownik/releases/tag/v1.4.0');
    assert.equal(s.error, null);
    assert.ok(s.checkedAt);
    assert.equal(gh.calls[0]!.url, 'https://api.github.com/repos/RadzuPL/erpegownik/releases/latest');
    assert.equal(gh.calls[0]!.headers['User-Agent'], 'erpegownik/1.3.9');
    assert.ok(!('Authorization' in gh.calls[0]!.headers), 'the request is anonymous');
  });

  it('says nothing is new when the version is the latest or newer', async () => {
    for (const current of ['1.4.0', '1.5.0']) {
      const u = new UpdateChecker(current, true, fakeGithub({ body: release('v1.4.0') }).doFetch);
      assert.equal((await u.checkNow()).available, false, current);
    }
  });

  it('never asks when the build has no release number, or the check is switched off', async () => {
    for (const [current, enabled] of [['dev', true], ['1.0.0', false]] as const) {
      const gh = fakeGithub({ body: release('v9.9.9') });
      const u = new UpdateChecker(current, enabled, gh.doFetch);
      u.start();
      const s = await u.checkNow();
      u.stop();
      assert.equal(gh.calls.length, 0, `${current} ${enabled}`);
      assert.equal(s.available, false);
      assert.equal(s.latest, null);
      assert.equal(s.enabled, enabled);
    }
  });

  it('ignores drafts and pre-releases, and a tag that is not a version', async () => {
    let u = new UpdateChecker('1.0.0', true, fakeGithub({ body: release('v2.0.0', { prerelease: true }) }).doFetch);
    assert.equal((await u.checkNow()).available, false);
    u = new UpdateChecker('1.0.0', true, fakeGithub({ body: release('v2.0.0', { draft: true }) }).doFetch);
    assert.equal((await u.checkNow()).available, false);
    u = new UpdateChecker('1.0.0', true, fakeGithub({ body: release('nightly') }).doFetch);
    assert.equal((await u.checkNow()).error, 'bad_response');
  });

  it('does not follow a link that leads outside the repository', async () => {
    const u = new UpdateChecker('1.0.0', true, fakeGithub({ body: { tag_name: 'v2.0.0', html_url: 'https://evil.example/x' } }).doFetch);
    assert.equal((await u.checkNow()).url, 'https://github.com/RadzuPL/erpegownik/releases');
  });

  it('names the failure: rate limit, no network, nonsense', async () => {
    assert.equal((await new UpdateChecker('1.0.0', true, fakeGithub({ status: 403 }).doFetch).checkNow()).error, 'rate_limited');
    assert.equal((await new UpdateChecker('1.0.0', true, fakeGithub({ status: 429 }).doFetch).checkNow()).error, 'rate_limited');
    assert.equal((await new UpdateChecker('1.0.0', true, fakeGithub({ throws: true }).doFetch).checkNow()).error, 'unreachable');
    assert.equal((await new UpdateChecker('1.0.0', true, fakeGithub({ status: 502 }).doFetch).checkNow()).error, 'unreachable');
    assert.equal((await new UpdateChecker('1.0.0', true, fakeGithub({ body: 'not json' }).doFetch).checkNow()).error, 'bad_response');
    assert.equal((await new UpdateChecker('1.0.0', true, fakeGithub({ body: 'x'.repeat(300 * 1024) }).doFetch).checkNow()).error, 'bad_response');
  });

  it('keeps the last good answer when a later check fails, and sends the ETag back', async () => {
    let step = 0;
    const gh = fakeGithub(() => (++step === 1 ? { body: release('v1.1.0'), etag: '"v1"' } : step === 2 ? { status: 304 } : { throws: true }));
    let now = 0;
    const u = new UpdateChecker('1.0.0', true, gh.doFetch, () => (now += 60_000));
    await u.checkNow();
    const s2 = await u.checkNow();
    assert.equal(gh.calls[1]!.headers['If-None-Match'], '"v1"');
    assert.equal(s2.available, true);
    assert.equal(s2.error, null);
    const s3 = await u.checkNow();
    assert.equal(s3.error, 'unreachable');
    assert.equal(s3.latest, '1.1.0', 'the earlier answer is not lost');
  });

  it('holds the button back for ten seconds, and for an hour after a rate limit', async () => {
    let now = 100_000;
    const gh = fakeGithub({ body: release('v1.1.0') });
    const u = new UpdateChecker('1.0.0', true, gh.doFetch, () => now);
    await u.checkNow();
    await u.checkNow();
    assert.equal(gh.calls.length, 1, 'a second press at once is not sent');
    now += 11_000;
    await u.checkNow();
    assert.equal(gh.calls.length, 2);

    const limited = fakeGithub({ status: 403 });
    const v = new UpdateChecker('1.0.0', true, limited.doFetch, () => now);
    await v.checkNow();
    now += 20 * 60_000;
    await v.checkNow();
    assert.equal(limited.calls.length, 1, 'still paused after twenty minutes');
    now += 41 * 60_000;
    await v.checkNow();
    assert.equal(limited.calls.length, 2);
  });
});

describe('the update endpoint', () => {
  let app: TestApp;
  const gh = fakeGithub({ body: release('v3.0.0') });
  before(async () => {
    app = await startApp({ updates: new UpdateChecker('2.0.0', true, gh.doFetch) });
  });
  after(() => app.close());

  it('shows the answer to administrators and asks again on the button', async () => {
    const admin = await app.admin();
    assert.equal((await admin.get('/api/admin/system')).json.update.latest, null, 'nothing is asked until the first check');
    const r = await admin.post('/api/admin/update-check', {});
    assert.equal(r.status, 200);
    assert.equal(r.json.update.latest, '3.0.0');
    assert.equal(r.json.update.available, true);
    assert.equal((await admin.get('/api/admin/system')).json.update.available, true);
  });

  it('is for administrators only', async () => {
    const u = await app.user('plain.updates@example.com');
    assert.equal((await u.post('/api/admin/update-check', {})).status, 403);
    assert.equal((await app.client().post('/api/admin/update-check', {})).status, 401);
  });
});
