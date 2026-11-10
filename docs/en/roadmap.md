# Chronomancer: stages

The order: first the thing that works with one user and is useful at once (the log and the statistics), last the "social" part, which is the most expensive and the least needed by a small group.

## Stage 1: log, calendar, statistics (done)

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

Built; it has not run on the real server yet (see [handover.md](handover.md)).

- Invitations to a campaign by link (one link per campaign, valid 14 days, renewable, can be turned off). Whoever opens it signs in, may say "this is me" for a name the organiser typed in, and becomes a member. A campaign takes at most 50 accounts.
- A member sees the campaign and all its sessions **read only**; only the organiser changes anything. A member can leave; the organiser can remove a member. Their statistics count the sessions of the campaigns they belong to (also the ones played before they joined).
- Date polls with a link (`/p/<token>`): 2 to 20 dates, answers *yes / maybe / no*, the best date is marked. Accounts vote as themselves (dates that clash with a busy slot or another planned session start as *no*); guests vote under a signature and get a personal link with an edit token (kept in the browser as well). The organiser decides whether guests are admitted. Guest data goes 30 days after the poll closes.
- Closing a poll picks the date: a campaign poll creates a planned session of the campaign (it shows in the members' calendars), a stand-alone one can create a session with the people who said *yes*.
- Announcements of the organiser on a campaign and on a session.
- In-app notifications (table `notifications` with a `channel` field, only `app` for now): a bell in the menu with the number of unread ones and a list page. Kinds: somebody joined / left, you were removed, a poll opened, a date chosen, an announcement.

Left out on purpose: e-mail notifications (the `channel` field leaves the door open), a second organiser, several invitation links per campaign, a guest in a campaign (a guest only votes in polls).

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
