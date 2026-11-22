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

describe('the cards of a campaign', () => {
  let gm: Client;
  let ola: Client;
  let kuba: Client;
  let stranger: Client;
  let campaignId: string;
  let olaCard: string;
  let kubaCard: string;

  before(async () => {
    gm = await named('cc-gm@example.com', 'Mistrz');
    ola = await named('cc-ola@example.com', 'Ola');
    kuba = await named('cc-kuba@example.com', 'Kuba');
    stranger = await named('cc-stranger@example.com', 'Obcy');
    const c = await gm.post('/api/campaigns', { name: 'Druga', myRole: 'gm', people: [] });
    campaignId = c.json.campaign.id;
    const token = (await gm.post(`/api/campaigns/${campaignId}/invite`)).json.invite.token;
    for (const who of [ola, kuba]) assert.equal((await who.post(`/api/invites/${token}/accept`, {})).json.joined, true);
    // a card is made empty and its values are saved after that
    const make = async (who: Client, values: Record<string, unknown>): Promise<string> => {
      const id = (await who.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id as string;
      assert.equal((await who.put(`/api/characters/${id}`, { values })).status, 200);
      return id;
    };
    olaCard = await make(ola, { name: 'Harvey', player: 'Aleksandra' });
    kubaCard = await make(kuba, { name: 'Zofia' });
  });

  const cards = async (c: Client) => (await c.get(`/api/campaigns/${campaignId}/cards`)).json.members as Array<{ userId: string; role: string; you: boolean; playerName: string; character: null | { id: string; name: string; canOpen: boolean } }>;

  it('is for the members only: someone else gets 404 and cannot pin anything', async () => {
    assert.equal((await stranger.get(`/api/campaigns/${campaignId}/cards`)).status, 404);
    assert.equal((await stranger.put(`/api/campaigns/${campaignId}/character`, { characterId: null })).status, 404);
    assert.equal((await app.client().get(`/api/campaigns/${campaignId}/cards`)).status, 401);
  });

  it('shows a member the others without a card, and nobody has an e-mail address in it', async () => {
    const list = await cards(ola);
    assert.deepEqual(list.map((m) => m.playerName).sort(), ['Kuba', 'Mistrz', 'Ola']);
    assert.ok(list.every((m) => m.character === null));
    assert.equal(JSON.stringify(list).includes('@'), false);
  });

  it('lets a member pin only a card of their own, and take it out again', async () => {
    assert.equal((await ola.put(`/api/campaigns/${campaignId}/character`, { characterId: kubaCard })).status, 404, "somebody else's card");
    assert.equal((await ola.put(`/api/campaigns/${campaignId}/character`, { characterId: 'nope' })).status, 404);
    assert.equal((await ola.put(`/api/campaigns/${campaignId}/character`, { characterId: 5 })).status, 400);
    assert.equal((await ola.put(`/api/campaigns/${campaignId}/character`, { characterId: olaCard })).status, 200);
    assert.equal((await kuba.put(`/api/campaigns/${campaignId}/character`, { characterId: kubaCard })).status, 200);
    const mine = (await cards(ola)).find((m) => m.you)!;
    assert.equal(mine.character?.id, olaCard);
    assert.equal(mine.playerName, 'Aleksandra', 'the player name typed on the card wins over the account name');
    assert.equal(mine.character?.canOpen, true);
  });

  it('shows everybody the name of the character, and opens the whole card for its owner and the GM only', async () => {
    const seenByKuba = await cards(kuba);
    const harvey = seenByKuba.find((m) => m.character?.name === 'Harvey')!;
    assert.equal(harvey.character?.canOpen, true, 'a player opens the basics of the card of another player');
    const basics = await kuba.get(`/api/characters/${olaCard}`);
    assert.equal(basics.status, 200);
    assert.equal(basics.json.character.access, 'member');
    assert.ok(Object.keys(basics.json.character.values).every((k) => ['name', 'player', 'occupation', 'age', 'gender', 'residence', 'birthplace'].includes(k)), 'only the identity section is sent');
    assert.equal((await kuba.put(`/api/characters/${olaCard}`, { values: { name: 'Zmiana' } })).status, 404, 'and cannot change it');
    assert.equal((await kuba.get(`/api/characters/${olaCard}/notes`)).status, 404, 'nor read its notes');
    const seenByGm = await cards(gm);
    assert.equal(seenByGm.find((m) => m.character?.name === 'Harvey')!.character?.canOpen, true);
    const read = await gm.get(`/api/characters/${olaCard}`);
    assert.equal(read.status, 200);
    assert.equal(read.json.character.access, 'gm');
    // read only: the GM does not change the card
    assert.equal((await gm.put(`/api/characters/${olaCard}`, { values: { name: 'Zmiana' } })).status, 404);
    assert.equal((await stranger.get(`/api/characters/${olaCard}`)).status, 404);
  });

  it('lets an administrator read the card, as before', async () => {
    const admin = await app.admin();
    assert.equal((await admin.get(`/api/characters/${olaCard}`)).json.character.access, 'admin');
  });

  it('unpins a card when it is deleted, and when the member takes it out', async () => {
    assert.equal((await kuba.del(`/api/characters/${kubaCard}`)).status, 204);
    assert.equal((await cards(gm)).find((m) => m.playerName === 'Kuba')!.character, null);
    assert.equal((await ola.put(`/api/campaigns/${campaignId}/character`, { characterId: null })).status, 200);
    assert.equal((await cards(gm)).find((m) => m.playerName === 'Aleksandra' || m.playerName === 'Ola')!.character, null);
  });
});
