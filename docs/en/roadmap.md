# Erpegownik: stages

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

Built; the Discord sign-in was confirmed on the real server on 2026-11-15, the rest of the stage has not run there yet (see [handover.md](handover.md)).

- Open sessions: the organiser opens sign-ups on a planned session and gets a link (`/s/<token>`, the visibility of the session becomes "link only"). Whoever opens it sees the session and how many seats are left; signing up needs an account (a signed-out visitor is sent to the login and comes back). The first ones take the seats (the number of seats is the session's capacity, empty = no limit), the next ones go on a **waiting list** and move up in order when somebody cancels, is removed, or the organiser raises the number of seats; lowering it moves the last ones back to the list. A confirmed account is a participant of the session, so it shows in their calendar and statistics; a waiting one is not. Everybody concerned gets a notification. The names of those who signed up are seen by the organiser only; the page behind the link shows numbers.
- Export: an `.ics` file of one session or of all planned sessions (`/api/calendar.ics`), and an "add to Google Calendar" link (a plain link, no OAuth). Times stay as typed: no time zone, so the calendar shows them in its own. A session with no time is an all-day event; with no duration the file has no end (Google Calendar proposes one hour). Still **no import** from external calendars, by decision.
- Sign-in with Discord (authorization code + PKCE, scopes `identify email`, written by hand like the Google one; the account is matched by Discord's id, an existing account is linked only by a verified address). Both providers share one matching function (`accounts-oauth.ts`).

- The list of open sessions: a checkbox *Show in the list of open sessions* next to the sign-up link (it sets the session's `visibility` to `public`; without it the session is `link`, as before). Every **signed-in** account then sees the session on the page *Open sessions* (menu *Sign-ups*, `/open`): planned, from today on, with its seats. Since stage 4 visitors with no account see it too (see below). The same page starts with *My sign-ups*: the other people's sessions you signed up for (planned, from today on), each with *Has a seat* or *Waiting list* and your place in the queue, listed or not. A waiting place shows nowhere else, since it does not make you a participant.
- The menu is grouped: *Sessions* (*My sessions*, *My campaigns*, *Sign-ups*), *Planner* (*Date polls*, *Calendar*), *Statistics*, the bell; under the name *Account settings* (name, password, my systems, deleting the account, as tabs) and, for administrators, *Administrator settings* (users, system), then *Log out*. `/admin` opens the user list. Nothing changed in the addresses of the pages.

Left out on purpose: e-mail to those who signed up, signing up with a name only and no account.

## Stage 4: community

- **Friends and searchable profiles (done).** The switch *Let others find me by name* (Account settings, tab *Friends*) is off by default and needs a display name: the e-mail address is never shown. A signed-in account searches by a part of the name (3 characters at least, 10 results at most, 60 searches an hour) and sees the name only. A friend request needs agreement; if both ask each other it is agreed at once. A friend sees nothing more than a stranger in a shared campaign does. Hiding the profile later does not end friendships. Either side can end a friendship, decline or take back a request, and the other side is not told. Asking needs a name of one's own, so that the other side sees who asks. A hidden profile answers like a missing one (404). Limit: 20 requests an hour. Two accounts with the same name look the same in a search; asking is by the account behind the row, so the risk is asking the wrong namesake.
- **Invitations addressed to friends (done).** The owner of a campaign (on its page) or of a planned session (in its form) picks a friend under *Invite a friend*. Only friends can be invited. The invited person gets a notification and sees the invitation on *Sign-ups* under *Invitations*: the name of the campaign or the date of the session, the system and who asks, and nothing of the campaign or session itself until they accept. *Accept* makes them a member of the campaign or a player of the session (it needs a display name, so that the others see who joined); *Decline* and *Take back* tell nobody. An invitation ends with the friendship, the campaign, the session (also when it is no longer planned) or the account, and when the person joins by the link. An accepted invitation to a session ignores its capacity: capacity is about sign-ups by link.
- **Export of the user's data (done).** *Account settings*, tab *Account*, *Download the data file*: `GET /api/account/export`, one JSON file (`erpegownik-data-<date>.json`, format `erpegownik-export`, version 2, 10 a hour). It holds the account (e-mail, name, language, how it signs in), own systems, campaigns with members and announcements, sessions with participants and announcements, date polls with options and votes, busy times, friends and notifications, and what the account took part in without owning it (campaigns, sessions, sign-ups, votes). It never holds the password hash, session or reset tokens, nor the links that work as keys (invitation, poll and sign-up links), and other people appear under the name they chose, never with an e-mail address or an id. There is no import: the file is a copy to keep, by the same decision as for calendars.
- **The list of open sessions for visitors with no account (done).** `/open` and `GET /api/open` work without signing in: the login screen links to *Open sessions*, and the list shows the date, the system, the length, the organiser's chosen name and how many seats are free. A visitor never sees the names of those who signed up, and gets no *My sign-ups* or *Invitations*; a click opens the page behind the link, and *Sign in to sign up* (or the button on that page) leads to the login and back. Signing up itself still needs an account. The list is limited by IP address when signed out. Sessions whose organisers had already ticked the checkbox became visible to everybody at once; the checkbox hint says so.
- Optionally: notifications on Discord.

## Stage 5: character sheets (merged from Charmancer)

Built. The sheets, the dice and the dice bot come from the former Charmancer; what is new is how they join the diary: one account, one set of campaigns, one Discord application.

- Character sheets for Call of Cthulhu 7th edition (the modern investigator sheet) and Mage: The Ascension, with automatic calculation, overrides, autosave that never overwrites newer work (`rev`, 409 `card_changed`), PL/EN, tooltips, a picture, session notes, a **Settings** tab with optional rules. The rules behind them, with pages of the books: [rules.md](rules.md). The template format: [templates.md](templates.md).
- Dice: a roll beside every characteristic and skill, a dice pool on the Mage sheet, a log of rolls with push, Luck and development, free dice. Rolls stay in the browser or go through the dice bot to a Discord channel chosen per sheet; the administrator decides who may use Discord. Setup: [deployment.md](deployment.md#dice-bot-on-discord).
- Export and import of a sheet to a file, print / PDF, **Send a copy** to another account: [export.md](export.md), [characters.md](characters.md). Files of the old name (`charmancer-card`) are still read; nothing writes them.
- Sheets in campaigns: a member puts one of their sheets into a campaign; the GM reads them, the players see names and pictures ([characters.md](characters.md)). An administrator reads every sheet (read only), the diaries stay closed.
- The administrator's **Settings** page got the state of the dice bot, the link that adds it to a server, and the CPU and memory of the container; the **Users** page got the number of sheets and **Allow Discord**; a new tab **All sheets**.
- The export of the user's data carries the sheets (format `erpegownik-export`, version 2).
- One Discord application serves both the sign-in and the dice bot.
- **Discord, per person (done).** *Connect Discord* (account page and card settings; scope `identify` only, only the Discord id is kept, no token) makes the lists of servers and channels the ones that person can use, checks the access again at every roll, and signs each message with the person's name and picture in that server. The access is worked out from the roles and channel overwrites with the bot's own token (one member at a time, no privileged intent): `discord-perms.ts`, `DiceBotApi.access`. **Not run against a real Discord yet**; the algorithm is the one in Discord's documentation and is tested against a fake API. **Webhooks (done, same status):** where the bot has *Manage Webhooks* the roll is posted under the player's name and picture through a webhook the bot makes once per channel (`discord_webhooks`, migration 10); elsewhere it posts itself with the name above the title. Not run against a real Discord.
- Team dice (made after [rolldicewithfriends.com](https://www.rolldicewithfriends.com/); the room layout is my reading of the description, the site's room page could not be opened from the sandbox): a **Team dice** link in the top bar, for everybody, signed in or not. `/teamdice` asks for a room name; `/teamdice/?room=<name>` is the room and opens at once, with no question asked. Nobody picks a nick: the **character** is typed in the roller (up to 30 characters, may stay empty, changed with the next roll) and a roll is signed *Character – guest* or *Character – account name*, so a character can be played without changing the account name. The account name comes from the session on the server, never from the request, and display names are unique across accounts (`PATCH /api/auth/me` answers 409 `display_name_taken`; compared without capitals, accents-as-typed and extra spaces, `names.ts`), so a guest cannot pass for a signed-in person; a person with no display name is a guest. The page is a strip of dice on top (each die drawn as its own shape with the number of its sides inside) and the history below it, newest first, with who is here and **Copy room link**. A system is chosen above the dice: free dice (d4 to d100, up to 50 per roll, a modifier), **Mroczny Graal**, **Call of Cthulhu** (d100 against a value of 1-200, up to two bonus or penalty dice) and **Mage** (attribute + ability against a difficulty, a specialty, exploding tens). The picker lists the last 8 rooms this browser was in (kept in the browser's `localStorage`, for guests and signed-in people alike; the server keeps no list, so it does not follow an account to another device), each with a cross to remove it. Rooms live in the memory of the server only (the last 100 rolls, forgotten a few hours after the last person left and on every restart), nothing is written to the database. Updates go over Server-Sent Events; the dice come from the engine like every other roll. Tests: `apps/server/test/teamdice.test.ts`, `scripts/e2e/teamdice.py`. Not checked: the stream through the real Cloudflare tunnel and Unraid proxy.
- Mroczny Graal (the rulebook is the extended edition, supplied by the maintainer; the rules are checked below): the engine (`packages/engine/src/graal.ts`) rolls and reads a test, the dice roller of the team dice rooms has it as a system, and there is a character sheet (`templates/graal/`, the one-page sheet of the game: name, description, five Archetypes with the dice given and the dice left now, the Taint with a text for every level, the Wind of Corruption with a text for every level, equipment, notes; PL and EN, with the print version). **Rolls from the sheet**: a 🎲 next to the *dice left now* of every Archetype rolls a test (the Test die + the dice the character has now + the Graal dice chosen in the roll bar, 0-10 with a stepper), into the log on the right and, when the card is set to Discord, to the channel (the server makes that roll, like every other). A **Test die only** button rolls with no Archetype. The Wind of Corruption is read from the card: at 6 the roll takes a 2 as a Doom too and says so. The log draws the dice as tiles, like the team dice (a Doom red, the die it cancelled struck out, a 6 green, Graal dice tinted), with the result big on the right, and says so when the Wind of Corruption rises (my reading of p. 7, see below). Next to that line is a button **Raise the Wind of Corruption (to N)**: it raises the `wind` dots by one, once per roll (the roll remembers it), never above 6; the Wind is never raised without the click, because the rule is one of my readings. An older roll keeps its button until it is used. A Graal test cannot be pushed or bought up (nothing like it in the rulebook pp. 6-9). Not built: the creation helper that counts the six dice. Tests: `packages/engine/test/graal.test.ts`, `graal-template.test.ts`, `apps/server/test/discord.test.ts`, `scripts/e2e/graal.py`. Not checked: a roll to a real Discord channel.

Not run for real yet (see [handover.md](handover.md)): migration 9 on the maintainer's database, a roll through the bot on a real server, the whole of the merged app on the real Unraid.

Next, from the former Charmancer, not started:

1. **Share**: a read-only link to a snapshot of a sheet (revocable).
2. **Mage, next steps:** the creation wizard (the point budgets and the cost tables are in the notes of [rules.md](rules.md)), the Tradition's Sphere.
3. **Mroczny Graal, next steps:** the effects of the Wind of Corruption shown beside it, the creation helper that counts the six dice.
4. **Wizard** for character creation (the button is already on the screen, greyed out).
5. **Campaigns, further**: the rest of the public profile of a character for the co-players, the log of rolls of the whole campaign for everybody in it.
6. Dice, further: Sanity-loss rolls written as `1/1D6`, raising a success with Luck, Willpower spent for a success and the extended and resisted actions in Mage (pp. 81–82), opposed rolls between two sheets, a roll history kept on the server.
7. More optional and house rules per sheet; D&D 3.5e (check the engine against its stacking bonuses first); Roll20 / Foundry output; an MCP connector for asking about characters.

### Known limitations of the sheets

- The save counter protects the values of a sheet only. Notes, settings and the picture have no counter: two windows changing the same note still overwrite each other (the last save wins).
- Posting to Discord has only been exercised against a fake Discord API. The first real roll on your server is the first real test; if the bot cannot write in a channel, the sheet says so and keeps the roll.
- The roll history is kept only in the browser, per sheet, and only the last 60 entries.
- Rate limits live in memory and reset on restart.
- The sheets of the web part cannot be type-checked in the sandbox (no React types): the build and the browser suites are what check them.

## Ideas for "some day"

The list grows faster than the code, so ideas that do not have a place in the model yet are kept here and not pulled into the stages:

- A shared identity for the whole family of apps (one sign-in).
- Statistics shared by a group (with the participants' consent).
