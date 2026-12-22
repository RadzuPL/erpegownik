# Erpegownik: data model

🇵🇱 [Wersja polska](../pl/data-model.md)

SQLite (`node:sqlite`), migrations as consecutive entries of `MIGRATIONS` (`apps/server/src/db.ts`), never an edit of an old entry. Dates are stored as the user typed them (`YYYY-MM-DD` and `HH:MM`, local time), with no time zones. For a group in one country that is enough; the date polls of stage 2 take the same assumption.

The overriding rule: **a participant is an account or a manual entry**. That makes it possible to record a session with someone who has no account, and to attach an account later without a rebuild.

## Tables of stage 1

- `users`, `sessions` (logins), `tokens`, `identities`: accounts, sign-in, activation, password reset, Google.
- `systems`: `id`, `name`, `created_by` (the owner of the system; every account has its own list, there is no shared one).
- `campaigns`: `id`, `owner_id`, `name`, `system_id`, `description`, `status` (`active`, `paused`, `finished`), `visibility`, `created_at`, `transfer_to` (migration 20: the account the owner offered the campaign to and who has not answered; cleared when they answer, leave, are removed or are deleted; never in the export, as it is another account's id).
- `campaign_members`: `campaign_id`, `user_id` (NULL for a manual entry), `name` (for a manual entry), `role` (`player`, `gm`). The owner always has a row of their own.
- `sessions_log`: a session. `id`, `owner_id`, `campaign_id` (NULL = a one-shot), `system_id` (when the campaign has a system, that one wins and is kept in step), `date`, `time`, `duration_min`, `status` (`planned`, `played`, `cancelled`), `title`, `description`, `visibility` (`private`, `link`, `friends`, `public`), `capacity` (NULL = no limit), `created_at`.
- `session_participants`: `session_id`, `user_id` / `name` (as above), `role` (`player`, `gm`). The owner always has a row of their own; statistics count the sessions in which the user has such a row.
- `busy_slots`: `id`, `user_id`, `date`, `from_time`, `to_time` (NULL = the whole day). No description, so that nothing is kept beyond what is needed.

## Tables of stage 2 (migration 5)

- `campaign_members` now also holds **accounts**: a row with `user_id` set and `name` as the member's name in this campaign (empty = their display name). One row per account and campaign (unique index). The organiser's own row has `user_id` of the owner.
- `campaign_invites`: `campaign_id` (primary key: one link per campaign), `token`, `created_at`, `expires_at`. The token is stored as it is, on purpose: the organiser has to be able to show the link again. It is a capability link, valid 14 days.
- `polls`: `id`, `owner_id`, `campaign_id` (SET NULL when the campaign goes), `token` (the link, stored as it is for the same reason), `title`, `description`, `allow_guests`, `status` (`open`, `closed`), `chosen_option_id`, `session_id` (the session made when it closed), `created_at`, `closed_at`.
- `poll_options`: `id`, `poll_id`, `date`, `time` (optional), `position`.
- `poll_votes`: `id`, `poll_id`, `user_id` (an account) **or** `guest_name` + `guest_token_hash` (a guest; only the hash of the edit token is kept). One vote per account and poll.
- `poll_answers`: `vote_id`, `option_id`, `answer` (`yes`, `maybe`, `no`).
- `announcements`: `id`, `campaign_id` **or** `session_id` (exactly one), `author_id`, `text`, `created_at`, `edited_at` (set when the author corrects it; migration 21).
- `notifications`: `id`, `user_id`, `kind`, `data` (JSON text: ids and names needed to show and link the entry), `channel` (`app`), `created_at`, `read_at`.

### Who reads what

Reading is decided in one place, `apps/server/src/access.ts`: a session is visible to its owner, to a member of its campaign and to an account listed as its participant. Everything that writes still goes through the owner checks. A stranger gets 404. The statistics use the same predicates (`VISIBLE_SESSION`, `ROLE_IN_SESSION`), so a member's role comes from the campaign unless the session has a row of their own.

### Guests and retention

A guest has no account: a signature and an edit token (sent as the `X-Guest-Token` header, kept in the browser and in the personal link). `purge` (at start and daily) deletes the guest votes of a poll 30 days after it closed. Deleting an account renames the user in `campaign_members`, `session_participants` and `poll_votes` to *deleted user*.

## Tables of stage 3 (migration 6)

- `sessions_log.signup_token`: the sign-up link of a session (unique where set; null = sign-ups are closed). Stored as it is, for the same reason as the other links. `sessions_log.capacity` (already there) is the limit of **players of the session**; empty = no limit. `sessions_log.signup_capacity` (migration 18) is the limit of **sign-ups**, the places for people who come through the link; empty = the limit of the session counts for the sign-ups alone, as it did before there were two. With both set, the sign-ups take at most what is left of the session after its other players (invited, typed in, members of its campaign): `signupSeats()` in `routes/signups.ts`, used by `rebalance()`, the sign-up itself and every view. A limit of sign-ups above the limit of the session is refused (`signup_over_capacity`). The migration copies the old limit into `signup_capacity` for a session whose sign-ups are open, so it keeps its places. Opening sign-ups sets `visibility` to `link`, or to `public` when the organiser ticks *Show in the list of open sessions* (the page `/open` lists the `public` ones that are planned, from today on, with a link); closing sign-ups sets it back to `private`. The `visibility` column already allowed `public` from the start, so there is no migration for this.
- `session_signups`: `id` (the order of sign-ups), `session_id` (cascade), `user_id` (cascade), `name` (as the person typed it for this session, else their display name), `status` (`confirmed`, `waiting`), `created_at`. One row per account and session (unique index). Who is confirmed follows from the order and the capacity: the first `capacity` rows; `rebalance()` in `routes/signups.ts` makes the statuses agree after every change and sends the notifications.
- A confirmed sign-up also has a row in `session_participants` (role `player`, `user_id` set), which is what makes the session visible to that account and counts it in their statistics; a waiting one has none. Deleting an account hands its places to the next in line (`leaveAll`).
- `session_absences` (migration 19): `session_id` (cascade), `user_id` (cascade), `created_at`; primary key (`session_id`, `user_id`). An account that was **away** from a session of its campaign (the session took place without them). The organiser may mark any account that is in the session, a person only themselves, never the organiser's own row; `PUT /api/sessions/:id/absence` with `{userId, absent}`. A marked session stays on the person's list and in their calendar (`absent` on the session, `absent` and `canMarkAbsent` in the roster), but `COUNTED_SESSION` in `access.ts` leaves it out of **their** statistics, and `playersOf()` leaves them out of the count against the limit of players. Nobody else's numbers change. It is in the export of the person (`partOf.absences`).
- `identities.provider` now also holds `discord` (the subject is Discord's numeric id).

## Tables of stage 4 (migration 7)

- `users.searchable` (0 or 1, default 0): whether signed-in accounts can find this one by its display name. A profile without a name is never searchable (the server refuses it and clearing the name turns it off).
- `users.ui` (JSON text, default `{}`, migration 15): how tall the text areas of the sheets and the notes are, in lines, by where they are (`<template id>:<field id>`, `note`): `{"areas": {"coc7-modern:description": 9}}`. Kept with the account so that it is the same on every device; limits in `ui-prefs.ts` (2 to 60 lines, 200 areas), changed through `PATCH /api/auth/me` with `ui`, part of the data export. `tour` lists the parts of the tutorial the account has yet to see (`start`, `campaign`, `sheet`): a new account begins with all of them, skipping leaves an empty list, and an account made before the tutorial has none.
- `friendships`: `requester_id`, `addressee_id`, `status` (`pending`, `accepted`), `created_at`, `accepted_at`. One row for a pair, whichever way it was asked (a unique index on the pair, smaller id first). Both foreign keys cascade, so deleting an account removes its friendships and requests. A declined or taken-back request is simply deleted.

- `invitations` (migration 8): `campaign_id` or `session_id` (exactly one), `inviter_id`, `invitee_id`, `created_at`. One row per target and person (unique index). A row is deleted when it is accepted, declined or taken back; all four foreign keys cascade, and ending a friendship deletes the invitations between the two.

## Tables of stage 5 (migration 9)

- (`users.discord_allowed` existed from migration 10 and was dropped by migration 14: who may roll on Discord is decided per roll by the person's own permissions on the server and channel, not by a switch.)
- `characters`: a sheet. `id`, `owner_id` (cascade), `template_id`, `template_version`, `name` (worked out from the values), `data` (JSON of **only what the user typed**), `settings` (JSON: rolls target, optional and house rules; saved on an explicit change, separate from the values), `received_from` (who sent it as a copy, else empty), `rev` (counts the saved changes of the values; a save with an older `rev` is refused with 409), `settings_rev` and `avatar_rev` (the same for the settings and for the picture; migration 11), `created_at`, `updated_at`.
- `user_avatars`: `user_id` (primary key, cascade), `mime`, `data` (BLOB); migration 22. The picture of an **account**, in a table of its own like the pictures of the sheets; `users.avatar_at` holds the time of the last change, which is also the version in the address (`/api/users/:id/avatar?v=`). Who may read it is `mayViewAccount` in `access.ts`.
- `character_avatars`: `character_id` (primary key, cascade), `mime`, `data` (BLOB), `updated_at`. A table of its own so that reading a sheet never drags the bytes along.
- `roll_log` (migration 25): `id`, `campaign_id` (cascade), `session_id` (cascade; empty = *outside a session*), `user_id` (set null on deletion), `user_name` (the display name, or without one the name in the campaign; `deleted user` after the account goes), `character_name`, `request` and `result` (JSON of the engine's `RollRequest` and `RollResult`), `created_at`. Written by `recordRoll` after a roll of a sheet whose settings name the campaign (`logCampaign`); at most 300 rows per (campaign, session) group, none older than 180 days (`purgeRolls`); read by the owner and the members of the campaign; in the export as `partOf.rolls`.
- `character_links`: `token` (primary key; a key, stored as it is, never in the export), `character_id` (cascade), `kind` (`snapshot` or `live`; one of each per sheet at most), `template_id`, `template_version`, `data` (JSON: the typed values at `taken_at`, after `sanitizeValues`; only for a snapshot), `taken_at` (a snapshot), `created_at`; migration 24 (it took over the rows of `character_shares` of migration 23 as snapshots with the same tokens and dropped that table). One row = one link to a read-only view of a sheet (`/v/<token>`); a live link has no copy and reads the sheet when it is opened; no notes or settings are ever shown. Turning a link off deletes the row.
- `character_notes`: `id`, `character_id` (cascade), `title`, `body`, `rev` (counts the changes of the note; migration 11), `created_at`, `updated_at`. Read and written by the owner only; an administrator and a GM get "not found".
- `campaign_members.character_id` (SET NULL when the sheet goes): the sheet a member put into the campaign. Only the member's own sheet can be put in; one per member and campaign.
- `session_participants.character_id` (SET NULL when the sheet goes; migration 17): the sheet an account brought to one session. Only the participant's own sheet can be put in. It wins over the sheet of the campaign for that session; a member of the campaign who has no row of their own in the session uses the campaign's sheet and picks it in the campaign (`409 pick_in_campaign` on the session). A sheet in a session is read like one in a campaign (`accessTo`): the people of the session see the name of the character, the player and the picture; a participant whose role is `gm` (or, for somebody with no row, whose role in the campaign is `gm`) reads the whole sheet, read only, never the notes.

Who reads a sheet is decided in `apps/server/src/access.ts` (`accessTo`): the owner; an administrator (read only); a member of a campaign the sheet is in (a GM reads the whole sheet read only, a player only the name, the player and the picture). Everything else is "not found". Details: [characters.md](characters.md).

## Discord webhooks (migration 10)

- `discord_webhooks`: `channel_id` (primary key), `webhook_id`, `token`, `created_at`. The webhook the dice bot made in a channel, so that a roll can be posted under the player's name and picture. One row per channel. **The token is a secret** (whoever has it can post in that channel): it is read by the bot only and is never in a response, a log or the export of the user's data. Nothing else points at the table, so it needs no cascade; a row nobody uses any more is harmless and is replaced when the bot makes a new webhook.

## News (migration 12)

- `news`: `id`, `title` (120 characters at most), `body` (plain text, 4000 at most, may be empty), `lang` (`all`, `pl` or `en`: which language of the page shows it), `published_at`, `updated_at`. Written by an administrator only; read by **anybody**, signed in or not, through `GET /api/news` (newest first, a `lang` filter that also lets `all` through, 1 to 50 items, limited by IP address). The text is shown as text, never as HTML. An item has no author and no relation to an account, so it is not in the export of the user's data and nothing cascades into it. Editing keeps `published_at`.

## Friend link (migration 13)

- `friend_links`: `user_id` (primary key, cascade: one link per account), `token` (unique), `created_at`. The token is stored as it is, on purpose: the owner must be able to show the link again, like the other links. It is a key, so it is never in the export of the user's data. A new link replaces the row; turning the link off deletes it.

## Added in later stages (without a rebuild)

- Stage 4, later: an export of the user's data.

## Tables of the AI agents (migration 16)

- `api_tokens`: `id`, `user_id` (cascade), `name`, `token_hash` (SHA-256, unique; the token itself is never stored), `prefix` (first characters, to tell tokens apart), `scope` (`read` or `write`), `created_at`, `expires_at` (NULL = none), `last_used_at`. At most 10 per account.
- `api_events`: `user_id` (cascade), `token_id`, `tool`, `summary`, `created_at`. What an agent wrote; the last 200 per account are kept, only the owner reads them.
- `import_batches`: `id`, `user_id` (cascade), `campaign_id`, `created_at`, `count`. `sessions_log.import_batch` points at it (NULL for everything else): *Take the import back* deletes the sessions with that value and the batch row.
- None of the three is in the export of the user's data. See [mcp.md](mcp.md).

## Shared cards (migration 27)

- `campaign_shared_cards`: `campaign_id`, `kind` (the `shared` of a template), `character_id`, `set_at`; primary key `(campaign_id, kind)`, so a campaign has one card of each kind. `ON DELETE CASCADE` from the campaign and from the sheet. Code removes a row when the owner of the sheet stops being a GM of the campaign or leaves it (`dropSharedOf`). It is in the export of the account as `partOf.sharedCards`. Not a key and not a secret.

## Tags of sheets (migration 32)

- `card_tags`: `id`, `owner_id` (cascade), `name` (as typed, 1 to 30 characters), `name_key` (the name lower-cased by the server with the Polish letters, which `COLLATE NOCASE` would not fold; unique per owner), `created_at`. A tag belongs to one account and is seen by it alone.
- `character_tags`: `character_id` (cascade), `tag_id` (cascade); primary key `(character_id, tag_id)`. The server puts only the owner's tags on the owner's own sheets, and a sheet never changes owner, so the two always match.
- In the export of the account as `cardTags` (each tag with the names of its sheets); not in the file of a sheet. The filters of *My sheets* are a browser preference (`erpegownik.cardFilters`), not a table.

## Account deletion

The user's account is deleted, and everything that belongs only to them (campaigns and sessions with no other accounts, busy slots, logins) goes. Participation rows in other people's campaigns and sessions stay as anonymous: `user_id` becomes NULL and `name` becomes "deleted user". A campaign owned by the deleted user goes with the account, **with all its sessions and polls**, whoever else is a member of it: it does not pass to anybody on its own. An owner who wants it to stay hands it over first (see the [concept](concept.md#campaigns)).

## Statistics

Computed on request with SQL over the user's `session_participants` for sessions with the status `played` in the chosen year, or in all years together (`GET /api/stats?year=all`; no `year` means the current one). Beside the totals, the split by system, month and weekday, the campaigns and the co-players, the answer has the sessions and hours of every year (`byYear`, always over all years), the average length of a session, the busiest month and the game masters typed in by name (`gms`, the same rule as for co-players: accounts are not listed). With all years the "this year" and "whole life" averages of a campaign are the same number. Nothing is stored separately, so fixing the data fixes the statistics too.
