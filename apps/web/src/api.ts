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

export async function api<T = any>(
  method: string,
  path: string,
  body?: unknown,
  /** `true` = keepalive (a save while the page closes); an object adds request headers. */
  extra: boolean | { keepalive?: boolean; headers?: Record<string, string> } = false,
): Promise<T> {
  const keepalive = typeof extra === 'boolean' ? extra : (extra.keepalive ?? false);
  const extraHeaders = typeof extra === 'boolean' ? undefined : extra.headers;
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: body !== undefined || extraHeaders ? { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...extraHeaders } : undefined,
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
  /** Whether other signed-in people can find this account by its name. */
  searchable: boolean;
}

export interface AppConfig {
  version: string;
  registrationEnabled: boolean;
  mailEnabled: boolean;
  googleEnabled: boolean;
  discordEnabled: boolean;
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
}

/** Another account taking part in a session or a campaign. */
export interface Member {
  id: number;
  name: string;
  role: PersonRole;
  /** In a campaign: this is the one who runs it. */
  owner?: boolean;
}

export interface Announcement {
  id: string;
  text: string;
  createdAt: string;
  author: string;
  campaignId: string | null;
  sessionId: string | null;
}

export interface Invite {
  token: string;
  expiresAt: string;
}

export type PollAnswer = 'yes' | 'maybe' | 'no';

export interface PollSummary {
  id: string;
  token: string;
  title: string;
  status: 'open' | 'closed';
  mine: boolean;
  campaignId: string | null;
  campaignName: string | null;
  ownerName: string;
  options: number;
  votes: number;
  createdAt: string;
}

export interface PollDetail {
  id: string;
  title: string;
  description: string;
  status: 'open' | 'closed';
  allowGuests: boolean;
  campaignId: string | null;
  campaignName: string | null;
  ownerName: string;
  owner: boolean;
  token: string | null;
  chosenOptionId: string | null;
  sessionId: string | null;
  createdAt: string;
  options: { id: string; date: string; time: string | null }[];
  votes: { id: string; name: string; guest: boolean; mine: boolean; answers: Record<string, PollAnswer> }[];
  conflicts: Record<string, 'busy' | 'session'>;
}

export interface NotificationItem {
  id: number;
  kind:
    | 'member_joined'
    | 'member_left'
    | 'member_removed'
    | 'poll_opened'
    | 'date_chosen'
    | 'invited_campaign'
    | 'invited_session'
    | 'invitation_accepted'
    | 'friend_request'
    | 'friend_accepted'
    | 'announcement'
    | 'signup_new'
    | 'signup_cancelled'
    | 'signup_removed'
    | 'signup_promoted'
    | 'signup_waitlisted';
  data: Record<string, string | number | null>;
  createdAt: string;
  read: boolean;
}

export interface SessionItem {
  id: string;
  /** False for a session of somebody else's campaign (read only). */
  mine: boolean;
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
  members: Member[];
}

export interface CampaignItem {
  id: string;
  mine: boolean;
  name: string;
  systemId: string | null;
  systemName: string | null;
  description: string;
  status: CampaignStatus;
  myRole: PersonRole;
  people: Person[];
  members: Member[];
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

export type SignupStatus = 'confirmed' | 'waiting';

/** What the organiser sees of the sign-ups of a session. */
export interface SignupInfo {
  token: string | null;
  public: boolean;
  capacity: number | null;
  confirmed: number;
  waiting: number;
  entries: { id: number; name: string; status: SignupStatus; createdAt: string }[];
}

/** The page behind a sign-up link: numbers, never names. */
export interface OpenView {
  session: {
    campaignName: string | null;
    title: string;
    description: string;
    systemName: string | null;
    date: string;
    time: string | null;
    durationMin: number | null;
    status: SessionStatus;
    capacity: number | null;
    organiser: string;
  };
  open: boolean;
  confirmed: number;
  waiting: number;
  seatsLeft: number | null;
  signedIn: boolean;
  own: boolean;
  needsName: boolean;
  mine: { status: SignupStatus; position: number | null } | null;
}

/** An invitation from a friend to a campaign or to one session, waiting for an answer. */
export interface InvitationItem {
  id: number;
  kind: 'campaign' | 'session';
  from: string;
  name: string;
  systemName: string | null;
  date: string | null;
  time: string | null;
  createdAt: string;
}

/** A session the viewer signed up for (somebody else's), with where they stand. */
export interface MySignupItem {
  /** Set only for a confirmed place: a waiting one cannot open the session. */
  sessionId: string | null;
  token: string | null;
  campaignName: string | null;
  title: string;
  systemName: string | null;
  date: string;
  time: string | null;
  durationMin: number | null;
  organiser: string;
  status: SignupStatus;
  position: number | null;
  capacity: number | null;
  confirmed: number;
}

/** One line of the list of open sessions. */
export interface OpenListItem {
  token: string;
  campaignName: string | null;
  title: string;
  systemName: string | null;
  date: string;
  time: string | null;
  durationMin: number | null;
  organiser: string;
  capacity: number | null;
  confirmed: number;
  waiting: number;
  seatsLeft: number | null;
  own: boolean;
  mine: SignupStatus | null;
}
