import { randomUUID } from 'node:crypto';
import { all, nowIso, one, run } from '../db';
import type { App } from '../context';
import { HttpError, type Ctx, type Router } from '../http';
import { notify } from '../notify';
import { requireUser } from '../session';
import { MAX_CHARACTERS_PER_USER } from './characters';

interface SlotRow {
  kind: string;
  character_id: string;
  set_at: string;
  name: string;
  template_id: string;
  owner_id: string;
  owner_name: string | null;
  avatar_at: string | null;
}

/** Does the name of a game system of the diary (typed by the person) name the same game as a system of the catalog? Compared without case, accents and punctuation; one containing the other is enough ("Vaesen" and "Vaesen. Mityczne istoty"). */
function sameSystem(diaryName: string, catalogNames: string[]): boolean {
  const norm = (x: string) =>
    x
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const a = norm(diaryName);
  if (a.length < 3) return false;
  return catalogNames.some((n) => {
    const b = norm(n);
    return b.length >= 3 && (a === b || a.includes(b) || b.includes(a));
  });
}

/**
 * The card of a campaign that all its members edit (a headquarters, a ship; the `shared` of a template says what kind it is). One place
 * per kind in a campaign. Only a game master of the campaign puts a card in, and only one of their own, so that there cannot be several
 * competing ones and a player's card cannot appear there without a game master agreeing: a player who made one sends a copy to the game
 * master (`POST /api/characters/:id/send`), who then puts that one in. What the members may do with it is decided in `access.ts`
 * (`editor`): read all of it and change its values (with the same check of `rev` as for their own cards). Anyone who is not a member of the
 * campaign gets 404, and so does a member who is not a game master when they try to change the place.
 */
export function registerSharedCardRoutes(r: Router, app: App) {
  const membership = (ctx: Ctx) => {
    const user = requireUser(app, ctx);
    const campaignId = ctx.params['id'] ?? '';
    const mine = one<{ role: 'player' | 'gm' }>(app.db, 'SELECT role FROM campaign_members WHERE campaign_id = ? AND user_id = ?', campaignId, user.id);
    if (!mine) throw new HttpError(404, 'not_found');
    return { user, campaignId, role: mine.role };
  };

  /** What a kind is called in both languages (the label `shared.name` of the template of a card of it). */
  const kindName = (templateId: string): { pl: string; en: string } => {
    const labels = app.catalog.templates.get(templateId)?.labels;
    return { pl: labels?.pl['shared.name'] ?? '', en: labels?.en['shared.name'] ?? '' };
  };

  r.add('GET', '/api/campaigns/:id/shared', (ctx) => {
    const { user, campaignId, role } = membership(ctx);
    const slots = all<SlotRow>(
      app.db,
      `SELECT s.kind, s.character_id, s.set_at, ch.name, ch.template_id, ch.owner_id, u.display_name AS owner_name,
              (SELECT updated_at FROM character_avatars a WHERE a.character_id = ch.id) AS avatar_at
       FROM campaign_shared_cards s JOIN characters ch ON ch.id = s.character_id LEFT JOIN users u ON u.id = ch.owner_id
       WHERE s.campaign_id = ? ORDER BY s.kind`,
      campaignId,
    );
    // the viewer's own cards of a kind that can be shared: a game master puts one of them in, a player sends a copy of it to a game master
    const mine = all<{ id: string; name: string; template_id: string }>(app.db, 'SELECT id, name, template_id FROM characters WHERE owner_id = ? ORDER BY name COLLATE NOCASE, id', user.id).flatMap((c) => {
      const kind = app.catalog.templates.get(c.template_id)?.template.shared;
      return kind ? [{ id: c.id, name: c.name, templateId: c.template_id, kind, kindName: kindName(c.template_id) }] : [];
    });
    // whom a copy can be sent to: the game masters of the campaign, never an e-mail address
    const gms = all<{ user_id: string; display_name: string | null; name: string }>(
      app.db,
      `SELECT m.user_id, u.display_name, m.name FROM campaign_members m JOIN users u ON u.id = m.user_id
       WHERE m.campaign_id = ? AND m.role = 'gm' AND m.user_id <> ? AND u.status = 'active' ORDER BY m.id`,
      campaignId,
      user.id,
    );
    // what a game master can make from here: a new card of every shared kind that the game system of the campaign has and that has no place taken yet
    const systemName = one<{ name: string }>(app.db, 'SELECT s.name FROM campaigns c JOIN systems s ON s.id = c.system_id WHERE c.id = ?', campaignId)?.name ?? '';
    const taken = new Set(slots.map((s) => s.kind));
    const creatable =
      role === 'gm'
        ? app.catalog.systems.flatMap((sys) => {
            if (!sameSystem(systemName, Object.values(sys.name))) return [];
            return sys.variants.flatMap((v) => {
              const kind = app.catalog.templates.get(v.templateId)?.template.shared;
              return kind && !taken.has(kind) ? [{ templateId: v.templateId, kind, kindName: kindName(v.templateId) }] : [];
            });
          })
        : [];
    ctx.json(200, {
      myRole: role,
      creatable,
      slots: slots.map((s) => ({
        kind: s.kind,
        kindName: kindName(s.template_id),
        card: {
          id: s.character_id,
          name: s.name,
          templateId: s.template_id,
          avatarVersion: s.avatar_at,
          owner: s.owner_name ?? '',
          mine: s.owner_id === user.id,
          setAt: s.set_at,
        },
      })),
      candidates: mine,
      gms: gms.map((g) => ({ userId: g.user_id, name: g.display_name || g.name })),
    });
  });

  /** A game master puts one of their own cards in the place of its kind (it replaces the one that was there). */
  r.add('PUT', '/api/campaigns/:id/shared/:kind', (ctx) => {
    const { user, campaignId, role } = membership(ctx);
    if (role !== 'gm') throw new HttpError(404, 'not_found');
    const kind = ctx.params['kind'] ?? '';
    const id = ctx.object()['characterId'];
    if (typeof id !== 'string') throw new HttpError(400, 'invalid_body');
    const card = one<{ id: string; name: string; template_id: string }>(app.db, 'SELECT id, name, template_id FROM characters WHERE id = ? AND owner_id = ?', id, user.id);
    if (!card) throw new HttpError(404, 'not_found');
    if (app.catalog.templates.get(card.template_id)?.template.shared !== kind) throw new HttpError(400, 'wrong_kind');
    const before = one<{ character_id: string }>(app.db, 'SELECT character_id FROM campaign_shared_cards WHERE campaign_id = ? AND kind = ?', campaignId, kind)?.character_id;
    run(
      app.db,
      'INSERT INTO campaign_shared_cards (campaign_id, kind, character_id, set_at) VALUES (?, ?, ?, ?) ON CONFLICT (campaign_id, kind) DO UPDATE SET character_id = excluded.character_id, set_at = excluded.set_at',
      campaignId,
      kind,
      card.id,
      nowIso(),
    );
    if (before !== card.id) {
      const campaign = one<{ name: string }>(app.db, 'SELECT name FROM campaigns WHERE id = ?', campaignId)?.name ?? '';
      const others = all<{ user_id: string }>(app.db, 'SELECT user_id FROM campaign_members WHERE campaign_id = ? AND user_id IS NOT NULL AND user_id <> ?', campaignId, user.id);
      notify(app, others.map((m) => m.user_id), 'shared_card_set', { campaignId, campaign, card: card.name });
    }
    ctx.json(200, { ok: true });
  });

  /** A game master makes a new card of a shared kind (a Headquarters) and puts it in at once: the same as making it on *My sheets* and setting it. */
  r.add('POST', '/api/campaigns/:id/shared/:kind/create', (ctx) => {
    const { user, campaignId, role } = membership(ctx);
    if (role !== 'gm') throw new HttpError(404, 'not_found');
    const kind = ctx.params['kind'] ?? '';
    const body = ctx.object();
    const templateId = body['templateId'];
    const loaded = typeof templateId === 'string' ? app.catalog.templates.get(templateId) : undefined;
    if (!loaded) throw new HttpError(400, 'unknown_template');
    if (loaded.template.shared !== kind) throw new HttpError(400, 'wrong_kind');
    const rawName = typeof body['name'] === 'string' ? body['name'].trim() : '';
    if (rawName.length > 80) throw new HttpError(400, 'invalid_body');
    // a second click, or a second window, must not leave an orphan card behind: replacing is done with the card of one's own (PUT)
    if (one(app.db, 'SELECT 1 FROM campaign_shared_cards WHERE campaign_id = ? AND kind = ?', campaignId, kind)) throw new HttpError(409, 'slot_taken');
    const count = one<{ n: number }>(app.db, 'SELECT COUNT(*) AS n FROM characters WHERE owner_id = ?', user.id)?.n ?? 0;
    if (count >= MAX_CHARACTERS_PER_USER) throw new HttpError(409, 'character_limit');
    const id = randomUUID();
    const now = nowIso();
    run(
      app.db,
      'INSERT INTO characters (id, owner_id, template_id, template_version, name, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      id,
      user.id,
      loaded.template.id,
      loaded.template.version,
      rawName,
      JSON.stringify(rawName ? { name: rawName } : {}),
      now,
      now,
    );
    run(app.db, 'INSERT INTO campaign_shared_cards (campaign_id, kind, character_id, set_at) VALUES (?, ?, ?, ?)', campaignId, kind, id, now);
    const campaign = one<{ name: string }>(app.db, 'SELECT name FROM campaigns WHERE id = ?', campaignId)?.name ?? '';
    const others = all<{ user_id: string }>(app.db, 'SELECT user_id FROM campaign_members WHERE campaign_id = ? AND user_id IS NOT NULL AND user_id <> ?', campaignId, user.id);
    notify(app, others.map((m) => m.user_id), 'shared_card_set', { campaignId, campaign, card: rawName });
    ctx.json(201, { id });
  });

  /** A game master takes the card out of the campaign; the card stays with its owner. */
  r.add('DELETE', '/api/campaigns/:id/shared/:kind', (ctx) => {
    const { campaignId, role } = membership(ctx);
    if (role !== 'gm') throw new HttpError(404, 'not_found');
    const { changes } = run(app.db, 'DELETE FROM campaign_shared_cards WHERE campaign_id = ? AND kind = ?', campaignId, ctx.params['kind'] ?? '');
    if (changes === 0) throw new HttpError(404, 'not_found');
    ctx.empty();
  });
}
