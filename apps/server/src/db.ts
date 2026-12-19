import { DatabaseSync } from 'node:sqlite';

export type DB = DatabaseSync;
type Param = string | number | bigint | null | Uint8Array;

export type Role = 'user' | 'admin';
export type Status = 'pending' | 'active' | 'blocked';
export type Locale = 'pl' | 'en';

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  role: Role;
  status: Status;
  locale: Locale;
  created_at: string;
  activated_at: string | null;
  last_login_at: string | null;
  /** What the user wants other people to see instead of the e-mail address; '' when not set. */
  display_name: string;
  /** 1 when other signed-in people may find the account by its name (migration 7). */
  searchable: 0 | 1;
  /** JSON, see UiPrefs: how the person likes the screen laid out (migration 15). */
  ui: string;
  /** When the picture of the account was last changed (migration 22); null when it has none. */
  avatar_at?: string | null;
}

export interface CharacterRow {
  id: string;
  owner_id: string;
  template_id: string;
  template_version: number;
  name: string;
  data: string;
  /** JSON, see CardSettings in the engine. */
  settings: string;
  created_at: string;
  updated_at: string;
  /** When the picture was set (a subselect of the queries that read cards); null when there is none. */
  avatar_at?: string | null;
  /** Who sent this card as a copy ('' for a card made here). */
  received_from: string;
  /** How many times the values were saved; a save that names an older number is refused (see PUT /api/characters/:id). */
  rev: number;
  /** The same for the settings (`PUT /api/characters/:id/settings`) and for the picture; migration 11. */
  settings_rev: number;
  avatar_rev: number;
}

/** Only what migration 2 inserted. Since migration 4 there is no shared list: every account keeps its own systems. */
export const SEED_SYSTEMS = [
  'D&D 5e',
  'D&D 3.5e',
  'Pathfinder 2e',
  'Zew Cthulhu 7e',
  'Mag: Wstąpienie',
  'Wampir: Maskarada',
  'Warhammer Fantasy Roleplay',
  'Neuroshima',
  'Wiedźmin',
  'Cyberpunk RED',
  'Savage Worlds',
  'Fate',
] as const;

/** Exported for the migration test only. Never edit an entry that was released: add a new one at the end. */
export const MIGRATIONS: string[] = [
  // Accounts, logins, single-use tokens (activation, reset) and sign-in through another provider (Google)
  `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','blocked')),
    locale TEXT NOT NULL DEFAULT 'pl' CHECK (locale IN ('pl','en')),
    created_at TEXT NOT NULL,
    activated_at TEXT,
    last_login_at TEXT,
    display_name TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    user_agent TEXT
  );
  CREATE INDEX sessions_user ON sessions(user_id);
  CREATE TABLE tokens (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('activation','reset')),
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT
  );
  CREATE INDEX tokens_user ON tokens(user_id, kind);
  CREATE TABLE identities (
    provider TEXT NOT NULL,
    subject TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (provider, subject)
  );
  CREATE INDEX identities_user ON identities(user_id);
  `,
  // The log: systems, campaigns, sessions and their participants. A participant is an account (user_id) or a manual
  // entry (name), so that a session with someone who has no account can be recorded, and an account attached later.
  // The table of played sessions is `sessions_log` because `sessions` is taken by the logins above.
  `
  CREATE TABLE systems (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    created_by TEXT REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE UNIQUE INDEX systems_shared_name ON systems(name COLLATE NOCASE) WHERE created_by IS NULL;
  CREATE UNIQUE INDEX systems_own_name ON systems(created_by, name COLLATE NOCASE) WHERE created_by IS NOT NULL;
  CREATE TABLE campaigns (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    system_id TEXT REFERENCES systems(id) ON DELETE SET NULL,
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','finished')),
    visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private','link','friends','public')),
    created_at TEXT NOT NULL
  );
  CREATE INDEX campaigns_owner ON campaigns(owner_id);
  CREATE TABLE campaign_members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    name TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('player','gm'))
  );
  CREATE INDEX campaign_members_campaign ON campaign_members(campaign_id);
  CREATE INDEX campaign_members_user ON campaign_members(user_id);
  CREATE TABLE sessions_log (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    campaign_id TEXT REFERENCES campaigns(id) ON DELETE SET NULL,
    system_id TEXT REFERENCES systems(id) ON DELETE SET NULL,
    date TEXT NOT NULL,
    time TEXT,
    duration_min INTEGER,
    status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','played','cancelled')),
    title TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private','link','friends','public')),
    capacity INTEGER,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX sessions_log_owner_date ON sessions_log(owner_id, date);
  CREATE INDEX sessions_log_campaign ON sessions_log(campaign_id);
  CREATE TABLE session_participants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL REFERENCES sessions_log(id) ON DELETE CASCADE,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    name TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('player','gm'))
  );
  CREATE INDEX session_participants_session ON session_participants(session_id);
  CREATE INDEX session_participants_user ON session_participants(user_id);
  CREATE TABLE busy_slots (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    from_time TEXT,
    to_time TEXT
  );
  CREATE INDEX busy_slots_user_date ON busy_slots(user_id, date);
  ${SEED_SYSTEMS.map((n, i) => `INSERT INTO systems (id, name, created_by) VALUES ('seed-${i + 1}', '${n.replace(/'/g, "''")}', NULL);`).join('\n  ')}
  `,
  // A session of a campaign has the system of its campaign (it used to be possible to leave it empty or to pick another one)
  `
  UPDATE sessions_log
  SET system_id = (SELECT c.system_id FROM campaigns c WHERE c.id = sessions_log.campaign_id)
  WHERE campaign_id IS NOT NULL
    AND (SELECT c.system_id FROM campaigns c WHERE c.id = sessions_log.campaign_id) IS NOT NULL;
  `,
  // No shared list of systems any more: every account has its own. Whoever used a system of the old shared list gets a copy of it
  // (their own, so they can rename it), their campaigns and sessions are pointed at the copy and the shared rows are removed.
  `
  INSERT INTO systems (id, name, created_by)
  SELECT lower(hex(randomblob(16))), sy.name, u.uid
  FROM (
    SELECT DISTINCT owner_id AS uid, system_id AS sid FROM campaigns WHERE system_id IN (SELECT id FROM systems WHERE created_by IS NULL)
    UNION
    SELECT DISTINCT owner_id AS uid, system_id AS sid FROM sessions_log WHERE system_id IN (SELECT id FROM systems WHERE created_by IS NULL)
  ) u
  JOIN systems sy ON sy.id = u.sid;
  UPDATE campaigns SET system_id = (
    SELECT n.id FROM systems n JOIN systems o ON o.name = n.name
    WHERE o.id = campaigns.system_id AND o.created_by IS NULL AND n.created_by = campaigns.owner_id
  ) WHERE system_id IN (SELECT id FROM systems WHERE created_by IS NULL);
  UPDATE sessions_log SET system_id = (
    SELECT n.id FROM systems n JOIN systems o ON o.name = n.name
    WHERE o.id = sessions_log.system_id AND o.created_by IS NULL AND n.created_by = sessions_log.owner_id
  ) WHERE system_id IN (SELECT id FROM systems WHERE created_by IS NULL);
  DELETE FROM systems WHERE created_by IS NULL;
  `,
  // Stage 2: a campaign shared with a group. A member is an account (user_id) with a name of their own in this campaign; the
  // invitation is a link. Polls for a date (a vote is an account or a guest with a signature), GM announcements and
  // notifications (with a channel, so that e-mail or Discord can be added without a rebuild).
  `
  CREATE UNIQUE INDEX campaign_members_account ON campaign_members(campaign_id, user_id) WHERE user_id IS NOT NULL;
  CREATE TABLE campaign_invites (
    campaign_id TEXT PRIMARY KEY REFERENCES campaigns(id) ON DELETE CASCADE,
    token TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
  CREATE TABLE polls (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    campaign_id TEXT REFERENCES campaigns(id) ON DELETE SET NULL,
    token TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    allow_guests INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
    chosen_option_id TEXT,
    session_id TEXT REFERENCES sessions_log(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    closed_at TEXT
  );
  CREATE INDEX polls_owner ON polls(owner_id);
  CREATE INDEX polls_campaign ON polls(campaign_id);
  CREATE TABLE poll_options (
    id TEXT PRIMARY KEY,
    poll_id TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    time TEXT,
    position INTEGER NOT NULL
  );
  CREATE INDEX poll_options_poll ON poll_options(poll_id);
  CREATE TABLE poll_votes (
    id TEXT PRIMARY KEY,
    poll_id TEXT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    guest_name TEXT NOT NULL DEFAULT '',
    guest_token_hash TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX poll_votes_user ON poll_votes(poll_id, user_id) WHERE user_id IS NOT NULL;
  CREATE INDEX poll_votes_poll ON poll_votes(poll_id);
  CREATE TABLE poll_answers (
    vote_id TEXT NOT NULL REFERENCES poll_votes(id) ON DELETE CASCADE,
    option_id TEXT NOT NULL REFERENCES poll_options(id) ON DELETE CASCADE,
    answer TEXT NOT NULL CHECK (answer IN ('yes','maybe','no')),
    PRIMARY KEY (vote_id, option_id)
  );
  CREATE TABLE announcements (
    id TEXT PRIMARY KEY,
    campaign_id TEXT REFERENCES campaigns(id) ON DELETE CASCADE,
    session_id TEXT REFERENCES sessions_log(id) ON DELETE CASCADE,
    author_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    text TEXT NOT NULL,
    created_at TEXT NOT NULL,
    CHECK (campaign_id IS NOT NULL OR session_id IS NOT NULL)
  );
  CREATE INDEX announcements_campaign ON announcements(campaign_id, created_at);
  CREATE INDEX announcements_session ON announcements(session_id, created_at);
  CREATE TABLE notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    data TEXT NOT NULL DEFAULT '{}',
    channel TEXT NOT NULL DEFAULT 'app',
    created_at TEXT NOT NULL,
    read_at TEXT
  );
  CREATE INDEX notifications_user ON notifications(user_id, read_at, id);
  `,
  // 6: sign-ups for an open session (a link, seats, a waiting list)
  `
  ALTER TABLE sessions_log ADD COLUMN signup_token TEXT;
  CREATE UNIQUE INDEX sessions_log_signup_token ON sessions_log(signup_token) WHERE signup_token IS NOT NULL;
  CREATE TABLE session_signups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL REFERENCES sessions_log(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL CHECK (status IN ('confirmed','waiting')),
    created_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX session_signups_account ON session_signups(session_id, user_id);
  CREATE INDEX session_signups_session ON session_signups(session_id, id);
  `,
  // 7: friends, and a profile that can be found by name (hidden until the user says otherwise)
  `
  ALTER TABLE users ADD COLUMN searchable INTEGER NOT NULL DEFAULT 0 CHECK (searchable IN (0, 1));
  CREATE TABLE friendships (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    addressee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('pending','accepted')),
    created_at TEXT NOT NULL,
    accepted_at TEXT,
    CHECK (requester_id <> addressee_id)
  );
  CREATE UNIQUE INDEX friendships_pair ON friendships(MIN(requester_id, addressee_id), MAX(requester_id, addressee_id));
  CREATE INDEX friendships_addressee ON friendships(addressee_id, status);
  CREATE INDEX friendships_requester ON friendships(requester_id, status);
  `,
  // 8: invitations addressed to a friend, to a campaign or to one session; a row lives until it is accepted, declined or taken back
  `
  CREATE TABLE invitations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    campaign_id TEXT REFERENCES campaigns(id) ON DELETE CASCADE,
    session_id TEXT REFERENCES sessions_log(id) ON DELETE CASCADE,
    inviter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    invitee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    CHECK ((campaign_id IS NULL) <> (session_id IS NULL))
  );
  CREATE UNIQUE INDEX invitations_campaign ON invitations(campaign_id, invitee_id) WHERE campaign_id IS NOT NULL;
  CREATE UNIQUE INDEX invitations_session ON invitations(session_id, invitee_id) WHERE session_id IS NOT NULL;
  CREATE INDEX invitations_invitee ON invitations(invitee_id);
  `,
  // 9: character sheets: the cards, their pictures (a table of their own, so that reading a card never
  // drags the bytes along), the notes of a card (the owner only), and the card a member put into a campaign. A card's `rev` counts
  // the saved changes of its values, so that a save from an out-of-date window can be refused. `discord_allowed`: who may send rolls to Discord.
  `
  ALTER TABLE users ADD COLUMN discord_allowed INTEGER NOT NULL DEFAULT 0;
  UPDATE users SET discord_allowed = 1 WHERE role = 'admin';
  CREATE TABLE characters (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    template_id TEXT NOT NULL,
    template_version INTEGER NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    data TEXT NOT NULL DEFAULT '{}',
    settings TEXT NOT NULL DEFAULT '{}',
    received_from TEXT NOT NULL DEFAULT '',
    rev INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX characters_owner ON characters(owner_id, updated_at DESC);
  CREATE TABLE character_avatars (
    character_id TEXT PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
    mime TEXT NOT NULL,
    data BLOB NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE character_notes (
    id TEXT PRIMARY KEY,
    character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX character_notes_card ON character_notes(character_id, created_at DESC);
  ALTER TABLE campaign_members ADD COLUMN character_id TEXT REFERENCES characters(id) ON DELETE SET NULL;
  CREATE INDEX campaign_members_character ON campaign_members(character_id);
  `,
  // Discord webhooks the dice bot made, one per channel, so that a roll can be posted under the name and picture of the
  // person who made it. The token is a secret: it is read by the bot only and never reaches a log, a response or an export.
  `
  CREATE TABLE discord_webhooks (
    channel_id TEXT PRIMARY KEY,
    webhook_id TEXT NOT NULL,
    token TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  `,
  // Counters for what a card keeps apart from its values (those have `characters.rev` since migration 6): every change
  // of a note, of the settings and of the picture adds one, and a change that names an older number is refused, so a
  // window that has been open for a while cannot silently overwrite what another one saved. Counters, not timestamps:
  // two saves in the same millisecond must not look alike, and a picture that is deleted and set again must not
  // look like the one before (the picture row is gone, so its counter lives on the card).
  `
  ALTER TABLE character_notes ADD COLUMN rev INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE characters ADD COLUMN settings_rev INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE characters ADD COLUMN avatar_rev INTEGER NOT NULL DEFAULT 0;
  `,
  // News for the start page. An administrator writes them and everybody reads them, also with no account, so nothing that
  // belongs to a person goes in: no author, no link to a user. `lang` says which language the text is written in ('all' = shown
  // in both), because a news item is free text and not a label that exists in both languages.
  `
  CREATE TABLE news (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    lang TEXT NOT NULL DEFAULT 'all' CHECK (lang IN ('all', 'pl', 'en')),
    published_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX news_published ON news(published_at DESC);
  `,
  // 13: the link with which a person invites anybody to be their friend (one per account; it is a key, so it never goes into the export)
  `
  CREATE TABLE friend_links (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    token TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL
  );
  `,
  // 14: who may send rolls to Discord is no longer a switch of the administrator: every person is checked against their own
  // permissions on the server and the channel (migration 10 made that check), so the column goes
  `
  ALTER TABLE users DROP COLUMN discord_allowed;
  `,
  // 15: how tall the text areas of the sheets are, per account, so that it is the same on every device
  `
  ALTER TABLE users ADD COLUMN ui TEXT NOT NULL DEFAULT '{}';
  `,
  // 16: an AI agent of one's own (MCP, stage 1). A token is a key: only its SHA-256 is stored, the person sees it once.
  // The events are what the agent did, kept for the person only (the last 200 per account) and never in the export of a key.
  // A batch is one run of import_sessions: the sessions carry its id so that the whole import can be taken back.
  `
  CREATE TABLE api_tokens (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    prefix TEXT NOT NULL,
    scope TEXT NOT NULL CHECK (scope IN ('read','write')),
    created_at TEXT NOT NULL,
    expires_at TEXT,
    last_used_at TEXT
  );
  CREATE INDEX api_tokens_user ON api_tokens(user_id);
  CREATE TABLE api_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_name TEXT NOT NULL,
    at TEXT NOT NULL,
    tool TEXT NOT NULL,
    summary TEXT NOT NULL
  );
  CREATE INDEX api_events_user ON api_events(user_id, id);
  CREATE TABLE import_batches (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_name TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX import_batches_user ON import_batches(user_id);
  ALTER TABLE sessions_log ADD COLUMN import_batch TEXT REFERENCES import_batches(id) ON DELETE SET NULL;
  CREATE INDEX sessions_log_batch ON sessions_log(import_batch);
  `,
  // 17: a participant of a session can bring a character sheet of their own to it (the card is read like one pinned in a campaign)
  `
  ALTER TABLE session_participants ADD COLUMN character_id TEXT REFERENCES characters(id) ON DELETE SET NULL;
  CREATE INDEX session_participants_character ON session_participants(character_id);
  `,
  // 18: the sign-ups of a session have a limit of their own (the places offered to people who find the link), next to the limit of players of the
  // session; a session whose sign-ups are open keeps working as before, because its old limit was the number of places for sign-ups
  `
  ALTER TABLE sessions_log ADD COLUMN signup_capacity INTEGER;
  UPDATE sessions_log SET signup_capacity = capacity WHERE signup_token IS NOT NULL AND capacity IS NOT NULL;
  `,
  // 19: an account that was away from a session of its campaign (the session is not counted for it: not in its statistics, not against the limit of players)
  `
  CREATE TABLE session_absences (
    session_id TEXT NOT NULL REFERENCES sessions_log(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY (session_id, user_id)
  );
  CREATE INDEX session_absences_user ON session_absences(user_id);
  `,
  // 20: handing a campaign over. The owner offers it to one of its members (an account); the offer lives in this column until the
  // member accepts (the campaign, its sessions and polls then change owner) or declines, or the owner takes it back. Nobody is given a
  // campaign without saying yes. The column is cleared when the offered account leaves the campaign, is removed from it or is deleted.
  `
  ALTER TABLE campaigns ADD COLUMN transfer_to TEXT REFERENCES users(id) ON DELETE SET NULL;
  `,
  // 21: an announcement can be corrected by its author (a typo); the time of the last correction is shown next to it.
  `
  ALTER TABLE announcements ADD COLUMN edited_at TEXT;
  `,
  // 22: the picture of an account (not of a sheet). Its bytes live in a table of their own, like the pictures of the sheets, so that
  // reading a user never drags them along; `users.avatar_at` is the time of the last change, which is also the version in the address.
  `
  ALTER TABLE users ADD COLUMN avatar_at TEXT;
  CREATE TABLE user_avatars (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    mime TEXT NOT NULL,
    data BLOB NOT NULL
  );
  `,
  // 23: a link to a read-only snapshot of a sheet (one per sheet, made and turned off by its owner). The snapshot is a copy of the typed
  // values taken when the link is made or refreshed, so later changes and the notes are never shown; the token is a key and is stored
  // as it is (the owner has to be able to show the link again), never in the export.
  `
  CREATE TABLE character_shares (
    character_id TEXT PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
    token TEXT NOT NULL UNIQUE,
    template_id TEXT NOT NULL,
    template_version INTEGER NOT NULL,
    data TEXT NOT NULL,
    taken_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  `,
  // 24: two kinds of link to a sheet, both read only and both shown as the sheet the GM sees: a `snapshot` (the typed values taken when the
  // link is made or refreshed, `data`) and a `live` one (always the sheet as it is now, no `data`). One of each kind per sheet at most.
  // The tokens are keys, stored as they are, never in the export. The rows of migration 23 become snapshots with the same tokens.
  `
  CREATE TABLE character_links (
    token TEXT PRIMARY KEY,
    character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('snapshot', 'live')),
    template_id TEXT,
    template_version INTEGER,
    data TEXT,
    taken_at TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (character_id, kind)
  );
  INSERT INTO character_links (token, character_id, kind, template_id, template_version, data, taken_at, created_at)
    SELECT token, character_id, 'snapshot', template_id, template_version, data, taken_at, created_at FROM character_shares;
  DROP TABLE character_shares;
  `,
  // 25: the log of rolls of a campaign. A roll of a sheet whose settings name a campaign (and that the player did not keep to themselves)
  // is made by the server and written here; it belongs to the session of that campaign dated that day, or to none (`session_id` empty).
  // The log of a session is its rows, the log of a campaign is the latest sessions' rows. At most 300 rows per session (or per the "outside
  // a session" group), and none older than 180 days (`purgeRolls`). The rows go with the session and the campaign; with the account the name
  // becomes `deleted user`. `result` and `request` are the JSON of the engine's RollResult and RollRequest.
  `
  CREATE TABLE roll_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    session_id TEXT REFERENCES sessions_log(id) ON DELETE CASCADE,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    user_name TEXT NOT NULL,
    character_name TEXT NOT NULL,
    request TEXT NOT NULL,
    result TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX roll_log_session ON roll_log(session_id, id);
  CREATE INDEX roll_log_campaign ON roll_log(campaign_id, id);
  `,
  // 26: the sheets of Mroczny Graal and of the Mage handbook lose their own "Notes" box, which doubled the notes of the sheet (a title and a text
  // each, kept apart from the values). What was typed there becomes a note of the same sheet, so that nothing is lost when the values are saved again.
  `
  INSERT INTO character_notes (id, character_id, title, body, created_at, updated_at)
  SELECT lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-a' || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))),
         id, 'Notatki z karty', json_extract(data, '$.notes'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    FROM characters
   WHERE template_id IN ('graal-sheet', 'graal-universal', 'graal-ilvermorny', 'graal-potter', 'graal-starwars', 'mage-handbook')
     AND json_valid(data)
     AND typeof(json_extract(data, '$.notes')) = 'text'
     AND trim(json_extract(data, '$.notes')) <> '';
  `,
  // 27: the card of a campaign that all its members edit (a headquarters, a ship). One slot per kind (the `shared` of the card's template) in
  // a campaign; the card is a game master's own and stays theirs, the table only says that the members of the campaign may change its values.
  // The row goes with the campaign and with the card.
  `
  CREATE TABLE campaign_shared_cards (
    campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    set_at TEXT NOT NULL,
    PRIMARY KEY (campaign_id, kind)
  );
  CREATE INDEX campaign_shared_cards_character ON campaign_shared_cards(character_id);
  `,
  // 28: the Mage sheet (template version 4) keeps its health as one track whose boxes know the kind of damage, and experience as earned / spent.
  // A ticked box of the old seven becomes lethal damage (2) in the same place (the old sheet did not say the kind); the trailing empty boxes are
  // trimmed in JSON by the sheet the next time it saves, an empty track is not written at all. The one number of experience becomes the
  // experience earned (nothing spent, so the same number shows as available). The same is done to the snapshots of the public links, and by
  // `upgradeValues` in the engine to a card file exported before. `rev` goes up so that a window still open on the old sheet cannot save over it.
  `
  UPDATE characters
     SET data = json_set(data, '$.health', json_array(CASE WHEN json_extract(data, '$.hl_1') = 1 THEN 2 ELSE 0 END, CASE WHEN json_extract(data, '$.hl_2') = 1 THEN 2 ELSE 0 END, CASE WHEN json_extract(data, '$.hl_3') = 1 THEN 2 ELSE 0 END, CASE WHEN json_extract(data, '$.hl_4') = 1 THEN 2 ELSE 0 END, CASE WHEN json_extract(data, '$.hl_5') = 1 THEN 2 ELSE 0 END, CASE WHEN json_extract(data, '$.hl_6') = 1 THEN 2 ELSE 0 END, CASE WHEN json_extract(data, '$.hl_7') = 1 THEN 2 ELSE 0 END))
   WHERE template_id = 'mage-handbook' AND json_valid(data)
     AND (json_extract(data, '$.hl_1') = 1 OR json_extract(data, '$.hl_2') = 1 OR json_extract(data, '$.hl_3') = 1 OR json_extract(data, '$.hl_4') = 1
          OR json_extract(data, '$.hl_5') = 1 OR json_extract(data, '$.hl_6') = 1 OR json_extract(data, '$.hl_7') = 1);
  UPDATE characters
     SET data = json_set(data, '$.xp_total', json_extract(data, '$.experience'))
   WHERE template_id = 'mage-handbook' AND json_valid(data) AND json_type(data, '$.experience') IN ('integer', 'real');
  UPDATE characters
     SET data = json_remove(data, '$.hl_1', '$.hl_2', '$.hl_3', '$.hl_4', '$.hl_5', '$.hl_6', '$.hl_7', '$.experience'), template_version = 4, rev = rev + 1
   WHERE template_id = 'mage-handbook' AND json_valid(data);
  UPDATE character_links
     SET data = json_set(data, '$.health', json_array(CASE WHEN json_extract(data, '$.hl_1') = 1 THEN 2 ELSE 0 END, CASE WHEN json_extract(data, '$.hl_2') = 1 THEN 2 ELSE 0 END, CASE WHEN json_extract(data, '$.hl_3') = 1 THEN 2 ELSE 0 END, CASE WHEN json_extract(data, '$.hl_4') = 1 THEN 2 ELSE 0 END, CASE WHEN json_extract(data, '$.hl_5') = 1 THEN 2 ELSE 0 END, CASE WHEN json_extract(data, '$.hl_6') = 1 THEN 2 ELSE 0 END, CASE WHEN json_extract(data, '$.hl_7') = 1 THEN 2 ELSE 0 END))
   WHERE template_id = 'mage-handbook' AND json_valid(data)
     AND (json_extract(data, '$.hl_1') = 1 OR json_extract(data, '$.hl_2') = 1 OR json_extract(data, '$.hl_3') = 1 OR json_extract(data, '$.hl_4') = 1
          OR json_extract(data, '$.hl_5') = 1 OR json_extract(data, '$.hl_6') = 1 OR json_extract(data, '$.hl_7') = 1);
  UPDATE character_links
     SET data = json_set(data, '$.xp_total', json_extract(data, '$.experience'))
   WHERE template_id = 'mage-handbook' AND json_valid(data) AND json_type(data, '$.experience') IN ('integer', 'real');
  UPDATE character_links
     SET data = json_remove(data, '$.hl_1', '$.hl_2', '$.hl_3', '$.hl_4', '$.hl_5', '$.hl_6', '$.hl_7', '$.experience'), template_version = 4
   WHERE template_id = 'mage-handbook' AND json_valid(data);
  `,
  // 29: the Mage sheet (template version 5) is laid out again. The "Avatar" box of the history goes: the Avatar is a Background, so its text
  // becomes the description of the Background row named Awatar (an existing row with no description, else a new row at the end). A text too
  // long for a row (5000 characters) or a table that is full (100 rows) becomes a note of the sheet instead. The box "Foci: notes" went too,
  // because the table of foci holds them: its text becomes a note of the sheet. Nothing is dropped. `rev` goes up as in 28. The snapshots of
  // the public links get the same Avatar row (cut at 5000 characters, a snapshot has no notes) and lose the foci text (the sheet keeps it).
  `
  INSERT INTO character_notes (id, character_id, title, body, created_at, updated_at)
  SELECT lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-a' || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))),
         id, 'Rekwizyty (notatki z karty)', json_extract(data, '$.foci'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    FROM characters
   WHERE (template_id = 'mage-handbook' AND json_valid(data)) AND typeof(json_extract(data, '$.foci')) = 'text' AND trim(json_extract(data, '$.foci')) <> '';
  INSERT INTO character_notes (id, character_id, title, body, created_at, updated_at)
  SELECT lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-a' || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))),
         id, 'Awatar (z karty)', json_extract(data, '$.avatar_desc'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    FROM characters
   WHERE (template_id = 'mage-handbook' AND json_valid(data)) AND typeof(json_extract(data, '$.avatar_desc')) = 'text' AND trim(json_extract(data, '$.avatar_desc')) <> ''
     AND (length(json_extract(data, '$.avatar_desc')) > 5000
          OR (json_type(data, '$.backgrounds') = 'array' AND json_array_length(data, '$.backgrounds') >= 100
              AND NOT EXISTS (SELECT 1 FROM json_each(characters.data, '$.backgrounds') AS b WHERE lower(trim(json_extract(b.value, '$.bg_name'))) IN ('awatar', 'avatar') AND coalesce(json_extract(b.value, '$.bg_description'), '') = '')));
  UPDATE characters
     SET data = json_remove(data, '$.avatar_desc')
   WHERE (template_id = 'mage-handbook' AND json_valid(data)) AND typeof(json_extract(data, '$.avatar_desc')) = 'text' AND trim(json_extract(data, '$.avatar_desc')) <> ''
     AND (length(json_extract(data, '$.avatar_desc')) > 5000
          OR (json_type(data, '$.backgrounds') = 'array' AND json_array_length(data, '$.backgrounds') >= 100
              AND NOT EXISTS (SELECT 1 FROM json_each(characters.data, '$.backgrounds') AS b WHERE lower(trim(json_extract(b.value, '$.bg_name'))) IN ('awatar', 'avatar') AND coalesce(json_extract(b.value, '$.bg_description'), '') = '')));
  UPDATE characters
     SET data = json_set(data, '$.backgrounds[' || (SELECT b.key FROM json_each(characters.data, '$.backgrounds') AS b WHERE lower(trim(json_extract(b.value, '$.bg_name'))) IN ('awatar', 'avatar') AND coalesce(json_extract(b.value, '$.bg_description'), '') = '' ORDER BY b.key LIMIT 1) || '].bg_description', json_extract(data, '$.avatar_desc'))
   WHERE (template_id = 'mage-handbook' AND json_valid(data)) AND typeof(json_extract(data, '$.avatar_desc')) = 'text' AND trim(json_extract(data, '$.avatar_desc')) <> '' AND json_type(data, '$.backgrounds') = 'array'
     AND EXISTS (SELECT 1 FROM json_each(characters.data, '$.backgrounds') AS b WHERE lower(trim(json_extract(b.value, '$.bg_name'))) IN ('awatar', 'avatar') AND coalesce(json_extract(b.value, '$.bg_description'), '') = '');
  UPDATE characters
     SET data = CASE WHEN json_type(data, '$.backgrounds') = 'array'
                     THEN json_insert(data, '$.backgrounds[#]', json_object('bg_name', 'Awatar', 'bg_description', json_extract(data, '$.avatar_desc')))
                     ELSE json_set(data, '$.backgrounds', json_array(json_object('bg_name', 'Awatar', 'bg_description', json_extract(data, '$.avatar_desc')))) END
   WHERE (template_id = 'mage-handbook' AND json_valid(data)) AND typeof(json_extract(data, '$.avatar_desc')) = 'text' AND trim(json_extract(data, '$.avatar_desc')) <> ''
     AND NOT EXISTS (SELECT 1 FROM json_each(characters.data, '$.backgrounds') AS b WHERE json_extract(b.value, '$.bg_description') = json_extract(characters.data, '$.avatar_desc'));
  UPDATE characters
     SET data = json_remove(data, '$.avatar_desc', '$.foci'), template_version = 5, rev = rev + 1
   WHERE (template_id = 'mage-handbook' AND json_valid(data));
  UPDATE character_links
     SET data = CASE WHEN json_type(data, '$.backgrounds') = 'array'
                     THEN json_insert(data, '$.backgrounds[#]', json_object('bg_name', 'Awatar', 'bg_description', substr(json_extract(data, '$.avatar_desc'), 1, 5000)))
                     ELSE json_set(data, '$.backgrounds', json_array(json_object('bg_name', 'Awatar', 'bg_description', substr(json_extract(data, '$.avatar_desc'), 1, 5000)))) END
   WHERE (template_id = 'mage-handbook' AND json_valid(data)) AND typeof(json_extract(data, '$.avatar_desc')) = 'text' AND trim(json_extract(data, '$.avatar_desc')) <> ''
     AND (json_type(data, '$.backgrounds') IS NOT 'array' OR json_array_length(data, '$.backgrounds') < 100);
  UPDATE character_links
     SET data = json_remove(data, '$.avatar_desc', '$.foci'), template_version = 5
   WHERE (template_id = 'mage-handbook' AND json_valid(data));
  `,
  // 30: the Mage sheet (template version 6) spells the Background as the handbook does, "Avatar": the rows named "Awatar" (written by
  // migration 29, or typed so) are renamed, in the sheets and in the snapshots of the public links. Nothing else of a row changes.
  `
  UPDATE characters
     SET data = json_set(data, '$.backgrounds', json((SELECT json_group_array(CASE WHEN lower(trim(json_extract(b.value, '$.bg_name'))) = 'awatar' THEN json_set(b.value, '$.bg_name', 'Avatar') ELSE json(b.value) END) FROM (SELECT value FROM json_each(characters.data, '$.backgrounds') ORDER BY key) AS b))), rev = rev + 1
   WHERE template_id = 'mage-handbook' AND json_valid(data) AND json_type(data, '$.backgrounds') = 'array' AND EXISTS (SELECT 1 FROM json_each(characters.data, '$.backgrounds') AS b WHERE lower(trim(json_extract(b.value, '$.bg_name'))) = 'awatar');
  UPDATE characters SET template_version = 6 WHERE template_id = 'mage-handbook' AND json_valid(data);
  UPDATE character_links
     SET data = json_set(data, '$.backgrounds', json((SELECT json_group_array(CASE WHEN lower(trim(json_extract(b.value, '$.bg_name'))) = 'awatar' THEN json_set(b.value, '$.bg_name', 'Avatar') ELSE json(b.value) END) FROM (SELECT value FROM json_each(character_links.data, '$.backgrounds') ORDER BY key) AS b)))
   WHERE template_id = 'mage-handbook' AND json_valid(data) AND json_type(data, '$.backgrounds') = 'array' AND EXISTS (SELECT 1 FROM json_each(character_links.data, '$.backgrounds') AS b WHERE lower(trim(json_extract(b.value, '$.bg_name'))) = 'awatar');
  UPDATE character_links SET template_version = 6 WHERE template_id = 'mage-handbook' AND json_valid(data);
  `,
  // 31: the Delta Green sheet (template version 2) follows the paper form more closely. "Adapted" is no box of its own any more but the word
  // after three ticked boxes, so a ticked "adapted" ticks the three boxes. The box "Why the Agent was recruited" was the hint printed under
  // 17. Personal details and notes: its text goes at the end of 17 (a note of the sheet when both would not fit 20000 characters). The box
  // "Player" went: its text becomes a note. Nothing is dropped. The snapshots of the public links get the same, without the notes (a snapshot
  // has none: there the text is cut to fit).
  `
  INSERT INTO character_notes (id, character_id, title, body, created_at, updated_at)
  SELECT lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-a' || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))),
         id, 'Gracz (z karty)', json_extract(data, '$.player'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    FROM characters
   WHERE template_id = 'deltagreen-agent' AND json_valid(data) AND typeof(json_extract(data, '$.player')) = 'text' AND trim(json_extract(data, '$.player')) <> '';
  INSERT INTO character_notes (id, character_id, title, body, created_at, updated_at)
  SELECT lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-a' || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))),
         id, 'Dlaczego Agent został zwerbowany (z karty)', json_extract(data, '$.recruitment'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    FROM characters
   WHERE template_id = 'deltagreen-agent' AND json_valid(data) AND typeof(json_extract(data, '$.recruitment')) = 'text' AND trim(json_extract(data, '$.recruitment')) <> '' AND NOT (length(coalesce(json_extract(data, '$.details'), '')) + 2 + length(json_extract(data, '$.recruitment')) <= 20000);
  UPDATE characters SET data = json_set(data, '$.details', CASE WHEN trim(coalesce(json_extract(data, '$.details'), '')) = '' THEN json_extract(data, '$.recruitment') ELSE coalesce(json_extract(data, '$.details'), '') || char(10) || char(10) || json_extract(data, '$.recruitment') END)
   WHERE template_id = 'deltagreen-agent' AND json_valid(data) AND typeof(json_extract(data, '$.recruitment')) = 'text' AND trim(json_extract(data, '$.recruitment')) <> '' AND length(coalesce(json_extract(data, '$.details'), '')) + 2 + length(json_extract(data, '$.recruitment')) <= 20000;
  UPDATE characters SET data = json_set(data, '$.violence_1', json('true'), '$.violence_2', json('true'), '$.violence_3', json('true'))
   WHERE template_id = 'deltagreen-agent' AND json_valid(data) AND json_type(data, '$.violence_adapted') = 'true';
  UPDATE characters SET data = json_set(data, '$.helpless_1', json('true'), '$.helpless_2', json('true'), '$.helpless_3', json('true'))
   WHERE template_id = 'deltagreen-agent' AND json_valid(data) AND json_type(data, '$.helpless_adapted') = 'true';
  UPDATE characters
     SET data = json_remove(data, '$.player', '$.recruitment', '$.violence_adapted', '$.helpless_adapted'), template_version = 2, rev = rev + 1
   WHERE template_id = 'deltagreen-agent' AND json_valid(data);
  UPDATE character_links SET data = json_set(data, '$.details', substr(CASE WHEN trim(coalesce(json_extract(data, '$.details'), '')) = '' THEN json_extract(data, '$.recruitment') ELSE coalesce(json_extract(data, '$.details'), '') || char(10) || char(10) || json_extract(data, '$.recruitment') END, 1, 20000))
   WHERE template_id = 'deltagreen-agent' AND json_valid(data) AND typeof(json_extract(data, '$.recruitment')) = 'text' AND trim(json_extract(data, '$.recruitment')) <> '';
  UPDATE character_links SET data = json_set(data, '$.violence_1', json('true'), '$.violence_2', json('true'), '$.violence_3', json('true'))
   WHERE template_id = 'deltagreen-agent' AND json_valid(data) AND json_type(data, '$.violence_adapted') = 'true';
  UPDATE character_links SET data = json_set(data, '$.helpless_1', json('true'), '$.helpless_2', json('true'), '$.helpless_3', json('true'))
   WHERE template_id = 'deltagreen-agent' AND json_valid(data) AND json_type(data, '$.helpless_adapted') = 'true';
  UPDATE character_links
     SET data = json_remove(data, '$.player', '$.recruitment', '$.violence_adapted', '$.helpless_adapted'), template_version = 2
   WHERE template_id = 'deltagreen-agent' AND json_valid(data);
  `,
  // 32: tags of character sheets. A tag belongs to one account (its owner names it and puts it on their own sheets); a sheet can carry
  // many. `name_key` is the name lower-cased by the server (Polish letters included, which COLLATE NOCASE would not fold), so that
  // "Aktywne" and "aktywne" are one tag. Deleting a tag or a sheet removes the links; deleting an account removes its tags.
  `
  CREATE TABLE card_tags (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    name_key TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX card_tags_name ON card_tags(owner_id, name_key);
  CREATE TABLE character_tags (
    character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    tag_id TEXT NOT NULL REFERENCES card_tags(id) ON DELETE CASCADE,
    PRIMARY KEY (character_id, tag_id)
  );
  CREATE INDEX character_tags_tag ON character_tags(tag_id);
  `,  // 33: the Vaesen character sheet (template version 3). Talents and Advantages were one box of text each and are tables now: every line of
  // the old text that is not empty becomes a row (its name, `talent_name` / `adv_name`). Gifts and Flaws became two tables with a kind, a
  // skill, a modifier and a permanent tick, which the old box did not say, so its text becomes a note of the sheet. A text of more than 100
  // lines, or with a line longer than a cell (500 characters), is also kept whole as a note (the rows take the first 100 lines, cut to 500).
  // The Availability column of gear and weapons went. Nothing else is dropped. `upgradeCard` in the engine does the same to a card file.
  // The snapshots of the public links get the same, without the notes (a snapshot has none).
  `
  CREATE TEMP TABLE vaesen3_lines AS
  WITH RECURSIVE split(src, owner, field, rest, n, line) AS (
    SELECT 'c', c.id, f.value, replace(json_extract(c.data, '$.' || f.value), char(13), '') || char(10), 0, NULL
      FROM characters AS c, json_each('["talents","advantages"]') AS f
     WHERE c.template_id = 'vaesen-character' AND json_valid(c.data) AND typeof(json_extract(c.data, '$.' || f.value)) = 'text'
    UNION ALL
    SELECT 'l', l.token, f.value, replace(json_extract(l.data, '$.' || f.value), char(13), '') || char(10), 0, NULL
      FROM character_links AS l, json_each('["talents","advantages"]') AS f
     WHERE l.template_id = 'vaesen-character' AND json_valid(l.data) AND typeof(json_extract(l.data, '$.' || f.value)) = 'text'
    UNION ALL
    SELECT src, owner, field, substr(rest, instr(rest, char(10)) + 1), n + 1, substr(rest, 1, instr(rest, char(10)) - 1)
      FROM split WHERE rest <> ''
  )
  SELECT src, owner, field, trim(line) AS line, row_number() OVER (PARTITION BY src, owner, field ORDER BY n) AS k
    FROM split WHERE line IS NOT NULL AND trim(line) <> '';
  INSERT INTO character_notes (id, character_id, title, body, created_at, updated_at)
  SELECT lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-a' || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))),
         id, 'Dary i Skazy (z karty)', json_extract(data, '$.gifts_flaws'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    FROM characters
   WHERE template_id = 'vaesen-character' AND json_valid(data) AND typeof(json_extract(data, '$.gifts_flaws')) = 'text' AND trim(json_extract(data, '$.gifts_flaws')) <> '';
  INSERT INTO character_notes (id, character_id, title, body, created_at, updated_at)
  SELECT lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-a' || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))),
         id, 'Talenty (z karty)', json_extract(data, '$.talents'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    FROM characters
   WHERE template_id = 'vaesen-character' AND json_valid(data) AND typeof(json_extract(data, '$.talents')) = 'text' AND trim(json_extract(data, '$.talents')) <> ''
     AND ((SELECT count(*) FROM vaesen3_lines WHERE src = 'c' AND owner = characters.id AND field = 'talents') > 100
          OR EXISTS (SELECT 1 FROM vaesen3_lines WHERE src = 'c' AND owner = characters.id AND field = 'talents' AND length(line) > 500));
  INSERT INTO character_notes (id, character_id, title, body, created_at, updated_at)
  SELECT lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-a' || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))),
         id, 'Przewagi (z karty)', json_extract(data, '$.advantages'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    FROM characters
   WHERE template_id = 'vaesen-character' AND json_valid(data) AND typeof(json_extract(data, '$.advantages')) = 'text' AND trim(json_extract(data, '$.advantages')) <> ''
     AND ((SELECT count(*) FROM vaesen3_lines WHERE src = 'c' AND owner = characters.id AND field = 'advantages') > 100
          OR EXISTS (SELECT 1 FROM vaesen3_lines WHERE src = 'c' AND owner = characters.id AND field = 'advantages' AND length(line) > 500));
  UPDATE characters
     SET data = json_remove(json_set(data,
                  '$.talents', CASE WHEN typeof(json_extract(data, '$.talents')) = 'text'
                     THEN json((SELECT json_group_array(json_object('talent_name', substr(x.line, 1, 500))) FROM (SELECT line FROM vaesen3_lines WHERE src = 'c' AND owner = characters.id AND field = 'talents' AND k <= 100 ORDER BY k) AS x))
                     ELSE json(json_extract(data, '$.talents')) END,
                  '$.advantages', CASE WHEN typeof(json_extract(data, '$.advantages')) = 'text'
                     THEN json((SELECT json_group_array(json_object('adv_name', substr(x.line, 1, 500))) FROM (SELECT line FROM vaesen3_lines WHERE src = 'c' AND owner = characters.id AND field = 'advantages' AND k <= 100 ORDER BY k) AS x))
                     ELSE json(json_extract(data, '$.advantages')) END,
                  '$.gear', CASE WHEN json_type(data, '$.gear') = 'array' THEN json((SELECT json_group_array(CASE WHEN json_type(r.value) = 'object' THEN json_remove(r.value, '$.gear_avail') ELSE json(r.value) END) FROM (SELECT value FROM json_each(characters.data, '$.gear') ORDER BY key) AS r)) ELSE json(json_extract(data, '$.gear')) END,
                  '$.weapons', CASE WHEN json_type(data, '$.weapons') = 'array' THEN json((SELECT json_group_array(CASE WHEN json_type(r.value) = 'object' THEN json_remove(r.value, '$.weapon_avail') ELSE json(r.value) END) FROM (SELECT value FROM json_each(characters.data, '$.weapons') ORDER BY key) AS r)) ELSE json(json_extract(data, '$.weapons')) END), '$.gifts_flaws'), template_version = 3, rev = rev + 1
   WHERE template_id = 'vaesen-character' AND json_valid(data);
  UPDATE characters SET data = json_remove(data, '$.talents') WHERE template_id = 'vaesen-character' AND json_valid(data) AND json_type(data, '$.talents') = 'null';
  UPDATE characters SET data = json_remove(data, '$.advantages') WHERE template_id = 'vaesen-character' AND json_valid(data) AND json_type(data, '$.advantages') = 'null';
  UPDATE characters SET data = json_remove(data, '$.gear') WHERE template_id = 'vaesen-character' AND json_valid(data) AND json_type(data, '$.gear') = 'null';
  UPDATE characters SET data = json_remove(data, '$.weapons') WHERE template_id = 'vaesen-character' AND json_valid(data) AND json_type(data, '$.weapons') = 'null';
  UPDATE character_links
     SET data = json_remove(json_set(data,
                  '$.talents', CASE WHEN typeof(json_extract(data, '$.talents')) = 'text'
                     THEN json((SELECT json_group_array(json_object('talent_name', substr(x.line, 1, 500))) FROM (SELECT line FROM vaesen3_lines WHERE src = 'l' AND owner = character_links.token AND field = 'talents' AND k <= 100 ORDER BY k) AS x))
                     ELSE json(json_extract(data, '$.talents')) END,
                  '$.advantages', CASE WHEN typeof(json_extract(data, '$.advantages')) = 'text'
                     THEN json((SELECT json_group_array(json_object('adv_name', substr(x.line, 1, 500))) FROM (SELECT line FROM vaesen3_lines WHERE src = 'l' AND owner = character_links.token AND field = 'advantages' AND k <= 100 ORDER BY k) AS x))
                     ELSE json(json_extract(data, '$.advantages')) END,
                  '$.gear', CASE WHEN json_type(data, '$.gear') = 'array' THEN json((SELECT json_group_array(CASE WHEN json_type(r.value) = 'object' THEN json_remove(r.value, '$.gear_avail') ELSE json(r.value) END) FROM (SELECT value FROM json_each(character_links.data, '$.gear') ORDER BY key) AS r)) ELSE json(json_extract(data, '$.gear')) END,
                  '$.weapons', CASE WHEN json_type(data, '$.weapons') = 'array' THEN json((SELECT json_group_array(CASE WHEN json_type(r.value) = 'object' THEN json_remove(r.value, '$.weapon_avail') ELSE json(r.value) END) FROM (SELECT value FROM json_each(character_links.data, '$.weapons') ORDER BY key) AS r)) ELSE json(json_extract(data, '$.weapons')) END), '$.gifts_flaws'), template_version = 3
   WHERE template_id = 'vaesen-character' AND json_valid(data);
  UPDATE character_links SET data = json_remove(data, '$.talents') WHERE template_id = 'vaesen-character' AND json_valid(data) AND json_type(data, '$.talents') = 'null';
  UPDATE character_links SET data = json_remove(data, '$.advantages') WHERE template_id = 'vaesen-character' AND json_valid(data) AND json_type(data, '$.advantages') = 'null';
  UPDATE character_links SET data = json_remove(data, '$.gear') WHERE template_id = 'vaesen-character' AND json_valid(data) AND json_type(data, '$.gear') = 'null';
  UPDATE character_links SET data = json_remove(data, '$.weapons') WHERE template_id = 'vaesen-character' AND json_valid(data) AND json_type(data, '$.weapons') = 'null';
  DROP TABLE vaesen3_lines;
  `,
];

export function openDb(file: string): DB {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  migrate(db);
  return db;
}

function migrate(db: DB): void {
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number };
  for (let v = row.user_version; v < MIGRATIONS.length; v++) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRATIONS[v]!);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
}

export const one = <T>(db: DB, sql: string, ...p: Param[]): T | undefined =>
  db.prepare(sql).get(...p) as unknown as T | undefined;

/** Where the dice bot keeps the webhooks it made (`discord_webhooks`). */
export function webhookStore(db: DB): {
  get(channelId: string): { id: string; token: string } | undefined;
  put(channelId: string, hook: { id: string; token: string }): void;
  drop(channelId: string): void;
} {
  return {
    get: (channelId) => {
      const row = db.prepare('SELECT webhook_id, token FROM discord_webhooks WHERE channel_id = ?').get(channelId) as { webhook_id: string; token: string } | undefined;
      return row ? { id: row.webhook_id, token: row.token } : undefined;
    },
    put: (channelId, hook) => {
      db.prepare('INSERT OR REPLACE INTO discord_webhooks (channel_id, webhook_id, token, created_at) VALUES (?, ?, ?, ?)').run(channelId, hook.id, hook.token, nowIso());
    },
    drop: (channelId) => {
      db.prepare('DELETE FROM discord_webhooks WHERE channel_id = ?').run(channelId);
    },
  };
}

export const all = <T>(db: DB, sql: string, ...p: Param[]): T[] => db.prepare(sql).all(...p) as unknown as T[];

export const run = (db: DB, sql: string, ...p: Param[]): { changes: number } => {
  const r = db.prepare(sql).run(...p);
  return { changes: Number(r.changes) };
};

export function tx<T>(db: DB, fn: () => T): T {
  // already inside a transaction: the inner work joins it, and the outer call commits or rolls back all of it
  if (db.isTransaction) return fn();
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export const nowIso = (): string => new Date().toISOString();
