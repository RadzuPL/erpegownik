# Chronomancer: concept

Chronomancer is an app for RPG players and game masters. It joins two needs that are usually solved separately:

1. **A schedule**: agree on a session date with the group and keep a calendar.
2. **A log**: know how many sessions were played, in which systems, how many campaigns there were and how long they ran. At the end of the year that becomes statistics.

The name fits the family of apps by the same author (Charmancer, Datamancer, Melomancer). The apps are independent; only the naming and the look are shared.

## Users and accounts

- Open registration: e-mail with a password, or OAuth (Google and Discord).
- An account sees only what it entered itself or what was shared with it (a campaign, a session, a poll).
- A profile is hidden by default. The owner can make it findable by display name (stage 4); only the name is shown, never the e-mail address.
- Friends (stage 4): a request that the other person accepts. A group can still be invited by a link.
- **Account deletion exists from the start.** Shared data (sessions and campaigns with other participants) is anonymised: the participant becomes "deleted user". A campaign deleted by its only GM goes away with its sessions.
- **Data export** is one of the last stages, so that it is not rebuilt with every new feature. The data model ties everything to `user_id` from the start so that an export is possible.
- Personal data in the GDPR sense includes the e-mail address, the display name and availability (busy slots). Hence: a privacy policy, account deletion, no import of other people's calendars.

## Features

### Sessions
Add a session: with or without a campaign, system, date, time, GM (typed in or picked from friends/searchable users), a description, number of players, list of players. A session has a status (planned, played, cancelled), an optional duration and a visibility field (private, link only, friends, public).

### Campaigns
Add a campaign as a player or as a GM: system, GM, short description, number of people, list of people. A GM's campaign has extra options:
- **Propose dates**: players get a notification with a link to a screen where they mark the dates that suit them (busy by default according to their in-app calendar). From that the GM sets the date of the next session, which is added to the players' calendars. A player has to accept the invitation to the campaign first.
- **GM announcements**: entries pinned to a campaign or to a session ("what is coming on the session").

### Date poll by link
The GM generates a link for setting a meeting. A player with an account votes as themselves. A person without an account can vote with any signature typed in. A poll also works without a campaign, as a stand-alone tool.
- A guest can correct their own vote with a token kept in the browser (and in the link), and cannot touch anybody else's.
- The GM decides whether a poll admits guests.
- A vote under a signature is not added to any account's calendar.
- Guest data is deleted some time after the poll closes.

### Sign-ups for sessions
Open sessions with a description, a date and a number of seats. Logged-in players (an account made with a password, Google or Discord) sign up through a link and take a seat; when the seats are gone, the next ones go on a waiting list and move up when somebody drops out. Available by link (the visibility field of the session is `link`); with a checkbox the organiser also lists the session (`public`) on a page of open sessions, which every signed-in account sees. A list for people with no account is a later view. The organiser alone sees the names; the page behind the link shows numbers. Export: an `.ics` file and a link to Google Calendar (see roadmap, stage 3).

### Calendar
The app's own calendar, with no integration with external calendars. The "+" button adds a single session or marks a time as busy (without saying what is done in it).
- **No import** from Google, Apple and so on (because of the data).
- Export (low priority): an .ics file per session and an "add to Google Calendar" link that needs no OAuth.

### Statistics
A separate section with statistics of sessions, dates and campaigns: sessions in a year, systems, number of campaigns, average sessions per campaign, sessions as a player and as a GM, hours, a split by month, the longest campaign and more. Sessions can be entered after the fact, so that the yearly report also covers what happened before Chronomancer.

### Notifications
Built into the app. Events are stored in a table with a "channel" field, so adding Discord (a bot or a webhook) or e-mail does not need a rebuild. A Discord bot is not ruled out.

## What we do not do (for now)

- Import of external calendars.
- A public search of people and sessions (until it is needed and there is moderation).
- A Discord bot for notifications (the door stays open in the model).

## Deployment

One container (an image on GitHub Container Registry), an Unraid template, a tunnel and a subdomain in Cloudflare, like the other apps. Details in `deployment.md`.
