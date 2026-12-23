import { createReadStream, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly extra?: Record<string, unknown>,
  ) {
    super(code);
  }
}

export class Ctx {
  readonly url: URL;
  readonly cookies: Record<string, string>;
  readonly ip: string;
  params: Record<string, string> = {};
  body: unknown = undefined;
  private readonly setCookies: string[] = [];

  constructor(
    readonly req: IncomingMessage,
    readonly res: ServerResponse,
    trustProxy: boolean,
  ) {
    this.url = new URL(req.url ?? '/', 'http://localhost');
    this.cookies = parseCookies(req.headers.cookie);
    this.ip = clientIp(req, trustProxy);
  }

  setCookie(value: string) {
    this.setCookies.push(value);
  }

  json(status: number, data: unknown) {
    if (this.res.headersSent) return;
    const payload = JSON.stringify(data);
    this.res.statusCode = status;
    this.res.setHeader('Content-Type', 'application/json; charset=utf-8');
    this.res.setHeader('Content-Length', Buffer.byteLength(payload));
    if (this.setCookies.length) this.res.setHeader('Set-Cookie', this.setCookies);
    this.res.end(payload);
  }

  /** A binary answer (a picture). */
  bytes(status: number, data: Uint8Array, contentType: string, headers: Record<string, string> = {}) {
    if (this.res.headersSent) return;
    this.res.statusCode = status;
    this.res.setHeader('Content-Type', contentType);
    this.res.setHeader('Content-Length', data.byteLength);
    for (const [k, v] of Object.entries(headers)) this.res.setHeader(k, v);
    this.res.end(data);
  }

  /** A redirect (a sign-in coming back from Google ends in one). */
  redirect(location: string, status = 302) {
    if (this.res.headersSent) return;
    this.res.statusCode = status;
    this.res.setHeader('Location', location);
    if (this.setCookies.length) this.res.setHeader('Set-Cookie', this.setCookies);
    this.res.end();
  }

  empty(status = 204) {
    if (this.res.headersSent) return;
    this.res.statusCode = status;
    if (this.setCookies.length) this.res.setHeader('Set-Cookie', this.setCookies);
    this.res.end();
  }

  /** JSON object body (400 when it is not an object). */
  object(): Record<string, unknown> {
    if (typeof this.body !== 'object' || this.body === null || Array.isArray(this.body)) {
      throw new HttpError(400, 'invalid_body');
    }
    return this.body as Record<string, unknown>;
  }
}

export type Handler = (ctx: Ctx) => Promise<void> | void;

interface Route {
  method: string;
  segments: string[];
  handler: Handler;
}

export class Router {
  private readonly routes: Route[] = [];

  add(method: string, path: string, handler: Handler) {
    this.routes.push({ method, segments: path.split('/').filter(Boolean), handler });
  }

  match(method: string, pathname: string): { handler: Handler; params: Record<string, string> } | 'method' | null {
    const parts = pathname.split('/').filter(Boolean);
    let pathMatched = false;
    for (const r of this.routes) {
      if (r.segments.length !== parts.length) continue;
      const params: Record<string, string> = {};
      let ok = true;
      for (let i = 0; i < parts.length; i++) {
        const seg = r.segments[i]!;
        if (seg.startsWith(':')) {
          try {
            params[seg.slice(1)] = decodeURIComponent(parts[i]!);
          } catch {
            ok = false;
            break;
          }
        } else if (seg !== parts[i]) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      pathMatched = true;
      if (r.method === method) return { handler: r.handler, params };
    }
    return pathMatched ? 'method' : null;
  }
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (!k || k in out) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function clientIp(req: IncomingMessage, trustProxy: boolean): string {
  if (trustProxy) {
    const cf = req.headers['cf-connecting-ip'];
    if (typeof cf === 'string' && cf) return cf.trim();
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff) return xff.split(',')[0]!.trim();
  }
  return req.socket.remoteAddress ?? 'unknown';
}

export async function readJsonBody(req: IncomingMessage, limit = 1_000_000): Promise<unknown> {
  const type = req.headers['content-type'] ?? '';
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    // Past the limit keep reading (and discarding) so the client still receives the 413,
    // but give up on the connection if someone keeps streaming.
    if (size > limit * 8) {
      req.destroy();
      throw new HttpError(413, 'too_large');
    }
    if (size <= limit) chunks.push(chunk as Buffer);
  }
  if (size > limit) throw new HttpError(413, 'too_large');
  if (size === 0) return {};
  if (!/^application\/json\b/i.test(type)) throw new HttpError(415, 'unsupported_media_type');
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'invalid_json');
  }
}

/** Browsers always send Origin on cross-site POSTs; reject it unless it is this site. */
export function checkOrigin(req: IncomingMessage, baseUrl: string, trustProxy: boolean) {
  const origin = req.headers.origin;
  if (!origin) return;
  let host: string;
  try {
    host = new URL(origin).host;
  } catch {
    throw new HttpError(403, 'bad_origin');
  }
  const allowed = new Set<string>([new URL(baseUrl).host]);
  if (typeof req.headers.host === 'string') allowed.add(req.headers.host);
  if (trustProxy && typeof req.headers['x-forwarded-host'] === 'string') {
    allowed.add(req.headers['x-forwarded-host'].split(',')[0]!.trim());
  }
  if (!allowed.has(host)) throw new HttpError(403, 'bad_origin');
}

export function securityHeaders(res: ServerResponse, secure: boolean) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  );
  if (secure) res.setHeader('Strict-Transport-Security', 'max-age=15552000');
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.map': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

/** Serves the built web app. Unknown paths without a file extension fall back to index.html (SPA routing). */
export function serveStatic(webDir: string, ctx: Ctx): boolean {
  const { req, res } = ctx;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.end();
    return true;
  }
  let pathname: string;
  try {
    pathname = decodeURIComponent(ctx.url.pathname);
  } catch {
    res.statusCode = 400;
    res.end();
    return true;
  }
  if (pathname.includes('\0')) {
    res.statusCode = 400;
    res.end();
    return true;
  }

  const root = resolve(webDir);
  let file = resolve(join(root, pathname));
  if (file !== root && !file.startsWith(root + sep)) {
    res.statusCode = 403;
    res.end();
    return true;
  }

  let stat = safeStat(file);
  if (stat?.isDirectory()) {
    file = join(file, 'index.html');
    stat = safeStat(file);
  }
  if (!stat?.isFile()) {
    if (extname(pathname)) {
      res.statusCode = 404;
      res.end();
      return true;
    }
    file = join(root, 'index.html');
    stat = safeStat(file);
    if (!stat?.isFile()) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Web app is not built (missing index.html).');
      return true;
    }
  }

  const ext = extname(file).toLowerCase();
  res.statusCode = 200;
  res.setHeader('Content-Type', MIME[ext] ?? 'application/octet-stream');
  res.setHeader('Content-Length', stat.size);
  res.setHeader(
    'Cache-Control',
    pathname.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable'
      : pathname.startsWith('/fonts/')
        ? 'public, max-age=604800'
        : 'no-cache',
  );
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
  return true;
}

function safeStat(file: string) {
  try {
    return statSync(file);
  } catch {
    return null;
  }
}
