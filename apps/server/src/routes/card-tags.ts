import { randomUUID } from 'node:crypto';
import type { App } from '../context';
import { all, nowIso, one, run, tx, type DB } from '../db';
import { HttpError, type Ctx, type Router } from '../http';
import { requireUser } from '../session';
import { readText } from '../validate';

/** The longest name of a tag, the most tags one account may have, the most tags on one sheet. */
export const MAX_TAG_NAME = 30;
export const MAX_TAGS_PER_USER = 100;
export const MAX_TAGS_PER_CARD = 20;

export interface CardTag {
  id: string;
  name: string;
}

/** The key that makes two spellings one tag: trimmed, spaces folded, lower-cased with the Polish letters (COLLATE NOCASE folds ASCII only). */
export const tagKey = (name: string): string => name.toLocaleLowerCase('pl');

const readTagName = (v: unknown): string => readText(v, MAX_TAG_NAME, 'invalid_tag', { required: true });

/** Every tag of `userId`, by name. */
export const tagsOf = (db: DB, userId: string): CardTag[] =>
  all<CardTag>(db, 'SELECT id, name FROM card_tags WHERE owner_id = ? ORDER BY name_key, id', userId);

/** The ids of the tags on each sheet of `userId` (a sheet with none is not in the map). */
export function tagsByCard(db: DB, userId: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const row of all<{ character_id: string; tag_id: string }>(
    db,
    `SELECT ct.character_id, ct.tag_id FROM character_tags ct
       JOIN card_tags t ON t.id = ct.tag_id
      WHERE t.owner_id = ? ORDER BY t.name_key, t.id`,
    userId,
  )) {
    const list = out.get(row.character_id);
    if (list) list.push(row.tag_id);
    else out.set(row.character_id, [row.tag_id]);
  }
  return out;
}

/** The campaigns each sheet of `userId` is put into (the sheet a member picked in `campaign_members`), by the name of the campaign. */
export function campaignsByCard(db: DB, userId: string): Map<string, { id: string; name: string }[]> {
  const out = new Map<string, { id: string; name: string }[]>();
  for (const row of all<{ character_id: string; id: string; name: string }>(
    db,
    `SELECT m.character_id, c.id, c.name FROM campaign_members m
       JOIN campaigns c ON c.id = m.campaign_id
       JOIN characters ch ON ch.id = m.character_id AND ch.owner_id = m.user_id
      WHERE m.user_id = ? AND m.character_id IS NOT NULL
      ORDER BY c.name COLLATE NOCASE, c.id`,
    userId,
  )) {
    const item = { id: row.id, name: row.name };
    const list = out.get(row.character_id);
    if (list) {
      if (!list.some((x) => x.id === item.id)) list.push(item);
    } else out.set(row.character_id, [item]);
  }
  return out;
}

/** The names of a list of tags, checked, by their key (the first spelling of a name wins); refuses more than a sheet may carry. */
export function readTagNames(raw: unknown): Map<string, string> {
  if (!Array.isArray(raw)) throw new HttpError(400, 'invalid_tag');
  const names = new Map<string, string>();
  for (const v of raw) {
    const name = readTagName(v);
    if (!names.has(tagKey(name))) names.set(tagKey(name), name);
  }
  if (names.size > MAX_TAGS_PER_CARD) throw new HttpError(409, 'tag_limit');
  return names;
}

/**
 * Leaves the sheet `cardId` of `userId` with exactly the tags named in `raw` (a list of names), making the tags the person has no
 * tag for yet; names that differ only in letter case are one tag. The caller has checked that the sheet is the person's own.
 * Answers the names of the tags the sheet had before. Shared by the page (`PUT /api/characters/:id/tags`) and the agents (MCP).
 */
export function setCardTags(db: DB, userId: string, cardId: string, raw: unknown): string[] {
  const names = readTagNames(raw);
  return tx(db, () => {
    const before = all<{ name: string }>(
      db,
      'SELECT t.name FROM character_tags ct JOIN card_tags t ON t.id = ct.tag_id WHERE ct.character_id = ? ORDER BY t.name_key',
      cardId,
    ).map((t) => t.name);
    const existing = new Map(all<{ id: string; name_key: string }>(db, 'SELECT id, name_key FROM card_tags WHERE owner_id = ?', userId).map((t) => [t.name_key, t.id]));
    const missing = [...names.keys()].filter((k) => !existing.has(k));
    if (existing.size + missing.length > MAX_TAGS_PER_USER) throw new HttpError(409, 'tag_limit');
    const now = nowIso();
    for (const key of missing) {
      const id = randomUUID();
      run(db, 'INSERT INTO card_tags (id, owner_id, name, name_key, created_at) VALUES (?, ?, ?, ?, ?)', id, userId, names.get(key)!, key, now);
      existing.set(key, id);
    }
    run(db, 'DELETE FROM character_tags WHERE character_id = ?', cardId);
    for (const key of names.keys()) run(db, 'INSERT INTO character_tags (character_id, tag_id) VALUES (?, ?)', cardId, existing.get(key)!);
    return before;
  });
}

export function registerCardTagRoutes(r: Router, app: App) {
  const ownTag = (ctx: Ctx, userId: string) => {
    const tag = one<{ id: string; name: string }>(app.db, 'SELECT id, name FROM card_tags WHERE id = ? AND owner_id = ?', ctx.params['id'] ?? '', userId);
    // Someone else's tag looks exactly like a missing one.
    if (!tag) throw new HttpError(404, 'not_found');
    return tag;
  };

  /** The tags of the signed-in person. The list of sheets (`GET /api/characters`) carries them too; this is for a page that has no list. */
  r.add('GET', '/api/card-tags', (ctx) => {
    const user = requireUser(app, ctx);
    ctx.json(200, { tags: tagsOf(app.db, user.id) });
  });

  /** A new tag with no sheet yet (a tag with the same name, in any letter case, is answered as it is). */
  r.add('POST', '/api/card-tags', (ctx) => {
    const user = requireUser(app, ctx);
    const name = readTagName(ctx.object()['name']);
    const found = one<CardTag>(app.db, 'SELECT id, name FROM card_tags WHERE owner_id = ? AND name_key = ?', user.id, tagKey(name));
    if (found) return ctx.json(200, { tag: found, tags: tagsOf(app.db, user.id) });
    const count = one<{ n: number }>(app.db, 'SELECT COUNT(*) AS n FROM card_tags WHERE owner_id = ?', user.id)?.n ?? 0;
    if (count >= MAX_TAGS_PER_USER) throw new HttpError(409, 'tag_limit');
    const tag = { id: randomUUID(), name };
    run(app.db, 'INSERT INTO card_tags (id, owner_id, name, name_key, created_at) VALUES (?, ?, ?, ?, ?)', tag.id, user.id, name, tagKey(name), nowIso());
    ctx.json(201, { tag, tags: tagsOf(app.db, user.id) });
  });

  /** Renames a tag; the sheets keep it. A name another tag of the same person already has is refused (409 `tag_exists`). */
  r.add('PATCH', '/api/card-tags/:id', (ctx) => {
    const user = requireUser(app, ctx);
    const tag = ownTag(ctx, user.id);
    const name = readTagName(ctx.object()['name']);
    const other = one<{ id: string }>(app.db, 'SELECT id FROM card_tags WHERE owner_id = ? AND name_key = ? AND id <> ?', user.id, tagKey(name), tag.id);
    if (other) throw new HttpError(409, 'tag_exists');
    run(app.db, 'UPDATE card_tags SET name = ?, name_key = ? WHERE id = ?', name, tagKey(name), tag.id);
    ctx.json(200, { tag: { id: tag.id, name }, tags: tagsOf(app.db, user.id) });
  });

  /** Deletes a tag: it goes off every sheet; the sheets stay. */
  r.add('DELETE', '/api/card-tags/:id', (ctx) => {
    const user = requireUser(app, ctx);
    const tag = ownTag(ctx, user.id);
    run(app.db, 'DELETE FROM card_tags WHERE id = ?', tag.id);
    ctx.json(200, { tags: tagsOf(app.db, user.id) });
  });

  /**
   * The tags of one of one's own sheets, given by name: the sheet ends up with exactly these, and a name the person has no tag for
   * yet makes one (so a phone needs one field and one call). Names that differ only in letter case are one tag.
   */
  r.add('PUT', '/api/characters/:id/tags', (ctx) => {
    const user = requireUser(app, ctx);
    const card = one<{ id: string }>(app.db, 'SELECT id FROM characters WHERE id = ? AND owner_id = ?', ctx.params['id'] ?? '', user.id);
    if (!card) throw new HttpError(404, 'not_found');
    setCardTags(app.db, user.id, card.id, ctx.object()['tags']);
    ctx.json(200, { tags: tagsOf(app.db, user.id), cardTags: tagsByCard(app.db, user.id).get(card.id) ?? [] });
  });
}
