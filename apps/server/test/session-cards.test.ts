import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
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
const idOf = async (c: Client) => (await c.get('/api/auth/me')).json.user.id as string;
/** Makes two accounts friends (the one asked has a findable profile for a moment). */
const befriend = async (a: Client, b: Client) => {
  await b.req('PATCH', '/api/auth/me', { searchable: true });
  assert.equal((await a.post('/api/friends/requests', { userId: await idOf(b) })).status, 201);
  const id = (await b.get('/api/friends')).json.incoming[0].friendshipId;
  assert.equal((await b.post(`/api/friends/${id}/accept`, {})).status, 200);
  await b.req('PATCH', '/api/auth/me', { searchable: false });
};
/** The organiser invites a friend to a session and the friend accepts. */
const invite = async (owner: Client, friend: Client, sessionId: string) => {
  assert.equal((await owner.post(`/api/sessions/${sessionId}/invitations`, { userId: await idOf(friend) })).status, 201);
  const id = (await friend.get('/api/invitations')).json.invitations[0].id;
  assert.equal((await friend.post(`/api/invitations/${id}/accept`, {})).status, 200);
};
const makeCard = async (who: Client, values: Record<string, unknown>): Promise<string> => {
  const id = (await who.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id as string;
  assert.equal((await who.put(`/api/characters/${id}`, { values })).status, 200);
  return id;
};
interface Entry {
  userId: string;
  rowId: number | null;
  role: 'player' | 'gm';
  you: boolean;
  organiser: boolean;
  playerName: string;
  canPick: boolean;
  canSetRole: boolean;
  character: null | { id: string; name: string; fromCampaign: boolean; canOpen: boolean };
}
const roster = async (c: Client, sessionId: string): Promise<Entry[]> => {
  const r = await c.get(`/api/sessions/${sessionId}/cards`);
  assert.equal(r.status, 200, r.text);
  return r.json.members as Entry[];
};

describe('the characters of a one-shot', () => {
  let gm: Client;
  let ola: Client;
  let kuba: Client;
  let stranger: Client;
  let sid: string;
  let olaCard: string;
  let kubaCard: string;
  let gmCard: string;

  before(async () => {
    gm = await named('sc-gm@example.com', 'Mistrz');
    ola = await named('sc-ola@example.com', 'Ola');
    kuba = await named('sc-kuba@example.com', 'Kuba');
    stranger = await named('sc-stranger@example.com', 'Obcy');
    await befriend(gm, ola);
    await befriend(gm, kuba);
    sid = (await gm.post('/api/sessions', { date: '2031-05-01', time: '18:00', status: 'planned', title: 'Jednostrzał', myRole: 'gm' })).json.session.id;
    await invite(gm, ola, sid);
    olaCard = await makeCard(ola, { name: 'Harvey', player: 'Aleksandra' });
    kubaCard = await makeCard(kuba, { name: 'Zofia' });
    gmCard = await makeCard(gm, { name: 'Pan Burmistrz' });
  });

  it('shows who accepted on the page of the session, to the organiser and to the one who accepted', async () => {
    for (const who of [gm, ola]) {
      const list = await roster(who, sid);
      assert.deepEqual(list.map((m) => m.playerName), ['Mistrz', 'Ola']);
      assert.equal(list[0]!.role, 'gm');
      assert.equal(list[1]!.role, 'player');
      assert.ok(list.every((m) => m.character === null));
      assert.equal(JSON.stringify(list).includes('@'), false, 'no e-mail address');
    }
    assert.equal((await roster(ola, sid)).find((m) => m.you)!.canPick, true);
    assert.equal((await roster(gm, sid)).find((m) => m.organiser)!.canSetRole, false, 'the organiser keeps their own role in the form');
  });

  it('is closed to a stranger and to somebody not invited', async () => {
    assert.equal((await stranger.get(`/api/sessions/${sid}/cards`)).status, 404);
    assert.equal((await stranger.put(`/api/sessions/${sid}/character`, { characterId: null })).status, 404);
    assert.equal((await kuba.get(`/api/sessions/${sid}/cards`)).status, 404, 'a friend who was not invited');
    assert.equal((await app.client().get(`/api/sessions/${sid}/cards`)).status, 401);
  });

  it('lets a participant bring a card of their own only, and take it away again', async () => {
    assert.equal((await ola.put(`/api/sessions/${sid}/character`, { characterId: kubaCard })).status, 404, "somebody else's card");
    assert.equal((await ola.put(`/api/sessions/${sid}/character`, { characterId: 'nope' })).status, 404);
    assert.equal((await ola.put(`/api/sessions/${sid}/character`, { characterId: 5 })).status, 400);
    assert.equal((await ola.put(`/api/sessions/${sid}/character`, { characterId: olaCard })).status, 200);
    const mine = (await roster(ola, sid)).find((m) => m.you)!;
    assert.equal(mine.character?.id, olaCard);
    assert.equal(mine.character?.fromCampaign, false);
    assert.equal(mine.playerName, 'Aleksandra', 'the name typed on the card wins over the account name');
  });

  it('opens the whole card for its owner and the game master of the session, read only, and no further', async () => {
    const seen = (await roster(gm, sid)).find((m) => m.character?.id === olaCard)!;
    assert.equal(seen.character?.canOpen, true);
    const r = await gm.get(`/api/characters/${olaCard}`);
    assert.equal(r.status, 200);
    assert.equal(r.json.character.access, 'gm');
    assert.equal((await gm.put(`/api/characters/${olaCard}`, { values: { name: 'Zmienione' } })).status, 404, 'a game master changes nothing');
    assert.equal((await stranger.get(`/api/characters/${olaCard}`)).status, 404);
    assert.equal((await kuba.get(`/api/characters/${olaCard}`)).status, 404, 'a bystander');
  });

  it('shows another player only the name, the player and the picture', async () => {
    const olaSeen = await roster(ola, sid);
    const gmEntry = olaSeen.find((m) => m.organiser)!;
    assert.equal(gmEntry.character, null);
    await gm.put(`/api/sessions/${sid}/character`, { characterId: gmCard });
    const again = (await roster(ola, sid)).find((m) => m.organiser)!;
    assert.equal(again.character?.name, 'Pan Burmistrz', 'the game master may bring a card too (an NPC, say)');
    assert.equal(again.character?.canOpen, true, 'a player opens the basics of it');
    assert.equal((await ola.get(`/api/characters/${gmCard}`)).json.character.access, 'member', 'and reads the basics only');
  });

  it('makes a player a game master of the session only on the organiser\'s word', async () => {
    await invite(gm, kuba, sid);
    await kuba.put(`/api/sessions/${sid}/character`, { characterId: kubaCard });
    const kubaRow = (await roster(gm, sid)).find((m) => m.playerName === 'Kuba')!;
    assert.equal(kubaRow.canSetRole, true);
    assert.equal((await kuba.put(`/api/sessions/${sid}/participants/${kubaRow.rowId}/role`, { role: 'gm' })).status, 404, 'a player cannot promote themselves');
    assert.equal((await ola.put(`/api/sessions/${sid}/participants/${kubaRow.rowId}/role`, { role: 'gm' })).status, 404);
    assert.equal((await gm.put(`/api/sessions/${sid}/participants/${kubaRow.rowId}/role`, { role: 'boss' })).status, 400);
    const organiserRow = (await roster(gm, sid)).find((m) => m.organiser)!;
    assert.equal((await gm.put(`/api/sessions/${sid}/participants/${organiserRow.rowId}/role`, { role: 'player' })).status, 404, "not the organiser's own row");
    assert.equal((await gm.put(`/api/sessions/${sid}/participants/99999/role`, { role: 'gm' })).status, 404);
    assert.equal((await ola.get(`/api/characters/${kubaCard}`)).json.character.access, 'member', 'before: another player reads the basics');
    assert.equal((await kuba.get(`/api/characters/${olaCard}`)).json.character.access, 'member', 'before: a player reads the basics of the card of another');
    assert.equal((await gm.put(`/api/sessions/${sid}/participants/${kubaRow.rowId}/role`, { role: 'gm' })).status, 200);
    assert.equal((await kuba.get(`/api/characters/${olaCard}`)).json.character.access, 'gm', 'after: the second game master opens the cards');
    assert.equal((await kuba.get(`/api/sessions/${sid}/cards`)).json.myRole, 'gm');
    assert.equal((await kuba.put(`/api/sessions/${sid}`, { title: 'Przejęta' })).status, 404, 'but the session stays the organiser\'s');
    assert.equal((await gm.put(`/api/sessions/${sid}/participants/${kubaRow.rowId}/role`, { role: 'player' })).status, 200);
    assert.equal((await kuba.get(`/api/characters/${olaCard}`)).json.character.access, 'member', 'and back to the basics');
  });

  it('takes the access away with the card, and with the participant', async () => {
    assert.equal((await ola.put(`/api/sessions/${sid}/character`, { characterId: null })).status, 200);
    assert.equal((await roster(ola, sid)).find((m) => m.you)!.character, null);
    assert.equal((await gm.get(`/api/characters/${olaCard}`)).status, 404, 'a card that was taken out is not the game master\'s any more');
    assert.equal((await ola.put(`/api/sessions/${sid}/character`, { characterId: olaCard })).status, 200);
    assert.equal((await gm.get(`/api/characters/${olaCard}`)).status, 200);
    assert.equal((await ola.del(`/api/characters/${olaCard}`)).status, 204);
    assert.equal((await roster(gm, sid)).find((m) => m.playerName === 'Ola')!.character, null, 'a deleted card leaves nobody with a dead link');
  });
});

describe('the characters of a session of a campaign', () => {
  let gm: Client;
  let member: Client;
  let guest: Client;
  let campaign: string;
  let sid: string;
  let memberCard: string;
  let guestCard: string;

  before(async () => {
    gm = await named('sc2-gm@example.com', 'Prowadzący');
    member = await named('sc2-member@example.com', 'Marta');
    guest = await named('sc2-guest@example.com', 'Gość');
    await befriend(gm, guest);
    campaign = (await gm.post('/api/campaigns', { name: 'Druga', myRole: 'gm', people: [] })).json.campaign.id;
    const token = (await gm.post(`/api/campaigns/${campaign}/invite`)).json.invite.token;
    assert.equal((await member.post(`/api/invites/${token}/accept`, {})).json.joined, true);
    memberCard = await makeCard(member, { name: 'Zofia' });
    assert.equal((await member.put(`/api/campaigns/${campaign}/character`, { characterId: memberCard })).status, 200);
    guestCard = await makeCard(guest, { name: 'Gościnna' });
    // the session is made after the member joined: nobody is added by hand
    sid = (await gm.post('/api/sessions', { date: '2031-06-01', status: 'planned', title: 'Nowa', campaignId: campaign })).json.session.id;
  });

  it('has the members of the campaign in it with the card they put into the campaign, with no clicking', async () => {
    const list = await roster(gm, sid);
    assert.deepEqual(list.map((m) => m.playerName).sort(), ['Marta', 'Prowadzący']);
    const m = list.find((x) => x.playerName === 'Marta')!;
    assert.equal(m.character?.name, 'Zofia');
    assert.equal(m.character?.fromCampaign, true);
    assert.equal(m.canPick, false, 'she chooses in the campaign');
    assert.equal(m.character?.canOpen, true, 'the game master of the campaign opens it');
    assert.equal((await gm.get(`/api/characters/${memberCard}`)).json.character.access, 'gm');
    assert.equal((await roster(member, sid)).find((x) => x.you)!.character?.canOpen, true);
  });

  it('tells a member without a row of their own to pick in the campaign', async () => {
    assert.equal((await member.put(`/api/sessions/${sid}/character`, { characterId: memberCard })).status, 409);
  });

  it('lets a friend who is invited to the session only bring a card, without making them a member of the campaign', async () => {
    await invite(gm, guest, sid);
    assert.equal((await guest.put(`/api/sessions/${sid}/character`, { characterId: guestCard })).status, 200);
    const list = await roster(gm, sid);
    assert.deepEqual(list.map((x) => x.playerName).sort(), ['Gość', 'Marta', 'Prowadzący']);
    assert.equal(list.find((x) => x.playerName === 'Gość')!.character?.name, 'Gościnna');
    assert.equal((await gm.get(`/api/characters/${guestCard}`)).json.character.access, 'gm', 'the game master of the campaign is the game master of its session');
    assert.equal((await guest.get(`/api/campaigns/${campaign}`)).status, 404, 'the guest is not a member');
    assert.equal((await roster(guest, sid)).length, 3, 'and sees who plays what');
  });

  it('has a card chosen for the session win over the one of the campaign', async () => {
    const own = await makeCard(guest, { name: 'Druga postać' });
    await gm.post(`/api/campaigns/${campaign}/invite`);
    assert.equal((await guest.put(`/api/sessions/${sid}/character`, { characterId: own })).status, 200);
    assert.equal((await roster(gm, sid)).find((x) => x.playerName === 'Gość')!.character?.name, 'Druga postać');
  });
});
