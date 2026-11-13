import { join, resolve } from 'node:path';

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
  from: string;
}

export interface Config {
  host: string;
  port: number;
  dataDir: string;
  dbFile: string;
  baseUrl: string;
  secureCookies: boolean;
  trustProxy: boolean;
  registrationEnabled: boolean;
  webDir: string;
  version: string;
  smtp: SmtpConfig | null;
  /** Sign in with Google (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, both); null = the button is not offered. */
  google: { clientId: string; clientSecret: string } | null;
  /** Sign in with Discord (DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET, both); null = the button is not offered. */
  discord: { clientId: string; clientSecret: string } | null;
  adminEmail?: string;
  adminPassword?: string;
  sessionDays: number;
}

const bool = (v: string | undefined, def: boolean): boolean => {
  if (v === undefined || v === '') return def;
  return ['1', 'true', 'yes', 'on'].includes(v.trim().toLowerCase());
};

const int = (v: string | undefined, def: number): number => {
  if (v === undefined || v === '') return def;
  const n = Number.parseInt(v, 10);
  if (!Number.isFinite(n)) throw new Error(`Invalid number: ${v}`);
  return n;
};

/** A Google OAuth client needs both values; one alone is a mistake and is ignored with a warning. */
function googleClient(env: Record<string, string | undefined>): Config['google'] {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId && !clientSecret) return null;
  if (!clientId || !clientSecret) {
    console.warn('[chronomancer] GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must both be set; sign-in with Google is off.');
    return null;
  }
  if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)) {
    console.warn('[chronomancer] GOOGLE_CLIENT_ID does not look like a client ID (it ends with .apps.googleusercontent.com); sign-in with Google is off.');
    return null;
  }
  return { clientId, clientSecret };
}

/** A Discord application needs both values; the client ID is a snowflake (17 to 20 digits). One alone is a mistake and is ignored with a warning. */
function discordClient(env: Record<string, string | undefined>): Config['discord'] {
  const clientId = env.DISCORD_CLIENT_ID?.trim();
  const clientSecret = env.DISCORD_CLIENT_SECRET?.trim();
  if (!clientId && !clientSecret) return null;
  if (!clientId || !clientSecret) {
    console.warn('[chronomancer] DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET must both be set; sign-in with Discord is off.');
    return null;
  }
  if (!/^\d{17,20}$/.test(clientId)) {
    console.warn('[chronomancer] DISCORD_CLIENT_ID does not look like an application ID (17 to 20 digits); sign-in with Discord is off.');
    return null;
  }
  return { clientId, clientSecret };
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const port = int(env.PORT, 3000);
  const dataDir = resolve(env.DATA_DIR || './data');
  const baseUrl = (env.BASE_URL || `http://localhost:${port}`).replace(/\/+$/, '');
  try {
    new URL(baseUrl);
  } catch {
    throw new Error(`BASE_URL is not a valid URL: ${baseUrl}`);
  }

  let smtp: SmtpConfig | null = null;
  if (env.SMTP_HOST) {
    const smtpPort = int(env.SMTP_PORT, 587);
    const from = env.SMTP_FROM || env.SMTP_USER;
    if (!from) throw new Error('SMTP_FROM (or SMTP_USER) is required when SMTP_HOST is set');
    smtp = {
      host: env.SMTP_HOST,
      port: smtpPort,
      secure: bool(env.SMTP_SECURE, smtpPort === 465),
      user: env.SMTP_USER || undefined,
      pass: env.SMTP_PASS || undefined,
      from,
    };
  }

  return {
    host: env.HOST || '0.0.0.0',
    port,
    dataDir,
    dbFile: join(dataDir, 'chronomancer.sqlite'),
    baseUrl,
    secureCookies: baseUrl.startsWith('https://'),
    trustProxy: bool(env.TRUST_PROXY, false),
    registrationEnabled: bool(env.REGISTRATION_ENABLED, true),
    webDir: resolve(env.WEB_DIR || './dist/web'),
    version: env.APP_VERSION || 'dev',
    smtp,
    google: googleClient(env),
    discord: discordClient(env),
    adminEmail: env.ADMIN_EMAIL?.trim().toLowerCase() || undefined,
    adminPassword: env.ADMIN_PASSWORD || undefined,
    sessionDays: int(env.SESSION_DAYS, 30),
  };
}
