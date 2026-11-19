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

describe('correcting an announcement', () => {
  it('is for its author only, keeps the time of the correction and tells nobody again', async () => {
    const owner = await named('ann-owner@example.com', 'Organizator Og');
    const gm = await named('ann-gm@example.com', 'Mistrz Og');
    const player = await named('ann-player@example.com', 'Gracz Og');
    const campaignId = (await owner.post('/api/campaigns', { name: 'Kampania ogłoszeń', myRole: 'player', people: [] })).json.campaign.id as string;
    const token = (await owner.post(`/api/campaigns/${campaignId}/invite`)).json.invite.token as string;
    assert.equal((await gm.post(`/api/invites/${token}/accept`, {})).json.joined, true);
    assert.equal((await player.post(`/api/invites/${token}/accept`, {})).json.joined, true);
    const memberId = ((await owner.get(`/api/campaigns/${campaignId}`)).json.campaign.members as { id: number; name: string }[]).find((m) => m.name === 'Mistrz Og')!.id;
    assert.equal((await owner.put(`/api/campaigns/${campaignId}/members/${memberId}/role`, { role: 'gm' })).status, 200);

    const posted = (await gm.post(`/api/campaigns/${campaignId}/announcements`, { text: 'Zbiórka o 17' })).json.announcements as { id: string; canEdit: boolean; canDelete: boolean; editedAt: string | null }[];
    const id = posted[0]!.id;
    assert.equal(posted[0]!.canEdit, true);
    assert.equal(posted[0]!.editedAt, null);
    const before = ((await player.get('/api/notifications')).json.notifications as unknown[]).length;

    // the owner may delete it but not rewrite what somebody else wrote; a player may do neither; a stranger gets 404
    const seenByOwner = ((await owner.get(`/api/campaigns/${campaignId}`)).json.announcements as { canEdit: boolean; canDelete: boolean }[])[0]!;
    assert.deepEqual([seenByOwner.canEdit, seenByOwner.canDelete], [false, true]);
    assert.equal((await owner.put(`/api/announcements/${id}`, { text: 'Zbiórka o 18' })).status, 404);
    assert.equal((await player.put(`/api/announcements/${id}`, { text: 'Zbiórka o 18' })).status, 404);

    const edited = await gm.put(`/api/announcements/${id}`, { text: 'Zbiórka o 18' });
    assert.equal(edited.status, 200);
    assert.equal(edited.json.announcements[0].text, 'Zbiórka o 18');
    assert.ok(edited.json.announcements[0].editedAt);
    assert.equal(((await player.get('/api/notifications')).json.notifications as unknown[]).length, before, 'a correction is not a new announcement');
    assert.equal((await gm.put(`/api/announcements/${id}`, { text: '   ' })).status, 400);

    // a game master who is a player again can no longer write there, so cannot correct either
    assert.equal((await owner.put(`/api/campaigns/${campaignId}/members/${memberId}/role`, { role: 'player' })).status, 200);
    assert.equal((await gm.put(`/api/announcements/${id}`, { text: 'Zbiórka o 19' })).status, 404);
  });
});
