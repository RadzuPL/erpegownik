import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';

const SCRYPT_N = 32768;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEYLEN = 64;
const MAXMEM = 128 * SCRYPT_N * SCRYPT_R * 2;

function derive(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCb(password.normalize('NFKC'), salt, KEYLEN, { N: n, r, p, maxmem: MAXMEM }, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
}

/**
 * Stored in place of a password hash for an account that signs in with Google only. It is not in the scrypt format, so
 * no password can ever match it; the "forgot password" link is the way to give such an account a password.
 */
export const NO_PASSWORD = '!no-password';

/** Format: scrypt$N$r$p$salt(base64)$hash(base64) so parameters can be raised later. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, SCRYPT_N, SCRYPT_R, SCRYPT_P);
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, salt, hash] = parts as [string, string, string, string, string, string];
  const expected = Buffer.from(hash, 'base64');
  const actual = await derive(password, Buffer.from(salt, 'base64'), Number(n), Number(r), Number(p));
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

let dummyHash: Promise<string> | null = null;
/** Burns the same time as a real check, so unknown e-mails are not distinguishable by response time. */
export async function verifyDummy(password: string): Promise<void> {
  dummyHash ??= hashPassword('chronomancer-dummy-password');
  await verifyPassword(password, await dummyHash);
}

export const newToken = (): string => randomBytes(32).toString('base64url');
export const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');

/** Sliding-window limiter kept in memory (fine for a single instance). */
export class RateLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly timer: NodeJS.Timeout;

  constructor() {
    this.timer = setInterval(() => this.sweep(), 10 * 60 * 1000);
    this.timer.unref();
  }

  /** Returns true when the action is allowed (and records it). */
  allow(key: string, max: number, windowMs: number): boolean {
    const now = Date.now();
    const recent = (this.hits.get(key) ?? []).filter((t) => t > now - windowMs);
    if (recent.length >= max) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    return true;
  }

  private sweep() {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    for (const [k, v] of this.hits) {
      const recent = v.filter((t) => t > cutoff);
      if (recent.length === 0) this.hits.delete(k);
      else this.hits.set(k, recent);
    }
  }

  close() {
    clearInterval(this.timer);
  }
}
