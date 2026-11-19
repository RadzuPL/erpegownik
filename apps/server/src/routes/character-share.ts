import { characterName, sanitizeValues } from '@chronomancer/engine';
import { limit, HOUR, type App } from '../context';
import { nowIso, one, run, type CharacterRow } from '../db';
import { HttpError, type Ctx, type Router } from '../http';
import { newToken } from '../security';
import { requireUser } from '../session';

interface ShareRow {
  character_id: string;
  token: string;
  template_id: string;
  template_version: number;
  data: string;
  taken_at: string;
  created_at: string;
}

/**
 * The link to a read-only snapshot of a sheet (`/v/<token>`). The owner makes it, refreshes the snapshot (the link stays) and turns it
 * off (the link dies; a new one is a new token). The snapshot holds the typed values and nothing else: no notes, no settings (where
 * the rolls go), no picture, no name of the account. Anybody with the link reads it, signed in or not; an unknown, turned-off or
 * deleted link answers 404 like a missing one.
 */
export function registerCharacterShareRoutes(r: Router, app: App) {
  const owned = (ctx: Ctx): CharacterRow => {
    const user = requireUser(app, ctx);
    const c = one<CharacterRow>(app.db, 'SELECT * FROM characters WHERE id = ? AND owner_id = ?', ctx.params['id'] ?? '', user.id);
    if (!c) throw new HttpError(404, 'not_found');
    return c;
  };

  /** What the owner sees: the link, when the snapshot was taken, and whether the sheet has been saved since. */
  const view = (c: CharacterRow, s: ShareRow | undefined) =>
    s ? { share: { token: s.token, takenAt: s.taken_at, createdAt: s.created_at, outdated: c.updated_at > s.taken_at } } : { share: null };

  const snapshot = (c: CharacterRow): { values: string; templateVersion: number } => {
    const loaded = app.catalog.templates.get(c.template_id);
    if (!loaded) throw new HttpError(409, 'template_missing');
    const { values } = sanitizeValues(loaded.template, JSON.parse(c.data) as unknown);
    return { values: JSON.stringify(values), templateVersion: loaded.template.version };
  };

  const shareOf = (cardId: string) => one<ShareRow>(app.db, 'SELECT * FROM character_shares WHERE character_id = ?', cardId);

  r.add('GET', '/api/characters/:id/share', (ctx) => {
    const c = owned(ctx);
    ctx.json(200, view(c, shareOf(c.id)));
  });

  r.add('POST', '/api/characters/:id/share', (ctx) => {
    const c = owned(ctx);
    limit(app, `write:${c.owner_id}`, 600, HOUR);
    if (shareOf(c.id)) throw new HttpError(409, 'already_shared');
    const snap = snapshot(c);
    const now = nowIso();
    run(app.db, 'INSERT INTO character_shares (character_id, token, template_id, template_version, data, taken_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', c.id, newToken(), c.template_id, snap.templateVersion, snap.values, now, now);
    ctx.json(201, view(c, shareOf(c.id)));
  });

  /** Takes the snapshot again from the sheet as it is now; the link stays the same. */
  r.add('PUT', '/api/characters/:id/share', (ctx) => {
    const c = owned(ctx);
    limit(app, `write:${c.owner_id}`, 600, HOUR);
    if (!shareOf(c.id)) throw new HttpError(404, 'not_found');
    const snap = snapshot(c);
    run(app.db, 'UPDATE character_shares SET data = ?, template_id = ?, template_version = ?, taken_at = ? WHERE character_id = ?', snap.values, c.template_id, snap.templateVersion, nowIso(), c.id);
    ctx.json(200, view(c, shareOf(c.id)));
  });

  r.add('DELETE', '/api/characters/:id/share', (ctx) => {
    const c = owned(ctx);
    run(app.db, 'DELETE FROM character_shares WHERE character_id = ?', c.id);
    ctx.json(200, view(c, undefined));
  });

  /** The public side: the snapshot with its template, so that a visitor (who may not read `/api/templates`) can draw it. */
  r.add('GET', '/api/shared/:token', (ctx) => {
    limit(app, `shared:ip:${ctx.ip}`, 300, HOUR);
    ctx.res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    const token = ctx.params['token'] ?? '';
    const s = token.length >= 20 ? one<ShareRow>(app.db, 'SELECT * FROM character_shares WHERE token = ?', token) : undefined;
    const loaded = s ? app.catalog.templates.get(s.template_id) : undefined;
    if (!s || !loaded) throw new HttpError(404, 'not_found');
    const values = JSON.parse(s.data) as Record<string, unknown>;
    const name = characterName(values);
    ctx.json(200, {
      character: { name, templateId: s.template_id, values, takenAt: s.taken_at },
      template: loaded.template,
      labels: loaded.labels,
    });
  });
}
