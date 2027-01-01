# Erpegownik: concept

🇵🇱 [Wersja polska](../pl/concept.md)

Erpegownik is an app for RPG players and game masters. It joins three needs that are usually solved separately:

1. **A schedule**: agree on a session date with the group and keep a calendar.
2. **A diary**: know how many sessions were played, in which systems, how many campaigns there were and how long they ran. At the end of the year that becomes statistics.
3. **Character sheets**: keep the sheets of your characters in one place, with the derived values calculated for you, and roll the dice straight from the sheet.

You run the app on your own server (one container), so the group's data stays with whoever hosts it.

## Users and accounts

- Sign-up with e-mail and password, or with Google or Discord. The administrator can close registration.
- An account sees only what it entered itself and what was shared with it (a campaign, a session, a poll, a sheet).
- A profile is hidden by default. The owner can let others find it by display name; the e-mail address is never shown to other players.
- Friends: a request the other person accepts, or a friend link. A group can also be invited by link.
- **An account can be deleted at any time.** Shared data (sessions and campaigns with other participants) is anonymised: the participant becomes "deleted user". A campaign deleted by its owner goes together with its sessions.
- **Data export**: everything that belongs to an account can be downloaded as one JSON file.
- Personal data under the GDPR includes the e-mail address, the display name and busy times. That is why the app has a privacy policy and account deletion, and does not import other people's calendars.

## Features

### Tutorial
A new account gets a short tutorial in three parts: on the start page, on the page of a campaign and on one's own character sheet. Each shows the first time its page is opened: a bubble says what to click and a frame marks the place. The page under the bubble works as usual. **Skip the tutorial** turns all the parts off at once, and **Account settings** → **Tutorial** → **Start the tutorial again** runs it again. Accounts made before the tutorial have it turned off.

### Sessions
A session can belong to a campaign or be a one-shot. It has a system, a date, a time, a length, a GM, a description, a list of players, a status (planned, played, cancelled) and a visibility. A participant is an account or a name typed in by hand, so the diary also works with people who have no account.

### Campaigns
A campaign has a system, a GM, a description and a list of members. Members join by link or by an invitation from a friend and see the campaign read only; the owner changes it. The GM writes announcements on the campaign and on a session, and a campaign can be handed over to another member.

### Date polls
The GM sends a link with a few dates. An account votes as itself (dates that clash with its calendar start as "no"), a guest without an account under any name, if the poll lets guests in. The chosen date becomes a session. Guest data is deleted 30 days after the poll closes.

### Session sign-ups
An open session has a sign-up link and a number of seats. Signed-in players take seats; when there are none left, they go on a waiting list and move up when someone drops out. The organiser can also put the session on a public list of open sessions, visible without an account (signing up needs one). Only the organiser sees the names of those who signed up.

### Calendar
An internal month calendar. The "+" button adds a session or marks a time as busy, with no reason given. A session can be exported to an `.ics` file or added to Google Calendar with a plain link. The app does not import external calendars.

### Character sheets
A sheet belongs to one account. A game system is data (a template with a structure and labels in both languages), so a new system is a folder, not a rebuild of the app. Only what the player typed is stored; the rest (halves and fifths of values, hit points, dice pools) is calculated, so a corrected formula corrects every sheet. Dice come from a cryptographic source of randomness, in the browser, or on the server when somebody else is to see the roll (a Discord channel, a campaign log).

In a campaign every member puts in one of their own sheets; the GM reads it in full (read only), the other players see the basics: the character's name, the player and the picture. The administrator reads every sheet (read only), but not other people's diaries. Details: [characters.md](characters.md), [templates.md](templates.md), [export.md](export.md), [rules.md](rules.md).

### Statistics
Sessions per year, systems, campaigns, the average number of sessions per campaign, sessions as a player and as a GM, hours, the spread over the months, the longest campaign and more. Sessions can be added after the fact (by hand or through an [AI agent](mcp.md)), so that the yearly report covers what was played before Erpegownik too. A pie chart shows the share of each game system in the sessions played: the six most played have their own colours, the rest share one grey slice. Statistics are computed on request, never stored.

### Notifications
Built into the app. Events are stored with a "channel" field, so adding e-mail or Discord needs no rebuild.

## What the app deliberately does not do

- It does not import external calendars.
- There is no public search for people; profiles stay hidden until their owner decides otherwise.
- The Discord bot posts only rolls from sheets, not notifications.
- It does not export sheets to Roll20 or Foundry (not yet, see the [roadmap](roadmap.md)).

## Deployment

One container (an image on GitHub Container Registry), a ready template for Unraid, and any reverse proxy or a Cloudflare Tunnel to publish it on the internet. Details: [deployment.md](deployment.md).
