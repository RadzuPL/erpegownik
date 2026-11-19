import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { Client, startApp, type TestApp } from './helpers';

let app: TestApp;
before(async () => {
  app = await startApp();
});
after(async () => {
  await app.close();
});

const named = async (email: string, name: string): Promise<Client> => {
  const c = await app.user(email);
  await c.req('PATCH', '/api/auth/me', { displayName: name });
  return c;
};
const idOf = async (c: Client) => (await c.get('/api/auth/me')).json.user.id as string;

describe('the export of an account’s data', () => {
  let gm: Client;
  let player: Client;
  let friend: Client;
  let playerId: string;
  let campaignId: string;
  let sessionId: string;
  let pollToken: string;
  let inviteToken: string;
  let signupToken: string;
  let friendLinkToken: string;
  let shareToken: string;
  let liveToken: string;

  before(async () => {
    gm = await named('gm9@example.com', 'Mistrz Eksportu');
    player = await named('player9@example.com', 'Gracz Eksportu');
    friend = await named('friend9@example.com', 'Znajomy Eksportu');
    playerId = await idOf(player);
    campaignId = (await gm.post('/api/campaigns', { name: 'Kampania danych', description: 'opis kampanii', people: [{ name: 'Ręczny Gracz', role: 'player' }] })).json.campaign.id;
    inviteToken = (await gm.post(`/api/campaigns/${campaignId}/invite`, {})).json.invite.token;
    await player.post(`/api/invites/${inviteToken}/accept`, {});
    await gm.post(`/api/campaigns/${campaignId}/announcements`, { text: 'Przynieście kości' });
    sessionId = (await gm.post('/api/sessions', { campaignId, date: '2031-07-01', time: '18:00', durationMin: 180, status: 'planned', title: 'Sesja danych', description: 'opis sesji' })).json.session.id;
    signupToken = (await gm.post(`/api/sessions/${sessionId}/signup-link`, {})).json.signup.token;
    await player.post(`/api/open/${signupToken}/signup`, {});
    friendLinkToken = (await gm.post('/api/friend-link', {})).json.link.token;
    await gm.post('/api/busy', { date: '2031-07-02', fromTime: '10:00', toTime: '12:00' });
    const poll = (await gm.post('/api/polls', { title: 'Kiedy w lipcu?', campaignId, options: [{ date: '2031-07-10', time: '18:00' }, { date: '2031-07-11' }] })).json.poll;
    pollToken = poll.token;
    const options = (await gm.get(`/api/polls/link/${pollToken}`)).json.poll.options as { id: string }[];
    await player.req('PUT', `/api/polls/link/${pollToken}/vote`, { answers: { [options[0]!.id]: 'yes', [options[1]!.id]: 'no' } });
    await new Client(app.url).req('PUT', `/api/polls/link/${pollToken}/vote`, { answers: { [options[0]!.id]: 'maybe', [options[1]!.id]: 'yes' }, name: 'Gość Zosia' });
    // a character sheet with a note, for the list of cards
    const card = (await gm.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id as string;
    await gm.put(`/api/characters/${card}`, { values: { name: 'Harvey Eksportu', str: 55 } });
    await gm.post(`/api/characters/${card}/notes`, { title: 'Pierwsza sesja', body: 'Notatka właściciela' });
    shareToken = (await gm.post(`/api/characters/${card}/links`, { kind: 'snapshot' })).json.links.snapshot.token;
    liveToken = (await gm.post(`/api/characters/${card}/links`, { kind: 'live' })).json.links.live.token;
    // a friendship, for the list of friends
    await friend.req('PATCH', '/api/auth/me', { searchable: true });
    await gm.post('/api/friends/requests', { userId: await idOf(friend) });
    await friend.post(`/api/friends/${(await friend.get('/api/friends')).json.incoming[0].friendshipId}/accept`, {});
  });

  it('is a JSON file with a name, for signed-in accounts only', async () => {
    assert.equal((await app.client().get('/api/account/export')).status, 401);
    const r = await gm.get('/api/account/export');
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type') ?? '', /application\/json/);
    assert.match(r.headers.get('content-disposition') ?? '', /^attachment; filename="erpegownik-data-\d{4}-\d{2}-\d{2}\.json"$/);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    const d = JSON.parse(r.text);
    assert.equal(d.format, 'erpegownik-export');
    assert.equal(d.version, 2);
    assert.ok(!Number.isNaN(Date.parse(d.exportedAt)));
  });

  it('holds the owner’s own entries with the people in them', async () => {
    const d = JSON.parse((await gm.get('/api/account/export')).text);
    assert.equal(d.account.email, 'gm9@example.com');
    assert.equal(d.account.displayName, 'Mistrz Eksportu');
    assert.equal(d.account.signIn.password, true);
    const c = d.campaigns.find((x: { name: string }) => x.name === 'Kampania danych');
    assert.equal(c.description, 'opis kampanii');
    assert.deepEqual(c.members.map((m: { name: string; hasAccount: boolean }) => [m.name, m.hasAccount]).sort(), [['Gracz Eksportu', true], ['Mistrz Eksportu', true], ['Ręczny Gracz', false]]);
    assert.equal(c.announcements[0].text, 'Przynieście kości');
    assert.equal(c.announcements[0].writtenByMe, true);
    const s = d.sessions.find((x: { title: string }) => x.title === 'Sesja danych');
    assert.equal(s.campaignId, campaignId);
    assert.equal(s.date, '2031-07-01');
    assert.equal(s.time, '18:00');
    assert.equal(s.durationMin, 180);
    assert.ok(s.participants.some((p: { name: string }) => p.name === 'Gracz Eksportu'));
    assert.deepEqual(d.busyTimes, [{ date: '2031-07-02', from: '10:00', to: '12:00' }]);
    assert.deepEqual(d.friends.friends, ['Znajomy Eksportu']);
    const p = d.polls[0];
    assert.equal(p.title, 'Kiedy w lipcu?');
    assert.deepEqual(p.options, [{ date: '2031-07-10', time: '18:00' }, { date: '2031-07-11', time: null }]);
    const votes = Object.fromEntries(p.votes.map((v: { name: string; answers: { answer: string }[] }) => [v.name, v.answers.map((a) => a.answer)]));
    assert.deepEqual(votes, { 'Gracz Eksportu': ['yes', 'no'], 'Gość Zosia': ['maybe', 'yes'] });
  });

  it('holds the owner’s character sheets in the format of a card file, with their notes, and nobody else’s', async () => {
    const d = (await gm.get('/api/account/export')).json;
    assert.equal(d.cards.length, 1);
    assert.equal(d.cards[0].format, 'erpegownik-card');
    assert.equal(d.cards[0].name, 'Harvey Eksportu');
    assert.equal(d.cards[0].values.str, 55);
    assert.equal(d.cards[0].notes[0].body, 'Notatka właściciela');
    assert.deepEqual((await player.get('/api/account/export')).json.cards, []);
    assert.ok(!(await player.get('/api/account/export')).text.includes('Harvey Eksportu'), 'a card is not shared by being in the same campaign');
  });

  it('holds what a player took part in without owning it', async () => {
    const d = JSON.parse((await player.get('/api/account/export')).text);
    assert.deepEqual(d.campaigns, [], 'the player owns nothing');
    assert.deepEqual(d.partOf.campaigns, [{ name: 'Kampania danych', organiser: 'Mistrz Eksportu', role: 'player' }]);
    assert.equal(d.partOf.sessions[0].title, 'Sesja danych');
    assert.equal(d.partOf.signups[0].status, 'confirmed');
    assert.deepEqual(d.partOf.pollVotes.map((v: { answer: string }) => v.answer), ['yes', 'no']);
    assert.ok(d.notifications.some((n: { kind: string }) => n.kind === 'poll_opened'));
  });

  it('never holds a secret, a link, or another account’s e-mail address or id', async () => {
    for (const who of [gm, player, friend]) {
      const text = (await who.get('/api/account/export')).text;
      for (const secret of [pollToken, inviteToken, signupToken, friendLinkToken, shareToken, liveToken]) assert.ok(!text.includes(secret), 'a link that works as a key');
      assert.ok(!/scrypt|password_hash|token_hash/i.test(text));
      for (const other of ['gm9@', 'player9@', 'friend9@']) {
        const own = who === gm ? 'gm9@' : who === player ? 'player9@' : 'friend9@';
        if (other !== own) assert.ok(!text.includes(other), `the e-mail address of somebody else (${other})`);
      }
    }
    const playerText = (await gm.get('/api/account/export')).text;
    assert.ok(!playerText.includes(playerId), 'no id of another account');
  });

  it('is limited to ten files an hour', async () => {
    const x = await named('limit9@example.com', 'Limit');
    let last = 0;
    for (let i = 0; i < 11; i++) last = (await x.get('/api/account/export')).status;
    assert.equal(last, 429);
  });
});
