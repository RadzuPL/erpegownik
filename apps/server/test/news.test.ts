import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { one } from '../src/db';
import { startApp, type Client, type TestApp } from './helpers';

let app: TestApp;
let admin: Client;
before(async () => {
  app = await startApp();
  admin = await app.admin();
});
after(async () => {
  await app.close();
});

const publish = async (title: string, body = '', lang?: string) => (await admin.post('/api/admin/news', { title, body, ...(lang ? { lang } : {}) })).json.news as { id: string; title: string; body: string; lang: string; publishedAt: string };
const titles = (r: { json: { news: { title: string }[] } }) => r.json.news.map((n) => n.title);

describe('news for the start page', () => {
  it('starts empty and is readable by anybody, signed in or not', async () => {
    const visitor = app.client();
    const r = await visitor.get('/api/news');
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { news: [] });
  });

  it('is written by administrators only', async () => {
    const visitor = app.client();
    assert.equal((await visitor.post('/api/admin/news', { title: 'x' })).status, 401);
    const user = await app.user('plain-news@example.com');
    assert.equal((await user.post('/api/admin/news', { title: 'x' })).status, 403);
    assert.equal((await user.get('/api/admin/news')).status, 403);
    assert.equal((await user.put('/api/admin/news/whatever', { title: 'x' })).status, 403);
    assert.equal((await user.del('/api/admin/news/whatever')).status, 403);
    assert.equal((await visitor.get('/api/admin/news')).status, 401);
  });

  it('shows the newest first, five by default, up to fifty on request', async () => {
    for (let i = 1; i <= 7; i++) await publish(`Wpis ${i}`, `Treść ${i}`);
    const visitor = app.client();
    const five = await visitor.get('/api/news');
    assert.deepEqual(titles(five), ['Wpis 7', 'Wpis 6', 'Wpis 5', 'Wpis 4', 'Wpis 3']);
    assert.equal((await visitor.get('/api/news?limit=2')).json.news.length, 2);
    assert.ok((await visitor.get('/api/news?limit=50')).json.news.length >= 7);
    for (const bad of ['0', '51', '-1', 'abc', '1.5', '']) assert.equal((await visitor.get(`/api/news?limit=${bad}`)).status, 400, `limit=${bad}`);
    // what a visitor gets is the text and the date, never anything about who wrote it
    assert.deepEqual(Object.keys(five.json.news[0]).sort(), ['body', 'id', 'lang', 'publishedAt', 'title', 'updatedAt']);
  });

  it('keeps the items for everybody and the ones in the language asked for', async () => {
    const pl = await publish('Tylko po polsku', 'Cześć', 'pl');
    const en = await publish('English only', 'Hello', 'en');
    const both = await publish('Dla wszystkich', '', 'all');
    const visitor = app.client();
    const inPl = titles(await visitor.get('/api/news?lang=pl&limit=50'));
    assert.ok(inPl.includes(pl.title) && inPl.includes(both.title) && !inPl.includes(en.title));
    const inEn = titles(await visitor.get('/api/news?lang=en&limit=50'));
    assert.ok(inEn.includes(en.title) && inEn.includes(both.title) && !inEn.includes(pl.title));
    const everything = titles(await visitor.get('/api/news?limit=50'));
    assert.ok(everything.includes(pl.title) && everything.includes(en.title));
    assert.equal((await visitor.get('/api/news?lang=de')).status, 400);
  });

  it('refuses a missing title, a title or a text that is too long, and a language that does not exist', async () => {
    for (const body of [{}, { title: '' }, { title: '   ' }, { title: 'x'.repeat(121) }, { title: 'ok', body: 'x'.repeat(4001) }, { title: 'ok', lang: 'de' }, { title: 5 }, { title: 'ok', body: 7 }]) {
      assert.equal((await admin.post('/api/admin/news', body)).status, 400, JSON.stringify(body).slice(0, 60));
    }
    assert.equal((await admin.post('/api/admin/news', { title: 'x'.repeat(120), body: 'y'.repeat(4000) })).status, 201, 'the limits themselves are fine');
    assert.equal((await admin.post('/api/admin/news', { title: 'bez treści' })).json.news.body, '', 'a text is optional');
  });

  it('keeps line breaks in the text, trims it, and stores HTML as the plain text it is', async () => {
    const n = await publish('  Spacje   w  tytule ', '\r\nPierwsza linia\r\n\r\nDruga <b>linia</b>\r\n');
    assert.equal(n.title, 'Spacje w tytule');
    assert.equal(n.body, 'Pierwsza linia\n\nDruga <b>linia</b>');
  });

  it('is edited without moving it in the list, and deleted', async () => {
    const a = await publish('Do poprawki', 'literówka');
    await publish('Nowszy wpis');
    const edited = (await admin.put(`/api/admin/news/${a.id}`, { title: 'Poprawiony', body: 'bez literówki', lang: 'pl' })).json.news;
    assert.equal(edited.title, 'Poprawiony');
    assert.equal(edited.lang, 'pl');
    assert.equal(edited.publishedAt, a.publishedAt, 'the date of publication stays');
    const list = titles(await admin.get('/api/admin/news'));
    assert.ok(list.indexOf('Nowszy wpis') < list.indexOf('Poprawiony'), 'still older than the one published after it');
    assert.equal((await admin.put(`/api/admin/news/${a.id}`, { title: '' })).status, 400);
    assert.equal((await admin.put('/api/admin/news/nie-ma-takiego', { title: 'x' })).status, 404);
    assert.equal((await admin.del(`/api/admin/news/${a.id}`)).status, 204);
    assert.equal((await admin.del(`/api/admin/news/${a.id}`)).status, 404);
    assert.ok(!titles(await app.client().get('/api/news?limit=50')).includes('Poprawiony'));
  });

  it('is limited by address for visitors, like the list of open sessions', async () => {
    const visitor = app.client();
    let last = 200;
    for (let i = 0; i < 601 && last === 200; i++) last = (await visitor.get('/api/news?limit=1')).status;
    assert.equal(last, 429);
    assert.equal((await app.client().get('/api/news')).status, 200, 'another address is not affected');
  });

  it('holds no author and does not come into the export of a user', async () => {
    const columns = (app.running.app.db.prepare('PRAGMA table_info(news)').all() as { name: string }[]).map((c) => c.name).sort();
    assert.deepEqual(columns, ['body', 'id', 'lang', 'published_at', 'title', 'updated_at']);
    const export_ = await admin.get('/api/account/export');
    assert.equal(export_.status, 200);
    assert.ok(!('news' in export_.json), 'the export has the user\'s own data only');
    assert.ok((one<{ n: number }>(app.running.app.db, 'SELECT COUNT(*) AS n FROM news')?.n ?? 0) > 0);
  });
});
