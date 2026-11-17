import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { DiceBotError, type DiceBotApi, type DiscordEmbed, type GuildAccess, type NamedId } from '../src/dicebot';
import { createReader, LoadMonitor, type LoadReader } from '../src/sysload';
import { startApp, type Client, type TestApp } from './helpers';

describe('load of the container', () => {
  const dir = mkdtempSync(join(tmpdir(), 'charmancer-cgroup-'));
  after(() => rmSync(dir, { recursive: true, force: true }));

  it('reads cgroup v2 like docker stats: CPU time, and memory without the droppable page cache', () => {
    const root = join(dir, 'v2');
    mkdirSync(root);
    writeFileSync(join(root, 'cpu.stat'), 'usage_usec 2500000\nuser_usec 2000000\nsystem_usec 500000\n');
    writeFileSync(join(root, 'memory.current'), String(300 * 1048576));
    writeFileSync(join(root, 'memory.stat'), 'anon 1\ninactive_file ' + 100 * 1048576 + '\nactive_file 5\n');
    const r = createReader(root);
    assert.equal(r.kind, 'cgroup2');
    assert.equal(r.cpuSeconds(), 2.5);
    assert.equal(r.memoryBytes(), 200 * 1048576);
  });

  it('reads cgroup v1', () => {
    const root = join(dir, 'v1');
    mkdirSync(join(root, 'cpu,cpuacct'), { recursive: true });
    mkdirSync(join(root, 'memory'), { recursive: true });
    writeFileSync(join(root, 'cpu,cpuacct', 'cpuacct.usage'), '3000000000\n');
    writeFileSync(join(root, 'memory', 'memory.usage_in_bytes'), String(120 * 1048576));
    writeFileSync(join(root, 'memory', 'memory.stat'), 'total_inactive_file ' + 20 * 1048576 + '\n');
    const r = createReader(root);
    assert.equal(r.kind, 'cgroup1');
    assert.equal(r.cpuSeconds(), 3);
    assert.equal(r.memoryBytes(), 100 * 1048576);
  });

  it('falls back to the process itself when there is no cgroup', () => {
    const r = createReader(join(dir, 'nothing-here'));
    assert.equal(r.kind, 'process');
    assert.ok(r.cpuSeconds() >= 0);
    assert.ok(r.memoryBytes() > 1_000_000);
  });

  it('turns CPU time into percent of one core, with the 60 s average, the 10 min peak and a short history', () => {
    let cpu = 0;
    let t = 0;
    const reader: LoadReader = { kind: 'cgroup2', cpuSeconds: () => cpu, memoryBytes: () => 64 * 1048576 };
    const m = new LoadMonitor(reader, () => t);
    assert.equal(m.snapshot().cpu, null);
    for (const busy of [1, 2, 0.5, 0]) {
      t += 2;
      cpu += busy * 2; // `busy` cores for two seconds
      m.sample();
    }
    const s = m.snapshot();
    assert.equal(s.cpu, 0);
    assert.equal(s.cpuPeak, 200);
    assert.equal(s.cpuAverage, 87.5); // (100 + 200 + 50 + 0) / 4
    assert.deepEqual(s.history.cpu, [100, 200, 50, 0]);
    assert.deepEqual(s.history.memoryMb, [64, 64, 64, 64]);
    assert.equal(s.memoryMb, 64);
    assert.ok(s.cores >= 1);

    // after ten minutes the old peak is forgotten, and after one minute the average no longer counts it
    t += 61;
    cpu += 0;
    m.sample();
    assert.equal(m.snapshot().cpuAverage, 0);
    t += 600;
    m.sample();
    assert.equal(m.snapshot().cpuPeak, 0);
  });

  it('never shows a negative load when a counter resets', () => {
    let cpu = 100;
    let t = 0;
    const m = new LoadMonitor({ kind: 'process', cpuSeconds: () => cpu, memoryBytes: () => 0 }, () => t);
    t += 2;
    cpu = 5;
    m.sample();
    assert.equal(m.snapshot().cpu, 0);
  });
});

class Bot implements DiceBotApi {
  fail: DiceBotError | null = null;
  async me(): Promise<NamedId> {
    if (this.fail) throw this.fail;
    return { id: '999999999999999999', name: 'Erpegownik Dice' };
  }
  async guilds(): Promise<NamedId[]> {
    return [];
  }
  async channels(): Promise<NamedId[]> {
    return [];
  }
  async guildsFor(): Promise<NamedId[]> {
    return [];
  }
  async access(): Promise<GuildAccess | null> {
    return null;
  }
  async send(_c: string, _e: DiscordEmbed): Promise<void> {}
}

describe('the admin Settings page', () => {
  let app: TestApp;
  let bot: Bot;
  let admin: Client;
  before(async () => {
    bot = new Bot();
    const load = { snapshot: () => ({ source: 'cgroup2' as const, cpu: 12.5, cpuAverage: 10, cpuPeak: 80, memoryMb: 150, cores: 4, history: { cpu: [1, 2], memoryMb: [150, 150] } }) };
    app = await startApp({ dicebot: bot, load, env: { DISCORD_CLIENT_ID: '888888888888888888' } });
    admin = await app.admin();
  });
  after(() => app.close());

  it('is for administrators only', async () => {
    const u = await app.user('plain@example.com');
    assert.equal((await u.get('/api/admin/system')).status, 403);
    assert.equal((await app.client().get('/api/admin/system')).status, 401);
  });

  it('shows the version, the bot, the invite link, the load and the counts', async () => {
    const r = await admin.get('/api/admin/system');
    assert.equal(r.status, 200);
    assert.equal(r.json.version, 'dev');
    assert.ok(r.json.uptimeSec >= 0);
    assert.deepEqual(r.json.bot, {
      status: 'ready',
      name: 'Erpegownik Dice',
      inviteUrl: 'https://discord.com/oauth2/authorize?client_id=888888888888888888&scope=bot&permissions=536923136',
    });
    assert.equal(r.json.load.cpu, 12.5);
    assert.deepEqual(r.json.load.history.cpu, [1, 2]);
    assert.ok(Date.parse(r.json.startedAt) <= Date.now());
    assert.ok(r.json.stats.users >= 2);
    assert.equal(r.json.stats.usersActive + r.json.stats.usersPending + r.json.stats.usersBlocked, r.json.stats.users);
    assert.ok(r.json.stats.admins >= 1);
    assert.equal(r.json.stats.cards, 0);
    assert.equal(r.json.stats.rooms, 0);
    assert.ok(r.json.stats.databaseMb >= 0);
    // a build without a release number is never compared and never asks anybody
    assert.equal(r.json.update.comparable, false);
    assert.equal(r.json.update.available, false);
  });

  it('says why the bot is not running, and still offers the invite link made from the Application ID', async () => {
    bot.fail = new DiceBotError('discord_unauthorized');
    assert.equal((await admin.get('/api/admin/system')).json.bot.status, 'unauthorized');
    bot.fail = new DiceBotError('discord_unavailable');
    const r = await admin.get('/api/admin/system');
    assert.equal(r.json.bot.status, 'unavailable');
    assert.match(r.json.bot.inviteUrl, /client_id=888888888888888888/);
    bot.fail = null;
  });

  it('the same link is offered on the card settings screen', async () => {
    assert.match((await admin.get('/api/discord')).json.inviteUrl, /client_id=888888888888888888/);
  });
});

describe('the Settings page without a bot', () => {
  it('reports the bot as off, and takes the id from the token when there is no Application ID', async () => {
    const app = await startApp();
    try {
      const admin = await app.admin();
      assert.deepEqual((await admin.get('/api/admin/system')).json.bot, { status: 'off', inviteUrl: null });
    } finally {
      await app.close();
    }
    const withToken = await startApp({ dicebot: new Bot() });
    try {
      const admin = await withToken.admin();
      assert.match((await admin.get('/api/admin/system')).json.bot.inviteUrl, /client_id=999999999999999999/);
    } finally {
      await withToken.close();
    }
  });

  it('ignores an Application ID that is not a number', async () => {
    const app = await startApp({ env: { DISCORD_CLIENT_ID: 'not-a-number' } });
    try {
      assert.equal(app.running.app.config.discordClientId, undefined);
    } finally {
      await app.close();
    }
  });
});

describe('adding a user by hand', () => {
  let app: TestApp;
  let admin: Client;
  before(async () => {
    app = await startApp({ mail: false });
    admin = await app.admin();
  });
  after(() => app.close());

  it('creates an active account that can log in at once', async () => {
    const r = await admin.post('/api/admin/users', { email: ' New.Player@Example.com ', password: 'a-long-enough-password', locale: 'en' });
    assert.equal(r.status, 201);
    assert.equal(r.json.user.email, 'new.player@example.com');
    assert.equal(r.json.user.status, 'active');
    assert.equal(r.json.user.role, 'user');
    assert.ok(!('discord_allowed' in r.json.user), 'there is no per-user switch for Discord any more');
    const login = app.client();
    assert.equal((await login.post('/api/auth/login', { email: 'new.player@example.com', password: 'a-long-enough-password' })).status, 200);
    const list = (await admin.get('/api/admin/users')).json.users;
    assert.ok(list.some((u: any) => u.email === 'new.player@example.com' && u.status === 'active'));
  });

  it('can make an administrator', async () => {
    const r = await admin.post('/api/admin/users', { email: 'second.admin@example.com', password: 'another-long-password', role: 'admin' });
    assert.equal(r.json.user.role, 'admin');
    const d = await admin.post('/api/admin/users', { email: 'plain.player@example.com', password: 'another-long-password' });
    assert.equal(d.json.user.role, 'user');
  });

  it('refuses an address that is taken, a bad address and a weak password', async () => {
    assert.equal((await admin.post('/api/admin/users', { email: 'admin@example.com', password: 'a-long-enough-password' })).json.error, 'email_taken');
    assert.equal((await admin.post('/api/admin/users', { email: 'nope', password: 'a-long-enough-password' })).json.error, 'invalid_email');
    assert.equal((await admin.post('/api/admin/users', { email: 'weak@example.com', password: 'short' })).json.error, 'weak_password');
  });

  it('is for administrators only', async () => {
    const plain = await app.client();
    assert.equal((await plain.post('/api/admin/users', { email: 'x@example.com', password: 'a-long-enough-password' })).status, 401);
    const u = await admin.post('/api/admin/users', { email: 'plain.user@example.com', password: 'a-long-enough-password' });
    assert.equal(u.status, 201);
    const c = app.client();
    await c.post('/api/auth/login', { email: 'plain.user@example.com', password: 'a-long-enough-password' });
    assert.equal((await c.post('/api/admin/users', { email: 'y@example.com', password: 'a-long-enough-password' })).status, 403);
  });
});
