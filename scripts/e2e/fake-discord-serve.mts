// A real server on a fresh database with a pretend Discord, for the browser suite `discord.py`.
// Nothing here contacts Discord: the "authorization page" is the app's own callback, and the bot lives in memory.
//   npx tsx scripts/e2e/fake-discord-serve.mts <file that receives {url, email, password, sent}>
// The suite reads the file for the address and the account, and `GET <url>/__sent` is not served: the messages the pretend
// bot "posted" are written to <file>.sent.json after every send.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import type { DiceBotApi, DiscordEmbed, GuildAccess, NamedId, SendInfo } from '../../apps/server/src/dicebot';
import type { DiscordApi } from '../../apps/server/src/discord';
import { startApp } from '../../apps/server/test/helpers';

const out = process.argv[2];
if (!out) throw new Error('usage: fake-discord-serve.mts <output file>');

const EKIPA = '811111111111111111';
const OBCY = '822222222222222222';
const PLAYER_DISCORD_ID = '833333333333333333';

const sent: Array<{ channelId: string; embed: DiscordEmbed }> = [];

/** The bot is on two servers; the person is a member of one of them and may write in two of its three channels. */
const bot: DiceBotApi = {
  async me(): Promise<NamedId> {
    return { id: '899999999999999999', name: 'Erpegownik Dice' };
  },
  async guilds(): Promise<NamedId[]> {
    return [
      { id: EKIPA, name: 'Ekipa Radzu' },
      { id: OBCY, name: 'Obcy serwer' },
    ];
  },
  async channels(guildId: string): Promise<NamedId[]> {
    return guildId === EKIPA ? [{ id: '811111111111111121', name: 'kostki' }, { id: '811111111111111122', name: 'sesja' }, { id: '811111111111111123', name: 'tylko-mg' }] : [];
  },
  async access(guildId: string, userId: string): Promise<GuildAccess | null> {
    if (guildId !== EKIPA || userId !== PLAYER_DISCORD_ID) return null;
    return {
      channels: [{ id: '811111111111111121', name: 'kostki' }, { id: '811111111111111122', name: 'sesja' }],
      author: { name: 'Radzu z Ekipy' },
    };
  },
  async guildsFor(userId: string): Promise<NamedId[]> {
    return userId === PLAYER_DISCORD_ID ? [{ id: EKIPA, name: 'Ekipa Radzu' }] : [];
  },
  async send(channelId: string, embed: DiscordEmbed): Promise<SendInfo> {
    sent.push({ channelId, embed });
    writeFileSync(`${out}.sent.json`, JSON.stringify(sent));
    // the real bot says how it went out; here it could not use a webhook, so that the sheet has a reason to show
    return { via: 'bot', hook: 'no_permission', hookDetail: 'listing webhooks: HTTP 403, Discord 50013: Missing Permissions' };
  },
};

/** "Discord" sends the browser straight back to the callback, with the state it was given (the app's address is only known once it listens). */
let base = '';
const discord: DiscordApi = {
  authUrl: (req) => `${base}/api/auth/discord/callback?state=${encodeURIComponent(req.state)}&code=ok`,
  async exchange() {
    return { sub: PLAYER_DISCORD_ID, email: '', emailVerified: false };
  },
};

const app = await startApp({
  dicebot: bot,
  discord,
  env: { WEB_DIR: join(fileURLToPath(new URL('.', import.meta.url)), '../../dist/web') },
});
base = app.url;
const admin = await app.admin();
const email = 'gracz-discord@example.test';
const password = 'tymczasowe-haslo-d1';
await app.user(email, password);
const users = (await admin.get('/api/admin/users')).json.users as Array<{ id: string; email: string }>;
const me = users.find((u) => u.email === email)!;
if ((await admin.post(`/api/admin/users/${me.id}/discord`, { allowed: true })).status !== 200) throw new Error('could not allow Discord');
writeFileSync(out, JSON.stringify({ url: app.url, email, password }));
writeFileSync(`${out}.sent.json`, '[]');
console.log(`fake Discord server at ${app.url}`);
setInterval(() => undefined, 1 << 30);
