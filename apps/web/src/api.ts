import type { Locale } from './i18n';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly data: any,
  ) {
    super(code);
  }
}

export async function api<T = any>(method: string, path: string, body?: unknown, keepalive = false): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
      keepalive,
    });
  } catch {
    throw new ApiError(0, 'network', null);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* not JSON */
  }
  if (!res.ok) throw new ApiError(res.status, data?.error ?? 'internal', data);
  return data as T;
}

export interface User {
  id: string;
  email: string;
  role: 'user' | 'admin';
  status: 'pending' | 'active' | 'blocked';
  locale: Locale;
  displayName: string;
  hasPassword: boolean;
}

export interface AppConfig {
  version: string;
  registrationEnabled: boolean;
  mailEnabled: boolean;
  googleEnabled: boolean;
}

export type SessionStatus = 'planned' | 'played' | 'cancelled';
export type CampaignStatus = 'active' | 'paused' | 'finished';
export type PersonRole = 'player' | 'gm';

export interface Person {
  name: string;
  role: PersonRole;
}

export interface SystemInfo {
  id: string;
  name: string;
  /** True for a system the user added (private); false for the shared list. */
  mine: boolean;
}

export interface SessionItem {
  id: string;
  campaignId: string | null;
  campaignName: string | null;
  systemId: string | null;
  systemName: string | null;
  date: string;
  time: string | null;
  durationMin: number | null;
  status: SessionStatus;
  title: string;
  description: string;
  capacity: number | null;
  myRole: PersonRole;
  people: Person[];
}

export interface CampaignItem {
  id: string;
  name: string;
  systemId: string | null;
  systemName: string | null;
  description: string;
  status: CampaignStatus;
  myRole: PersonRole;
  people: Person[];
  played: number;
  planned: number;
  cancelled: number;
  firstPlayed: string | null;
  lastPlayed: string | null;
}

export interface BusySlot {
  id: string;
  date: string;
  fromTime: string | null;
  toTime: string | null;
}

export interface Stats {
  year: number;
  years: number[];
  totals: {
    played: number;
    planned: number;
    cancelled: number;
    hours: number;
    withoutDuration: number;
    asGm: number;
    asPlayer: number;
    oneShots: number;
    campaigns: number;
    avgPerCampaignInYear: number | null;
    avgPerCampaignAllTime: number | null;
    firstSession: string | null;
    lastSession: string | null;
  };
  bySystem: { systemId: string | null; name: string | null; sessions: number; campaigns: number; hours: number }[];
  byMonth: number[];
  byWeekday: number[];
  campaigns: { id: string; name: string; system: string | null; inYear: number; allTime: number; first: string; last: string }[];
  coPlayers: { name: string; sessions: number }[];
}

export interface AdminUser {
  id: string;
  email: string;
  display_name: string;
  role: 'user' | 'admin';
  status: 'pending' | 'active' | 'blocked';
  locale: Locale;
  created_at: string;
  activated_at: string | null;
  last_login_at: string | null;
  sessions: number;
  campaigns: number;
}

export interface AdminSystem {
  version: string;
  uptimeSec: number;
  users: number;
  campaigns: number;
  sessions: number;
}
