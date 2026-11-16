import assert from 'node:assert/strict';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, describe, it } from 'node:test';
import { createDiceBot, type DiceBotApi, type DiscordEmbed, type DiscordFile, type GuildAccess, type NamedId } from '../src/dicebot';
import { sniffImage } from '../src/avatar';
import { linkDiscord, startApp, type Client, type TestApp } from './helpers';

const CHANNEL = '222222222222222222';
const GUILD = '111111111111111111';

/** A 1x1 PNG. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==', 'base64');
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, 1)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x20, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(40)]);

class Bot implements DiceBotApi {
  sent: Array<{ embed: DiscordEmbed; file?: DiscordFile }> = [];
  async me(): Promise<NamedId> {
    return { id: '999999999999999999', name: 'Dice' };
  }
  async guilds(): Promise<NamedId[]> {
    return [{ id: GUILD, name: 'Ekipa' }];
  }
  async channels(): Promise<NamedId[]> {
    return [{ id: CHANNEL, name: 'kostki' }];
  }
  async guildsFor(): Promise<NamedId[]> {
    return [{ id: GUILD, name: 'Ekipa' }];
  }
  async access(): Promise<GuildAccess | null> {
    return { channels: [{ id: CHANNEL, name: 'kostki' }], author: { name: 'Gracz' } };
  }
  async send(_channelId: string, embed: DiscordEmbed, file?: DiscordFile): Promise<void> {
    this.sent.push({ embed, file });
  }
}

describe('the picture of a card', () => {
  let app: TestApp;
  let bot: Bot;
  let me: Client;
  let card: string;

  before(async () => {
    bot = new Bot();
    app = await startApp({ dicebot: bot, deliveryWaitMs: 150 });
    me = await app.user('avatar-owner@example.com');
    linkDiscord(app, 'avatar-owner@example.com');
    card = (await me.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id;
  });
  after(() => app.close());

  const b64 = (b: Buffer) => b.toString('base64');
  const raw = (who: Client, path: string, headers: Record<string, string> = {}) => fetch(app.url + path, { headers: { cookie: who.cookie, ...headers } });

  it('recognises a PNG, a JPEG and a WebP by their first bytes, and nothing else', () => {
    assert.equal(sniffImage(PNG), 'image/png');
    assert.equal(sniffImage(JPEG), 'image/jpeg');
    assert.equal(sniffImage(WEBP), 'image/webp');
    assert.equal(sniffImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')), undefined);
    assert.equal(sniffImage(Buffer.from('GIF89a......')), undefined);
    assert.equal(sniffImage(Buffer.from('RIFF....WAVEfmt ')), undefined);
    assert.equal(sniffImage(Buffer.alloc(0)), undefined);
  });

  it('has none at first', async () => {
    assert.equal((await raw(me, `/api/characters/${card}/avatar`)).status, 404);
    assert.equal((await me.get(`/api/characters/${card}`)).json.character.avatarVersion, null);
  });

  it('is kept, handed back as it was sent with the type found in it, and its version shows on the card and in the list', async () => {
    const put = await me.put(`/api/characters/${card}/avatar`, { data: b64(PNG) });
    assert.equal(put.status, 200);
    assert.equal(typeof put.json.avatarVersion, 'string');
    const res = await raw(me, `/api/characters/${card}/avatar`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/png');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.match(res.headers.get('cache-control') ?? '', /private/);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), PNG);
    assert.equal((await me.get(`/api/characters/${card}`)).json.character.avatarVersion, put.json.avatarVersion);
    const listed = (await me.get('/api/characters')).json.characters.find((c: { id: string }) => c.id === card);
    assert.equal(listed.avatarVersion, put.json.avatarVersion);
    // it does not make the card itself any bigger
    assert.ok(!JSON.stringify((await me.get(`/api/characters/${card}`)).json).includes(b64(PNG).slice(0, 40)));
  });

  it('answers "not modified" to a browser that already has it', async () => {
    const first = await raw(me, `/api/characters/${card}/avatar`);
    const etag = first.headers.get('etag')!;
    assert.ok(etag);
    const again = await raw(me, `/api/characters/${card}/avatar`, { 'if-none-match': etag });
    assert.equal(again.status, 304);
  });

  it('can be replaced and removed', async () => {
    assert.equal((await me.put(`/api/characters/${card}/avatar`, { data: b64(JPEG) })).status, 200);
    assert.equal((await raw(me, `/api/characters/${card}/avatar`)).headers.get('content-type'), 'image/jpeg');
    const removed = await me.del(`/api/characters/${card}/avatar`);
    assert.equal(removed.status, 200);
    assert.equal(typeof removed.json.rev, 'number');
    assert.equal((await raw(me, `/api/characters/${card}/avatar`)).status, 404);
    assert.equal((await me.get(`/api/characters/${card}`)).json.character.avatarVersion, null);
  });

  it('refuses a change from an out-of-date window instead of overwriting the newer picture', async () => {
    const id = (await me.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id as string;
    const fresh = (await me.get(`/api/characters/${id}`)).json.character;
    assert.equal(fresh.avatarRev, 0);

    // window A sets a picture with the number it loaded; the answer carries the next one
    const a = await me.put(`/api/characters/${id}/avatar`, { data: b64(PNG), rev: fresh.avatarRev });
    assert.equal(a.status, 200);
    assert.equal(a.json.rev, 1);

    // window B still holds the old number: refused for a new picture and for a removal, and nothing changed
    const b = await me.put(`/api/characters/${id}/avatar`, { data: b64(JPEG), rev: fresh.avatarRev });
    assert.equal(b.status, 409);
    assert.equal(b.json.error, 'avatar_changed');
    assert.equal((await me.del(`/api/characters/${id}/avatar?rev=${fresh.avatarRev}`)).json.error, 'avatar_changed');
    assert.equal((await raw(me, `/api/characters/${id}/avatar`)).headers.get('content-type'), 'image/png');
    const after = (await me.get(`/api/characters/${id}`)).json.character;
    assert.equal(after.avatarVersion, a.json.avatarVersion);
    assert.equal(after.avatarRev, 1);

    // removing and setting again does not bring a number back: B's number stays out of date
    const gone = await me.del(`/api/characters/${id}/avatar?rev=1`);
    assert.equal(gone.status, 200);
    assert.equal(gone.json.rev, 2);
    const again = await me.put(`/api/characters/${id}/avatar`, { data: b64(PNG), rev: 2 });
    assert.equal(again.json.rev, 3);
    assert.equal((await me.put(`/api/characters/${id}/avatar`, { data: b64(JPEG), rev: 1 })).json.error, 'avatar_changed');

    // no number: the last one wins, as before; a number that is not one is refused
    assert.equal((await me.put(`/api/characters/${id}/avatar`, { data: b64(JPEG) })).json.rev, 4);
    assert.equal((await me.put(`/api/characters/${id}/avatar`, { data: b64(JPEG), rev: -1 })).json.error, 'invalid_revision');
    assert.equal((await me.put(`/api/characters/${id}/avatar`, { data: b64(JPEG), rev: '4' })).json.error, 'invalid_revision');
    assert.equal((await me.del(`/api/characters/${id}/avatar?rev=abc`)).json.error, 'invalid_revision');
    assert.equal((await me.del(`/api/characters/${id}/avatar`)).status, 200);
  });

  it('refuses what is not a small picture of a kind it knows', async () => {
    const put = (data: unknown) => me.put(`/api/characters/${card}/avatar`, { data });
    assert.equal((await put(b64(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')))).json.error, 'avatar_type');
    assert.equal((await put(b64(Buffer.from('GIF89a' + 'x'.repeat(40))))).json.error, 'avatar_type');
    assert.equal((await put('not base64!!')).json.error, 'invalid_avatar');
    assert.equal((await put('')).json.error, 'invalid_avatar');
    assert.equal((await put(42)).json.error, 'invalid_avatar');
    assert.equal((await put(`data:image/png;base64,${b64(PNG)}`)).json.error, 'invalid_avatar'); // the bare base64 only
    assert.equal((await put(b64(Buffer.concat([PNG, Buffer.alloc(300_001)])))).json.error, 'avatar_too_large');
    assert.equal((await raw(me, `/api/characters/${card}/avatar`)).status, 404, 'nothing was kept');
  });

  it('belongs to the owner: another user gets a 404 and nobody but the owner changes it; an administrator may look', async () => {
    assert.equal((await me.put(`/api/characters/${card}/avatar`, { data: b64(PNG) })).status, 200);
    const other = await app.user('avatar-other@example.com');
    const admin = await app.admin();
    assert.equal((await raw(other, `/api/characters/${card}/avatar`)).status, 404);
    assert.equal((await raw(admin, `/api/characters/${card}/avatar`)).status, 200);
    for (const who of [other, admin]) {
      assert.equal((await who.put(`/api/characters/${card}/avatar`, { data: b64(JPEG) })).status, 404);
      assert.equal((await who.del(`/api/characters/${card}/avatar`)).status, 404);
    }
    assert.equal((await raw(app.client(), `/api/characters/${card}/avatar`)).status, 401);
    assert.equal((await raw(me, `/api/characters/${card}/avatar`)).headers.get('content-type'), 'image/png', 'the owner still has it');
  });

  it('goes when the card goes', async () => {
    const gone = (await me.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id;
    await me.put(`/api/characters/${gone}/avatar`, { data: b64(PNG) });
    await me.del(`/api/characters/${gone}`);
    const db = new DatabaseSync(join(app.dir, 'data', 'chronomancer.sqlite'), { readOnly: true });
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM character_avatars WHERE character_id = ?').get(gone) as { n: number }).n, 0);
    db.close();
  });

  it('goes to Discord as the thumbnail of a roll, and only when the card has one', async () => {
    const gm = await app.admin(); // the bot is for people allowed to use it
    linkDiscord(app, 'admin@example.com', '700000000000000002');
    const posting = (await gm.post('/api/characters', { templateId: 'coc7-modern' })).json.character.id;
    await gm.put(`/api/characters/${posting}`, { values: { name: 'Henryk' } });
    assert.equal((await gm.put(`/api/characters/${posting}/settings`, { settings: { roll: { mode: 'discord', guildId: GUILD, channelId: CHANNEL } } })).status, 200);
    const roll = () => gm.post(`/api/characters/${posting}/roll`, { request: { kind: 'percentile', label: 'Ukrywanie', target: 50 }, lang: 'pl' });
    bot.sent.length = 0;
    await roll();
    assert.equal(bot.sent[0]!.file, undefined);
    assert.equal(bot.sent[0]!.embed.thumbnail, undefined);
    await gm.put(`/api/characters/${posting}/avatar`, { data: b64(PNG) });
    await roll();
    assert.equal(bot.sent[1]!.embed.thumbnail?.url, 'attachment://avatar.png');
    assert.equal(bot.sent[1]!.file?.name, 'avatar.png');
    assert.equal(bot.sent[1]!.file?.mime, 'image/png');
    assert.deepEqual(Buffer.from(bot.sent[1]!.file!.data), PNG);
  });
});

describe('the Discord client with a picture', () => {
  const TOKEN = 'MTIzNDU2.secret-token-value';

  it('sends a form: the message as JSON, the file next to it, no JSON content type, still nobody is pinged', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const d = createDiceBot(TOKEN, (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    }) as unknown as typeof fetch, 'https://discord.test/api');
    await d.send('222', { title: 't', description: 'd', color: 1, footer: { text: 'f' }, thumbnail: { url: 'attachment://avatar.png' } }, { name: 'avatar.png', mime: 'image/png', data: PNG });
    const post = calls[0]!;
    assert.equal(post.url, 'https://discord.test/api/channels/222/messages');
    const headers = post.init.headers as Record<string, string>;
    assert.equal(headers['Authorization'], `Bot ${TOKEN}`);
    assert.equal(headers['Content-Type'], undefined, 'fetch sets the multipart type with its boundary');
    const form = post.init.body as FormData;
    assert.ok(form instanceof FormData);
    const payload = JSON.parse(form.get('payload_json') as string);
    assert.deepEqual(payload.allowed_mentions, { parse: [] });
    assert.deepEqual(payload.attachments, [{ id: 0, filename: 'avatar.png' }]);
    assert.equal(payload.embeds[0].thumbnail.url, 'attachment://avatar.png');
    const file = form.get('files[0]') as File;
    assert.equal(file.name, 'avatar.png');
    assert.equal(file.type, 'image/png');
    assert.deepEqual(Buffer.from(await file.arrayBuffer()), PNG);
    assert.ok(!JSON.stringify(payload).includes(TOKEN));
  });

  it('falls back to a message without the picture when the bot may not attach files', async () => {
    const calls: Array<{ form: boolean; body: any }> = [];
    const d = createDiceBot(TOKEN, (async (_url: string, init: RequestInit) => {
      const form = init.body instanceof FormData;
      calls.push({ form, body: form ? JSON.parse((init.body as FormData).get('payload_json') as string) : JSON.parse(init.body as string) });
      return form ? new Response('{}', { status: 403 }) : new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    }) as unknown as typeof fetch, 'https://discord.test/api');
    await d.send('222', { title: 't', description: 'd', color: 1, footer: { text: 'f' }, thumbnail: { url: 'attachment://avatar.png' } }, { name: 'avatar.png', mime: 'image/png', data: PNG });
    assert.deepEqual(calls.map((c) => c.form), [true, false]);
    assert.equal(calls[1]!.body.embeds[0].thumbnail, undefined, 'no thumbnail that points at a file that is not there');
    assert.deepEqual(calls[1]!.body.allowed_mentions, { parse: [] });
  });

  it('still reports a bot that may not write at all', async () => {
    const d = createDiceBot(TOKEN, (async () => new Response('{}', { status: 403 })) as unknown as typeof fetch, 'https://discord.test/api');
    await assert.rejects(d.send('222', { title: 't', description: 'd', color: 1, footer: { text: 'f' } }, { name: 'avatar.png', mime: 'image/png', data: PNG }), { code: 'discord_forbidden' });
  });
});
