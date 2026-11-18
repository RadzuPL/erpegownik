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
const kinds = async (c: Client) => ((await c.get('/api/notifications')).json.notifications as { kind: string; data: Record<string, unknown> }[]).map((n) => n.kind);

interface MemberView {
  id: number;
  name: string;
  role: string;
  owner?: boolean;
}

/** A campaign with a player who made it (the owner), a typed-in game master name, and a second member. */
async function setup(tag: string) {
  const owner = await named(`tr-${tag}-owner@example.com`, `Gracz ${tag}`);
  const gm = await named(`tr-${tag}-gm@example.com`, `Wrubel ${tag}`);
  const other = await named(`tr-${tag}-other@example.com`, `Ola ${tag}`);
  const stranger = await named(`tr-${tag}-stranger@example.com`, `Obcy ${tag}`);
  const system = (await owner.post('/api/systems', { name: `Zew ${tag}` })).json.system.id as string;
  const campaignId = (await owner.post('/api/campaigns', { name: `Kampania ${tag}`, systemId: system, myRole: 'player', people: [{ name: `Wrubel ${tag}`, role: 'gm' }] })).json.campaign.id as string;
  const sessions: string[] = [];
  for (const [date, status] of [['2026-05-01', 'played'], ['2026-05-08', 'played'], ['2027-02-01', 'planned']] as const) {
    sessions.push((await owner.post('/api/sessions', { campaignId, date, time: '18:00', status, durationMin: 180, people: [{ name: `Wrubel ${tag}`, role: 'gm' }] })).json.session.id as string);
  }
  const token = (await owner.post(`/api/campaigns/${campaignId}/invite`)).json.invite.token as string;
  // the game master says "this is me" on the typed-in name, the other joins as a new row
  const claim = ((await gm.get(`/api/invites/${token}`)).json.claimable as { id: number; name: string }[]).find((c) => c.name === `Wrubel ${tag}`)!.id;
  assert.equal((await gm.post(`/api/invites/${token}/accept`, { claim })).json.joined, true);
  assert.equal((await other.post(`/api/invites/${token}/accept`, {})).json.joined, true);
  const view = async (who: Client) => (await who.get(`/api/campaigns/${campaignId}`)).json;
  const members = async (): Promise<MemberView[]> => (await view(owner)).campaign.members;
  const memberOf = async (name: string) => (await members()).find((m) => m.name === name)!;
  return { owner, gm, other, stranger, system, campaignId, sessions, token, view, members, memberOf };
}

describe('handing a campaign over', () => {
  it('is offered by the owner to an account of the campaign, and to nobody else', async () => {
    const t = await setup('offer');
    const wrubel = await t.memberOf('Wrubel offer');
    const ola = await t.memberOf('Ola offer');
    assert.equal((await t.owner.post(`/api/campaigns/${t.campaignId}/transfer`, { memberId: 99999 })).status, 404, 'not a member');
    assert.equal((await t.owner.post(`/api/campaigns/${t.campaignId}/transfer`, { memberId: 'x' })).status, 400);
    // the owner's own row is not in their list (it is them); somebody else sees it, marked
    const own = ((await t.view(t.gm)).campaign.members as MemberView[]).find((m) => m.owner)!;
    assert.equal((await t.owner.post(`/api/campaigns/${t.campaignId}/transfer`, { memberId: own.id })).status, 404, 'not to oneself');
    assert.equal((await t.gm.post(`/api/campaigns/${t.campaignId}/transfer`, { memberId: ola.id })).status, 404, 'a member cannot give away what is not theirs');
    assert.equal((await t.stranger.post(`/api/campaigns/${t.campaignId}/transfer`, { memberId: ola.id })).status, 404);
    assert.equal((await app.client().post(`/api/campaigns/${t.campaignId}/transfer`, { memberId: ola.id })).status, 401);

    assert.equal((await t.owner.post(`/api/campaigns/${t.campaignId}/transfer`, { memberId: wrubel.id })).status, 200);
    const mine = (await t.view(t.owner)).campaign;
    assert.equal(mine.transferTo, wrubel.id, 'the owner sees to whom');
    assert.equal(mine.offeredToMe, false);
    const theirs = (await t.view(t.gm)).campaign;
    assert.equal(theirs.offeredToMe, true);
    assert.equal(theirs.transferTo, null, 'only the owner sees the member row');
    assert.equal((await t.view(t.other)).campaign.offeredToMe, false);
    assert.deepEqual(await kinds(t.gm), ['transfer_offered']);
    const note = (await t.gm.get('/api/notifications')).json.notifications[0];
    assert.equal(note.data.campaign, 'Kampania offer');
    assert.equal(note.data.name, 'Gracz offer');
    // nothing has moved yet
    assert.equal((await t.view(t.owner)).campaign.mine, true);
  });

  it('tells nobody twice about the same offer, and a new offer replaces the old one', async () => {
    const t = await setup('twice');
    const wrubel = await t.memberOf('Wrubel twice');
    const ola = await t.memberOf('Ola twice');
    await t.owner.post(`/api/campaigns/${t.campaignId}/transfer`, { memberId: wrubel.id });
    await t.owner.post(`/api/campaigns/${t.campaignId}/transfer`, { memberId: wrubel.id });
    assert.equal((await kinds(t.gm)).filter((k) => k === 'transfer_offered').length, 1);
    await t.owner.post(`/api/campaigns/${t.campaignId}/transfer`, { memberId: ola.id });
    assert.equal((await t.view(t.gm)).campaign.offeredToMe, false);
    assert.equal((await t.view(t.other)).campaign.offeredToMe, true);
    // the first one can no longer accept
    assert.equal((await t.gm.post(`/api/campaigns/${t.campaignId}/transfer/accept`)).status, 404);
  });

  it('is taken back by the owner without a word, and declined by the other, who tells the owner', async () => {
    const t = await setup('answer');
    const wrubel = await t.memberOf('Wrubel answer');
    await t.owner.post(`/api/campaigns/${t.campaignId}/transfer`, { memberId: wrubel.id });
    assert.equal((await t.stranger.del(`/api/campaigns/${t.campaignId}/transfer`)).status, 404);
    assert.equal((await t.other.del(`/api/campaigns/${t.campaignId}/transfer`)).status, 404, 'not a party to the offer');
    assert.equal((await t.owner.del(`/api/campaigns/${t.campaignId}/transfer`)).status, 204);
    assert.equal((await t.view(t.gm)).campaign.offeredToMe, false);
    assert.equal((await kinds(t.owner)).includes('transfer_declined'), false);
    assert.equal((await t.owner.del(`/api/campaigns/${t.campaignId}/transfer`)).status, 404, 'nothing left to take back');

    await t.owner.post(`/api/campaigns/${t.campaignId}/transfer`, { memberId: wrubel.id });
    assert.equal((await t.gm.del(`/api/campaigns/${t.campaignId}/transfer`)).status, 204);
    assert.equal((await t.view(t.owner)).campaign.transferTo, null);
    assert.equal((await t.view(t.owner)).campaign.mine, true);
    const note = (await t.owner.get('/api/notifications')).json.notifications.find((n: { kind: string }) => n.kind === 'transfer_declined');
    assert.equal(note.data.name, 'Wrubel answer');
  });

  it('is cleared when the person it was offered to leaves, is removed or deletes the account', async () => {
    const t = await setup('gone');
    const wrubel = await t.memberOf('Wrubel gone');
    await t.owner.post(`/api/campaigns/${t.campaignId}/transfer`, { memberId: wrubel.id });
    assert.equal((await t.gm.post(`/api/campaigns/${t.campaignId}/leave`)).status, 204);
    assert.equal((await t.view(t.owner)).campaign.transferTo, null);

    const ola = await t.memberOf('Ola gone');
    await t.owner.post(`/api/campaigns/${t.campaignId}/transfer`, { memberId: ola.id });
    assert.equal((await t.owner.del(`/api/campaigns/${t.campaignId}/members/${ola.id}`)).status, 204);
    assert.equal((await t.view(t.owner)).campaign.transferTo, null);
    // a campaign can only be accepted by somebody who is still in it
    assert.equal((await t.other.post(`/api/campaigns/${t.campaignId}/transfer/accept`)).status, 404);
  });

  it('is accepted only by the person it was offered to', async () => {
    const t = await setup('only');
    const wrubel = await t.memberOf('Wrubel only');
    assert.equal((await t.gm.post(`/api/campaigns/${t.campaignId}/transfer/accept`)).status, 404, 'no offer yet');
    await t.owner.post(`/api/campaigns/${t.campaignId}/transfer`, { memberId: wrubel.id });
    for (const who of [t.owner, t.other, t.stranger]) assert.equal((await who.post(`/api/campaigns/${t.campaignId}/transfer/accept`)).status, 404);
    assert.equal((await app.client().post(`/api/campaigns/${t.campaignId}/transfer/accept`)).status, 401);
    assert.equal((await t.view(t.owner)).campaign.mine, true);
  });

  describe('when it is accepted', () => {
    let t: Awaited<ReturnType<typeof setup>>;
    let poll: string;
    before(async () => {
      t = await setup('done');
      poll = (await t.owner.post('/api/polls', { title: 'Kiedy gramy?', campaignId: t.campaignId, options: [{ date: '2027-03-06', time: '18:00' }, { date: '2027-03-07' }] })).json.poll.id as string;
      const wrubel = await t.memberOf('Wrubel done');
      await t.owner.post(`/api/campaigns/${t.campaignId}/transfer`, { memberId: wrubel.id });
      const r = await t.gm.post(`/api/campaigns/${t.campaignId}/transfer/accept`);
      assert.equal(r.status, 200);
      assert.equal(r.json.campaignId, t.campaignId);
    });

    it('moves the campaign, and the old owner stays a player', async () => {
      const now = (await t.view(t.gm)).campaign;
      assert.equal(now.mine, true);
      assert.equal(now.offeredToMe, false);
      assert.equal(now.members.some((m: MemberView) => m.name === 'Gracz done' && !m.owner), true, 'the old owner is an ordinary member');
      const before = (await t.view(t.owner)).campaign;
      assert.equal(before.mine, false);
      assert.equal(before.myRole, 'player');
      assert.equal(before.members.find((m: MemberView) => m.owner).name, 'Wrubel done');
      assert.equal((await t.owner.put(`/api/campaigns/${t.campaignId}`, { name: 'Moja', myRole: 'player', people: [] })).status, 404, 'no longer theirs to change');
      assert.equal((await t.owner.del(`/api/campaigns/${t.campaignId}`)).status, 404);
      assert.equal((await t.owner.post(`/api/campaigns/${t.campaignId}/invite`)).status, 404);
      assert.equal((await t.gm.put(`/api/campaigns/${t.campaignId}`, { name: 'Jego', systemId: now.systemId, myRole: 'gm', people: [] })).status, 200);
      assert.equal((await t.gm.post(`/api/campaigns/${t.campaignId}/invite`)).status, 200);
    });

    it('tells the old owner', async () => {
      const note = (await t.owner.get('/api/notifications')).json.notifications.find((n: { kind: string }) => n.kind === 'transfer_accepted');
      assert.equal(note.data.name, 'Wrubel done');
      assert.equal(note.data.campaignId, t.campaignId);
    });

    it('gives the new owner a copy of the game system, and keeps the old owner\'s own', async () => {
      const campaign = (await t.view(t.gm)).campaign;
      assert.equal(campaign.systemName, 'Zew done');
      const mineNow = (await t.gm.get('/api/systems')).json.systems as { id: string; name: string }[];
      const copy = mineNow.find((s) => s.name === 'Zew done');
      assert.ok(copy, 'the new owner has the system');
      assert.notEqual(copy.id, t.system, 'it is their own copy, not the old owner\'s row');
      assert.equal(campaign.systemId, copy.id);
      assert.equal(((await t.owner.get('/api/systems')).json.systems as { id: string }[]).some((s) => s.id === t.system), true);
      for (const id of t.sessions) assert.equal((await t.gm.get(`/api/sessions/${id}`)).json.session.systemId, copy.id);
    });

    it('moves the sessions, which the new owner changes and the old one no longer does', async () => {
      for (const id of t.sessions) {
        const asNew = (await t.gm.get(`/api/sessions/${id}`)).json.session;
        assert.equal(asNew.mine, true);
        const asOld = (await t.owner.get(`/api/sessions/${id}`)).json.session;
        assert.equal(asOld.mine, false, 'but still visible to the old owner');
      }
      const first = t.sessions[0]!;
      assert.equal((await t.owner.put(`/api/sessions/${first}`, { campaignId: t.campaignId, date: '2026-05-02', status: 'played', people: [] })).status, 404);
      assert.equal((await t.gm.put(`/api/sessions/${first}`, { campaignId: t.campaignId, date: '2026-05-02', time: '18:00', status: 'played', durationMin: 180, myRole: 'gm', people: [] })).status, 200);
      // the old owner can no longer add a session to it, the new one can
      assert.equal((await t.owner.post('/api/sessions', { campaignId: t.campaignId, date: '2027-04-01', status: 'planned' })).status, 400);
      assert.equal((await t.gm.post('/api/sessions', { campaignId: t.campaignId, date: '2027-04-01', status: 'planned' })).status, 201);
    });

    it('turns the name typed in for the new owner into the person, and leaves the old owner a participant', async () => {
      const id = t.sessions[1]!;
      const asOld = (await t.owner.get(`/api/sessions/${id}`)).json.session;
      assert.equal(asOld.people.some((p: { name: string }) => p.name === 'Wrubel done'), false, 'no longer a name typed in beside the account');
      assert.equal(asOld.members.filter((m: { name: string }) => m.name === 'Wrubel done').length, 1, 'listed once');
      assert.equal(asOld.members.find((m: { name: string }) => m.name === 'Wrubel done').role, 'gm', 'with the role the name had');
      assert.equal(asOld.myRole, 'player');
      const asNew = (await t.gm.get(`/api/sessions/${id}`)).json.session;
      assert.equal(asNew.myRole, 'gm');
      assert.equal(asNew.members.some((m: { name: string }) => m.name === 'Gracz done'), true, 'the old owner is a participant, by the name they had');
    });

    it('keeps the sessions in the old owner\'s statistics, as a player, and puts them in the new owner\'s, as a game master', async () => {
      const old = (await t.owner.get('/api/stats?year=2026')).json;
      assert.equal(old.totals.played, 2);
      assert.equal(old.totals.asGm ?? 0, 0);
      const now = (await t.gm.get('/api/stats?year=2026')).json;
      assert.equal(now.totals.played, 2);
      assert.equal(now.totals.asGm, 2);
    });

    it('moves the polls', async () => {
      assert.equal((await t.owner.put(`/api/polls/${poll}`, { title: 'X', allowGuests: true })).status, 404);
      assert.equal((await t.gm.put(`/api/polls/${poll}`, { title: 'Nowy tytuł', allowGuests: true })).status, 204);
      const polls = (await t.owner.get('/api/polls')).json.polls as { id: string; mine: boolean }[];
      assert.equal(polls.find((p) => p.id === poll)?.mine, false, 'still shown to the old owner as a member of the campaign');
    });

    it('lets the old owner leave, and the new owner hand it back', async () => {
      const back = (await t.view(t.gm)).campaign.members.find((m: MemberView) => m.name === 'Gracz done');
      assert.equal((await t.gm.post(`/api/campaigns/${t.campaignId}/transfer`, { memberId: back.id })).status, 200);
      assert.equal((await t.owner.post(`/api/campaigns/${t.campaignId}/transfer/accept`)).status, 200);
      assert.equal((await t.view(t.owner)).campaign.mine, true);
      assert.equal((await t.view(t.gm)).campaign.mine, false);
      // and now it is the other way round: Wrubel is a member and may leave
      assert.equal((await t.gm.post(`/api/campaigns/${t.campaignId}/leave`)).status, 204);
    });
  });

  it('uses the system of the same name that the new owner already has, instead of making a second one', async () => {
    const t = await setup('same');
    const have = (await t.gm.post('/api/systems', { name: 'zew same' })).json.system.id as string;
    const wrubel = await t.memberOf('Wrubel same');
    await t.owner.post(`/api/campaigns/${t.campaignId}/transfer`, { memberId: wrubel.id });
    assert.equal((await t.gm.post(`/api/campaigns/${t.campaignId}/transfer/accept`)).status, 200);
    assert.equal((await t.view(t.gm)).campaign.systemId, have);
    const list = (await t.gm.get('/api/systems')).json.systems as { name: string }[];
    assert.equal(list.filter((s) => s.name.toLowerCase() === 'zew same').length, 1);
  });

  it('works for a campaign without a game system and without sessions', async () => {
    const owner = await named('tr-bare-owner@example.com', 'Goła');
    const gm = await named('tr-bare-gm@example.com', 'Nowy');
    const id = (await owner.post('/api/campaigns', { name: 'Pusta', people: [] })).json.campaign.id as string;
    const token = (await owner.post(`/api/campaigns/${id}/invite`)).json.invite.token as string;
    await gm.post(`/api/invites/${token}/accept`, {});
    const m = ((await owner.get(`/api/campaigns/${id}`)).json.campaign.members as MemberView[]).find((x) => x.name === 'Nowy')!;
    await owner.post(`/api/campaigns/${id}/transfer`, { memberId: m.id });
    assert.equal((await gm.post(`/api/campaigns/${id}/transfer/accept`)).status, 200);
    assert.equal((await gm.get(`/api/campaigns/${id}`)).json.campaign.mine, true);
  });

  it('is not offered to an account that is blocked', async () => {
    const t = await setup('blocked');
    const wrubel = await t.memberOf('Wrubel blocked');
    const admin = await app.admin();
    const id = await idOf(t.gm);
    assert.equal((await admin.post(`/api/admin/users/${id}/block`)).status, 200);
    assert.equal((await t.owner.post(`/api/campaigns/${t.campaignId}/transfer`, { memberId: wrubel.id })).status, 404);
  });
});

describe('a game master of a campaign that they do not own', () => {
  let t: Awaited<ReturnType<typeof setup>>;
  let ola: { id: number };
  let wrubel: { id: number };
  before(async () => {
    t = await setup('roles');
    ola = await t.memberOf('Ola roles');
    wrubel = await t.memberOf('Wrubel roles');
  });

  it('is made by the owner, who may be a player; nobody else changes a role', async () => {
    assert.equal((await t.owner.put(`/api/campaigns/${t.campaignId}/members/${ola.id}/role`, { role: 'wizard' })).status, 400);
    assert.equal((await t.owner.put(`/api/campaigns/${t.campaignId}/members/99999/role`, { role: 'gm' })).status, 404);
    const own = (await t.view(t.gm)).campaign.members.find((m: MemberView) => m.owner);
    assert.equal((await t.owner.put(`/api/campaigns/${t.campaignId}/members/${own.id}/role`, { role: 'gm' })).status, 404, 'the owner\'s own role is in the form of the campaign');
    for (const who of [t.gm, t.other, t.stranger]) assert.equal((await who.put(`/api/campaigns/${t.campaignId}/members/${ola.id}/role`, { role: 'gm' })).status, 404);
    assert.equal((await t.owner.put(`/api/campaigns/${t.campaignId}/members/${ola.id}/role`, { role: 'gm' })).status, 200);
    assert.equal((await t.memberOf('Ola roles')).role, 'gm');
    const note = (await t.other.get('/api/notifications')).json.notifications.find((n: { kind: string }) => n.kind === 'campaign_role');
    assert.equal(note.data.role, 'gm');
    // the same role again tells nobody twice
    await t.owner.put(`/api/campaigns/${t.campaignId}/members/${ola.id}/role`, { role: 'gm' });
    assert.equal((await kinds(t.other)).filter((k) => k === 'campaign_role').length, 1);
    assert.equal((await t.owner.put(`/api/campaigns/${t.campaignId}/members/${ola.id}/role`, { role: 'player' })).status, 200);
    assert.equal((await t.memberOf('Ola roles')).role, 'player');
  });

  it('can announce on the campaign and on its sessions, and a player cannot', async () => {
    const campaign = (await t.view(t.gm)).campaign;
    assert.equal(campaign.mine, false);
    assert.equal(campaign.canRun, true, 'Wrubel was typed in as a game master');
    assert.equal((await t.view(t.other)).campaign.canRun, false);
    assert.equal((await t.view(t.owner)).campaign.canRun, true, 'the owner always');

    assert.equal((await t.other.post(`/api/campaigns/${t.campaignId}/announcements`, { text: 'Hej' })).status, 404);
    assert.equal((await t.stranger.post(`/api/campaigns/${t.campaignId}/announcements`, { text: 'Hej' })).status, 404);
    const posted = await t.gm.post(`/api/campaigns/${t.campaignId}/announcements`, { text: 'Sesja przesunięta' });
    assert.equal(posted.status, 201);
    assert.equal(posted.json.announcements[0].author, 'Wrubel roles');
    // the people of the campaign are told, the author is not
    assert.equal((await kinds(t.other)).includes('announcement'), true);
    assert.equal((await kinds(t.owner)).includes('announcement'), true);
    assert.equal((await kinds(t.gm)).includes('announcement'), false);

    const session = t.sessions[2]!;
    assert.equal((await t.gm.get(`/api/sessions/${session}`)).json.canAnnounce, true);
    assert.equal((await t.other.get(`/api/sessions/${session}`)).json.canAnnounce, false);
    assert.equal((await t.owner.get(`/api/sessions/${session}`)).json.canAnnounce, true);
    assert.equal((await t.other.post(`/api/sessions/${session}/announcements`, { text: 'Hej' })).status, 404);
    assert.equal((await t.stranger.post(`/api/sessions/${session}/announcements`, { text: 'Hej' })).status, 404);
    assert.equal((await t.gm.post(`/api/sessions/${session}/announcements`, { text: 'Przynieście kostki' })).status, 201);
  });

  it('may delete their own announcement and the owner anybody\'s, and a player none', async () => {
    const list = (await t.gm.get(`/api/campaigns/${t.campaignId}`)).json.announcements as { id: string }[];
    const mine = list[0]!.id;
    assert.equal((await t.other.del(`/api/announcements/${mine}`)).status, 404);
    assert.equal((await t.gm.del(`/api/announcements/${mine}`)).status, 204);
    const second = (await t.gm.post(`/api/campaigns/${t.campaignId}/announcements`, { text: 'Jeszcze jedno' })).json.announcements[0].id as string;
    assert.equal((await t.owner.del(`/api/announcements/${second}`)).status, 204);
  });

  it('loses the right with the role, and is made by promoting a member', async () => {
    assert.equal((await t.owner.put(`/api/campaigns/${t.campaignId}/members/${wrubel.id}/role`, { role: 'player' })).status, 200);
    assert.equal((await t.gm.post(`/api/campaigns/${t.campaignId}/announcements`, { text: 'Już nie' })).status, 404);
    assert.equal((await t.owner.put(`/api/campaigns/${t.campaignId}/members/${ola.id}/role`, { role: 'gm' })).status, 200);
    assert.equal((await t.other.post(`/api/campaigns/${t.campaignId}/announcements`, { text: 'Teraz mogę' })).status, 201);
    assert.equal((await t.other.post(`/api/sessions/${t.sessions[2]}/announcements`, { text: 'I tu' })).status, 201);
  });

  it('cannot change anything else of the administration', async () => {
    // Ola is a game master now
    assert.equal((await t.other.put(`/api/campaigns/${t.campaignId}`, { name: 'Moja', myRole: 'gm', people: [] })).status, 404);
    assert.equal((await t.other.post(`/api/campaigns/${t.campaignId}/invite`)).status, 404);
    assert.equal((await t.other.del(`/api/campaigns/${t.campaignId}`)).status, 404);
    assert.equal((await t.other.post(`/api/campaigns/${t.campaignId}/transfer`, { memberId: wrubel.id })).status, 404);
    assert.equal((await t.other.put(`/api/campaigns/${t.campaignId}/members/${wrubel.id}/role`, { role: 'gm' })).status, 404);
    assert.equal((await t.other.del(`/api/campaigns/${t.campaignId}/members/${wrubel.id}`)).status, 404);
    assert.equal((await t.other.put(`/api/sessions/${t.sessions[0]}`, { campaignId: t.campaignId, date: '2026-05-03', status: 'played', people: [] })).status, 404);
  });

  it('reads the sheets of the players, as a game master of the campaign, owner or not', async () => {
    const make = async (who: Client, name: string) => {
      const id = (await who.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id as string;
      assert.equal((await who.put(`/api/characters/${id}`, { values: { name } })).status, 200);
      assert.equal((await who.put(`/api/campaigns/${t.campaignId}/character`, { characterId: id })).status, 200);
      return id;
    };
    const card = await make(t.owner, 'Harvey');
    // Ola is a game master now (see above), Wrubel a player
    assert.equal((await t.other.get(`/api/characters/${card}`)).status, 200, 'a game master who owns nothing reads it');
    assert.equal((await t.gm.get(`/api/characters/${card}`)).status, 404, 'a player does not open it (the profile is in the list of the campaign)');
    const list = (await t.other.get(`/api/campaigns/${t.campaignId}/cards`)).json.members as { character: null | { canOpen: boolean } }[];
    assert.equal(list.find((m) => m.character)?.character?.canOpen, true);
    assert.equal((await t.stranger.get(`/api/characters/${card}`)).status, 404);
  });
});

describe('an owner who deletes the account', () => {
  it('takes the campaign and its sessions with it, so handing it over first is how it is kept', async () => {
    const t = await setup('deleted');
    const sid = t.sessions[0]!;
    assert.equal((await t.gm.get(`/api/campaigns/${t.campaignId}`)).status, 200);
    // (the test accounts all have the same password, see helpers.ts)
    const r = await t.owner.post('/api/auth/delete-account', { password: 'correct-horse-battery' });
    assert.equal(r.status, 204);
    assert.equal((await t.gm.get(`/api/campaigns/${t.campaignId}`)).status, 404, 'nobody inherits it');
    assert.equal((await t.gm.get(`/api/sessions/${sid}`)).status, 404);

    const kept = await setup('kept');
    const wrubel = await kept.memberOf('Wrubel kept');
    await kept.owner.post(`/api/campaigns/${kept.campaignId}/transfer`, { memberId: wrubel.id });
    assert.equal((await kept.gm.post(`/api/campaigns/${kept.campaignId}/transfer/accept`)).status, 200);
    assert.equal((await kept.owner.post('/api/auth/delete-account', { password: 'correct-horse-battery' })).status, 204);
    assert.equal((await kept.gm.get(`/api/campaigns/${kept.campaignId}`)).json.campaign.mine, true, 'it was handed over first');
    assert.equal((await kept.gm.get(`/api/sessions/${kept.sessions[0]}`)).status, 200);
  });
});
