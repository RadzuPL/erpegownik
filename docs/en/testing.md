# Tests: what exists and how to run it

🇵🇱 [Wersja polska](../pl/testing.md)

This page explains every kind of check in the repository, so that a new session (or a person) knows what each file is for. Nothing here is shipped: the image contains only the built app.

| Layer | Where | Run by | Blocks a release? |
|---|---|---|---|
| Unit and API tests | `packages/engine/test/`, `apps/server/test/` | `npm test`, CI | yes |
| Type checks | `tsc` in each package | CI, `npm run typecheck -w <package>` | server: yes; web: no (informational) |
| Smoke test of the image | `scripts/smoke_test.sh`, `scripts/smoke_test.mjs` | CI, before publishing | yes |
| Browser suites | `scripts/e2e/` | by hand, in a sandbox with Chromium | no |

## Unit and API tests (`npm test`)

Plain `node:test`, run with `tsx`. No browser and no network. The whole server is started on a random port with a real SQLite file in a temporary folder and a mailer that only records what it would send. `helpers.ts` starts the app and gives test clients with their own fake IP.

- `packages/engine/test/`: the engine of the character sheets on its own: dice and their statistics (`dice.test.ts`; the statistical tests use real randomness with a threshold of p > 10⁻⁶, so they do not fail by chance: keep that threshold when you add one), the formula language (`expr.test.ts`), template checks (`template.test.ts`), the Call of Cthulhu and Mage rules (`coc7.test.ts`, `mage.test.ts`), Mroczny Graal (`graal.test.ts`: the rules of pp. 6-8 and the book's two examples; `graal-template.test.ts`: the sheet), what is stored from a sheet (`sanitize.test.ts`), the card file with the old name still read (`cardfile.test.ts`).
- Character sheets on the server: `characters.test.ts` (the catalogue of systems, sheets, `rev` and 409, the counter of the settings, access), `campaign-cards.test.ts` (putting a sheet into a campaign; what a GM, a player and a stranger see), `avatar.test.ts`, `notes.test.ts` (both with the counters of the picture and of a note: an out-of-date window is refused, 409), `card-export.test.ts`, `rolls-actions.test.ts` (push, Luck, development), `dicebot.test.ts` and `dicebot-queue.test.ts` (the dice bot against a fake `DiceBotApi`), `admin-system.test.ts` (bot state, load, counts); `migrations.test.ts` also runs migration 9 on a database with data; `user-export.test.ts` checks that the export of the user's data carries the sheets and no secret.
- `teamdice.test.ts`: the team dice rooms (in memory only): character names, guests and accounts, display names that are unique across accounts (409 `display_name_taken`), joining and rejoining by ticket, the four systems, a character changed with a roll, the limits, the stream with its state and presence events, isolation between rooms. `dicebot.test.ts` also has a Mroczny Graal roll made by the server and posted to a fake Discord, and the per-person Discord rules: a connected account is needed, each person sees only the servers and channels open to them, every message is signed, access is checked again at every roll, and `createDiceBot` against a fake `fetch` works out the permissions from roles and overwrites (it asks only for single members, never for the whole list). `dicebot.test.ts` ends with the webhook cases against a fake `fetch` (made once and reused, found again, no `Authorization` header on the post, fallback to the bot's own message, a deleted webhook remade, refused names, a 400, a lost answer never posted twice and no token in the error, rate limit and picture as a file, the `discord_webhooks` table). `discord-perms.test.ts` is that computation on its own (owner, Administrator, the order of overwrites, timeout, Embed Links for the bot). `discord.test.ts` also covers linking and unlinking.
- `mailer.test.ts`: the two e-mails have an HTML part and a plain text part with the same link, in both languages; the only picture in the HTML is the logo, named as `cid:` and carried in the message (nothing loads from anywhere: no remote picture, script or style); the address is a link of its own so that Gmail does not paint it blue; the Polish words are free of gendered verbs and stiff phrases; the hidden preview sentence; an address typed with markup or `$&` in it stays text.
- `api.test.ts`: accounts, the diary (systems, campaigns, sessions), the busy times, isolation between users (another user's data answers 404), validation, deleting an account (and the last administrator), static files and hardening.
- `groups.test.ts`: stage 2: strangers see nothing (404), invitation, claiming a typed name, a read-only member, statistics of a member, saving the form keeps the members, notifications, announcements, renewing a link, leaving and removing, a deleted account; polls (conflicts with the calendar, account and guest votes with the edit token, guests off, closing creates the session and notifies, the purge after 30 days).
- `signups.test.ts`: stage 3: the sign-up link (only the owner makes it), the page behind it for a signed-out visitor (numbers, no names), seats and the waiting list in order, a confirmed account becoming a participant, moving up after a cancellation or a removal, the capacity changed on the session, closing and renewing the link, deleting an account passing its place on, the `.ics` of a session and of the planned ones (floating times, escaping, folding, 404 for a stranger).
- `signups.test.ts` also covers the list of open sessions: only the `public` planned ones from today on, open to visitors with no account too (who get no `own`, `mine` or `mySignups` and never the name of someone who signed up, and cannot sign up), no e-mail addresses, the choice kept when the link is renewed, back to link only when sign-ups are closed and reopened.
- `discord.test.ts`: the Discord sign-in against a fake `DiscordApi`: the start redirect and cookie, a new account, a repeat sign-in, linking by a verified address, an unconfirmed account activated and its password discarded, a blocked one, state mismatch and replay, refusals with no detail leaked, and `createDiscord` against a fake `fetch` (parameters, no secret in the address, token revoked).
- `stats.test.ts`: the yearly statistics against dates whose weekdays were worked out by hand.
- `migrations.test.ts`: the migrations run on an empty database and again without change.

## Type checks

```
npm run typecheck -w @chronomancer/engine -w @chronomancer/server
```

```
npm run typecheck -w @chronomancer/web
```

CI runs both. A failure of the first stops the release, the second only informs (the web part needs the React types, which are not always installable in a sandbox; the build and the browser suites are what check it there).

## Smoke test of the image

`scripts/smoke_test.sh <image>` starts the built Docker image and runs `scripts/smoke_test.mjs` against it: health and version, the web app and its security headers, an admin login, an empty list of systems for a new account, a campaign with sessions and the statistics from them, a new account waiting for activation, that one user cannot open another's session, and deleting an account. It also checks file ownership in `/data` and that the container drops privileges. CI runs it on every push before the image is published. By hand, against a **fresh** instance with e-mail off (the statistics check expects an empty diary):

```
node scripts/smoke_test.mjs <url> <admin e-mail> <admin password>
```

It registers a throw-away user and writes to the admin's diary, so do not point it at an instance you care about.

## Browser suites (`scripts/e2e/`)

Written to **look at the interface in a real browser** (Playwright for Python, Chromium): layout bugs and broken clicks do not fail a unit test. They are not part of `npm test`, CI does not run them, and they are not in the image.

```
bash scripts/e2e/run.sh
```

It builds, starts the server on port 8099 with a fresh database in a temporary folder and a random admin password, then runs `shots.py` (seeds a year of sessions and saves screenshots of every page, desktop and phone, dark and light, to `/tmp/chronomancer-shots`; look at them), `flow.py`, `group.py` (stage 2 with three browsers: the organiser, a member who arrives through an invitation link and a guest on a phone width; invitation, joining, the read-only views, announcements and the bell, a poll voted by an account and by a guest, closing it, leaving) and `open.py` (stage 3: the page behind a sign-up link signed out and signed in, a one-seat session with a second person on the waiting list on a phone width, moving up, removal by the organiser, closing the link, the `.ics` file and the Google Calendar link, the Discord button and its start redirect, the list of open sessions for a visitor with no account (a link on the login screen, no names, sign in and back to the list); `run.sh` starts the server with fake Discord settings for it, nothing is sent to Discord). `invite.py` (invitations: from the campaign page and from a session, the friend sees them under Sign-ups, accepts one and declines the other) and `friends.py` (friends: the switch that makes a profile findable, the search that shows no e-mail address, a request, the bell, accepting, removing, and downloading the data file from the account page) and `menu.py` (the main menu: the two dropdown groups, the account menu with and without the administrator entry, the tabs of both settings areas, closing on Escape and on a click elsewhere, light theme and a phone width) and `flow.py` clicks through adding, editing and deleting a session, a campaign, busy times, the quick "it took place" action and deleting an account, and fails on a console error). `cards.py` covers the character sheets: making a sheet through the page, autosave surviving a reload, the print version without menu and footer, two accounts putting sheets into one campaign (the GM opens the player's sheet read only, the player sees the other name without a link, a stranger gets 404), the export under the new name and an import of a file with the old one (`charmancer-card`), the administrator's pages (**All sheets**, the **Users** columns, the **Settings** tiles), dark, light and a phone width without sideways scrolling. `conflicts.py` covers two windows of one account on the same sheet (it needs the account `cards.py` makes): a note changed in both (the stale window is told, loads the saved text or keeps its own, and a note deleted in the other window keeps its text on the screen), the settings changed in both and the picture set in both (the stale window shows the saved state and says so, a second try goes through). `graal.py` covers the Mroczny Graal sheet: choosing the system, the five Archetypes (the dice left now follow the dice given until a lower number is typed), the Taint and the Wind with a box for every level, a 🎲 at every Archetype, Graal dice from the stepper (back to 0 after a roll), the Wind at 6, the button that raises the Wind (scripted dice: offered once, remembered after a reload), the print version, and an export read back by an import (the case of a card file whose system the server lacked). `teamdice.py` covers the team dice in several real browsers at once: the link for a visitor (who has no member menu), a bad room name, a room that opens with no question, a friend opening the copied link, the same roll on both pages with no reload, the Mroczny Graal system (5 dice, 2 of them Graal), a signed-in person shown by the display name and a guest who types it as a character staying a guest. Read the screenshots, do not only trust the exit code.

`discord.py` runs against a pretend Discord (`fake-discord-serve.mts` starts a second server of its own with a fake bot on two servers and a fake sign-in page that sends the browser straight back): the sheet's settings asking for a connection first, the connect button returning to the same sheet, the lists holding only the server the person is in and the channels they may write in, a test message and a roll signed with the person's name from Discord, disconnecting from the account page (a roll then keeps counting but is not posted) and connecting again. It never contacts Discord.
