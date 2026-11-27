import { randomUUID } from 'node:crypto';
import { HOUR, limit, type App } from '../context';
import { all, nowIso, one, run, type UserRow } from '../db';
import { HttpError, type Router } from '../http';
import { newToken, sha256 } from '../security';
import { requireUser } from '../session';
import { readEnum, readInt, readText } from '../validate';

/** Every token starts with this, so that a leaked one is recognisable (secret scanners look for such prefixes). */
export const TOKEN_PREFIX = 'erp_';
/** How many tokens one account may hold, and how many entries of "what the agents did" it keeps. */
export const MAX_TOKENS = 10;
export const MAX_EVENTS = 200;
/** What a token is valid for when the request says nothing about it. "No expiry" has to be asked for (`days: null`), as the page of the app does. */
export const DEFAULT_TOKEN_DAYS = 90;

export type TokenScope = 'read' | 'write';
export const TOKEN_SCOPES: readonly TokenScope[] = ['read', 'write'];

export interface AgentAuth {
  user: UserRow;
  tokenId: string;
  tokenName: string;
  scope: TokenScope;
}

type TokenJoin = UserRow & { tok_id: string; tok_name: string; tok_scope: TokenScope; tok_expires: string | null };

/**
 * The account behind an `Authorization: Bearer erp_...` header, or null (no header, a wrong, expired or revoked token, an account that
 * is not active). Only the SHA-256 of a token is stored, so a copy of the database holds nothing that can be presented.
 */
export function authenticateAgent(app: App, header: string | undefined): AgentAuth | null {
  const m = /^Bearer\s+(\S{20,100})$/i.exec(header ?? '');
  const token = m?.[1];
  if (!token || !token.startsWith(TOKEN_PREFIX)) return null;
  const row = one<TokenJoin>(
    app.db,
    `SELECT u.*, t.id AS tok_id, t.name AS tok_name, t.scope AS tok_scope, t.expires_at AS tok_expires
     FROM api_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ?`,
    sha256(token),
  );
  if (!row || row.status !== 'active') return null;
  const now = nowIso();
  if (row.tok_expires !== null && row.tok_expires <= now) return null;
  run(app.db, 'UPDATE api_tokens SET last_used_at = ? WHERE id = ?', now, row.tok_id);
  const { tok_id, tok_name, tok_scope, tok_expires: _expires, ...user } = row;
  return { user: user as UserRow, tokenId: tok_id, tokenName: tok_name, scope: tok_scope };
}

/** What an agent did, for the person to read on the account page. Kept short; the oldest entries go. */
export function logAgentEvent(app: App, auth: AgentAuth, tool: string, summary: string): void {
  run(app.db, 'INSERT INTO api_events (user_id, token_name, at, tool, summary) VALUES (?, ?, ?, ?, ?)', auth.user.id, auth.tokenName, nowIso(), tool, summary.slice(0, 300));
  run(
    app.db,
    `DELETE FROM api_events WHERE user_id = ? AND id <= COALESCE((SELECT id FROM api_events WHERE user_id = ? ORDER BY id DESC LIMIT 1 OFFSET ?), 0)`,
    auth.user.id,
    auth.user.id,
    MAX_EVENTS,
  );
}

/** The account page of the person's agents: tokens, what they did, and the imports that can still be taken back. Cookie sessions only. */
export function registerAgentRoutes(r: Router, app: App) {
  r.add('GET', '/api/agents', (ctx) => {
    const user = requireUser(app, ctx);
    const now = nowIso();
    const tokens = all<{ id: string; name: string; prefix: string; scope: TokenScope; created_at: string; expires_at: string | null; last_used_at: string | null }>(
      app.db,
      'SELECT id, name, prefix, scope, created_at, expires_at, last_used_at FROM api_tokens WHERE user_id = ? ORDER BY created_at DESC',
      user.id,
    );
    const events = all<{ at: string; token_name: string; tool: string; summary: string }>(
      app.db,
      'SELECT at, token_name, tool, summary FROM api_events WHERE user_id = ? ORDER BY id DESC LIMIT 50',
      user.id,
    );
    const imports = all<{ id: string; token_name: string; created_at: string; sessions: number }>(
      app.db,
      `SELECT b.id, b.token_name, b.created_at, COUNT(s.id) AS sessions
       FROM import_batches b JOIN sessions_log s ON s.import_batch = b.id
       WHERE b.user_id = ? GROUP BY b.id ORDER BY b.created_at DESC LIMIT 20`,
      user.id,
    );
    ctx.json(200, {
      tokens: tokens.map((t) => ({
        id: t.id,
        name: t.name,
        prefix: t.prefix,
        scope: t.scope,
        createdAt: t.created_at,
        expiresAt: t.expires_at,
        lastUsedAt: t.last_used_at,
        expired: t.expires_at !== null && t.expires_at <= now,
      })),
      events: events.map((e) => ({ at: e.at, token: e.token_name, tool: e.tool, summary: e.summary })),
      imports: imports.map((b) => ({ id: b.id, token: b.token_name, createdAt: b.created_at, sessions: b.sessions })),
      max: MAX_TOKENS,
    });
  });

  /** The token is in this answer once and nowhere else: the person copies it now or makes another. */
  r.add('POST', '/api/agents/tokens', (ctx) => {
    const user = requireUser(app, ctx);
    limit(app, `agent-token:${user.id}`, 20, HOUR);
    const b = ctx.object();
    const name = readText(b['name'], 40, 'invalid_name', { required: true });
    // a request that says nothing gets the safe token: read only, valid for 90 days; write and "no expiry" (`days: null`) are asked for
    const scope = readEnum(b['scope'], TOKEN_SCOPES, 'invalid_scope', 'read');
    const days = b['days'] === undefined ? DEFAULT_TOKEN_DAYS : readInt(b['days'], 1, 365, 'invalid_days');
    const count = one<{ n: number }>(app.db, 'SELECT COUNT(*) AS n FROM api_tokens WHERE user_id = ?', user.id)?.n ?? 0;
    if (count >= MAX_TOKENS) throw new HttpError(409, 'too_many');
    const token = TOKEN_PREFIX + newToken();
    const id = randomUUID();
    const now = new Date();
    const expiresAt = days === null ? null : new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
    run(
      app.db,
      'INSERT INTO api_tokens (id, user_id, name, token_hash, prefix, scope, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      id, user.id, name, sha256(token), token.slice(0, 10), scope, now.toISOString(), expiresAt,
    );
    ctx.json(201, { token, item: { id, name, prefix: token.slice(0, 10), scope, createdAt: now.toISOString(), expiresAt, lastUsedAt: null, expired: false } });
  });

  r.add('DELETE', '/api/agents/tokens/:id', (ctx) => {
    const user = requireUser(app, ctx);
    const res = run(app.db, 'DELETE FROM api_tokens WHERE id = ? AND user_id = ?', ctx.params['id'] ?? '', user.id);
    if (res.changes === 0) throw new HttpError(404, 'not_found');
    ctx.empty();
  });

  /** Takes back one import: the sessions it made go, nothing else does. */
  r.add('DELETE', '/api/agents/imports/:id', (ctx) => {
    const user = requireUser(app, ctx);
    const id = ctx.params['id'] ?? '';
    const batch = one<{ id: string }>(app.db, 'SELECT id FROM import_batches WHERE id = ? AND user_id = ?', id, user.id);
    if (!batch) throw new HttpError(404, 'not_found');
    const removed = run(app.db, 'DELETE FROM sessions_log WHERE import_batch = ? AND owner_id = ?', id, user.id).changes;
    run(app.db, 'DELETE FROM import_batches WHERE id = ?', id);
    ctx.json(200, { removed });
  });
}
