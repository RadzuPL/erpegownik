import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { run } from '../src/db';
import { Client, startApp, type TestApp } from './helpers';

let app: TestApp;
before(async () => {
  app = await startApp();
});
after(async () => {
  await app.close();
});

/** What an agent does: no cookie, only the token, and its own address. */
class Agent {
  private id = 0;
  constructor(readonly token: string, readonly ip = `10.77.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`) {}
  async raw(body: unknown, headers: Record<string, string> = {}, method = 'POST') {
    const res = await fetch(`${app.url}/mcp`, {
      method,
      headers: { 'content-type': 'application/json', 'x-forwarded-for': this.ip, ...(this.token ? { authorization: `Bearer ${this.token}` } : {}), ...headers },
      body: method === 'POST' ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, headers: res.headers, json: text ? JSON.parse(text) : null };
  }
  async rpc(method: string, params?: unknown) {
    return (await this.raw({ jsonrpc: '2.0', id: ++this.id, method, params })).json;
  }
  /** Calls a tool and returns what it said (the JSON in its text) and whether it was an error. */
  async tool(name: string, args: unknown = {}) {
    const r = await this.rpc('tools/call', { name, arguments: args });
    assert.ok(r.result, `no result: ${JSON.stringify(r)}`);
    return { data: JSON.parse(r.result.content[0].text), isError: r.result.isError === true };
  }
}

const makeToken = async (c: Client, scope: 'read' | 'write' = 'write', name = 'Agent testowy', days: number | null = 30) => {
  const r = await c.post('/api/agents/tokens', { name, scope, days });
  assert.equal(r.status, 201, r.text);
  return r.json as { token: string; item: { id: string } };
};

describe('the tokens of an account', () => {
  it('shows the token once, stores only a hash and lists the rest', async () => {
    const c = await app.user('tok1@example.com');
    const { token, item } = await makeToken(c);
    assert.match(token, /^erp_[\w-]{43}$/);
    const list = await c.get('/api/agents');
    assert.equal(list.status, 200);
    assert.equal(list.json.tokens.length, 1);
    assert.equal(list.json.tokens[0].prefix, token.slice(0, 10));
    assert.ok(!list.text.includes(token), 'the list must not hold the token');
    const row = app.running.app.db.prepare('SELECT token_hash FROM api_tokens WHERE id = ?').get(item.id) as { token_hash: string };
    assert.notEqual(row.token_hash, token);
    assert.ok(!JSON.stringify(row).includes(token));
  });

  it('is managed from the page only: a token cannot make or list tokens, and visitors cannot either', async () => {
    const c = await app.user('tok2@example.com');
    const { token } = await makeToken(c);
    const bearer = { authorization: `Bearer ${token}` };
    assert.equal((await app.client().req('GET', '/api/agents', undefined, bearer)).status, 401);
    assert.equal((await app.client().req('POST', '/api/agents/tokens', { name: 'x' }, bearer)).status, 401);
    assert.equal((await app.client().get('/api/agents')).status, 401);
  });

  it('checks what comes in and caps the number of tokens', async () => {
    const c = await app.user('tok3@example.com');
    assert.equal((await c.post('/api/agents/tokens', { name: '' })).status, 400);
    assert.equal((await c.post('/api/agents/tokens', { name: 'ok', scope: 'root' })).status, 400);
    assert.equal((await c.post('/api/agents/tokens', { name: 'ok', days: 9999 })).status, 400);
    for (let i = 0; i < 10; i++) await makeToken(c, 'read', `t${i}`);
    assert.equal((await c.post('/api/agents/tokens', { name: 'one too many' })).json.error, 'too_many');
  });

  it('can be revoked, and only by its owner', async () => {
    const c = await app.user('tok4@example.com');
    const other = await app.user('tok5@example.com');
    const { token, item } = await makeToken(c);
    assert.equal((await other.del(`/api/agents/tokens/${item.id}`)).status, 404);
    assert.equal((await new Agent(token).tool('list_systems')).isError, false);
    assert.equal((await c.del(`/api/agents/tokens/${item.id}`)).status, 204);
    assert.equal((await new Agent(token).raw({ jsonrpc: '2.0', id: 1, method: 'ping' })).status, 401);
  });
});

describe('POST /mcp: who gets in', () => {
  it('answers 401 with a challenge to no token, a wrong token and a cookie alone', async () => {
    const c = await app.user('door1@example.com');
    await makeToken(c);
    const none = await new Agent('').raw({ jsonrpc: '2.0', id: 1, method: 'ping' });
    assert.equal(none.status, 401);
    assert.match(none.headers.get('www-authenticate') ?? '', /^Bearer/);
    assert.equal((await new Agent('erp_' + 'x'.repeat(43)).raw({ jsonrpc: '2.0', id: 1, method: 'ping' })).status, 401);
    assert.equal((await new Agent('not-a-token-at-all-123456').raw({ jsonrpc: '2.0', id: 1, method: 'ping' })).status, 401);
    // the cookie of a signed-in browser is not a way in
    const viaCookie = await c.req('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'ping' });
    assert.equal(viaCookie.status, 401);
  });

  it('refuses GET and DELETE, and a body that is not JSON-RPC', async () => {
    const c = await app.user('door2@example.com');
    const a = new Agent((await makeToken(c)).token);
    const get = await a.raw(undefined, {}, 'GET');
    assert.equal(get.status, 405);
    assert.equal(get.headers.get('allow'), 'POST');
    assert.equal((await a.raw({ hello: 'world' })).json.error.code, -32600);
    const bad = await fetch(`${app.url}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${a.token}`, 'x-forwarded-for': a.ip }, body: '{nope' });
    assert.equal(bad.status, 400);
  });

  it('stops tokens that expired and accounts that are no longer active', async () => {
    const c = await app.user('door3@example.com');
    const { token, item } = await makeToken(c);
    const a = new Agent(token);
    assert.equal((await a.raw({ jsonrpc: '2.0', id: 1, method: 'ping' })).status, 200);
    run(app.running.app.db, "UPDATE api_tokens SET expires_at = '2000-01-01T00:00:00.000Z' WHERE id = ?", item.id);
    assert.equal((await a.raw({ jsonrpc: '2.0', id: 1, method: 'ping' })).status, 401);
    run(app.running.app.db, 'UPDATE api_tokens SET expires_at = NULL WHERE id = ?', item.id);
    assert.equal((await a.raw({ jsonrpc: '2.0', id: 1, method: 'ping' })).status, 200);
    run(app.running.app.db, "UPDATE users SET status = 'blocked' WHERE email = 'door3@example.com'");
    assert.equal((await a.raw({ jsonrpc: '2.0', id: 1, method: 'ping' })).status, 401);
  });

  it('dies with the account', async () => {
    const c = await app.user('door4@example.com');
    const a = new Agent((await makeToken(c)).token);
    assert.equal((await a.raw({ jsonrpc: '2.0', id: 1, method: 'ping' })).status, 200);
    assert.equal((await c.post('/api/auth/delete-account', { password: 'correct-horse-battery' })).status, 204);
    assert.equal((await a.raw({ jsonrpc: '2.0', id: 1, method: 'ping' })).status, 401);
  });

  it('answers 429 to a flood of wrong tokens from one address', async () => {
    const a = new Agent('erp_' + 'y'.repeat(43), '10.99.1.1');
    let last = 0;
    for (let i = 0; i < 25; i++) last = (await a.raw({ jsonrpc: '2.0', id: 1, method: 'ping' })).status;
    assert.equal(last, 429);
  });
});

describe('the protocol', () => {
  it('initialises without a session and echoes a version it knows', async () => {
    const c = await app.user('proto1@example.com');
    const a = new Agent((await makeToken(c)).token);
    const r = await a.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
    assert.equal(r.result.protocolVersion, '2025-06-18');
    assert.equal(r.result.serverInfo.name, 'erpegownik');
    assert.ok(r.result.capabilities.tools);
    assert.match(r.result.instructions, /dry_run/);
    const unknown = await a.rpc('initialize', { protocolVersion: '1999-01-01' });
    assert.equal(unknown.result.protocolVersion, '2025-11-25');
    // no Mcp-Session-Id is ever handed out
    const raw = await a.raw({ jsonrpc: '2.0', id: 9, method: 'initialize', params: {} });
    assert.equal(raw.headers.get('mcp-session-id'), null);
  });

  it('answers a notification with 202 and an unknown method with an error', async () => {
    const c = await app.user('proto2@example.com');
    const a = new Agent((await makeToken(c)).token);
    const note = await a.raw({ jsonrpc: '2.0', method: 'notifications/initialized' });
    assert.equal(note.status, 202);
    assert.equal((await a.rpc('resources/list')).error.code, -32601);
    assert.equal((await a.rpc('tools/call', { name: 'drop_everything', arguments: {} })).error.code, -32602);
  });

  it('serves a batch', async () => {
    const c = await app.user('proto3@example.com');
    const a = new Agent((await makeToken(c)).token);
    const r = await a.raw([
      { jsonrpc: '2.0', id: 1, method: 'ping' },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    ]);
    assert.equal(r.status, 200);
    assert.equal(r.json.length, 2);
  });

  it('shows a token that can only read the reading tools, and refuses a write', async () => {
    const c = await app.user('proto4@example.com');
    const reader = new Agent((await makeToken(c, 'read')).token);
    const writer = new Agent((await makeToken(c, 'write')).token);
    const names = (r: any) => r.result.tools.map((t: any) => t.name) as string[];
    assert.ok(!names(await reader.rpc('tools/list')).includes('import_sessions'));
    assert.ok(names(await reader.rpc('tools/list')).includes('list_sessions'));
    assert.ok(names(await writer.rpc('tools/list')).includes('import_sessions'));
    const refused = await reader.tool('create_campaign', { name: 'X' });
    assert.equal(refused.isError, true);
    assert.equal(refused.data.error, 'token_read_only');
    assert.equal((await reader.tool('import_sessions', { sessions: [{ date: '2024-01-01' }], campaign: 'X', dry_run: false })).isError, true);
  });

  it('has nothing that deletes', async () => {
    const c = await app.user('proto5@example.com');
    const a = new Agent((await makeToken(c)).token);
    const names = (await a.rpc('tools/list')).result.tools.map((t: any) => t.name as string);
    assert.deepEqual(names.filter((n: string) => /delete|remove|drop/.test(n)), []);
  });
});

describe('importing past sessions', () => {
  let c: Client;
  let a: Agent;
  before(async () => {
    c = await app.user('import1@example.com');
    a = new Agent((await makeToken(c)).token);
  });

  const sessions = [
    { date: '2023-03-04', title: 'Wejście do lochu', notes: 'Drużyna wchodzi.\nDruga linia.', duration_min: 240, players: ['Ala', 'Bartek'], gm: 'Czarek' },
    { date: '2023-03-18', title: 'Smok', notes: 'Walka.' },
    { date: '2023-04-01', time: '18:30', status: 'cancelled', notes: 'Odwołana.' },
  ];

  it('creates a campaign once, with a game system found or added by name', async () => {
    const r = await a.tool('create_campaign', { name: 'Kampania Smoka', system: 'D&D 3.5e', my_role: 'player' });
    assert.equal(r.data.created, true);
    assert.equal(r.data.systemCreated, true);
    const again = await a.tool('create_campaign', { name: 'kampania smoka', system: 'D&D 3.5e' });
    assert.equal(again.data.created, false);
    assert.equal(again.data.campaign.id, r.data.campaign.id);
    const list = await a.tool('list_campaigns');
    assert.equal(list.data.campaigns.length, 1);
    assert.equal(list.data.campaigns[0].system, 'D&D 3.5e');
    assert.equal((await c.get('/api/campaigns')).json.campaigns[0].myRole, 'player');
    assert.equal((await a.tool('list_systems')).data.systems.filter((s: any) => s.name === 'D&D 3.5e').length, 1);
  });

  it('only checks by default: the plan is returned and nothing is written', async () => {
    const plan = await a.tool('import_sessions', { campaign: 'Kampania Smoka', sessions });
    assert.equal(plan.isError, false);
    assert.equal(plan.data.dryRun, true);
    assert.equal(plan.data.wouldCreate, 3);
    assert.equal((await c.get('/api/sessions')).json.sessions.length, 0);
    assert.equal((await a.tool('import_sessions', { campaign: 'Kampania Smoka', sessions, dry_run: 'yes' })).isError, true);
  });

  it('refuses the whole batch when a row is wrong, and says which', async () => {
    const bad = [...sessions, { date: '2023-02-30', title: 'Nie ma takiego dnia' }, { date: '2099-01-01', title: 'Przyszłość' }, { date: '2023-05-01', campaign: 'Nieznana' }];
    const r = await a.tool('import_sessions', { campaign: 'Kampania Smoka', sessions: bad, dry_run: false });
    assert.equal(r.data.saved, 0);
    assert.equal(r.data.refused, 'rows_with_errors');
    assert.equal(r.data.errors, 3);
    assert.match(r.data.rows[3].problems[0], /^date: invalid_date/);
    assert.match(r.data.rows[4].problems[0], /date_in_future/);
    assert.match(r.data.rows[5].problems[0], /unknown_campaign/);
    assert.equal((await c.get('/api/sessions')).json.sessions.length, 0);
  });

  it('saves all rows together with the notes exactly as given, and shows them to the owner', async () => {
    const r = await a.tool('import_sessions', { campaign: 'Kampania Smoka', sessions, dry_run: false });
    assert.equal(r.isError, false);
    assert.equal(r.data.saved, 3);
    const list = (await c.get('/api/sessions')).json.sessions as any[];
    assert.equal(list.length, 3);
    const first = list.find((s) => s.title === 'Wejście do lochu');
    assert.equal(first.status, 'played');
    assert.equal(first.description, 'Drużyna wchodzi.\nDruga linia.');
    assert.equal(first.durationMin, 240);
    assert.equal(first.systemName, 'D&D 3.5e');
    assert.equal(first.myRole, 'player');
    assert.deepEqual(first.people.map((p: any) => `${p.name}:${p.role}`).sort(), ['Ala:player', 'Bartek:player', 'Czarek:gm']);
    assert.equal(list.find((s) => s.date === '2023-04-01').status, 'cancelled');
  });

  it('adds nothing twice when the same import is repeated', async () => {
    const r = await a.tool('import_sessions', { campaign: 'Kampania Smoka', sessions, dry_run: false });
    assert.equal(r.data.saved, 0);
    assert.equal(r.data.duplicates, 3);
    assert.equal((await c.get('/api/sessions')).json.sessions.length, 3);
    const twice = await a.tool('import_sessions', { campaign: 'Kampania Smoka', dry_run: false, sessions: [{ date: '2023-06-01', title: 'Nowa' }, { date: '2023-06-01', title: 'nowa' }] });
    assert.equal(twice.data.saved, 1);
    assert.equal(twice.data.duplicates, 1);
  });

  it('can be read back by the agent, and notes change only by the owner’s own sessions', async () => {
    const list = await a.tool('list_sessions', { campaign: (await a.tool('list_campaigns')).data.campaigns[0].id, status: 'played', from: '2023-03-10' });
    assert.ok(list.data.sessions.length >= 2);
    const one = list.data.sessions.find((s: any) => s.title === 'Smok');
    assert.equal((await a.tool('get_session', { id: one.id })).data.session.notes, 'Walka.');
    const up = await a.tool('update_session', { id: one.id, append_notes: 'Dopisek.' });
    assert.equal(up.isError, false);
    assert.equal((await a.tool('get_session', { id: one.id })).data.session.notes, 'Walka.\n\nDopisek.');
    assert.equal((await a.tool('update_session', { id: one.id })).data.error, 'nothing_to_change');
    assert.equal((await a.tool('update_session', { id: one.id, notes: 'a', append_notes: 'b' })).isError, true);
    // the date and the status cannot be changed this way
    await a.tool('update_session', { id: one.id, date: '2020-01-01', status: 'planned', title: 'Smok II' });
    const after = (await a.tool('get_session', { id: one.id })).data.session;
    assert.equal(after.date, '2023-03-18');
    assert.equal(after.status, 'played');
    assert.equal(after.title, 'Smok II');
  });

  it('is written down for the person, and the whole import can be taken back', async () => {
    const page = (await c.get('/api/agents')).json;
    assert.ok(page.events.some((e: any) => e.tool === 'import_sessions' && /3 sessions saved/.test(e.summary)));
    assert.equal(page.imports.length, 2);
    const big = page.imports.find((b: any) => b.sessions === 3);
    assert.ok(big);
    const undo = await c.del(`/api/agents/imports/${big.id}`);
    assert.equal(undo.status, 200);
    assert.equal(undo.json.removed, 3);
    const left = (await c.get('/api/sessions')).json.sessions as any[];
    assert.deepEqual(left.map((s) => s.title), ['Nowa']);
    assert.equal((await c.del(`/api/agents/imports/${big.id}`)).status, 404);
  });
});

describe('importing one-shots (sessions of no campaign)', () => {
  let c: Client;
  let a: Agent;
  before(async () => {
    c = await app.user('oneshot1@example.com');
    a = new Agent((await makeToken(c)).token);
  });
  const sessionsOf = async () => (await c.get('/api/sessions')).json.sessions as any[];
  const systemNames = async () => ((await a.tool('list_systems')).data.systems as any[]).map((s) => s.name);

  const rows = [
    { date: '2025-10-10', time: '19:00', duration_min: 225, title: 'Atomic Trailer Park Boys', notes: 'Rawski Weekend RPG 25.', system: 'Fallout 2d20', gm: 'Hubstern', players: ['Lenka'] },
    { date: '2025-10-11', time: '10:00', title: 'VR MMO RPG', system: 'fallout 2D20', gm: 'Hirtus' },
    { date: '2025-10-11', time: '19:00', title: 'Masz mój głos', system: 'Kult', my_role: 'gm' },
  ];

  it('still wants a campaign unless the row or the call says it is a one-shot', async () => {
    const r = await a.tool('import_sessions', { sessions: rows });
    assert.equal(r.data.errors, 3);
    assert.match(r.data.rows[0].problems[0], /missing_campaign/);
    assert.match(r.data.rows[0].problems[0], /one_shot/);
  });

  it('shows the plan with the game systems that would be added, and writes nothing', async () => {
    const r = await a.tool('import_sessions', { one_shot: true, sessions: rows });
    assert.equal(r.isError, false);
    assert.equal(r.data.dryRun, true);
    assert.equal(r.data.wouldCreate, 3);
    assert.equal(r.data.errors, 0);
    assert.equal(r.data.rows[0].campaign, '(one-shot)');
    assert.equal(r.data.rows[0].system, 'Fallout 2d20');
    assert.equal(r.data.rows[0].newSystem, true);
    assert.deepEqual([...r.data.newGameSystems].sort(), ['Fallout 2d20', 'Kult']);
    assert.equal((await sessionsOf()).length, 0);
    assert.deepEqual(await systemNames(), []);
  });

  it('saves them with no campaign, the system given (added once) and the right roles', async () => {
    const r = await a.tool('import_sessions', { one_shot: true, dry_run: false, sessions: rows });
    assert.equal(r.data.saved, 3, JSON.stringify(r.data));
    assert.deepEqual([...(await systemNames())].sort(), ['Fallout 2d20', 'Kult']);
    const list = await sessionsOf();
    assert.equal(list.length, 3);
    assert.ok(list.every((s) => s.campaignId === null));
    const first = list.find((s) => s.title === 'Atomic Trailer Park Boys');
    assert.equal(first.systemName, 'Fallout 2d20');
    assert.equal(first.time, '19:00');
    assert.equal(first.durationMin, 225);
    assert.equal(first.myRole, 'player');
    assert.deepEqual(first.people.map((p: any) => `${p.name}:${p.role}`).sort(), ['Hubstern:gm', 'Lenka:player']);
    assert.equal(list.find((s) => s.title === 'VR MMO RPG').systemName, 'Fallout 2d20');
    assert.equal(list.find((s) => s.title === 'Masz mój głos').myRole, 'gm');
    const events = (await c.get('/api/agents')).json.events as any[];
    assert.ok(events.some((e) => e.tool === 'import_sessions' && /3 sessions saved to no campaign/.test(e.summary) && /2 new game systems/.test(e.summary)));
  });

  it('adds nothing twice (same date and title, capitals ignored) and finds the system it already has', async () => {
    const again = await a.tool('import_sessions', { one_shot: true, dry_run: false, sessions: rows });
    assert.equal(again.data.saved, 0);
    assert.equal(again.data.duplicates, 3);
    const more = await a.tool('import_sessions', {
      one_shot: true,
      dry_run: false,
      sessions: [{ date: '2025-10-10', title: 'ATOMIC TRAILER PARK BOYS', system: 'Kult' }, { date: '2025-10-12', title: 'Nowa', system: 'KULT' }],
    });
    assert.equal(more.data.saved, 1);
    assert.equal(more.data.duplicates, 1);
    assert.deepEqual([...(await systemNames())].sort(), ['Fallout 2d20', 'Kult']);
  });

  it('keeps a campaign and a one-shot apart, and a row cannot be both', async () => {
    await a.tool('create_campaign', { name: 'Smoczy szlak', system: 'D&D 3.5e' });
    const r = await a.tool('import_sessions', {
      one_shot: true,
      sessions: [
        { date: '2025-10-10', title: 'Atomic Trailer Park Boys', campaign: 'Smoczy szlak', system: 'Kult' },
        { date: '2025-10-13', title: 'Oba', campaign: 'Smoczy szlak', one_shot: true },
        { date: '2025-10-14', title: 'Zły znacznik', one_shot: 'tak' },
        { date: '2025-10-15', title: 'Bez systemu', one_shot: true },
      ],
    });
    assert.equal(r.data.rows[0].result, 'create', 'the same title in a campaign is another session');
    assert.equal(r.data.rows[0].campaign, 'Smoczy szlak');
    assert.match(r.data.rows[0].warnings[0], /system ignored/);
    assert.equal(r.data.rows[0].system, undefined);
    assert.match(r.data.rows[1].problems[0], /campaign_and_one_shot/);
    assert.equal(r.data.rows[2].result, 'error');
    assert.equal(r.data.rows[3].result, 'create');
    assert.equal(r.data.rows[3].system, undefined);
  });

  it('can be taken back, and then only the sessions of that import go', async () => {
    const before = await sessionsOf();
    const saved = await a.tool('import_sessions', { one_shot: true, dry_run: false, sessions: [{ date: '2025-11-01', title: 'Do cofnięcia', system: 'Mrok' }] });
    assert.equal(saved.data.saved, 1);
    const batch = ((await c.get('/api/agents')).json.imports as any[]).find((b) => b.id === saved.data.batchId);
    assert.ok(batch);
    const undo = await c.del(`/api/agents/imports/${batch.id}`);
    assert.equal(undo.status, 200, undo.text);
    assert.equal((await sessionsOf()).length, before.length);
  });
});

describe('what an agent can never reach', () => {
  it('sees only the data of its own account, and the answer for another’s is “not found”', async () => {
    const owner = await app.user('iso1@example.com');
    const stranger = await app.user('iso2@example.com');
    const ownerAgent = new Agent((await makeToken(owner)).token);
    const strangerAgent = new Agent((await makeToken(stranger)).token);
    const camp = (await ownerAgent.tool('create_campaign', { name: 'Tajna kampania' })).data.campaign.id;
    await ownerAgent.tool('import_sessions', { campaign: camp, dry_run: false, sessions: [{ date: '2022-01-01', title: 'Tajna sesja', notes: 'sekret' }] });
    const sid = (await ownerAgent.tool('list_sessions')).data.sessions[0].id;

    assert.deepEqual((await strangerAgent.tool('list_campaigns')).data.campaigns, []);
    assert.deepEqual((await strangerAgent.tool('list_sessions')).data.sessions, []);
    assert.equal((await strangerAgent.tool('get_session', { id: sid })).data.error, 'not_found');
    assert.equal((await strangerAgent.tool('update_session', { id: sid, notes: 'hacked' })).data.error, 'not_found');
    const into = await strangerAgent.tool('import_sessions', { campaign: camp, dry_run: false, sessions: [{ date: '2022-02-02' }] });
    assert.equal(into.data.saved, 0);
    assert.match(into.data.rows[0].problems[0], /unknown_campaign/);
    const byName = await strangerAgent.tool('import_sessions', { campaign: 'Tajna kampania', dry_run: false, sessions: [{ date: '2022-02-02' }] });
    assert.equal(byName.data.saved, 0);
    assert.equal((await owner.get('/api/sessions')).json.sessions.length, 1);
  });

  it('sees a campaign it was invited to, but cannot add to it', async () => {
    const gm = await app.user('iso3@example.com');
    await gm.req('PATCH', '/api/auth/me', { displayName: 'Mistrz Izolacji' });
    const player = await app.user('iso4@example.com');
    await player.req('PATCH', '/api/auth/me', { displayName: 'Gracz Izolacji' });
    const camp = (await gm.post('/api/campaigns', { name: 'Wspólna kampania' })).json.campaign.id;
    const invite = (await gm.post(`/api/campaigns/${camp}/invite`, {})).json.invite.token;
    await player.post(`/api/invites/${invite}/accept`, {});
    const agent = new Agent((await makeToken(player)).token);
    const list = (await agent.tool('list_campaigns')).data.campaigns;
    assert.equal(list.length, 1);
    assert.equal(list[0].ownedByYou, false);
    const r = await agent.tool('import_sessions', { campaign: camp, dry_run: false, sessions: [{ date: '2022-02-02' }] });
    assert.equal(r.data.saved, 0);
  });

  it('gives general data only: the game systems that have sheets, and never e-mail addresses or tokens', async () => {
    const c = await app.user('iso5@example.com');
    const a = new Agent((await makeToken(c)).token);
    const sys = await a.tool('sheet_systems');
    assert.ok(sys.data.systems.some((s: any) => s.id === 'coc7'));
    const everything = JSON.stringify([sys, await a.tool('list_campaigns'), await a.tool('list_systems'), (await a.rpc('tools/list'))]);
    assert.ok(!everything.includes('@example.com'));
    assert.ok(!everything.includes(a.token));
  });

  it('keeps the tokens and the agents’ log out of the export of the account', async () => {
    const c = await app.user('iso6@example.com');
    const { token } = await makeToken(c);
    const a = new Agent(token);
    await a.tool('create_campaign', { name: 'Eksportowana' });
    const exp = await c.get('/api/account/export');
    assert.equal(exp.status, 200);
    assert.ok(!exp.text.includes(token));
    assert.ok(!exp.text.includes(token.slice(0, 10)));
    assert.ok(!exp.text.includes('token_hash'));
  });
});

describe('limits', () => {
  it('refuses more than 200 rows at once and an oversized body', async () => {
    const c = await app.user('lim1@example.com');
    const a = new Agent((await makeToken(c)).token);
    await a.tool('create_campaign', { name: 'Limit' });
    const many = Array.from({ length: 201 }, (_, i) => ({ date: '2022-01-01', title: `S${i}` }));
    assert.equal((await a.tool('import_sessions', { campaign: 'Limit', sessions: many })).isError, true);
    const huge = await a.raw({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'import_sessions', arguments: { campaign: 'Limit', sessions: [{ date: '2022-01-01', notes: 'x'.repeat(1_200_000) }] } } });
    assert.equal(huge.status, 413);
  });

  it('refuses notes longer than a session may have', async () => {
    const c = await app.user('lim2@example.com');
    const a = new Agent((await makeToken(c)).token);
    await a.tool('create_campaign', { name: 'Długie' });
    const r = await a.tool('import_sessions', { campaign: 'Długie', dry_run: false, sessions: [{ date: '2022-01-01', notes: 'x'.repeat(4001) }] });
    assert.equal(r.data.saved, 0);
    assert.match(r.data.rows[0].problems[0], /notes: invalid_description/);
  });
});
