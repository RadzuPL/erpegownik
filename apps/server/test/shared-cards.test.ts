import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { all, one } from '../src/db';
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

interface Slot {
  kind: string;
  kindName: { pl: string; en: string };
  card: { id: string; name: string; mine: boolean; owner: string };
}

describe('the shared card of a campaign', () => {
  let gm: Client;
  let ola: Client;
  let kuba: Client;
  let stranger: Client;
  let campaignId: string;
  let hq: string;
  let sheet: string;

  const make = async (who: Client, templateId: string, values: Record<string, unknown>): Promise<string> => {
    const id = (await who.post('/api/characters', { templateId })).json.character.id as string;
    assert.equal((await who.put(`/api/characters/${id}`, { values })).status, 200);
    return id;
  };
  const shared = async (c: Client) => (await c.get(`/api/campaigns/${campaignId}/shared`)).json as { myRole: string; slots: Slot[]; candidates: Array<{ id: string; kind: string }>; gms: Array<{ userId: string; name: string }> };
  const members = async () => (await gm.get(`/api/campaigns/${campaignId}/cards`)).json.members as Array<{ memberId: number; userId: string; name?: string; playerName: string }>;
  const slotRows = () => all<{ character_id: string }>(app.running.app.db, 'SELECT character_id FROM campaign_shared_cards WHERE campaign_id = ?', campaignId);

  before(async () => {
    gm = await named('sc-gm@example.com', 'Mistrz');
    ola = await named('sc-ola@example.com', 'Ola');
    kuba = await named('sc-kuba@example.com', 'Kuba');
    stranger = await named('sc-stranger@example.com', 'Obcy');
    campaignId = (await gm.post('/api/campaigns', { name: 'Gyllencreutz', myRole: 'gm', people: [] })).json.campaign.id;
    const token = (await gm.post(`/api/campaigns/${campaignId}/invite`)).json.invite.token;
    for (const who of [ola, kuba]) assert.equal((await who.post(`/api/invites/${token}/accept`, {})).json.joined, true);
    hq = await make(gm, 'vaesen-headquarters', { name: 'Zamek Gyllencreutz', points: 2 });
    sheet = await make(gm, 'vaesen-character', { name: 'Kaspar' });
  });

  it('is for the members only', async () => {
    assert.equal((await stranger.get(`/api/campaigns/${campaignId}/shared`)).status, 404);
    assert.equal((await stranger.put(`/api/campaigns/${campaignId}/shared/headquarters`, { characterId: hq })).status, 404);
    assert.equal((await app.client().get(`/api/campaigns/${campaignId}/shared`)).status, 401);
    const view = await shared(ola);
    assert.equal(view.myRole, 'player');
    assert.deepEqual(view.slots, [], 'nothing is set yet');
    assert.deepEqual(view.gms.map((g) => g.name), ['Mistrz'], 'a player is told whom to send a copy to, by name only');
    assert.equal(JSON.stringify(view).includes('@'), false);
  });

  it('is put in by a game master with a card of their own of that kind, and by nobody else', async () => {
    assert.equal((await ola.put(`/api/campaigns/${campaignId}/shared/headquarters`, { characterId: hq })).status, 404, 'a player');
    const mine = await make(ola, 'vaesen-headquarters', { name: 'Moja siedziba' });
    assert.equal((await gm.put(`/api/campaigns/${campaignId}/shared/headquarters`, { characterId: mine })).status, 404, 'not the card of the game master');
    assert.equal((await gm.put(`/api/campaigns/${campaignId}/shared/headquarters`, { characterId: sheet })).status, 400, 'a character is not a headquarters');
    assert.equal((await gm.put(`/api/campaigns/${campaignId}/shared/ship`, { characterId: hq })).status, 400, 'the kind is the one of the template');
    assert.equal((await gm.put(`/api/campaigns/${campaignId}/shared/headquarters`, { characterId: 5 })).status, 400);
    assert.equal(slotRows().length, 0);
    assert.equal((await gm.put(`/api/campaigns/${campaignId}/shared/headquarters`, { characterId: hq })).status, 200);
    assert.deepEqual(slotRows().map((r) => r.character_id), [hq]);
  });

  it('shows every member the card, its owner and the name of its kind in both languages', async () => {
    for (const who of [gm, ola, kuba]) {
      const view = await shared(who);
      assert.equal(view.slots.length, 1);
      assert.equal(view.slots[0]!.kind, 'headquarters');
      assert.deepEqual(view.slots[0]!.kindName, { pl: 'Siedziba', en: 'Headquarters' });
      assert.equal(view.slots[0]!.card.id, hq);
      assert.equal(view.slots[0]!.card.owner, 'Mistrz');
    }
    assert.equal((await shared(gm)).slots[0]!.card.mine, true);
    assert.equal((await shared(ola)).slots[0]!.card.mine, false);
    // a member's data file says that they took part in it; the owner has the card itself
    const exported = (await ola.get('/api/account/export')).json;
    assert.deepEqual(exported.partOf.sharedCards, [{ campaign: 'Gyllencreutz', kind: 'headquarters', card: 'Zamek Gyllencreutz', owner: 'Mistrz' }]);
    assert.deepEqual((await gm.get('/api/account/export')).json.partOf.sharedCards, []);
  });

  it('tells the members once, not the game master who did it', async () => {
    const kinds = async (c: Client) => ((await c.get('/api/notifications')).json.notifications as Array<{ kind: string; data: Record<string, unknown> }>).filter((n) => n.kind === 'shared_card_set');
    assert.equal((await kinds(ola)).length, 1);
    assert.equal((await kinds(kuba)).length, 1);
    assert.equal((await kinds(gm)).length, 0);
    assert.equal((await kinds(ola))[0]!.data['card'], 'Zamek Gyllencreutz');
    // the same card again is not news
    assert.equal((await gm.put(`/api/campaigns/${campaignId}/shared/headquarters`, { characterId: hq })).status, 200);
    assert.equal((await kinds(ola)).length, 1);
  });

  it('is read in full and changed by every member, and by nobody outside the campaign', async () => {
    const read = await ola.get(`/api/characters/${hq}`);
    assert.equal(read.status, 200);
    assert.equal(read.json.character.access, 'editor');
    assert.equal(read.json.character.values.name, 'Zamek Gyllencreutz');
    assert.equal((await gm.get(`/api/characters/${hq}`)).json.character.access, 'owner');
    assert.equal((await stranger.get(`/api/characters/${hq}`)).status, 404);
    assert.equal((await stranger.put(`/api/characters/${hq}`, { values: { name: 'x' } })).status, 404);

    const saved = await ola.put(`/api/characters/${hq}`, { values: { name: 'Zamek Gyllencreutz', points: 5, facilities: [{ fac_name: 'Biblioteka' }] }, rev: read.json.character.rev });
    assert.equal(saved.status, 200);
    // the owner sees what the player wrote
    const again = (await gm.get(`/api/characters/${hq}`)).json.character;
    assert.equal(again.values.points, 5);
    assert.deepEqual(again.values.facilities, [{ fac_name: 'Biblioteka' }]);
    // an editor never makes the card theirs
    assert.equal((await ola.get('/api/characters')).json.characters.some((c: { id: string }) => c.id === hq), false);
  });

  it('keeps two members from overwriting each other: the one who saw an older version gets 409 and nothing is written', async () => {
    const seen = (await kuba.get(`/api/characters/${hq}`)).json.character.rev as number;
    assert.equal((await ola.put(`/api/characters/${hq}`, { values: { name: 'Zamek', points: 6 }, rev: seen })).status, 200);
    const late = await kuba.put(`/api/characters/${hq}`, { values: { name: 'Zamek', points: 99 }, rev: seen });
    assert.equal(late.status, 409);
    assert.equal(late.json.error, 'card_changed');
    assert.equal((await gm.get(`/api/characters/${hq}`)).json.character.values.points, 6);
  });

  it('leaves everything but the values to the owner: notes, settings, picture, links, export, sending and deleting', async () => {
    const id = `/api/characters/${hq}`;
    assert.equal((await ola.get(`${id}/notes`)).status, 404);
    assert.equal((await ola.put(`${id}/settings`, { settings: {} })).status, 404);
    assert.equal((await ola.get(`${id}/export`)).status, 404);
    assert.equal((await ola.post(`${id}/links`, { kind: 'live' })).status, 404);
    const kubaId = (await kuba.get('/api/auth/me')).json.user.id as string;
    assert.equal((await ola.post(`${id}/send`, { userId: kubaId })).status, 404);
    assert.equal((await ola.del(id)).status, 404);
    assert.equal((await ola.put(`${id}/avatar`, { mime: 'image/png', data: 'AAAA' })).status, 404);
    assert.equal((await ola.get(`${id}/settings`)).status === 200 ? 'read' : 'none', 'none');
    // the settings of the owner (the Discord channel, the log of the campaign) are not read through the shared card either
    assert.deepEqual(Object.keys((await ola.get(id)).json.character.settings).includes('logCampaign'), true);
    assert.equal((await ola.get(id)).json.character.settings.logCampaign, null);
  });

  it('is only read by an administrator who is not in the campaign', async () => {
    const admin = await app.admin();
    const read = await admin.get(`/api/characters/${hq}`);
    assert.equal(read.status, 200);
    assert.equal(read.json.character.access, 'admin');
    assert.equal((await admin.put(`/api/characters/${hq}`, { values: { name: 'x' } })).status, 404);
  });

  it('is replaced by another card of the game master, and taken out again, by a game master only', async () => {
    const second = await make(gm, 'vaesen-headquarters', { name: 'Dwór' });
    assert.equal((await gm.put(`/api/campaigns/${campaignId}/shared/headquarters`, { characterId: second })).status, 200);
    assert.deepEqual(slotRows().map((r) => r.character_id), [second], 'one place per kind');
    assert.equal((await ola.get(`/api/characters/${hq}`)).status, 404, 'the old card is no longer open to the members');
    assert.equal((await ola.get(`/api/characters/${second}`)).status, 200);
    const mine = await shared(gm);
    assert.ok(mine.candidates.some((c) => c.id === hq && c.kind === 'headquarters'), 'the cards that can be put in are listed');
    assert.ok(!mine.candidates.some((c) => c.id === sheet), 'a character is not one of them');
    assert.equal((await ola.del(`/api/campaigns/${campaignId}/shared/headquarters`)).status, 404);
    assert.equal((await stranger.del(`/api/campaigns/${campaignId}/shared/headquarters`)).status, 404);
    assert.equal((await gm.del(`/api/campaigns/${campaignId}/shared/headquarters`)).status, 204);
    assert.equal((await gm.del(`/api/campaigns/${campaignId}/shared/headquarters`)).status, 404, 'nothing left to take out');
    assert.equal(slotRows().length, 0);
    assert.equal((await ola.get(`/api/characters/${second}`)).status, 404);
    // the card itself stayed with its owner
    assert.equal((await gm.get(`/api/characters/${second}`)).json.character.values.name, 'Dwór');
  });

  it('is taken out when its game master stops being one, and the card stays theirs', async () => {
    const list = await members();
    const olaRow = list.find((m) => m.playerName === 'Ola')!;
    assert.equal((await gm.put(`/api/campaigns/${campaignId}/members/${olaRow.memberId}/role`, { role: 'gm' })).status, 200);
    const olas = await make(ola, 'vaesen-headquarters', { name: 'Siedziba Oli' });
    assert.equal((await ola.put(`/api/campaigns/${campaignId}/shared/headquarters`, { characterId: olas })).status, 200, 'a game master who is not the owner of the campaign');
    assert.equal((await kuba.get(`/api/characters/${olas}`)).json.character.access, 'editor');
    assert.equal((await gm.put(`/api/campaigns/${campaignId}/members/${olaRow.memberId}/role`, { role: 'player' })).status, 200);
    assert.equal(slotRows().length, 0, 'made a player again: the card is out of the campaign');
    assert.equal((await ola.get(`/api/characters/${olas}`)).status, 200, 'it is still hers');
    assert.equal((await kuba.get(`/api/characters/${olas}`)).status, 404);
  });

  it('is taken out when its game master leaves, is removed or hands the campaign over', async () => {
    const list = await members();
    const olaRow = list.find((m) => m.playerName === 'Ola')!;
    assert.equal((await gm.put(`/api/campaigns/${campaignId}/members/${olaRow.memberId}/role`, { role: 'gm' })).status, 200);
    const olas = (await ola.get('/api/characters')).json.characters.find((c: { name: string }) => c.name === 'Siedziba Oli').id as string;
    assert.equal((await ola.put(`/api/campaigns/${campaignId}/shared/headquarters`, { characterId: olas })).status, 200);
    assert.equal((await ola.post(`/api/campaigns/${campaignId}/leave`, {})).status, 204);
    assert.equal(slotRows().length, 0, 'left');

    const kubaRow = (await members()).find((m) => m.playerName === 'Kuba')!;
    assert.equal((await gm.put(`/api/campaigns/${campaignId}/members/${kubaRow.memberId}/role`, { role: 'gm' })).status, 200);
    const kubas = await make(kuba, 'vaesen-headquarters', { name: 'Siedziba Kuby' });
    assert.equal((await kuba.put(`/api/campaigns/${campaignId}/shared/headquarters`, { characterId: kubas })).status, 200);
    assert.equal((await gm.del(`/api/campaigns/${campaignId}/members/${kubaRow.memberId}`)).status, 204);
    assert.equal(slotRows().length, 0, 'removed');

    // handing over: the old owner's card goes, the new owner puts in their own
    const guest = await named('sc-guest@example.com', 'Gość');
    const token = (await gm.post(`/api/campaigns/${campaignId}/invite`)).json.invite.token;
    assert.equal((await guest.post(`/api/invites/${token}/accept`, {})).json.joined, true);
    assert.equal((await gm.put(`/api/campaigns/${campaignId}/shared/headquarters`, { characterId: hq })).status, 200);
    const guestRow = (await members()).find((m) => m.playerName === 'Gość')!;
    assert.equal((await gm.post(`/api/campaigns/${campaignId}/transfer`, { memberId: guestRow.memberId })).status, 200);
    assert.equal(slotRows().length, 1, 'an offer changes nothing yet');
    assert.equal((await guest.post(`/api/campaigns/${campaignId}/transfer/accept`)).status, 200);
    assert.equal(slotRows().length, 0, 'handed over');
  });

  it('goes with the card and with the campaign', async () => {
    const c = (await gm.post('/api/campaigns', { name: 'Druga', myRole: 'gm', people: [] })).json.campaign.id as string;
    const card = await make(gm, 'vaesen-headquarters', { name: 'Tymczasowa' });
    assert.equal((await gm.put(`/api/campaigns/${c}/shared/headquarters`, { characterId: card })).status, 200);
    assert.equal(one<{ n: number }>(app.running.app.db, 'SELECT COUNT(*) AS n FROM campaign_shared_cards WHERE campaign_id = ?', c)?.n, 1);
    assert.equal((await gm.del(`/api/characters/${card}`)).status, 204);
    assert.equal(one<{ n: number }>(app.running.app.db, 'SELECT COUNT(*) AS n FROM campaign_shared_cards WHERE campaign_id = ?', c)?.n, 0, 'the card is gone, so is its place');
    const again = await make(gm, 'vaesen-headquarters', { name: 'Druga siedziba' });
    assert.equal((await gm.put(`/api/campaigns/${c}/shared/headquarters`, { characterId: again })).status, 200);
    assert.equal((await gm.del(`/api/campaigns/${c}`)).status, 204);
    assert.equal(one<{ n: number }>(app.running.app.db, 'SELECT COUNT(*) AS n FROM campaign_shared_cards WHERE campaign_id = ?', c)?.n, 0, 'the campaign is gone, so is the place');
    assert.equal((await gm.get(`/api/characters/${again}`)).status, 200, 'the card stays');
  });

  it('is how a player gets a headquarters of their own made: a copy goes to the game master, who puts it in', async () => {
    const c = (await gm.post('/api/campaigns', { name: 'Trzecia', myRole: 'gm', people: [] })).json.campaign.id as string;
    const token = (await gm.post(`/api/campaigns/${c}/invite`)).json.invite.token;
    for (const who of [ola, kuba]) assert.equal((await who.post(`/api/invites/${token}/accept`, {})).json.joined, true);
    const view = (await kuba.get(`/api/campaigns/${c}/shared`)).json as { gms: Array<{ userId: string }> };
    const gmId = view.gms[0]!.userId;
    const own = await make(ola, 'vaesen-headquarters', { name: 'Siedziba z planu Oli', points: 1, history: 'Stary zamek' });
    assert.equal((await ola.post(`/api/characters/${own}/send`, { userId: gmId })).status, 200, 'campaign mates can send to each other');
    const copy = (await gm.get('/api/characters')).json.characters.find((x: { name: string }) => x.name === 'Siedziba z planu Oli') as { id: string; receivedFrom: string };
    assert.ok(copy && copy.receivedFrom === 'Ola');
    assert.equal((await gm.put(`/api/campaigns/${c}/shared/headquarters`, { characterId: copy.id })).status, 200);
    assert.equal((await kuba.get(`/api/characters/${copy.id}`)).json.character.values.history, 'Stary zamek');
    assert.equal((await ola.get(`/api/characters/${own}`)).json.character.access, 'owner', 'the original stays with the player');
  });

  it('can be made from scratch by the game master of a campaign whose game system has such a card, and by nobody else', async () => {
    const sys = (await gm.post('/api/systems', { name: 'Vaesen. Mityczne istoty' })).json.system.id as string;
    const c = (await gm.post('/api/campaigns', { name: 'Czwarta', myRole: 'gm', people: [], systemId: sys })).json.campaign.id as string;
    const token = (await gm.post(`/api/campaigns/${c}/invite`)).json.invite.token;
    assert.equal((await ola.post(`/api/invites/${token}/accept`, {})).json.joined, true);
    const offer = (await gm.get(`/api/campaigns/${c}/shared`)).json as { creatable: Array<{ templateId: string; kind: string }> };
    assert.deepEqual(offer.creatable.map((x) => [x.templateId, x.kind]), [['vaesen-headquarters', 'headquarters']]);
    assert.deepEqual(((await ola.get(`/api/campaigns/${c}/shared`)).json as { creatable: unknown[] }).creatable, [], 'a player is offered nothing');
    // a campaign with no game system, or with another one, offers nothing
    const none = (await gm.get(`/api/campaigns/${campaignId}/shared`)).json as { creatable: unknown[] };
    assert.deepEqual(none.creatable, []);

    const url = `/api/campaigns/${c}/shared/headquarters/create`;
    assert.equal((await ola.post(url, { templateId: 'vaesen-headquarters', name: 'X' })).status, 404, 'a player may not');
    assert.equal((await stranger.post(url, { templateId: 'vaesen-headquarters', name: 'X' })).status, 404);
    assert.equal((await gm.post(url, { templateId: 'vaesen-character', name: 'X' })).status, 400, 'a sheet of a person is not a headquarters');
    assert.equal((await gm.post(url, { templateId: 'no-such-template', name: 'X' })).status, 400);
    assert.equal((await gm.post(url, { templateId: 'vaesen-headquarters', name: 'x'.repeat(81) })).status, 400);

    const made = await gm.post(url, { templateId: 'vaesen-headquarters', name: 'Dwór nad jeziorem' });
    assert.equal(made.status, 201);
    const id = made.json.id as string;
    const view = await shared(ola);
    assert.ok(view);
    const mine = (await gm.get(`/api/campaigns/${c}/shared`)).json as { slots: Slot[]; creatable: unknown[] };
    assert.equal(mine.slots[0]!.card.id, id);
    assert.equal(mine.slots[0]!.card.mine, true);
    assert.deepEqual(mine.creatable, [], 'one headquarters per campaign');
    assert.equal((await ola.get(`/api/characters/${id}`)).json.character.values.name, 'Dwór nad jeziorem', 'a member reads it at once');
    assert.equal((await gm.post(url, { templateId: 'vaesen-headquarters', name: 'Drugi' })).status, 409, 'the place is taken');
    assert.equal(all(app.running.app.db, "SELECT 1 FROM characters WHERE name = 'Drugi'").length, 0, 'and no orphan card is left');
  });

  it('tells the owner of a card in which campaigns others change it, and nobody else', async () => {
    const c = (await gm.post('/api/campaigns', { name: 'Piąta', myRole: 'gm', people: [] })).json.campaign.id as string;
    const token = (await gm.post(`/api/campaigns/${c}/invite`)).json.invite.token;
    assert.equal((await kuba.post(`/api/invites/${token}/accept`, {})).json.joined, true);
    const own = await make(gm, 'vaesen-headquarters', { name: 'Własna' });
    assert.deepEqual((await gm.get(`/api/characters/${own}`)).json.character.sharedIn, []);
    assert.equal((await gm.put(`/api/campaigns/${c}/shared/headquarters`, { characterId: own })).status, 200);
    assert.deepEqual((await gm.get(`/api/characters/${own}`)).json.character.sharedIn, ['Piąta']);
    const seen = await kuba.get(`/api/characters/${own}`);
    assert.equal(seen.status, 200);
    assert.deepEqual(seen.json.character.sharedIn, [], 'a member is not told');
  });
});
