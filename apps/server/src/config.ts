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
  /** Where the sheet templates of the game systems are (TEMPLATES_DIR). */
  templatesDir: string;
  version: string;
  /** Whether the server may ask GitHub for the latest release (UPDATE_CHECK, on by default). */
  updateCheck: boolean;
  smtp: SmtpConfig | null;
  /** Sign in with Google (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, both); null = the button is not offered. */
  google: { clientId: string; clientSecret: string } | null;
  /** Sign in with Discord (DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET, both); null = the button is not offered. */
  discord: { clientId: string; clientSecret: string } | null;
  /** Token of the dice bot (DISCORD_BOT_TOKEN); without it rolls stay in the browser. */
  discordToken?: string;
  /** Application ID (DISCORD_CLIENT_ID): the same number serves the sign-in and the dice bot, and lets the invite link be shown before the token works. */
  discordClientId?: string;
  adminEmail?: string;
  adminPassword?: string;
  sessionDays: number;
  /** Who runs this instance (OPERATOR_NAME) and where to write to them (CONTACT_EMAIL); shown on the privacy policy and the terms. */
  /** Who runs the instance, and the services named as processors on /privacy (`proxy`, `mail`: a known key, `none`, or a name). */
  operator: { name: string; email: string; proxy: string; mail: string };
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
    console.warn('[erpegownik] GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must both be set; sign-in with Google is off.');
    return null;
  }
  if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)) {
    console.warn('[erpegownik] GOOGLE_CLIENT_ID does not look like a client ID (it ends with .apps.googleusercontent.com); sign-in with Google is off.');
    return null;
  }
  return { clientId, clientSecret };
}

/** The Application ID is a number (a Discord "snowflake"); anything else is a mistake and is ignored with a warning. */
function clientId(raw: string | undefined): string | undefined {
  const v = raw?.trim();
  if (!v) return undefined;
  if (!/^\d{15,22}$/.test(v)) {
    console.warn('[erpegownik] DISCORD_CLIENT_ID is not a number (the Application ID); it is ignored.');
    return undefined;
  }
  return v;
}

/**
 * Sign in with Discord needs the client ID and the client secret. The ID alone is fine (the dice bot uses it for its invite link),
 * so only a secret with no ID is a mistake worth a warning.
 */
function discordClient(env: Record<string, string | undefined>): Config['discord'] {
  const clientId = env.DISCORD_CLIENT_ID?.trim();
  const clientSecret = env.DISCORD_CLIENT_SECRET?.trim();
  if (!clientSecret) return null;
  if (!clientId) {
    console.warn('[erpegownik] DISCORD_CLIENT_SECRET is set without DISCORD_CLIENT_ID; sign-in with Discord is off.');
    return null;
  }
  if (!/^\d{17,20}$/.test(clientId)) {
    console.warn('[erpegownik] DISCORD_CLIENT_ID does not look like an application ID (17 to 20 digits); sign-in with Discord is off.');
    return null;
  }
  return { clientId, clientSecret };
}

/**
 * A processor named on the privacy page: empty means the default (what the reference deployment uses), `none` leaves it out,
 * a known key (`cloudflare`, `google`) picks its full sentence, anything else is the name of the provider, put into a generic one.
 */
export function processor(raw: string | undefined, fallback: string): string {
  const v = raw?.trim().replace(/\s+/g, ' ').slice(0, 80) ?? '';
  if (!v) return fallback;
  const key = v.toLowerCase();
  return key === 'none' || key === 'cloudflare' || key === 'google' ? key : v;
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
    templatesDir: resolve(env.TEMPLATES_DIR || './templates'),
    version: env.APP_VERSION || 'dev',
    updateCheck: bool(env.UPDATE_CHECK, true),
    smtp,
    google: googleClient(env),
    discord: discordClient(env),
    discordToken: env.DISCORD_BOT_TOKEN?.trim() || undefined,
    discordClientId: clientId(env.DISCORD_CLIENT_ID),
    adminEmail: env.ADMIN_EMAIL?.trim().toLowerCase() || undefined,
    adminPassword: env.ADMIN_PASSWORD || undefined,
    sessionDays: int(env.SESSION_DAYS, 30),
    operator: {
      name: env.OPERATOR_NAME?.trim().slice(0, 120) ?? '',
      email: env.CONTACT_EMAIL?.trim().slice(0, 254) ?? '',
      proxy: processor(env.PRIVACY_PROXY, 'cloudflare'),
      mail: processor(env.PRIVACY_MAIL, 'google'),
    },
  };
}
