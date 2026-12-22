import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { applyUiPatch, parseUi, type UiPrefs } from '../src/ui-prefs';
import { one, run } from '../src/db';
import { startApp, type TestApp } from './helpers';

describe('the layout the person chose', () => {
  it('reads what fits and drops what does not', () => {
    assert.deepEqual(parseUi('{}'), { areas: {}, tour: [] });
    assert.deepEqual(parseUi('not json'), { areas: {}, tour: [] });
    assert.deepEqual(parseUi('{"areas":{"a:b":8,"bad key":8,"x":1,"y":61,"z":2.5,"w":"3"}}'), { areas: { 'a:b': 8 }, tour: [] });
    assert.deepEqual(parseUi('{"tour":["sheet","nope","start","sheet"]}'), { areas: {}, tour: ['start', 'sheet'] });
  });

  it('merges a change: sets one, forgets one with null, leaves the rest', () => {
    const start: UiPrefs = { areas: { a: 4, b: 5 }, tour: ['start', 'sheet'] };
    assert.deepEqual(applyUiPatch(start, { areas: { a: 9, c: 3 } }), { areas: { a: 9, b: 5, c: 3 }, tour: ['start', 'sheet'] });
    assert.deepEqual(applyUiPatch(start, { areas: { a: null } }), { areas: { b: 5 }, tour: ['start', 'sheet'] });
    assert.deepEqual(applyUiPatch(start, { tour: ['sheet'] }), { areas: { a: 4, b: 5 }, tour: ['sheet'] });
    assert.deepEqual(applyUiPatch(start, { tour: [] }).tour, []);
    assert.deepEqual(start, { areas: { a: 4, b: 5 }, tour: ['start', 'sheet'] }, 'the input is not changed');
  });

  it('refuses nonsense as a whole', () => {
    for (const bad of [null, 'x', [], { areas: [] }, { areas: { a: 0 } }, { areas: { a: 61 } }, { areas: { a: 'tall' } }, { areas: { 'a b': 3 } }, { areas: { '': 3 } }, { tour: 'start' }, { tour: ['nope'] }, { tour: null }]) {
      assert.throws(() => applyUiPatch({ areas: {}, tour: [] }, bad), (e: { status?: number }) => e.status === 400, JSON.stringify(bad));
    }
    const many = Object.fromEntries(Array.from({ length: 201 }, (_, i) => [`k${i}`, 4]));
    assert.throws(() => applyUiPatch({ areas: {}, tour: [] }, { areas: many }));
  });
});

const ALL = ['start', 'campaign', 'sheet'];

describe('the layout is kept with the account', () => {
  let app: TestApp;
  before(async () => {
    app = await startApp();
  });
  after(() => app.close());

  it('is empty at first, saved one area at a time, and the same after signing in again', async () => {
    const u = await app.user('ui@example.com');
    assert.deepEqual((await u.get('/api/auth/me')).json.user.ui, { areas: {}, tour: ALL });
    assert.equal((await u.req('PATCH', '/api/auth/me', { ui: { areas: { 'coc7-modern:description': 9 } } })).status, 200);
    const r = await u.req('PATCH', '/api/auth/me', { ui: { areas: { note: 12 } } });
    assert.deepEqual(r.json.user.ui, { areas: { 'coc7-modern:description': 9, note: 12 }, tour: ALL });
    assert.deepEqual((await u.get('/api/auth/me')).json.user.ui.areas.note, 12);
    assert.equal((await u.req('PATCH', '/api/auth/me', { ui: { areas: { note: 500 } } })).status, 400);
    assert.equal((await u.get('/api/auth/me')).json.user.ui.areas.note, 12, 'a refused change changes nothing');
  });

  it('is not shared between accounts, and goes into the export of the data', async () => {
    const a = await app.user('ui-a@example.com');
    const b = await app.user('ui-b@example.com');
    await a.req('PATCH', '/api/auth/me', { ui: { areas: { note: 7 } } });
    assert.deepEqual((await b.get('/api/auth/me')).json.user.ui, { areas: {}, tour: ALL });
    const out = (await a.get('/api/account/export')).json;
    assert.deepEqual(out.account.screen, { areas: { note: 7 }, tour: ALL });
  });

  it('has the tutorial waiting for a new account however it was made, and keeps what was skipped', async () => {
    const reg = app.client();
    assert.equal((await reg.post('/api/auth/register', { email: 'tour@example.com', password: 'long-enough-pass', locale: 'pl' })).status, 200);
    const stored = (email: string) => parseUi(one<{ ui: string }>(app.running.app.db, 'SELECT ui FROM users WHERE email = ?', email)!.ui).tour;
    assert.deepEqual(stored('tour@example.com'), ALL);
    const u = await app.user('tour-skip@example.com');
    assert.deepEqual((await u.req('PATCH', '/api/auth/me', { ui: { tour: [] } })).json.user.ui.tour, []);
    await u.req('PATCH', '/api/auth/me', { ui: { areas: { note: 5 } } });
    assert.deepEqual(stored('tour-skip@example.com'), [], 'another change does not bring it back');
    // an account from before the tutorial has nothing stored: it is not shown one
    run(app.running.app.db, "UPDATE users SET ui = '{}' WHERE email = 'tour-skip@example.com'");
    assert.deepEqual((await u.get('/api/auth/me')).json.user.ui.tour, []);
  });
});
