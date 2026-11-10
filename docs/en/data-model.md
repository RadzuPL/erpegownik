# Chronomancer: data model

SQLite (`node:sqlite`), migrations as consecutive entries of `MIGRATIONS` (`apps/server/src/db.ts`), never an edit of an old entry. Dates are stored as the user typed them (`YYYY-MM-DD` and `HH:MM`, local time), with no time zones. For a group in one country that is enough; the date polls of stage 2 take the same assumption.

The overriding rule: **a participant is an account or a manual entry**. That makes it possible to record a session with someone who has no account, and to attach an account later without a rebuild.

## Tables of stage 1

- `users`, `sessions` (logins), `tokens`, `identities`: accounts, sign-in, activation, password reset, Google. As in Charmancer.
- `systems`: `id`, `name`, `created_by` (NULL = a shared system, otherwise private to its author, who can rename and delete it).
- `campaigns`: `id`, `owner_id`, `name`, `system_id`, `description`, `status` (`active`, `paused`, `finished`), `visibility`, `created_at`.
- `campaign_members`: `campaign_id`, `user_id` (NULL for a manual entry), `name` (for a manual entry), `role` (`player`, `gm`). The owner always has a row of their own.
- `sessions_log`: a session. `id`, `owner_id`, `campaign_id` (NULL = a one-shot), `system_id` (when the campaign has a system, that one wins and is kept in step), `date`, `time`, `duration_min`, `status` (`planned`, `played`, `cancelled`), `title`, `description`, `visibility` (`private`, `link`, `friends`, `public`), `capacity` (NULL = no limit), `created_at`.
- `session_participants`: `session_id`, `user_id` / `name` (as above), `role` (`player`, `gm`). The owner always has a row of their own; statistics count the sessions in which the user has such a row.
- `busy_slots`: `id`, `user_id`, `date`, `from_time`, `to_time` (NULL = the whole day). No description, so that nothing is kept beyond what is needed.

## Added in later stages (without a rebuild)

- Stage 2: `invites` (a link to a campaign), `polls`, `poll_options`, `poll_votes` (`user_id` or `guest_name` + `guest_token_hash`), `announcements`, `notifications` (with a `channel` field).
- Stage 3: `session_signups` (seats, a waiting list).
- Stage 4: `friendships`, a `profiles.searchable` field.

## Account deletion

The user's account is deleted, and everything that belongs only to them (campaigns and sessions with no other accounts, busy slots, logins) goes. Participation rows in other people's campaigns and sessions stay as anonymous: `user_id` becomes NULL and `name` becomes "deleted user". A campaign owned by the deleted user that has other members with accounts passes to the first of them (stage 2). In stage 1 participants are manual entries, so deleting the account deletes everything the user entered.

## Statistics

Computed on request with SQL over the user's `session_participants` for sessions with the status `played` in the chosen year. Nothing is stored separately, so fixing the data fixes the statistics too.
