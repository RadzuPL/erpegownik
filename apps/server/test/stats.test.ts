import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { startApp, type Client, type TestApp } from './helpers';

let app: TestApp;
let c: Client;
before(async () => {
  app = await startApp();
  c = await app.user('stats@example.com');
});
after(async () => {
  await app.close();
});

describe('yearly statistics', () => {
  before(async () => {
    const mk = async (name: string): Promise<string> => (await c.post('/api/systems', { name })).json.system.id;
    const [cthulhu, dnd35, dnd5] = [await mk('Zew Cthulhu 7e'), await mk('D&D 3.5e'), await mk('D&D 5e')];
    const druga = await c.post('/api/campaigns', { name: 'Druga', systemId: cthulhu, myRole: 'player' });
    const radolf = await c.post('/api/campaigns', { name: 'Radolf', systemId: dnd35, myRole: 'gm' });
    const d = druga.json.campaign.id;
    const r = radolf.json.campaign.id;
    const play = (body: Record<string, unknown>) => c.post('/api/sessions', { status: 'played', ...body });
    // 2026: three sessions of Druga (one with a duration), one of Radolf, one one-shot
    await play({ campaignId: d, date: '2026-01-10', durationMin: 240, people: [{ name: 'Marek', role: 'gm' }] });
    await play({ campaignId: d, date: '2026-02-14', durationMin: 180, people: [{ name: 'Marek', role: 'gm' }, { name: 'Kasia', role: 'player' }] });
    await play({ campaignId: d, date: '2026-03-14' });
    await play({ campaignId: r, date: '2026-03-21', durationMin: 120 });
    await play({ campaignId: null, systemId: dnd5, date: '2026-12-31', durationMin: 60 });
    // Druga also ran in 2025 (counts for its all-time length, not for 2026)
    await play({ campaignId: d, date: '2025-11-02' });
    // not played: never counted as played
    await c.post('/api/sessions', { campaignId: d, date: '2026-04-04', status: 'planned' });
    await c.post('/api/sessions', { campaignId: d, date: '2026-04-11', status: 'cancelled' });
  });

  it('counts played sessions, roles, hours and campaigns for the year', async () => {
    const s = (await c.get('/api/stats?year=2026')).json;
    assert.equal(s.totals.played, 5);
    assert.equal(s.totals.planned, 1);
    assert.equal(s.totals.cancelled, 1);
    assert.equal(s.totals.asGm, 1);
    assert.equal(s.totals.asPlayer, 4);
    assert.equal(s.totals.oneShots, 1);
    assert.equal(s.totals.campaigns, 2);
    assert.equal(s.totals.hours, 10); // 240 + 180 + 120 + 60 minutes
    assert.equal(s.totals.withoutDuration, 1);
    assert.equal(s.totals.firstSession, '2026-01-10');
    assert.equal(s.totals.lastSession, '2026-12-31');
  });

  it('averages the sessions of a campaign in the year and over its whole life', async () => {
    const s = (await c.get('/api/stats?year=2026')).json;
    assert.equal(s.totals.avgPerCampaignInYear, 2); // (3 + 1) / 2
    assert.equal(s.totals.avgPerCampaignAllTime, 2.5); // (4 + 1) / 2
    const druga = s.campaigns.find((x: { name: string }) => x.name === 'Druga');
    assert.equal(druga.inYear, 3);
    assert.equal(druga.allTime, 4);
  });

  it('splits by system, month and weekday', async () => {
    const s = (await c.get('/api/stats?year=2026')).json;
    assert.deepEqual(s.bySystem.map((x: { name: string; sessions: number }) => [x.name, x.sessions]), [
      ['Zew Cthulhu 7e', 3],
      ['D&D 3.5e', 1],
      ['D&D 5e', 1],
    ]);
    assert.equal(s.byMonth[0], 1);
    assert.equal(s.byMonth[2], 2);
    assert.equal(s.byMonth[11], 1);
    assert.equal(s.byWeekday.reduce((a: number, b: number) => a + b, 0), 5);
    // four of the five sessions fell on a Saturday (10 Jan, 14 Feb, 14 Mar, 21 Mar), the last one (31 Dec) on a Thursday
    assert.equal(s.byWeekday[5], 4);
    assert.equal(s.byWeekday[3], 1);
  });

  it('lists the people met most often', async () => {
    const s = (await c.get('/api/stats?year=2026')).json;
    assert.deepEqual(s.coPlayers, [
      { name: 'Marek', sessions: 2 },
      { name: 'Kasia', sessions: 1 },
    ]);
  });

  it('offers the years that have played sessions', async () => {
    const s = (await c.get('/api/stats?year=2026')).json;
    assert.deepEqual(s.years, [2026, 2025]);
    const empty = (await c.get('/api/stats?year=2024')).json;
    assert.equal(empty.totals.played, 0);
    assert.equal(empty.totals.avgPerCampaignInYear, null);
    assert.ok(empty.years.includes(2024));
    assert.equal((await c.get('/api/stats?year=abc')).status, 400);
  });

  it('shows nothing of another user', async () => {
    const other = await app.user('stats-other@example.com');
    assert.equal((await other.get('/api/stats?year=2026')).json.totals.played, 0);
  });
});
