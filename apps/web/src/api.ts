import type { Labels, Template } from '@chronomancer/engine';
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
  /** How the person likes the screen: the height of the text areas, in lines, by where they are, and the parts of the tutorial still to be shown. */
  ui: { areas: Record<string, number>; tour: TourPart[] };
  /** The version of the picture of the account (when it was set), null when there is none. */
  avatarVersion: string | null;
}

export const TOUR_PARTS = ['start', 'campaign', 'sheet'] as const;
export type TourPart = (typeof TOUR_PARTS)[number];

export interface AppConfig {
  version: string;
  registrationEnabled: boolean;
  mailEnabled: boolean;
  googleEnabled: boolean;
  /** Sign in with Discord is offered. */
  discordEnabled: boolean;
  /** The dice bot can post the rolls of a card to a channel. */
  diceBotEnabled: boolean;
  /** Who runs this instance (empty when the administrator has not said). */
  operator: { name: string; email: string; proxy: string; mail: string };
}

/** One news item of the start page: plain text, with the language it is written in (`all` = both). */
export interface NewsItem {
  id: string;
  title: string;
  body: string;
  lang: 'all' | 'pl' | 'en';
  publishedAt: string;
  updatedAt: string;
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
  /** When the author last corrected it. */
  editedAt: string | null;
  campaignId: string | null;
  sessionId: string | null;
  /** The viewer may delete it (its author, the owner of the campaign or session). */
  canDelete: boolean;
  /** The viewer may correct it (its author). */
  canEdit: boolean;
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
    | 'signup_waitlisted'
    | 'friend_joined'
    | 'welcome_profile'
    | 'welcome_friends'
    | 'transfer_offered'
    | 'transfer_accepted'
    | 'transfer_declined'
    | 'campaign_role'
    | 'shared_card_set';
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
  /** The places for people who sign up through the link (null: the limit of the session counts, or none). */
  signupCapacity: number | null;
  /** The viewer was marked as away from this session: it stays on their list but does not count in their statistics. */
  absent: boolean;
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
  /** The owner or a GM of the campaign: may write announcements. */
  canRun: boolean;
  /** For the owner: the member row the campaign was offered to, if an offer is waiting. */
  transferTo: number | null;
  /** The campaign was offered to the viewer, who has to answer. */
  offeredToMe: boolean;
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
  /** null = all years together */
  year: number | null;
  years: number[];
  totals: {
    played: number;
    planned: number;
    cancelled: number;
    hours: number;
    avgSessionHours: number | null;
    busiestMonth: { month: string; sessions: number } | null;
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
  byYear: { year: number; sessions: number; hours: number }[];
  byMonth: number[];
  byWeekday: number[];
  campaigns: { id: string; name: string; system: string | null; inYear: number; allTime: number; first: string; last: string }[];
  coPlayers: { name: string; sessions: number }[];
  gms: { name: string; sessions: number }[];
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
  characters: number;
}

export interface LoadSnapshot {
  source: 'cgroup2' | 'cgroup1' | 'process';
  cpu: number | null;
  cpuAverage: number | null;
  cpuPeak: number | null;
  memoryMb: number;
  cores: number;
  history: { cpu: number[]; memoryMb: number[] };
}

export interface UpdateStatus {
  enabled: boolean;
  current: string;
  comparable: boolean;
  latest: string | null;
  available: boolean;
  url: string | null;
  checkedAt: string | null;
  error: 'rate_limited' | 'unreachable' | 'bad_response' | null;
}

export interface AdminSystem {
  version: string;
  startedAt: string;
  uptimeSec: number;
  update: UpdateStatus;
  bot: { status: 'off' | 'ready' | 'unauthorized' | 'unavailable'; name?: string; inviteUrl: string | null };
  load: LoadSnapshot;
  stats: {
    users: number;
    usersActive: number;
    usersPending: number;
    usersBlocked: number;
    admins: number;
    campaigns: number;
    sessions: number;
    sessionsPlayed: number;
    sessionsPlanned: number;
    polls: number;
    pollsOpen: number;
    cards: number;
    friendships: number;
    rooms: number;
    databaseMb: number;
  };
}

export type SignupStatus = 'confirmed' | 'waiting';

/** What the organiser sees of the sign-ups of a session. */
export interface SignupInfo {
  token: string | null;
  public: boolean;
  /** The limit of players of the session. */
  capacity: number | null;
  /** The limit of sign-ups, as typed. */
  signupCapacity: number | null;
  /** The places sign-ups can take now (never more than what the other players left of the session); null = no limit. */
  seats: number | null;
  /** All players of the session, those from the sign-ups included. */
  players: number;
  confirmed: number;
  waiting: number;
  entries: { id: number; userId: string; avatarVersion: string | null; name: string; status: SignupStatus; createdAt: string }[];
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

// ---------- character sheets ----------

export interface NamedId {
  id: string;
  name: string;
}

export interface DiscordStatus {
  enabled: boolean;
  /** The account is connected to a Discord account (only its id is kept): the lists of servers and channels need it. */
  linked: boolean;
  /** This server can connect accounts (it has the OAuth2 client of the Discord application). */
  canLink: boolean;
  bot?: string;
  inviteUrl?: string;
  error?: string;
}

/** A game system that has sheet templates (not the list of systems a user keeps for the diary: that one is `SystemInfo`). */
export interface CatalogSystem {
  id: string;
  name: Record<string, string>;
  variants: Array<{ id: string; name: Record<string, string>; templateId: string; version: number }>;
}

export interface CharacterSummary {
  id: string;
  name: string;
  templateId: string;
  templateVersion: number;
  createdAt: string;
  updatedAt: string;
  /** When the picture of the card was set (it goes into the address of the picture); null when there is none. */
  avatarVersion: string | null;
  /** Who sent the card as a copy; '' for a card made here. */
  receivedFrom: string;
  /** The ids of the owner's tags on the card (only the list of one's own cards carries them). */
  tags?: string[];
  /** The campaigns the card is put into (only the list of one's own cards carries them). */
  campaigns?: Array<{ id: string; name: string }>;
}

/** A tag of the person's own cards (`card_tags`): only its owner sees it. */
export interface CardTag {
  id: string;
  name: string;
}

export interface LoadedTemplate {
  template: Template;
  labels: Record<Locale, Labels>;
}

/** A member of a campaign with the card they put in, as the members see it. */
export interface CampaignCardMember {
  memberId: number;
  userId: string;
  role: 'player' | 'gm';
  you: boolean;
  playerName: string;
  /** The version of the picture of the account, null when it has none. */
  accountAvatar: string | null;
  character: { id: string; name: string; templateId: string | null; avatarVersion: string | null; canOpen: boolean } | null;
}

/** A person of a session with the card they bring to it (or the one of their campaign), as the viewer may see it. */
export interface SessionCardMember {
  userId: string;
  /** The row of the account in the session; none for a member of its campaign who has no row of their own. */
  rowId: number | null;
  role: 'player' | 'gm';
  you: boolean;
  organiser: boolean;
  playerName: string;
  accountAvatar: string | null;
  /** The viewer may choose this person's card here: it is their own row. */
  canPick: boolean;
  /** The organiser may make this person a game master of the session, or a player again. */
  canSetRole: boolean;
  /** The organiser may take this account out of the session. */
  canRemove: boolean;
  /** The person is a member of the campaign of the session (and so stays in it even when taken out of the session itself). */
  inCampaign: boolean;
  /** Marked as away: the session took place without them and does not count in their statistics. */
  absent: boolean;
  /** The viewer may mark this person as away (the organiser anybody but themselves, a person themselves) or take the mark back. */
  canMarkAbsent: boolean;
  character: { id: string; name: string; templateId: string | null; avatarVersion: string | null; fromCampaign: boolean; canOpen: boolean } | null;
}
