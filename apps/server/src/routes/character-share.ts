import { characterName, sanitizeValues } from '@chronomancer/engine';
import { limit, HOUR, type App } from '../context';
import { nowIso, one, run, type CharacterRow } from '../db';
import { HttpError, type Ctx, type Router } from '../http';
import { newToken } from '../security';
import { requireUser } from '../session';

type Kind = 'snapshot' | 'live';

interface LinkRow {
  token: string;
  character_id: string;
  kind: Kind;
  template_id: string | null;
  template_version: number | null;
  data: string | null;
  taken_at: string | null;
  created_at: string;
}

const kindOf = (v: unknown): Kind => {
  if (v === 'snapshot' || v === 'live') return v;
  throw new HttpError(400, 'invalid_kind');
};

/**
 * The links to a sheet (`/v/<token>`), read only, both drawn as the sheet a GM sees (the real sheet, without the notes and the
 * settings). The owner makes up to two per sheet: a `snapshot` (the typed values taken when the link is made or refreshed, the link
 * stays the same) and a `live` one (always the sheet as it is now). Turning a link off kills its token for good; a new one is a new
 * token. Anybody with the link reads it, signed in or not; an unknown, turned-off or deleted link answers 404 like a missing one.
 * Never in what a link shows: the notes, the settings (where the rolls go), the name or the e-mail of the account.
 */
export function registerCharacterShareRoutes(r: Router, app: App) {
  const owned = (ctx: Ctx): CharacterRow => {
    const user = requireUser(app, ctx);
    const c = one<CharacterRow>(app.db, 'SELECT * FROM characters WHERE id = ? AND owner_id = ?', ctx.params['id'] ?? '', user.id);
    if (!c) throw new HttpError(404, 'not_found');
    return c;
  };

  const linkOf = (cardId: string, kind: Kind) => one<LinkRow>(app.db, 'SELECT * FROM character_links WHERE character_id = ? AND kind = ?', cardId, kind);

  /** What the owner sees: both links, when the snapshot was taken, and whether the sheet has been saved since. */
  const view = (c: CharacterRow) => {
    const snap = linkOf(c.id, 'snapshot');
    const live = linkOf(c.id, 'live');
    return {
      links: {
        snapshot: snap ? { token: snap.token, takenAt: snap.taken_at, createdAt: snap.created_at, outdated: (snap.taken_at ?? '') < c.updated_at } : null,
        live: live ? { token: live.token, createdAt: live.created_at } : null,
      },
    };
  };

  const snapshot = (c: CharacterRow): { values: string; templateVersion: number } => {
    const loaded = app.catalog.templates.get(c.template_id);
    if (!loaded) throw new HttpError(409, 'template_missing');
    const { values } = sanitizeValues(loaded.template, JSON.parse(c.data) as unknown);
    return { values: JSON.stringify(values), templateVersion: loaded.template.version };
  };

  r.add('GET', '/api/characters/:id/links', (ctx) => {
    ctx.json(200, view(owned(ctx)));
  });

  r.add('POST', '/api/characters/:id/links', (ctx) => {
    const c = owned(ctx);
    limit(app, `write:${c.owner_id}`, 600, HOUR);
    const kind = kindOf(ctx.object()['kind']);
    if (linkOf(c.id, kind)) throw new HttpError(409, 'already_shared');
    const now = nowIso();
    if (kind === 'snapshot') {
      const snap = snapshot(c);
      run(app.db, 'INSERT INTO character_links (token, character_id, kind, template_id, template_version, data, taken_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', newToken(), c.id, kind, c.template_id, snap.templateVersion, snap.values, now, now);
    } else {
      run(app.db, 'INSERT INTO character_links (token, character_id, kind, created_at) VALUES (?, ?, ?, ?)', newToken(), c.id, kind, now);
    }
    ctx.json(201, view(c));
  });

  /** Takes the snapshot again from the sheet as it is now; the link stays the same. */
  r.add('PUT', '/api/characters/:id/links/snapshot', (ctx) => {
    const c = owned(ctx);
    limit(app, `write:${c.owner_id}`, 600, HOUR);
    if (!linkOf(c.id, 'snapshot')) throw new HttpError(404, 'not_found');
    const snap = snapshot(c);
    run(app.db, "UPDATE character_links SET data = ?, template_id = ?, template_version = ?, taken_at = ? WHERE character_id = ? AND kind = 'snapshot'", snap.values, c.template_id, snap.templateVersion, nowIso(), c.id);
    ctx.json(200, view(c));
  });

  r.add('DELETE', '/api/characters/:id/links/:kind', (ctx) => {
    const c = owned(ctx);
    run(app.db, 'DELETE FROM character_links WHERE character_id = ? AND kind = ?', c.id, kindOf(ctx.params['kind']));
    ctx.json(200, view(c));
  });

  /** The row of a public link and the sheet behind it; 404 for an unknown token. */
  const open = (ctx: Ctx) => {
    limit(app, `shared:ip:${ctx.ip}`, 300, HOUR);
    ctx.res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    const token = ctx.params['token'] ?? '';
    const link = token.length >= 20 ? one<LinkRow>(app.db, 'SELECT * FROM character_links WHERE token = ?', token) : undefined;
    const card = link ? one<CharacterRow & { avatar_at: string | null }>(app.db, 'SELECT *, (SELECT updated_at FROM character_avatars a WHERE a.character_id = characters.id) AS avatar_at FROM characters WHERE id = ?', link.character_id) : undefined;
    if (!link || !card) throw new HttpError(404, 'not_found');
    return { link, card };
  };

  /**
   * The public side: the sheet with its template and labels, so that a visitor (who may not read `/api/templates`) can draw it.
   * A snapshot brings its stored values, a live link the values of now; the picture is the sheet's picture of now in both.
   */
  r.add('GET', '/api/shared/:token', (ctx) => {
    const { link, card } = open(ctx);
    const templateId = link.kind === 'snapshot' ? (link.template_id ?? card.template_id) : card.template_id;
    const loaded = app.catalog.templates.get(templateId);
    if (!loaded) throw new HttpError(404, 'not_found');
    const raw = JSON.parse(link.kind === 'snapshot' ? (link.data ?? '{}') : card.data) as unknown;
    const { values } = sanitizeValues(loaded.template, raw);
    let system: { name: Record<string, string>; variant: Record<string, string> } | null = null;
    for (const s of app.catalog.systems) {
      const v = s.variants.find((x) => x.templateId === templateId);
      if (v) system = { name: s.name, variant: v.name };
    }
    ctx.json(200, {
      character: { name: characterName(values), templateId, values, live: link.kind === 'live', takenAt: link.taken_at, avatarVersion: card.avatar_at ?? null },
      template: loaded.template,
      labels: loaded.labels,
      system,
    });
  });

  r.add('GET', '/api/shared/:token/avatar', (ctx) => {
    const { card } = open(ctx);
    const pic = one<{ mime: string; data: Uint8Array; updated_at: string }>(app.db, 'SELECT mime, data, updated_at FROM character_avatars WHERE character_id = ?', card.id);
    if (!pic) throw new HttpError(404, 'not_found');
    const etag = `"${pic.updated_at}"`;
    const headers = { ETag: etag, 'Cache-Control': 'private, no-cache' };
    if (ctx.req.headers['if-none-match'] === etag) return ctx.bytes(304, new Uint8Array(), pic.mime, headers);
    ctx.bytes(200, pic.data, pic.mime, headers);
  });
}
