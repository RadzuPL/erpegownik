# Chronomancer: stages

The order: first the thing that works with one user and is useful at once (the log and the statistics), last the "social" part, which is the most expensive and the least needed by a small group.

## Stage 1: log, calendar, statistics (in progress)

- Accounts: e-mail with a password (activation by link or by an administrator), Google OAuth, password reset, changing the name and the password.
- **Account deletion** (confirmed with the password or by e-mail).
- Every account has its own list of RPG systems (empty at first; added when creating a campaign or session, renamed or deleted on the *My systems* page). A session of a campaign takes its system.
- Campaigns (as a player or as a GM): system, GM, description, status, participants typed in by hand.
- Sessions: with or without a campaign, date, time, duration, system, participants (typed in), status, description. Entering past sessions.
- A month calendar with "+": a new session or a busy slot.
- Yearly statistics (choice of year).
- Administrator panel: users (activate, block).
- PL/EN, light and dark theme, a muted yellow accent.
- Deployment: an image in GHCR, an Unraid template, documentation.

## Stage 2: campaigns with a group

- Invitations to a campaign by link; a participant as an account or as a guest.
- Propose dates: a poll with a link (guests with a signature and an edit token).
- The date chosen by the GM lands in the players' calendars.
- GM announcements on a campaign and on a session.
- In-app notifications (an event table with a "channel" field).

## Stage 3: session sign-ups and calendar exports

- Open sessions: seats, sign-ups, a waiting list. Access by link (visibility "link only").
- .ics export and an "add to Google Calendar" link.
- Sign-in with Discord.

## Stage 4: community

- Friends, searchable profiles (hidden by default), a public list of open sessions.
- Export of the user's data.
- Optionally: notifications on Discord.

## Ideas for "some day"

The list grows faster than the code, so ideas that do not have a place in the model yet are kept here and not pulled into the stages:

- A shared identity for the whole family of apps (one sign-in).
- Statistics shared by a group (with the participants' consent).
