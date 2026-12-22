import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { purgeRolls, ROLLS_PER_GROUP } from '../src/routes/roll-log';
import { run, one } from '../src/db';
import { startApp, type Client, type TestApp } from './helpers';

let app: TestApp;
before(async () => {
  app = await startApp();
});
after(async () => {
  await app.close();
});

const named = async (email: string, name: string): Promise<Client> => {
  const c = await app.user(email);
  assert.equal((await c.req('PATCH', '/api/auth/me', { displayName: name })).status, 200);
  return c;
};

const dayFrom = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const TODAY = dayFrom(0);
const YESTERDAY = dayFrom(-1);
const IN_TWO_DAYS = dayFrom(2);
const luck = { kind: 'dice', label: 'Obrażenia', expr: '1d6' };

describe('the log of rolls of a campaign', () => {
  let gm: Client;
  let ola: Client;
  let stranger: Client;
  let campaignId: string;
  let otherCampaign: string;
  let card: string;
  let sessionToday: string;
  let sessionOld: string;

  const make = async (who: Client, name: string): Promise<string> => {
    const id = (await who.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id as string;
    assert.equal((await who.put(`/api/characters/${id}`, { values: { name } })).status, 200);
    return id;
  };
  const roll = (who: Client, id: string, extra: Record<string, unknown> = {}) => who.post(`/api/characters/${id}/roll`, { request: luck, today: TODAY, ...extra });
  const settingsOf = async (who: Client, id: string) => (await who.get(`/api/characters/${id}`)).json.character.settings;

  before(async () => {
    gm = await named('rl-gm@example.com', 'Mistrz');
    ola = await named('rl-ola@example.com', 'Ola');
    stranger = await named('rl-stranger@example.com', 'Obcy');
    campaignId = (await gm.post('/api/campaigns', { name: 'Druga', myRole: 'gm', people: [] })).json.campaign.id;
    otherCampaign = (await gm.post('/api/campaigns', { name: 'Inna', myRole: 'gm', people: [] })).json.campaign.id;
    for (const id of [campaignId, otherCampaign]) {
      const token = (await gm.post(`/api/campaigns/${id}/invite`)).json.invite.token;
      assert.equal((await ola.post(`/api/invites/${token}/accept`, {})).json.joined, true);
    }
    card = await make(ola, 'Harvey');
    const session = async (date: string, title: string) =>
      (await gm.post('/api/sessions', { campaignId, date, time: '18:00', title, status: date >= TODAY ? 'planned' : 'played' })).json.session.id as string;
    sessionToday = await session(TODAY, 'Dziś');
    sessionOld = await session(YESTERDAY, 'Wczoraj');
  });

  it('names a player whose account has no name by their name in the campaign, never by a stand-in', async () => {
    const id = (await gm.post('/api/campaigns', { name: 'Bez nazwy', myRole: 'gm', people: [] })).json.campaign.id as string;
    const token = (await gm.post(`/api/campaigns/${id}/invite`)).json.invite.token;
    const anon = await app.user('rl-anon@example.com');
    // the name belongs to another account, so the account of this person stays without one
    assert.equal((await anon.post(`/api/invites/${token}/accept`, { name: 'Obcy' })).json.joined, true);
    const sheet = await make(anon, 'Eleanor');
    assert.equal((await anon.put(`/api/campaigns/${id}/character`, { characterId: sheet })).status, 200);
    assert.equal((await roll(anon, sheet)).json.logged, true);
    const log = (await gm.get(`/api/campaigns/${id}/rolls`)).text;
    assert.ok(log.includes('"player":"Obcy"'), log);
    // rows of an earlier version carry the English stand-in: the page gets an empty name and uses its own words
    run(app.running.app.db, "UPDATE roll_log SET user_name = 'no name' WHERE campaign_id = ?", id);
    assert.ok((await gm.get(`/api/campaigns/${id}/rolls`)).text.includes('"player":""'));
  });

  it('puts a card in its only campaign as the target, and never in one it is not in', async () => {
    assert.equal((await settingsOf(ola, card)).logCampaign, null);
    assert.equal((await ola.put(`/api/campaigns/${campaignId}/character`, { characterId: card })).status, 200);
    assert.equal((await settingsOf(ola, card)).logCampaign, campaignId, 'the only campaign becomes the target');
    assert.deepEqual((await ola.get(`/api/characters/${card}/log-campaigns`)).json.campaigns, [{ id: campaignId, name: 'Druga' }]);
    assert.equal((await ola.get(`/api/characters/${card}/log-campaigns`)).status, 200);
    assert.equal((await stranger.get(`/api/characters/${card}/log-campaigns`)).status, 404);
    // the card is in one campaign only, so it cannot name the other
    const current = await settingsOf(ola, card);
    assert.equal((await ola.put(`/api/characters/${card}/settings`, { settings: { ...current, logCampaign: otherCampaign } })).status, 400);
    assert.equal((await ola.put(`/api/characters/${card}/settings`, { settings: { ...current, logCampaign: 'nope' } })).status, 400);
  });

  it('writes a roll to the session of the day, and shows it to the people of the campaign only', async () => {
    const r = await roll(ola, card);
    assert.equal(r.status, 200);
    assert.equal(r.json.logged, true);
    const log = await gm.get(`/api/sessions/${sessionToday}/rolls`);
    assert.equal(log.status, 200);
    assert.equal(log.json.rolls.length, 1);
    assert.equal(log.json.rolls[0].player, 'Ola');
    assert.equal(log.json.rolls[0].character, 'Harvey');
    assert.equal(log.json.rolls[0].you, false);
    assert.equal((await ola.get(`/api/sessions/${sessionToday}/rolls`)).json.rolls[0].you, true);
    assert.equal((await stranger.get(`/api/sessions/${sessionToday}/rolls`)).status, 404);
    assert.equal((await stranger.get(`/api/campaigns/${campaignId}/rolls`)).status, 404);
    assert.equal((await gm.get(`/api/sessions/${sessionOld}/rolls`)).json.rolls.length, 0, "another day's session is not written to");
  });

  it('keeps a roll made on a day with no session apart, as "outside a session"', async () => {
    assert.equal((await roll(ola, card, { today: IN_TWO_DAYS })).json.logged, true);
    const res = (await gm.get(`/api/campaigns/${campaignId}/rolls`)).json;
    const outside = res.groups.find((g: { session: unknown }) => g.session === null);
    assert.equal(outside.total, 1);
    const withSession = res.groups.find((g: { session: { id: string } | null }) => g.session?.id === sessionToday);
    assert.equal(withSession.rolls.length, 1);
    assert.equal(res.groups[res.groups.length - 1].session, null, 'the group outside a session is last');
    assert.equal(res.hasMore, false);
  });

  it('ignores an absurd date from the browser and writes to the server\'s day', async () => {
    assert.equal((await roll(ola, card, { today: '2099-01-01' })).json.logged, true);
    assert.equal((await gm.get(`/api/sessions/${sessionToday}/rolls`)).json.rolls.length, 2);
  });

  it('does not log a card with no target, nor one taken out of the campaign', async () => {
    const current = await settingsOf(ola, card);
    assert.equal((await ola.put(`/api/characters/${card}/settings`, { settings: { ...current, logCampaign: null } })).status, 200);
    assert.equal((await roll(ola, card)).json.logged, false);
    assert.equal((await ola.put(`/api/characters/${card}/settings`, { settings: { ...(await settingsOf(ola, card)), logCampaign: campaignId } })).status, 200);
    assert.equal((await ola.put(`/api/campaigns/${campaignId}/character`, { characterId: null })).status, 200);
    assert.equal((await settingsOf(ola, card)).logCampaign, null, 'taking the card out clears its target');
    assert.equal((await roll(ola, card)).json.logged, false);
  });

  it('keeps at most the limit per session, dropping the oldest', async () => {
    const id = await make(ola, 'Zofia');
    assert.equal((await ola.put(`/api/campaigns/${campaignId}/character`, { characterId: id })).status, 200);
    for (let i = 0; i < ROLLS_PER_GROUP + 5; i++) {
      run(
        app.running.app.db,
        'INSERT INTO roll_log (campaign_id, session_id, user_id, user_name, character_name, request, result, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        campaignId,
        sessionOld,
        null,
        'x',
        'x',
        '{}',
        '{}',
        new Date().toISOString(),
      );
    }
    // a real roll into the same group trims it
    const sessionDate = (await gm.get(`/api/sessions/${sessionOld}`)).status;
    assert.equal(sessionDate, 200);
    assert.equal((await roll(ola, id, { today: YESTERDAY })).json.logged, true);
    const n = one<{ n: number }>(app.running.app.db, 'SELECT COUNT(*) AS n FROM roll_log WHERE session_id = ?', sessionOld)?.n;
    assert.equal(n, ROLLS_PER_GROUP, 'the group is cut to the limit');
  });

  it('purges what is older than 180 days', () => {
    run(app.running.app.db, "UPDATE roll_log SET created_at = '2000-01-01T00:00:00.000Z' WHERE session_id = ?", sessionOld);
    const before = one<{ n: number }>(app.running.app.db, 'SELECT COUNT(*) AS n FROM roll_log')?.n ?? 0;
    const removed = purgeRolls(app.running.app);
    assert.ok(removed > 0);
    assert.equal(one<{ n: number }>(app.running.app.db, 'SELECT COUNT(*) AS n FROM roll_log')?.n, before - removed);
  });

  it('goes with the session and with the campaign', async () => {
    assert.equal((await roll(ola, await make(ola, 'Nowa'))).json.logged, false, 'a new card has no target');
    const id = await make(ola, 'Jan');
    assert.equal((await ola.put(`/api/campaigns/${campaignId}/character`, { characterId: id })).status, 200);
    assert.equal((await roll(ola, id)).json.logged, true);
    const count = (sql: string, ...p: string[]) => one<{ n: number }>(app.running.app.db, sql, ...p)?.n ?? 0;
    assert.ok(count('SELECT COUNT(*) AS n FROM roll_log WHERE session_id = ?', sessionToday) > 0);
    assert.ok([200, 204].includes((await gm.del(`/api/sessions/${sessionToday}`)).status));
    assert.equal(count('SELECT COUNT(*) AS n FROM roll_log WHERE session_id = ?', sessionToday), 0, 'rolls of a deleted session go');
    const kept = count('SELECT COUNT(*) AS n FROM roll_log WHERE campaign_id = ?', campaignId);
    assert.ok(kept > 0);
    assert.ok([200, 204].includes((await gm.del(`/api/campaigns/${campaignId}`)).status));
    assert.equal(count('SELECT COUNT(*) AS n FROM roll_log WHERE campaign_id = ?', campaignId), 0, 'rolls of a deleted campaign go');
  });
});

describe('the rolls of an account', () => {
  it('are in its export, and keep their place without the name when the account is deleted', async () => {
    const gm = await named('rl2-gm@example.com', 'Mistrzyni');
    const ola = await named('rl2-ola@example.com', 'Olek');
    const campaignId = (await gm.post('/api/campaigns', { name: 'Test', myRole: 'gm', people: [] })).json.campaign.id as string;
    const token = (await gm.post(`/api/campaigns/${campaignId}/invite`)).json.invite.token;
    assert.equal((await ola.post(`/api/invites/${token}/accept`, {})).json.joined, true);
    const card = (await ola.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id as string;
    assert.equal((await ola.put(`/api/campaigns/${campaignId}/character`, { characterId: card })).status, 200);
    assert.equal((await ola.post(`/api/characters/${card}/roll`, { request: luck, today: TODAY })).json.logged, true);

    const exported = (await ola.get('/api/account/export')).json;
    assert.equal(exported.partOf.rolls.length, 1);
    assert.equal(exported.partOf.rolls[0].campaign, 'Test');
    assert.equal(exported.partOf.rolls[0].session, null);

    assert.equal((await ola.post('/api/auth/delete-account', { password: 'correct-horse-battery' })).status, 204);
    const left = (await gm.get(`/api/campaigns/${campaignId}/rolls`)).json.groups[0].rolls;
    assert.equal(left.length, 1);
    assert.equal(left[0].player, 'deleted user');
  });
});
