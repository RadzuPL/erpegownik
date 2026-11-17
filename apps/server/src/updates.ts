/**
 * Is there a newer release of Erpegownik? Asks GitHub's public API for the latest release of the repository and compares
 * its tag with the running version.
 *
 * What leaves the server is one anonymous GET (the server's own address, the name of the program and its version): no
 * account, no user data. Nothing is downloaded or installed: a container is updated by pulling the new image on the host.
 * A build without a release number (`dev`, a local one) is never compared and never contacts anybody.
 */

export const RELEASES_REPO = 'RadzuPL/erpegownik';

const API = `https://api.github.com/repos/${RELEASES_REPO}/releases/latest`;
const TIMEOUT_MS = 8000;
const MAX_BODY = 256 * 1024;
const EVERY_MS = 6 * 60 * 60 * 1000;
const FIRST_MS = 30 * 1000;
const RATE_LIMIT_PAUSE_MS = 60 * 60 * 1000;
const MANUAL_GAP_MS = 10 * 1000;

export type UpdateError = 'rate_limited' | 'unreachable' | 'bad_response';

export interface UpdateStatus {
  /** False when the administrator switched the check off (UPDATE_CHECK=false). */
  enabled: boolean;
  current: string;
  /** The running version is a release number, so it can be compared (a `dev` build cannot). */
  comparable: boolean;
  latest: string | null;
  available: boolean;
  /** Page of the latest release. */
  url: string | null;
  checkedAt: string | null;
  error: UpdateError | null;
}

export type FetchLike = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}>;

const TAG = /^v?(\d+)\.(\d+)\.(\d+)$/;

/** `1.2.3` or `v1.2.3` as three numbers, or null for anything else. */
export function parseVersion(text: string): [number, number, number] | null {
  const m = TAG.exec(text.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Positive when `a` is newer than `b`. */
export function compareVersions(a: [number, number, number], b: [number, number, number]): number {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i]! - b[i]!;
  return 0;
}

export class UpdateChecker {
  private latest: { tag: string; url: string } | null = null;
  private checkedAt: string | null = null;
  private error: UpdateError | null = null;
  private etag: string | null = null;
  private lastAttempt = 0;
  private pausedUntil = 0;
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<void> | null = null;

  constructor(
    private readonly current: string,
    private readonly enabled: boolean,
    private readonly doFetch: FetchLike = (url, init) => fetch(url, init) as ReturnType<FetchLike>,
    private readonly now: () => number = Date.now,
  ) {}

  private get comparable(): boolean {
    return parseVersion(this.current) !== null;
  }

  status(): UpdateStatus {
    const cur = parseVersion(this.current);
    const lat = this.latest ? parseVersion(this.latest.tag) : null;
    return {
      enabled: this.enabled,
      current: this.current,
      comparable: cur !== null,
      latest: this.latest ? this.latest.tag.replace(/^v/, '') : null,
      available: cur !== null && lat !== null && compareVersions(lat, cur) > 0,
      url: this.latest?.url ?? null,
      checkedAt: this.checkedAt,
      error: this.error,
    };
  }

  /** Starts the checks in the background: the first one soon, then every six hours. Does nothing when there is nobody to ask. */
  start(): void {
    if (!this.enabled || !this.comparable || this.timer) return;
    const tick = (after: number) => {
      this.timer = setTimeout(() => {
        void this.check().finally(() => tick(this.now() < this.pausedUntil ? this.pausedUntil - this.now() : EVERY_MS));
      }, after);
      this.timer.unref();
    };
    tick(FIRST_MS);
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** The "check now" button: asks at once, but not more than once in ten seconds and not while GitHub told us to wait. */
  async checkNow(): Promise<UpdateStatus> {
    if (this.now() - this.lastAttempt >= MANUAL_GAP_MS && this.now() >= this.pausedUntil) await this.check();
    return this.status();
  }

  async check(): Promise<void> {
    if (!this.enabled || !this.comparable) return;
    if (this.running) return this.running;
    this.running = this.ask().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async ask(): Promise<void> {
    this.lastAttempt = this.now();
    const ctl = new AbortController();
    const timeout = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const headers: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'User-Agent': `erpegownik/${this.current}`,
        'X-GitHub-Api-Version': '2022-11-28',
      };
      if (this.etag) headers['If-None-Match'] = this.etag;
      const res = await this.doFetch(API, { headers, signal: ctl.signal });
      if (res.status === 304) {
        this.checkedAt = new Date(this.now()).toISOString();
        this.error = null;
        return;
      }
      if (res.status === 403 || res.status === 429) {
        this.error = 'rate_limited';
        this.pausedUntil = this.now() + RATE_LIMIT_PAUSE_MS;
        return;
      }
      if (res.status !== 200) {
        this.error = res.status >= 500 ? 'unreachable' : 'bad_response';
        return;
      }
      const text = await res.text();
      if (text.length > MAX_BODY) {
        this.error = 'bad_response';
        return;
      }
      let body: unknown;
      try {
        body = JSON.parse(text);
      } catch {
        this.error = 'bad_response';
        return;
      }
      const o = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
      const tag = typeof o['tag_name'] === 'string' ? o['tag_name'] : '';
      if (parseVersion(tag) === null) {
        this.error = 'bad_response';
        return;
      }
      // a draft or a pre-release is not an update
      if (o['draft'] === true || o['prerelease'] === true) {
        this.checkedAt = new Date(this.now()).toISOString();
        this.error = null;
        return;
      }
      const html = typeof o['html_url'] === 'string' && o['html_url'].startsWith(`https://github.com/${RELEASES_REPO}/`) ? o['html_url'] : `https://github.com/${RELEASES_REPO}/releases`;
      this.latest = { tag, url: html };
      this.etag = res.headers.get('etag');
      this.checkedAt = new Date(this.now()).toISOString();
      this.error = null;
    } catch {
      this.error = 'unreachable';
    } finally {
      clearTimeout(timeout);
    }
  }
}
