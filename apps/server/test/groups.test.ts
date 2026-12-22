import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { purge } from '../src/routes/polls';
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

describe('a campaign shared with a group', () => {
  let gm: Client;
  let ola: Client;
  let kuba: Client;
  let stranger: Client;
  let campaignId: string;
  let token: string;
  let sessionId: string;

  before(async () => {
    gm = await named('gm@example.com', 'Mistrz');
    ola = await app.user('ola@example.com'); // no display name: she has to give one
    kuba = await named('kuba@example.com', 'Kuba');
    stranger = await named('stranger@example.com', 'Obcy');
    const sys = (await gm.post('/api/systems', { name: 'Zew Cthulhu 7e' })).json.system.id;
    const c = await gm.post('/api/campaigns', { name: 'Druga', systemId: sys, myRole: 'gm', people: [{ name: 'Ola', role: 'player' }, { name: 'Basia', role: 'player' }] });
    campaignId = c.json.campaign.id;
    const s = await gm.post('/api/sessions', { campaignId, date: '2026-05-01', time: '18:00', status: 'played', durationMin: 240 });
    sessionId = s.json.session.id;
    await gm.post('/api/sessions', { campaignId, date: '2026-12-01', status: 'planned' });
  });

  it('is invisible to somebody who was not invited', async () => {
    assert.equal((await stranger.get(`/api/campaigns/${campaignId}`)).status, 404);
    assert.equal((await stranger.get(`/api/sessions/${sessionId}`)).status, 404);
    assert.deepEqual((await stranger.get('/api/campaigns')).json.campaigns, []);
    assert.equal((await stranger.get('/api/invites/nie-ma-takiego')).status, 404);
  });

  it('is joined through a link; the organiser can type a name that a new member then claims', async () => {
    assert.equal((await ola.post(`/api/campaigns/${campaignId}/invite`)).status, 404, 'only the owner makes a link');
    const inv = await gm.post(`/api/campaigns/${campaignId}/invite`);
    token = inv.json.invite.token;
    assert.ok(token.length >= 40);
    assert.equal((await gm.get(`/api/campaigns/${campaignId}`)).json.invite.token, token);
    assert.equal((await ola.get(`/api/campaigns/${campaignId}`)).status, 404, 'the link alone is not membership');

    const preview = (await ola.get(`/api/invites/${token}`)).json;
    assert.equal(preview.campaign.name, 'Druga');
    assert.equal(preview.campaign.ownerName, 'Mistrz');
    assert.equal(preview.needsName, true);
    assert.equal(preview.signedIn, true);
    assert.deepEqual(preview.claimable.map((x: { name: string }) => x.name), ['Ola', 'Basia']);

    // signed out: who invites and to what, never who plays nor the id of the campaign
    const visitor = await app.client().get(`/api/invites/${token}`);
    assert.equal(visitor.status, 200);
    assert.deepEqual(visitor.json, { signedIn: false, campaign: { name: 'Druga', systemName: 'Zew Cthulhu 7e', ownerName: 'Mistrz' }, alreadyMember: false, claimable: [], needsName: false });
    assert.equal((await app.client().get('/api/invites/nie-ma-takiego')).status, 404);
    assert.equal((await app.client().post(`/api/invites/${token}/accept`, {})).status, 401);

    assert.equal((await ola.post(`/api/invites/${token}/accept`, {})).json.error, 'name_required');
    const claim = preview.claimable.find((x: { name: string }) => x.name === 'Ola').id;
    assert.equal((await ola.post(`/api/invites/${token}/accept`, { claim: 999999 })).status, 409);
    const ok = await ola.post(`/api/invites/${token}/accept`, { claim });
    assert.equal(ok.json.joined, true);
    assert.equal((await ola.get('/api/auth/me')).json.user.displayName, 'Ola', 'the account without a name takes the one she joined with');
    assert.equal((await ola.post(`/api/invites/${token}/accept`, {})).json.joined, false, 'a second time changes nothing');

    const camp = (await ola.get(`/api/campaigns/${campaignId}`)).json;
    assert.equal(camp.campaign.mine, false);
    assert.equal(camp.campaign.myRole, 'player');
    assert.equal(camp.invite, null, 'a member does not get the link');
    const mem = camp.campaign.members.map((m: { name: string }) => m.name).sort();
    assert.deepEqual(mem, ['Mistrz'], 'the other accounts');
    assert.deepEqual(camp.campaign.people.map((p: { name: string }) => p.name), ['Basia'], 'her typed name became her account');

    // somebody with a name of their own just takes it
    assert.equal((await kuba.post(`/api/invites/${token}/accept`, {})).json.joined, true);
  });

  it('shows the sessions of the campaign to its members, read only', async () => {
    const list = (await ola.get('/api/sessions')).json.sessions;
    assert.equal(list.length, 2);
    assert.ok(list.every((s: { mine: boolean; myRole: string }) => !s.mine && s.myRole === 'player'));
    assert.equal((await ola.get(`/api/sessions/${sessionId}`)).json.session.systemName, 'Zew Cthulhu 7e');
    assert.equal((await ola.put(`/api/sessions/${sessionId}`, { campaignId, date: '2026-05-02' })).status, 404);
    assert.equal((await ola.req('PATCH', `/api/sessions/${sessionId}`, { status: 'cancelled' })).status, 404);
    assert.equal((await ola.del(`/api/sessions/${sessionId}`)).status, 404);
    assert.equal((await ola.put(`/api/campaigns/${campaignId}`, { name: 'Moja', myRole: 'gm' })).status, 404);
    assert.equal((await ola.del(`/api/campaigns/${campaignId}`)).status, 404);
    assert.equal((await ola.post('/api/sessions', { campaignId, date: '2026-06-01' })).status, 400, 'a member cannot add sessions to it');
  });

  it('counts the played sessions of the campaign in the statistics of a member', async () => {
    const s = (await ola.get('/api/stats?year=2026')).json;
    assert.equal(s.totals.played, 1);
    assert.equal(s.totals.asPlayer, 1);
    assert.equal(s.totals.asGm, 0);
    assert.equal(s.totals.hours, 4);
    assert.equal(s.bySystem[0].name, 'Zew Cthulhu 7e');
    assert.equal((await gm.get('/api/stats?year=2026')).json.totals.asGm, 1);
  });

  it('keeps the members when the organiser saves the form', async () => {
    const put = await gm.put(`/api/campaigns/${campaignId}`, { name: 'Druga', myRole: 'gm', people: [{ name: 'Basia', role: 'player' }] });
    assert.equal(put.status, 200);
    assert.deepEqual(put.json.campaign.members.map((m: { name: string }) => m.name).sort(), ['Kuba', 'Ola']);
    assert.equal((await ola.get(`/api/campaigns/${campaignId}`)).status, 200);
  });

  it('gives an account a name only when it has none and nobody else uses it', async () => {
    const host = await named('host-of-names@example.com', 'Gospodarz');
    const other = (await host.post('/api/campaigns', { name: 'Imiona', myRole: 'gm', people: [] })).json.campaign.id;
    const token = (await host.post(`/api/campaigns/${other}/invite`)).json.invite.token;
    const own = await named('own-name@example.com', 'Zosia');
    assert.equal((await own.post(`/api/invites/${token}/accept`, { name: 'Zosieńka' })).json.joined, true);
    assert.equal((await own.get('/api/auth/me')).json.user.displayName, 'Zosia');
    const twin = await app.user('twin@example.com');
    assert.equal((await twin.post(`/api/invites/${token}/accept`, { name: 'zosia' })).json.joined, true);
    assert.equal((await twin.get('/api/auth/me')).json.user.displayName, '');
  });

  it('tells the organiser who joined', async () => {
    const n = (await gm.get('/api/notifications')).json;
    assert.equal(n.unread, 2);
    assert.deepEqual(n.notifications.map((x: { kind: string }) => x.kind), ['member_joined', 'member_joined']);
    assert.equal(n.notifications[1].data.name, 'Ola');
    assert.equal((await gm.get('/api/notifications/count')).json.unread, 2);
    assert.equal((await gm.post('/api/notifications/read', { ids: [n.notifications[0].id] })).json.unread, 1);
    assert.equal((await gm.post('/api/notifications/read', { all: true })).json.unread, 0);
    assert.equal((await ola.post('/api/notifications/read', { ids: [n.notifications[1].id] })).json.unread, 0, 'not somebody else\'s');
    assert.equal((await gm.get('/api/notifications/count')).status, 200);
  });

  it('has announcements of the organiser only', async () => {
    assert.equal((await ola.post(`/api/campaigns/${campaignId}/announcements`, { text: 'Hej' })).status, 404);
    const a = await gm.post(`/api/campaigns/${campaignId}/announcements`, { text: 'Przynieście kości' });
    assert.equal(a.status, 201);
    assert.equal(a.json.announcements[0].author, 'Mistrz');
    assert.equal((await gm.post(`/api/campaigns/${campaignId}/announcements`, { text: '  ' })).status, 400);
    const seen = (await ola.get(`/api/campaigns/${campaignId}`)).json.announcements;
    assert.equal(seen[0].text, 'Przynieście kości');
    const note = (await ola.get('/api/notifications')).json.notifications[0];
    assert.equal(note.kind, 'announcement');
    assert.equal(note.data.where, 'Druga');
    assert.equal((await gm.get('/api/notifications')).json.notifications.filter((x: { kind: string }) => x.kind === 'announcement').length, 0, 'not to the author');

    const s = await gm.post(`/api/sessions/${sessionId}/announcements`, { text: 'Zaczynamy o 18:00' });
    assert.equal(s.status, 201);
    assert.equal((await ola.get(`/api/sessions/${sessionId}`)).json.announcements[0].text, 'Zaczynamy o 18:00');
    assert.equal((await ola.del(`/api/announcements/${seen[0].id}`)).status, 404);
    assert.equal((await gm.del(`/api/announcements/${seen[0].id}`)).status, 204);
  });

  it('rotates the link, and a member can leave or be removed', async () => {
    const second = (await gm.post(`/api/campaigns/${campaignId}/invite`)).json.invite.token;
    assert.notEqual(second, token);
    assert.equal((await stranger.get(`/api/invites/${token}`)).status, 404, 'the old link is dead');
    assert.equal((await stranger.get(`/api/invites/${second}`)).status, 200);

    assert.equal((await gm.post(`/api/campaigns/${campaignId}/leave`)).json.error, 'owner_cannot_leave');
    assert.equal((await ola.post(`/api/campaigns/${campaignId}/leave`)).status, 204);
    assert.equal((await ola.get(`/api/campaigns/${campaignId}`)).status, 404);
    assert.deepEqual((await ola.get('/api/sessions')).json.sessions, []);

    const kubaRow = (await gm.get(`/api/campaigns/${campaignId}`)).json.campaign.members.find((m: { name: string }) => m.name === 'Kuba');
    assert.equal((await ola.del(`/api/campaigns/${campaignId}/members/${kubaRow.id}`)).status, 404);
    assert.equal((await gm.del(`/api/campaigns/${campaignId}/members/${kubaRow.id}`)).status, 204);
    assert.equal((await kuba.get(`/api/campaigns/${campaignId}`)).status, 404);
    assert.equal((await kuba.get('/api/notifications')).json.notifications[0].kind, 'member_removed');

    assert.equal((await gm.del(`/api/campaigns/${campaignId}/invite`)).status, 204);
    assert.equal((await stranger.get(`/api/invites/${second}`)).status, 404);
  });

  it('makes a campaign owner\'s deletion of the account leave nobody with the name of a stranger', async () => {
    const leaver = await named('leaver@example.com', 'Odchodzący');
    const t = (await gm.post(`/api/campaigns/${campaignId}/invite`)).json.invite.token;
    await leaver.post(`/api/invites/${t}/accept`, {});
    assert.equal((await leaver.post('/api/auth/delete-account', { password: 'correct-horse-battery' })).status, 204);
    const camp = (await gm.get(`/api/campaigns/${campaignId}`)).json.campaign;
    assert.ok(camp.people.some((p: { name: string }) => p.name === 'deleted user'));
    assert.ok(!camp.members.some((m: { name: string }) => m.name === 'Odchodzący'));
  });
});

describe('polls for a date', () => {
  let gm: Client;
  let player: Client;
  let campaignId: string;
  let poll: { id: string; token: string };
  let options: { id: string; date: string; time: string | null }[];
  let guestToken: string;

  before(async () => {
    gm = await named('poll-gm@example.com', 'Organizator');
    player = await named('poll-player@example.com', 'Gracz');
    campaignId = (await gm.post('/api/campaigns', { name: 'Ankietowa', myRole: 'gm' })).json.campaign.id;
    const t = (await gm.post(`/api/campaigns/${campaignId}/invite`)).json.invite.token;
    await player.post(`/api/invites/${t}/accept`, {});
    await player.post('/api/busy', { date: '2027-03-06' }); // the whole day
  });

  const create = async (body: Record<string, unknown> = {}) =>
    gm.post('/api/polls', { title: 'Kiedy gramy?', campaignId, options: [{ date: '2027-03-06', time: '18:00' }, { date: '2027-03-07', time: '18:00' }, { date: '2027-03-13' }], ...body });

  it('is created with options, and the members hear about it', async () => {
    assert.equal((await create({ options: [{ date: '2027-03-06' }] })).status, 400, 'at least two options');
    assert.equal((await create({ options: [{ date: '2027-03-06' }, { date: '2027-03-06' }] })).status, 400, 'no duplicates');
    assert.equal((await create({ options: [{ date: 'jutro' }, { date: '2027-03-06' }] })).status, 400);
    assert.equal((await player.post('/api/polls', { title: 'X', campaignId, options: [{ date: '2027-03-06' }, { date: '2027-03-07' }] })).status, 400, 'not into somebody else\'s campaign');
    const r = await create();
    assert.equal(r.status, 201);
    poll = r.json.poll;
    const n = (await player.get('/api/notifications')).json.notifications.find((x: { kind: string }) => x.kind === 'poll_opened');
    assert.equal(n.data.token, poll.token);
    assert.equal((await gm.get('/api/notifications')).json.notifications.filter((x: { kind: string }) => x.kind === 'poll_opened').length, 0);
    assert.equal((await player.get('/api/polls')).json.polls[0].mine, false);
    assert.equal((await gm.get('/api/polls')).json.polls[0].mine, true);
  });

  it('shows a member which dates clash with what they have', async () => {
    const seen = (await player.get(`/api/polls/link/${poll.token}`)).json.poll;
    options = seen.options;
    assert.equal(options.length, 3);
    assert.equal(seen.token, poll.token, 'a member can copy the link');
    assert.equal(seen.conflicts[options[0]!.id], 'busy');
    assert.equal(seen.conflicts[options[1]!.id], undefined);
  });

  it('takes the votes of accounts and of guests under a signature', async () => {
    const anon = new (await import('./helpers')).Client(app.url);
    const seenByGuest = (await anon.get(`/api/polls/link/${poll.token}`)).json.poll;
    assert.equal(seenByGuest.token, null, 'a guest does not get the owner\'s data');
    assert.equal(seenByGuest.owner, false);

    const answers = { [options[0]!.id]: 'no', [options[1]!.id]: 'yes', [options[2]!.id]: 'maybe' };
    assert.equal((await player.req('PUT', `/api/polls/link/${poll.token}/vote`, { answers })).status, 200);
    assert.equal((await anon.req('PUT', `/api/polls/link/${poll.token}/vote`, { answers })).status, 400, 'a guest needs a name');
    assert.equal((await anon.req('PUT', `/api/polls/link/${poll.token}/vote`, { answers: { zle: 'yes' }, name: 'Zosia' })).status, 400);
    assert.equal((await anon.req('PUT', `/api/polls/link/${poll.token}/vote`, { answers: { [options[0]!.id]: 'tak' }, name: 'Zosia' })).status, 400);
    const first = await anon.req('PUT', `/api/polls/link/${poll.token}/vote`, { answers, name: 'Zosia' });
    assert.equal(first.status, 200);
    guestToken = first.json.guestToken;
    assert.ok(guestToken.length >= 40);

    const other = new (await import('./helpers')).Client(app.url);
    assert.equal((await other.req('PUT', `/api/polls/link/${poll.token}/vote`, { answers, name: 'zosia' })).json.error, 'name_taken');

    // the guest changes her own vote with her secret, and only with it
    const change = { [options[0]!.id]: 'yes', [options[1]!.id]: 'yes' };
    const edit = await anon.req('PUT', `/api/polls/link/${poll.token}/vote`, { answers: change, name: 'Zosia' }, { 'x-guest-token': guestToken });
    assert.equal(edit.status, 200);
    assert.equal(edit.json.guestToken, null);
    const mine = (await anon.req('GET', `/api/polls/link/${poll.token}`, undefined, { 'x-guest-token': guestToken })).json.poll.votes;
    assert.equal(mine.filter((v: { mine: boolean }) => v.mine).length, 1);
    assert.equal(mine.length, 2, 'one account and one guest');
    assert.deepEqual(mine.find((v: { guest: boolean }) => v.guest).answers, change);
    assert.equal(mine.find((v: { mine: boolean }) => v.mine).name, 'Zosia');
    const names = (await gm.get(`/api/polls/link/${poll.token}`)).json.poll.votes.map((v: { name: string; guest: boolean }) => `${v.name}${v.guest ? '*' : ''}`);
    assert.deepEqual(names, ['Gracz', 'Zosia*']);
    assert.equal((await other.req('DELETE', `/api/polls/link/${poll.token}/vote`, undefined, { 'x-guest-token': 'x'.repeat(43) })).status, 404, 'a wrong secret deletes nothing');
  });

  it('can refuse guests', async () => {
    const closed = (await create({ title: 'Tylko konta', allowGuests: false })).json.poll;
    const anon = new (await import('./helpers')).Client(app.url);
    assert.equal((await anon.get(`/api/polls/link/${closed.token}`)).json.needsLogin, true);
    assert.equal((await anon.req('PUT', `/api/polls/link/${closed.token}/vote`, { answers: {}, name: 'Ktoś' })).status, 401);
    assert.equal((await gm.get(`/api/polls/link/${closed.token}`)).status, 200);
    assert.equal((await gm.del(`/api/polls/${closed.id}`)).status, 204);
  });

  it('is closed by the organiser, and the chosen date lands in the calendar of the members', async () => {
    assert.equal((await player.post(`/api/polls/${poll.id}/close`, { optionId: options[1]!.id })).status, 404, 'only the owner');
    assert.equal((await gm.post(`/api/polls/${poll.id}/close`, { optionId: 'nie-ma' })).status, 400);
    const r = await gm.post(`/api/polls/${poll.id}/close`, { optionId: options[1]!.id, durationMin: 240 });
    assert.equal(r.status, 200);
    const list = (await player.get('/api/sessions')).json.sessions;
    const s = list.find((x: { id: string }) => x.id === r.json.sessionId);
    assert.equal(s.date, '2027-03-07');
    assert.equal(s.time, '18:00');
    assert.equal(s.status, 'planned');
    assert.equal(s.campaignName, 'Ankietowa');
    assert.equal(s.mine, false);
    const n = (await player.get('/api/notifications')).json.notifications[0];
    assert.equal(n.kind, 'date_chosen');
    assert.equal(n.data.date, '2027-03-07');
    assert.equal((await gm.post(`/api/polls/${poll.id}/close`, { optionId: options[1]!.id })).status, 409);
    assert.equal((await player.req('PUT', `/api/polls/link/${poll.token}/vote`, { answers: {} })).status, 409, 'nobody votes in a closed poll');
    const seen = (await player.get(`/api/polls/link/${poll.token}`)).json.poll;
    assert.equal(seen.status, 'closed');
    assert.equal(seen.chosenOptionId, options[1]!.id);
    assert.equal(seen.sessionId, r.json.sessionId);
  });

  it('puts the people who said yes at the table when the poll has no campaign', async () => {
    const p = (await gm.post('/api/polls', { title: 'Jednorazówka', options: [{ date: '2027-04-03', time: '17:00' }, { date: '2027-04-04' }] })).json.poll;
    const opts = (await gm.get(`/api/polls/link/${p.token}`)).json.poll.options;
    const yes = { [opts[0].id]: 'yes' };
    await player.req('PUT', `/api/polls/link/${p.token}/vote`, { answers: yes });
    const anon = new (await import('./helpers')).Client(app.url);
    await anon.req('PUT', `/api/polls/link/${p.token}/vote`, { answers: yes, name: 'Gość' });
    await anon.req('PUT', `/api/polls/link/${p.token}/vote`, { answers: { [opts[1].id]: 'yes' }, name: 'Inny' });
    const r = await gm.post(`/api/polls/${p.id}/close`, { optionId: opts[0].id });
    const s = (await gm.get(`/api/sessions/${r.json.sessionId}`)).json.session;
    assert.equal(s.title, 'Jednorazówka');
    assert.equal(s.myRole, 'gm');
    assert.deepEqual(s.people.map((x: { name: string }) => x.name), ['Gość']);
    assert.deepEqual(s.members.map((x: { name: string }) => x.name), ['Gracz']);
    // the account can see the session now, although there is no campaign
    assert.equal((await player.get(`/api/sessions/${r.json.sessionId}`)).status, 200);
    assert.equal((await player.get('/api/notifications')).json.notifications[0].kind, 'date_chosen');
  });

  it('forgets the guests of a poll thirty days after it closed, and keeps the accounts', async () => {
    const { votes } = purge(app.running.app, Date.now());
    assert.equal(votes, 0, 'not yet');
    const later = purge(app.running.app, Date.now() + 31 * 24 * 3600 * 1000);
    assert.ok(later.votes >= 1);
    const seen = (await gm.get(`/api/polls/link/${poll.token}`)).json.poll.votes;
    assert.deepEqual(seen.map((v: { name: string }) => v.name), ['Gracz']);
  });

  it('turns the votes of a deleted account into "deleted user"', async () => {
    const p = (await gm.post('/api/polls', { title: 'Do usunięcia', options: [{ date: '2027-05-01' }, { date: '2027-05-02' }] })).json.poll;
    const opts = (await gm.get(`/api/polls/link/${p.token}`)).json.poll.options;
    const doomed = await named('doomed@example.com', 'Skazany');
    await doomed.req('PUT', `/api/polls/link/${p.token}/vote`, { answers: { [opts[0].id]: 'yes' } });
    await doomed.post('/api/auth/delete-account', { password: 'correct-horse-battery' });
    const votes = (await gm.get(`/api/polls/link/${p.token}`)).json.poll.votes;
    assert.equal(votes[0].name, 'deleted user');
    assert.equal(votes[0].mine, false);
  });
});
