import assert from 'node:assert/strict';
import { request } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { startApp, type TestApp } from './helpers';

let app: TestApp;
before(async () => {
  app = await startApp();
});
after(async () => {
  await app.close();
});

const PW = 'correct-horse-battery';

describe('the catalog of sheet templates', () => {
  it('catalog needs a login', async () => {
    assert.equal((await app.client().get('/api/catalog/systems')).status, 401);
    const user = await app.user('catalog@example.com');
    const systems = (await user.get('/api/catalog/systems')).json.systems;
    assert.equal(systems[0].id, 'coc7');
    assert.equal(systems[0].variants[0].templateId, 'coc7-modern');
    const tpl = (await user.get('/api/templates/coc7-modern')).json;
    assert.equal(tpl.template.id, 'coc7-modern');
    assert.equal(tpl.labels.pl.str, 'S');
    assert.equal((await user.get('/api/templates/nope')).status, 404);
  });

  it('World of Darkness is one system and the Mage sheet keeps its template id', async () => {
    const user = await app.user('catalog-wod@example.com');
    const wod = (await user.get('/api/catalog/systems')).json.systems.find((s: { id: string }) => s.id === 'wod');
    assert.equal(wod.name.pl, 'Świat Mroku');
    assert.deepEqual(wod.variants.map((v: { templateId: string }) => v.templateId), ['mage-handbook']);
    assert.equal((await user.get('/api/templates/mage-handbook')).json.template.system, 'wod');
  });
});

describe('characters', () => {
  const full = {
    name: '  Harvey Walters ',
    str: 50,
    con: 60,
    siz: 65,
    dex: 70,
    pow: 55,
    edu: 80,
    age: 45,
    sk_dodge: 40,
    hp_max: 15,
    major_wound: true,
    weapons: [{ weapon: 'Colt', normal: 60, damage: '1D10', hard: 999 }],
    description: 'Detektyw',
    build: 7, // derived: must not be stored
    nonsense: 1,
  };

  it('requires a login and a known template', async () => {
    assert.equal((await app.client().get('/api/characters')).status, 401);
    const u = await app.user('chars@example.com');
    assert.equal((await u.post('/api/characters', { templateId: 'nope' })).json.error, 'unknown_template');
    assert.equal((await u.post('/api/characters', {})).json.error, 'unknown_template');
  });

  it('creates, saves, reloads, lists and deletes a card', async () => {
    const u = await app.user('chars2@example.com');
    const created = await u.post('/api/characters', { templateId: 'coc7-modern' });
    assert.equal(created.status, 201);
    const id = created.json.character.id as string;
    assert.deepEqual(created.json.character.values, {});

    const saved = await u.put(`/api/characters/${id}`, { values: full });
    assert.equal(saved.status, 200);
    assert.equal(saved.json.name, 'Harvey Walters');

    const loaded = (await u.get(`/api/characters/${id}`)).json.character;
    assert.equal(loaded.name, 'Harvey Walters');
    assert.deepEqual(loaded.values, {
      name: '  Harvey Walters ',
      str: 50,
      con: 60,
      siz: 65,
      dex: 70,
      pow: 55,
      edu: 80,
      age: 45,
      sk_dodge: 40,
      hp_max: 15,
      major_wound: true,
      weapons: [{ weapon: 'Colt', normal: 60, damage: '1D10' }],
      description: 'Detektyw',
    });

    const list = (await u.get('/api/characters')).json.characters;
    assert.equal(list.length, 1);
    assert.equal(list[0].name, 'Harvey Walters');
    assert.equal(list[0].templateId, 'coc7-modern');
    assert.equal(list[0].values, undefined);

    assert.equal((await u.del(`/api/characters/${id}`)).status, 204);
    assert.equal((await u.get(`/api/characters/${id}`)).status, 404);
    assert.equal((await u.get('/api/characters')).json.characters.length, 0);
  });

  it('rejects wrong types', async () => {
    const u = await app.user('chars3@example.com');
    const id = (await u.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id;
    const bad = await u.put(`/api/characters/${id}`, { values: { str: 'strong', name: 5 } });
    assert.equal(bad.status, 400);
    assert.equal(bad.json.error, 'invalid_values');
    assert.equal(bad.json.details.length, 2);
    assert.equal((await u.put(`/api/characters/${id}`, { values: [] })).status, 400);
  });

  it('refuses a save from an out-of-date window instead of overwriting newer values', async () => {
    const u = await app.user('chars-rev@example.com');
    const id = (await u.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id as string;
    const fresh = (await u.get(`/api/characters/${id}`)).json.character;
    assert.equal(fresh.rev, 0);

    // window A saves with the number it loaded; the answer carries the next one
    const a1 = await u.put(`/api/characters/${id}`, { values: { name: 'From A', str: 50 }, rev: fresh.rev });
    assert.equal(a1.status, 200);
    assert.equal(a1.json.rev, 1);
    const a2 = await u.put(`/api/characters/${id}`, { values: { name: 'From A', str: 55 }, rev: a1.json.rev });
    assert.equal(a2.status, 200);
    assert.equal(a2.json.rev, 2);

    // window B still holds the number it loaded: refused, nothing written
    const b = await u.put(`/api/characters/${id}`, { values: { name: 'From B', str: 10 }, rev: fresh.rev });
    assert.equal(b.status, 409);
    assert.equal(b.json.error, 'card_changed');
    const after = (await u.get(`/api/characters/${id}`)).json.character;
    assert.equal(after.values.name, 'From A');
    assert.equal(after.values.str, 55);
    assert.equal(after.rev, 2);

    // B reloads, gets the current number and may save
    const b2 = await u.put(`/api/characters/${id}`, { values: { name: 'From B', str: 10 }, rev: after.rev });
    assert.equal(b2.status, 200);
    assert.equal(b2.json.rev, 3);
  });

  it('refuses a change of the settings from an out-of-date window instead of bringing back the old ones', async () => {
    const u = await app.user('chars-settings-rev@example.com');
    const id = (await u.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id as string;
    const fresh = (await u.get(`/api/characters/${id}`)).json.character;
    assert.equal(fresh.settingsRev, 0);
    const body = (spendLuck: boolean, rev?: number) => ({ settings: { roll: { mode: 'local' }, rules: { spendLuck, maxDice: 1 } }, ...(rev === undefined ? {} : { rev }) });

    // window A changes a rule with the number it loaded; the answer carries the next one
    const a = await u.put(`/api/characters/${id}/settings`, body(true, fresh.settingsRev));
    assert.equal(a.status, 200);
    assert.equal(a.json.rev, 1);
    assert.equal(a.json.settings.rules.spendLuck, true);

    // window B still holds the old number: refused, nothing written
    const b = await u.put(`/api/characters/${id}/settings`, body(false, fresh.settingsRev));
    assert.equal(b.status, 409);
    assert.equal(b.json.error, 'settings_changed');
    const after = (await u.get(`/api/characters/${id}`)).json.character;
    assert.equal(after.settings.rules.spendLuck, true);
    assert.equal(after.settingsRev, 1);

    // B reloads and may change them; no number at all: the last one wins; a number that is not one is refused
    assert.equal((await u.put(`/api/characters/${id}/settings`, body(false, after.settingsRev))).json.rev, 2);
    assert.equal((await u.put(`/api/characters/${id}/settings`, body(true))).json.rev, 3);
    assert.equal((await u.put(`/api/characters/${id}/settings`, body(true, -1))).json.error, 'invalid_revision');
    // saving the values does not move the counter of the settings, nor the other way round
    assert.equal((await u.put(`/api/characters/${id}`, { values: { name: 'X' } })).json.rev, 1);
    assert.equal((await u.get(`/api/characters/${id}`)).json.character.settingsRev, 3);
  });

  it('saves without a number unconditionally, and refuses a number that is not one', async () => {
    const u = await app.user('chars-rev2@example.com');
    const id = (await u.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id as string;
    const first = await u.put(`/api/characters/${id}`, { values: { name: 'One' } });
    assert.equal(first.status, 200);
    assert.equal(first.json.rev, 1);
    // an old client that sends no number still works, and still moves the counter
    const second = await u.put(`/api/characters/${id}`, { values: { name: 'Two' } });
    assert.equal(second.status, 200);
    assert.equal(second.json.rev, 2);
    for (const rev of ['1', -1, 1.5, null, {}]) {
      const bad = await u.put(`/api/characters/${id}`, { values: { name: 'Bad' }, rev });
      assert.equal(bad.status, 400, `rev ${JSON.stringify(rev)}`);
      assert.equal(bad.json.error, 'invalid_revision');
    }
    assert.equal((await u.get(`/api/characters/${id}`)).json.character.values.name, 'Two');
  });

  it("nobody sees or changes another user's card", async () => {
    const alice = await app.user('alice@example.com');
    const bob = await app.user('bob@example.com');
    const id = (await alice.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id;
    await alice.put(`/api/characters/${id}`, { values: { name: 'Secret', str: 99 } });

    assert.equal((await bob.get(`/api/characters/${id}`)).status, 404);
    assert.equal((await bob.put(`/api/characters/${id}`, { values: { name: 'Hacked' } })).status, 404);
    assert.equal((await bob.del(`/api/characters/${id}`)).status, 404);
    assert.equal((await bob.get('/api/characters')).json.characters.length, 0);
    assert.equal((await app.client().get(`/api/characters/${id}`)).status, 401);

    // an administrator sees every card, but only the owner changes one
    const admin = await app.admin();
    const seen = await admin.get(`/api/characters/${id}`);
    assert.equal(seen.json.character.values.name, 'Secret');
    assert.equal(seen.json.character.access, 'admin');
    assert.equal((await admin.put(`/api/characters/${id}`, { values: { name: 'Changed' } })).status, 404);
    assert.equal((await admin.del(`/api/characters/${id}`)).status, 404);
    assert.equal((await alice.get(`/api/characters/${id}`)).json.character.values.name, 'Secret');
    assert.equal((await alice.get(`/api/characters/${id}`)).json.character.access, 'owner');
  });
});

