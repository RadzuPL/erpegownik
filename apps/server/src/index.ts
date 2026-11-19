import { chownSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createApp } from './app';
import { ensureAdmin, hasActiveAdmin } from './bootstrap';
import { loadCatalog } from './catalog';
import { loadConfig, type Config } from './config';
import { openDb, webhookStore } from './db';
import { createDiceBot } from './dicebot';
import { createDiscord } from './discord';
import { createGoogle } from './google';
import { ConsoleMailer, SmtpMailer } from './mailer';
import { UpdateChecker } from './updates';
import { purgeExpired } from './routes/auth';
import { purge as purgeOld } from './routes/polls';
import { purgeRolls } from './routes/roll-log';
import { LoadMonitor } from './sysload';

/**
 * When started as root (the default in Docker) the data directory is handed over to PUID:PGID and the process
 * drops privileges. Defaults match Unraid's "nobody:users" (99:100). PUID=0 keeps running as root.
 */
function dropPrivileges(config: Config) {
  mkdirSync(config.dataDir, { recursive: true });
  if (typeof process.getuid !== 'function' || process.getuid() !== 0) return;
  const uid = Number(process.env.PUID ?? 99);
  const gid = Number(process.env.PGID ?? 100);
  if (!Number.isInteger(uid) || !Number.isInteger(gid)) throw new Error('PUID and PGID must be numbers');
  if (uid === 0) {
    console.warn('[erpegownik] running as root (PUID=0)');
    return;
  }
  chownSync(config.dataDir, uid, gid);
  for (const f of readdirSync(config.dataDir)) chownSync(join(config.dataDir, f), uid, gid);
  process.setgroups?.([gid]);
  process.setgid?.(gid);
  process.setuid?.(uid);
}

async function main() {
  const config = loadConfig();
  dropPrivileges(config);

  const catalog = loadCatalog(config.templatesDir);
  const db = openDb(config.dbFile);
  const mailer = config.smtp ? new SmtpMailer(config.smtp) : new ConsoleMailer();

  if (config.adminEmail && config.adminPassword) {
    const result = await ensureAdmin(db, config.adminEmail, config.adminPassword);
    if (result !== 'unchanged') console.log(`[erpegownik] admin account ${config.adminEmail}: ${result}`);
  } else if (!hasActiveAdmin(db)) {
    console.warn('[erpegownik] no admin account yet: set ADMIN_EMAIL and ADMIN_PASSWORD and restart');
  }

  const google = config.google ? createGoogle(config.google.clientId, config.google.clientSecret) : null;
  const discord = config.discord ? createDiscord(config.discord.clientId, config.discord.clientSecret) : null;
  const dicebot = config.discordToken ? createDiceBot(config.discordToken, fetch, undefined, webhookStore(db)) : null;
  const load = new LoadMonitor();
  load.start();
  const updates = new UpdateChecker(config.version, config.updateCheck);
  updates.start();
  const running = createApp({ config, db, catalog, mailer, google, discord, dicebot, load, updates });
  purgeExpired(running.app);
  const purge = setInterval(() => purgeExpired(running.app), 60 * 60 * 1000);
  purge.unref();
  // guests of closed polls and old read notifications: once at the start and then every day
  purgeOld(running.app);
  setInterval(() => purgeOld(running.app), 24 * 60 * 60 * 1000).unref();
  purgeRolls(running.app);
  setInterval(() => purgeRolls(running.app), 24 * 60 * 60 * 1000).unref();

  running.server.listen(config.port, config.host, () => {
    console.log(
      `[erpegownik] v${config.version} listening on ${config.host}:${config.port} (${config.baseUrl}), ` +
        `mail ${mailer.enabled ? 'on' : 'off (accounts are activated by an admin)'}, ` +
        `registration ${config.registrationEnabled ? 'open' : 'closed'}, ` +
        `dice bot ${dicebot ? 'on' : 'off (rolls stay in the browser)'}, ` +
        `Google sign-in ${google ? 'on' : 'off'}, Discord sign-in ${discord ? 'on' : 'off'}, ` +
        `update check ${updates.status().enabled && updates.status().comparable ? 'on' : 'off'}, ` +
        `${catalog.templates.size} template(s)`,
    );
  });

  if (dicebot) {
    dicebot.me().then(
      (bot) => console.log(`[erpegownik] dice bot: ${bot.name}`),
      (e: unknown) => console.warn(`[erpegownik] dice bot: cannot reach Discord (${e instanceof Error ? e.message : 'error'})`),
    );
  }

  const shutdown = (signal: string) => {
    console.log(`[erpegownik] ${signal}, shutting down`);
    load.stop();
    void running.close().then(() => {
      db.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((e) => {
  console.error('[erpegownik] fatal:', e);
  process.exit(1);
});
