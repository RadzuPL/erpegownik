import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp, type RunningApp } from '../src/app';
import { ensureAdmin } from '../src/bootstrap';
import { loadCatalog } from '../src/catalog';
import { loadConfig } from '../src/config';
import { one, openDb, run } from '../src/db';
import type { DiceBotApi } from '../src/dicebot';
import type { DiscordApi } from '../src/discord';
import type { GoogleApi } from '../src/google';
import type { MailMessage, Mailer } from '../src/mailer';
import type { PictureFetcher } from '../src/picture-import';
import { RateLimiter } from '../src/security';
import type { LoadMonitor } from '../src/sysload';
import type { UpdateChecker } from '../src/updates';
import type { Rng } from '@chronomancer/engine';

export const TEMPLATES_DIR = join(fileURLToPath(new URL('.', import.meta.url)), '../../../templates');

export class CaptureMailer implements Mailer {
  sent: MailMessage[] = [];
  constructor(readonly enabled = true) {}
  async send(msg: MailMessage) {
    this.sent.push(msg);
  }
  /** Token from the newest message to `to`. */
  tokenFor(to: string): string {
    const msg = [...this.sent].reverse().find((m) => m.to === to);
    const m = msg?.text.match(/token=([^\s&]+)/);
    if (!m) throw new Error(`no mail with a token for ${to}`);
    return decodeURIComponent(m[1]!);
  }
}

let ipCounter = 0;
const nextIp = () => {
  ipCounter++;
  return `10.${(ipCounter >> 8) & 255}.${ipCounter & 255}.1`;
};

/** Every client has its own fake IP (TRUST_PROXY is on in tests), so per-IP rate limits do not couple tests. */
export class Client {
  cookie = '';
  constructor(
    private readonly base: string,
    readonly ip: string = nextIp(),
  ) {}

  async req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await fetch(this.base + path, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(this.cookie ? { cookie: this.cookie } : {}),
        'x-forwarded-for': this.ip,
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      redirect: 'manual',
    });
    for (const sc of res.headers.getSetCookie()) {
      const pair = sc.split(';')[0]!;
      const [name, value] = [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)];
      this.cookie = value === '' ? '' : `${name}=${value}`;
    }
    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      /* not JSON */
    }
    return { status: res.status, json, text, headers: res.headers };
  }
  get = (p: string) => this.req('GET', p);
  post = (p: string, b: unknown = {}) => this.req('POST', p, b);
  put = (p: string, b: unknown) => this.req('PUT', p, b);
  del = (p: string) => this.req('DELETE', p);
}

export interface TestApp {
  url: string;
  mailer: CaptureMailer;
  running: RunningApp;
  webDir: string;
  dir: string;
  client(): Client;
  /** Logged-in admin client. */
  admin(): Promise<Client>;
  /**
   * Registers, activates through the e-mailed link and logs in. The two welcome notifications a new account gets are removed again, so
   * that the tests of other things can count the notifications they cause; `newcomer` keeps them.
   */
  user(email: string, password?: string): Promise<Client>;
  /** The same as `user`, with the welcome notifications left in place. */
  newcomer(email: string, password?: string): Promise<Client>;
  close(): Promise<void>;
}

export async function startApp(opts: { mail?: boolean; env?: Record<string, string>; google?: GoogleApi; discord?: DiscordApi; dicebot?: DiceBotApi; fetchPicture?: PictureFetcher; load?: Pick<LoadMonitor, 'snapshot'>; updates?: UpdateChecker; rng?: Rng; deliveryWaitMs?: number } = {}): Promise<TestApp> {
  const dir = mkdtempSync(join(tmpdir(), 'chronomancer-test-'));
  const webDir = join(dir, 'web');
  mkdirSync(join(webDir, 'assets'), { recursive: true });
  writeFileSync(join(webDir, 'index.html'), '<!doctype html><title>Erpegownik</title><div id="root"></div>');
  writeFileSync(join(webDir, 'assets', 'app.js'), 'console.log("app")');
  writeFileSync(join(dir, 'secret.txt'), 'top secret');

  const config = loadConfig({
    DATA_DIR: join(dir, 'data'),
    WEB_DIR: webDir,
    BASE_URL: 'http://chronomancer.test',
    TRUST_PROXY: 'true',
    TEMPLATES_DIR,
    ...opts.env,
  });
  mkdirSync(config.dataDir, { recursive: true });
  const db = openDb(config.dbFile);
  const mailer = new CaptureMailer(opts.mail ?? true);
  await ensureAdmin(db, 'admin@example.com', 'admin-password-123');
  const running = createApp({
    config,
    db,
    catalog: loadCatalog(TEMPLATES_DIR),
    mailer,
    limiter: new RateLimiter(),
    google: opts.google,
    discord: opts.discord,
    dicebot: opts.dicebot,
    fetchPicture: opts.fetchPicture,
    load: opts.load,
    updates: opts.updates,
    rng: opts.rng,
    deliveryWaitMs: opts.deliveryWaitMs,
  });
  await new Promise<void>((resolve) => running.server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(running.server.address() as AddressInfo).port}`;

  const app: TestApp = {
    url,
    mailer,
    running,
    webDir,
    dir,
    client: () => new Client(url),
    async admin() {
      const c = new Client(url);
      const r = await c.post('/api/auth/login', { email: 'admin@example.com', password: 'admin-password-123' });
      if (r.status !== 200) throw new Error(`admin login failed: ${r.status}`);
      return c;
    },
    async newcomer(email, password = 'correct-horse-battery') {
      const c = new Client(url);
      await c.post('/api/auth/register', { email, password, locale: 'pl' });
      await c.post('/api/auth/activate', { token: mailer.tokenFor(email) });
      const r = await c.post('/api/auth/login', { email, password });
      if (r.status !== 200) throw new Error(`login failed: ${r.status} ${r.text}`);
      return c;
    },
    async user(email, password = 'correct-horse-battery') {
      const c = await app.newcomer(email, password);
      db.prepare("DELETE FROM notifications WHERE kind LIKE 'welcome\\_%' ESCAPE '\\' AND user_id = (SELECT id FROM users WHERE email = ?)").run(email);
      return c;
    },
    async close() {
      await running.close();
      db.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
  return app;
}

/** Links a Discord account to a user, as the "Connect Discord" flow does (only the id is kept). */
export function linkDiscord(app: TestApp, email: string, subject = '700000000000000001'): void {
  const user = one<{ id: string }>(app.running.app.db, 'SELECT id FROM users WHERE email = ?', email);
  if (!user) throw new Error(`no user ${email}`);
  run(app.running.app.db, "INSERT INTO identities (provider, subject, user_id, email, created_at) VALUES ('discord', ?, ?, '', ?)", subject, user.id, new Date().toISOString());
}
