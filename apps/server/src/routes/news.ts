import { randomUUID } from 'node:crypto';
import { HOUR, limit, type App } from '../context';
import { all, nowIso, one, run } from '../db';
import { HttpError, type Router } from '../http';
import { requireAdmin } from '../session';
import { readEnum, readText } from '../validate';

/** Which language a news item is written in: `all` is shown to everybody. */
const LANGS = ['all', 'pl', 'en'] as const;
type NewsLang = (typeof LANGS)[number];

const TITLE_MAX = 120;
const BODY_MAX = 4000;
/** An administrator cannot pile up more than this; the public list never shows more than `LIST_MAX` at once. */
const NEWS_MAX = 500;
const LIST_MAX = 50;
const LIST_DEFAULT = 5;

interface NewsRow {
  id: string;
  title: string;
  body: string;
  lang: NewsLang;
  published_at: string;
  updated_at: string;
}

const COLUMNS = 'id, title, body, lang, published_at, updated_at';

const view = (n: NewsRow) => ({ id: n.id, title: n.title, body: n.body, lang: n.lang, publishedAt: n.published_at, updatedAt: n.updated_at });

/**
 * News for the start page. Reading is open to anybody (the page that greets a visitor shows the latest ones), writing is for administrators.
 * A news item is plain text: the browser renders it as text, never as HTML, and it holds nothing about a person (no author, no account).
 */
export function registerNewsRoutes(r: Router, app: App) {
  const read = (ctx: { object(): Record<string, unknown> }) => {
    const b = ctx.object();
    return {
      title: readText(b['title'], TITLE_MAX, 'invalid_title', { required: true }),
      body: readText(b['body'], BODY_MAX, 'invalid_news_body', { multiline: true }),
      lang: readEnum(b['lang'], LANGS, 'invalid_lang', 'all'),
    };
  };

  const find = (id: string): NewsRow => {
    const row = one<NewsRow>(app.db, `SELECT ${COLUMNS} FROM news WHERE id = ?`, id);
    if (!row) throw new HttpError(404, 'not_found');
    return row;
  };

  /** `?lang=pl` keeps the items written in Polish and those for everybody; `?limit=` is 1 to 50 (5 when missing). Newest first. */
  r.add('GET', '/api/news', (ctx) => {
    limit(app, `news:ip:${ctx.ip}`, 600, HOUR);
    const q = ctx.url.searchParams;
    const lang = q.get('lang');
    if (lang !== null && lang !== 'pl' && lang !== 'en') throw new HttpError(400, 'invalid_lang');
    const rawLimit = q.get('limit');
    let n = LIST_DEFAULT;
    if (rawLimit !== null) {
      n = Number(rawLimit);
      if (!Number.isInteger(n) || n < 1 || n > LIST_MAX) throw new HttpError(400, 'invalid_limit');
    }
    const rows = all<NewsRow>(app.db, `SELECT ${COLUMNS} FROM news WHERE (? = '' OR lang IN ('all', ?)) ORDER BY published_at DESC, rowid DESC LIMIT ?`, lang ?? '', lang ?? '', n);
    ctx.json(200, { news: rows.map(view) });
  });

  /** Every item, whatever its language, for the administrator's page. */
  r.add('GET', '/api/admin/news', (ctx) => {
    requireAdmin(app, ctx);
    ctx.json(200, { news: all<NewsRow>(app.db, `SELECT ${COLUMNS} FROM news ORDER BY published_at DESC, rowid DESC LIMIT ${NEWS_MAX}`).map(view) });
  });

  r.add('POST', '/api/admin/news', (ctx) => {
    const admin = requireAdmin(app, ctx);
    limit(app, `write:${admin.id}`, 600, HOUR);
    const item = read(ctx);
    if ((one<{ n: number }>(app.db, 'SELECT COUNT(*) AS n FROM news')?.n ?? 0) >= NEWS_MAX) throw new HttpError(409, 'too_many');
    const id = randomUUID();
    const now = nowIso();
    run(app.db, 'INSERT INTO news (id, title, body, lang, published_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', id, item.title, item.body, item.lang, now, now);
    ctx.json(201, { news: view(find(id)) });
  });

  /** Changes the text and the language; the publication date stays, so a corrected typo does not push the item to the top again. */
  r.add('PUT', '/api/admin/news/:id', (ctx) => {
    const admin = requireAdmin(app, ctx);
    limit(app, `write:${admin.id}`, 600, HOUR);
    const row = find(ctx.params['id'] ?? '');
    const item = read(ctx);
    run(app.db, 'UPDATE news SET title = ?, body = ?, lang = ?, updated_at = ? WHERE id = ?', item.title, item.body, item.lang, nowIso(), row.id);
    ctx.json(200, { news: view(find(row.id)) });
  });

  r.add('DELETE', '/api/admin/news/:id', (ctx) => {
    const admin = requireAdmin(app, ctx);
    limit(app, `write:${admin.id}`, 600, HOUR);
    const row = find(ctx.params['id'] ?? '');
    run(app.db, 'DELETE FROM news WHERE id = ?', row.id);
    ctx.empty();
  });
}
