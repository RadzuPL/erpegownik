# Project summary: how to start a new session

🇵🇱 [Wersja polska](../pl/handover.md)

## What it is

Erpegownik is a self-hosted toolkit for tabletop RPG groups: a diary of sessions and campaigns with an internal calendar, date polls, open sign-ups and yearly statistics, **and** character sheets (Call of Cthulhu 7th ed., Mage: The Ascension) with dice that can post to Discord. It is two former apps merged into one: the session diary *Chronomancer* (the base of this code) and the character-sheet manager *Charmancer* (brought over as `packages/engine`, `templates/` and the `characters`, `dicebot` and `campaign-cards` parts). Names that still say `chronomancer` (the repository, the image, the container, the domain, the database file `chronomancer.sqlite`, the cookies `chr_session` and `chr_oauth`, the package scope `@chronomancer/*`) were **left on purpose** in the merge: the maintainer renames those himself, later. Only what a person sees says Erpegownik. The idea, the stages and the data model are in [concept.md](concept.md), [roadmap.md](roadmap.md) and [data-model.md](data-model.md).

## Where things are

| What | Where |
|---|---|
| Database, migrations (append only) | `apps/server/src/db.ts` |
| Routes: diary (systems, campaigns, sessions) | `apps/server/src/routes/diary.ts` |
| Routes: busy times, statistics | `apps/server/src/routes/calendar.ts`, `stats.ts` |
| Routes: invitations, members, announcements | `apps/server/src/routes/groups.ts` |
| Routes: date polls (also the purge of guest data) | `apps/server/src/routes/polls.ts` |
| Routes and helper: notifications | `apps/server/src/routes/notifications.ts`, `notify.ts` |
| Who may read a session or a campaign | `apps/server/src/access.ts` |
| Accounts, deletion of an account, Google | `apps/server/src/routes/auth.ts`, `google.ts` |
| Input checks | `apps/server/src/validate.ts` |
| Pages and shared UI pieces | `apps/web/src/pages/`, `apps/web/src/ui.tsx`, `apps/web/src/social.tsx` (members, invitation, announcements, the bell) |
| Friends, the search, the switch for a findable profile | `apps/server/src/routes/friends.ts`, `apps/web/src/pages/Friends.tsx` |
| Invitations to a friend | `apps/server/src/routes/invitations.ts`, `apps/web/src/invitations.tsx` (the owner's panel), `apps/web/src/pages/OpenList.tsx` (the answer) |
| Export of the user's data | `apps/server/src/user-export.ts` (what is in it, and what never is), the route in `routes/export.ts`, the button in `pages/Account.tsx` |
| The top bar: dropdown groups, the account menu, the tabs of both settings areas | `apps/web/src/chrome.tsx` (`NavMenu`, `UserMenu`, one `useDropdown`), `apps/web/src/subnav.tsx` (`AccountTabs`, `AdminTabs`), the routes in `App.tsx` |
| Character sheets: routes, access, picture, notes, export/import | `apps/server/src/routes/characters.ts`, `avatar.ts`, `access.ts` (`accessTo`), `packages/engine/src/cardfile.ts`; the sheet in `apps/web/src/sheet/` (`Sheet.tsx`, `rolls.tsx`, `tips.tsx`, `print.tsx`, `notes.tsx`, `avatar.tsx`), the lists in `pages/Characters.tsx`, `NewCharacter.tsx`, `AdminCards.tsx` |
| Sheets in a campaign | `apps/server/src/routes/campaign-cards.ts`, `apps/web/src/campaign-cards.tsx` (a panel on the campaign page, both for the organiser and for a member) |
| The engine and the game systems | `packages/engine/src/` (dice, expression language, templates, rule modules), `templates/<system>/`; see [templates.md](templates.md) |
| The dice bot (REST only, no gateway) | `apps/server/src/dicebot.ts` (`DiceBotApi`), `routes/dicebot.ts`, `rollbook.ts`; **not** `discord.ts`, which is the sign-in |
| Administrator: bot state, load of the container | `apps/server/src/routes/admin.ts`, `sysload.ts`, `apps/web/src/pages/AdminSettings.tsx` |
| Texts (PL and EN, kept in step by TypeScript) | `apps/web/src/i18n.tsx` |
| Colours (variables in the dark and the light set) | `apps/web/src/styles.css` |

## How it works, in short

- Dates and times are stored as typed (`YYYY-MM-DD`, `HH:MM`), with no time zones: a session at 18:00 is at 18:00 for everybody.
- A participant of a session or a campaign is an account **or** a name typed in by hand (`user_id` is empty); the owner always has a participant row of their own. That is what later stages build on.
- The statistics are computed on request from the user's played sessions; nothing is stored.
- Someone else's data always answers 404, never 403. Everything that writes goes through the owner's checks in `diary.ts`.
- Deleting an account removes the user's own data and renames the user in what is shared (`deleted user`).
- **Every account has its own list of systems** (`systems.created_by`); there is no shared list. A new account starts with none and adds systems while creating a campaign or a session, or on `/systems`, where they can also be renamed and deleted (`POST`/`PUT`/`DELETE /api/systems`); a system in use cannot be deleted. Names are unique within one list, case-insensitive; two users may both have "D&D 5e". Migration 4 removed the starting list: whoever used one of its systems got their own copy. A canonical key to link a system with a Erpegownik template can be added later as a nullable column, with no change for existing data.
- **A session of a campaign that has a system always has that system.** The effective system is `COALESCE(campaign.system_id, session.system_id)` (list, filters, statistics); the server forces it on create and update, changing the system of a campaign copies it to its sessions, and migration 3 repaired the rows made before. Only a one-shot or a session of a campaign without a system picks its own, and the form shows the campaign's system read-only.
- Times are chosen in 5-minute steps (`step=300` on every time input); the server still accepts any `HH:MM`.
- A session is named **"Campaign: Session"** everywhere (`sessionName` in `ui.tsx`: lists, calendar cells); with no title only the campaign, a one-shot only its title, else *One-shot*. The line under the name is system, duration, number of people.
- **A group** (stage 2): an account joins a campaign through an invitation link and gets a row in `campaign_members`. A member **reads** the campaign and all its sessions (`access.ts`, one place) and changes nothing: every write still goes through the owner checks. Other people's data answers 404, also for a campaign or a session of somebody else's. The web app shows a read-only view (`SessionView`, `CampaignView`) when `mine` is false; forms offer only campaigns that are `mine`.
- **Open sessions** (stage 3, `routes/signups.ts`): the link is `sessions_log.signup_token`, the page is `/s/<token>` (works signed out, like `/p/<token>`; the visitor who has to sign in is sent back through `chronomancer.next`). `session_signups` holds the order; confirmed or waiting is derived from order and capacity by `rebalance()`, which every change goes through (a sign-up, a cancellation, a removal, a changed capacity in `PUT /api/sessions/:id`, an account deletion through `leaveAll`). A confirmed account is also a row of `session_participants`, so `access.ts` needs no new rule. The page behind the link shows numbers, never names; names go to the organiser only. `visibility` is `link` or, with the organiser's checkbox, `public`; `GET /api/open` lists the public planned sessions from today on, with their tokens, to anybody (a visitor gets no `own`, `mine` or `mySignups`, and never the names of those who signed up; rate limit by IP), and the page `/open` shows them, also signed out (the login screen links to it); signing up still needs an account. `GET /api/sessions/:id` returns `signup` (the organiser) and `mySignup`.
- **Export**: `ics.ts` builds the file (floating local times, CRLF, folding at 75 octets, `UID` from the session id); `routes/export.ts` serves one session and the planned ones, only what the user may see. `signups.tsx` has the Google Calendar link (`googleCalendarUrl`) and the panels.
- **Discord sign-in**: `discord.ts` (no `id_token`: the profile comes from `/users/@me`), `routes/discord.ts`, `accounts-oauth.ts` (the matching rules shared with Google), state cookie `chr_oauth` per provider path. Same rules as Google; setup in `deployment.md`.
- **Links are capabilities.** The invitation token and the poll token are stored as they are (the organiser has to see the link again); a guest's edit token is stored only as a hash. Invitation links expire after 14 days. `/p/<token>` works without signing in; with guests off it asks for a sign-in. A link that needs a sign-in is remembered in `sessionStorage` (`chronomancer.next`) and the shell takes the user there after the login.
- Closing a poll with a campaign makes a planned session of the campaign for the chosen date; the members see it everywhere a session shows (list, calendar, home).
- Notifications are rows in `notifications` (`channel` is `app`); `notify()` is the one place that writes them. The bell asks `/api/notifications/count` every minute and when the list is read.
- The accent is a muted yellow: `--accent` and `--accent-text` in both colour sets. A colour goes in as a variable, never as a hex in a rule.
- No inline scripts or styles (the CSP is `script-src 'self'`); the theme is `public/theme.js`.
- **Character sheets** (brought over from Charmancer, see [characters.md](characters.md), [rules.md](rules.md), [templates.md](templates.md), [export.md](export.md)). The rules that carried over unchanged: only what the user typed is stored and derived values are recalculated; a sheet is changed by its owner only (`owned()` in `routes/characters.ts`) and read as `access.ts` says (owner, administrator and GM read only, a player only name and picture, anyone else 404, never 403); saving the values is checked by `rev` (409 `card_changed`, no `rev` = unconditional); dice come from `packages/engine/src/dice.ts` only (`crypto.getRandomValues` with rejection sampling, never `Math.random`); the rules in it carry page numbers in [rules.md](rules.md) and a rule that is not in the book is a marked assumption; **RPG rules are never guessed**: ask the maintainer for the page of the book (*Księga Strażnika*, *Mag: Wstąpienie*) and give page numbers in the docs.
- **Two Discord things, one application.** `discord.ts` + `routes/discord.ts` are the *sign-in* (`DISCORD_CLIENT_ID` + `DISCORD_CLIENT_SECRET`); `dicebot.ts` + `routes/dicebot.ts` are the *dice bot* (`DISCORD_BOT_TOKEN`, REST messages, a queue per channel that obeys the rate-limit headers, `allowed_mentions: {parse: []}`, the token never reaches a log, an error, the database or a response). `GET /api/config` says `discordEnabled` (sign-in) and `diceBotEnabled` (bot). A user needs `users.discord_allowed` to roll on Discord (administrators always may). The usual mistake: the bot token pasted where the OAuth2 client secret belongs. **Per person:** `GET /api/account/discord/link` starts a link-only OAuth flow (scope `identify`, `OAuthPending.link` = the account's id, `returnTo` limited to `/account` or `/c/<id>`), comes back to the same callback as the sign-in, and keeps only the Discord id in `identities` (the token is thrown away, `email` is empty); `POST /api/account/discord/unlink` (409 `last_sign_in` for an account that has no other way in). The lists, the settings and every roll go through `DiceBotApi.guildsFor` / `access` (`dicebot.ts`, the computation in `discord-perms.ts`, answers kept 30 s): a person who is not a member, has no writable channel, or whom the bot cannot serve gets no server / no channel, and a roll then answers `discord_no_access` (the roll itself still counts). The author line of the embed comes from the member lookup, never from the browser.
- **Team dice** (`/teamdice`, public, in the top bar for everybody): `apps/server/src/teamdice.ts` (`Rooms`, all in memory: nothing is in the database) and `routes/teamdice.ts` (`POST /api/teamdice/join`, `POST /api/teamdice/roll`, `GET /api/teamdice/stream`, a Server-Sent Events stream with a `state` event on every connect, then `roll` and `members`); the page is `apps/web/src/pages/TeamDice.tsx`. **No nick.** A member is a ticket (a random token, kept in `sessionStorage`; sent in the body or the query) plus a character name (typed in the roller, up to 30 characters, may be empty, saved in `localStorage`, sent with `join` and with every roll) plus the account: the display name comes from the session on the server (never from the body) and a person with no display name is a guest. A roll is shown as *Character – guest* or *Character – account name* (`Name` in `TeamDice.tsx`). Display names are unique across accounts (`names.ts`, `nameKey`; `PATCH /api/auth/me` answers 409 `display_name_taken`), which is what stops a guest passing for a signed-in person. The systems of a room are `free`, `graal`, `coc7` and `mage` (`rollSystem`): every one is rolled by the engine (`rollDice`, `rollGraal`, `rollPercentile`, `rollPool`) with `app.rng`; a refused roll does not use up a place in the history and does not change the character; a character changed with a roll goes to the list of people at once. The limits and the error codes are at the top of `teamdice.ts`, each with a test. Closing the page cuts the stream, which must not throw the ticket away (`pagehide` in `Connected`). The bar is drawn for visitors too, but as `.guest-nav` (a visitor sees only the Team dice link): `.nav` is the member's menu, so the browser suites that wait for `.nav` still mean "signed in".
- **Mroczny Graal**: `packages/engine/src/graal.ts` (the dice: one Test die + Archetype dice + Graal dice, the 1s cancel the highest, `windRises`; as the request kind `graal` of the `RollRequest` union: `archetype` 0-10, `graal` 0-10, `windSix`; the result `GraalRollResult` carries a `label`; the team dice call `rollGraal` directly) and the sheet `templates/graal/` (`sheet.json` + `sheet.pl.json` + `sheet.en.json`, template `"roll": "graal"`). The sheet rolls: `roll: true` on the `<id>_now` fields gives `GraalButton` (`sheet/rolls.tsx`; the label is the `group.<id>` label), the Graal dice are chosen in `GraalBar` (`RollCtl.graal`, back to 0 after a roll), the Wind is read from the field `wind` (the validator wants one). The log draws a Graal roll as tiles (`GraalBody`, the `td-*` classes of the team dice), and next to "the Wind rises" is a button (`data-wind-raise`) that raises `wind` by one through the `wind` prop of `RollBar` and remembers it on the entry (`windRaised`, `RollCtl.markWindRaised`). A local roll is made in the browser, a Discord roll by the server (the browser's `windSix` is trusted: it only changes the owner's own roll). Its `levels` fields word their own boxes through `<id>.rating|level|placeholder|none|hidden` labels (`docs/en/templates.md`). Rules and pages: `docs/en/roadmap.md`, "Mroczny Graal: checked against the rulebook".
- **Client state**: `useAuth().systems` is the user's own list of systems of the diary; `useAuth().catalog` is the game systems that have sheet templates (`/api/catalog/systems`). Do not mix them up.

## What is done

Stages 1 to 3, stage 4 so far (friends, profiles that can be found by name, invitations addressed to friends, export of the user's data) of the [roadmap](roadmap.md): accounts (e-mail, Google, Discord), open sessions with sign-ups and a waiting list, the .ics export and the Google Calendar link, the diary, the calendar with busy times, the statistics, deleting an account, the administrator pages, invitations to a campaign, members with a read-only view, date polls with guest voting, announcements, in-app notifications, PL/EN, light and dark, the image, the Unraid template, the documentation; and stage 5, the character sheets with the dice, the dice bot, sheets in campaigns, export/import/print of a sheet.

Known limits of stage 2: a member's statistics count the whole history of the campaign, also from before they joined; the people a session lists besides the members are typed names only; a member's session uses the system of the campaign; one invitation link per campaign; no e-mail notifications; an account without a display name shows as *(no name)* in a poll (joining a campaign asks for a name, voting does not).

## Not verified from the sandbox

A real Docker host, a real Unraid, a real SMTP server, a real Google and a real Cloudflare tunnel are not reachable from the sandbox where the code is written. The code of mail and Google was checked on 2026-11-03 in the former Charmancer (the same code); the maintainer confirmed the Google sign-in on the real server of the former Chronomancer on 2026-11-13 (the case of an unconfirmed account has only run against a fake), the Discord sign-in on 2026-11-15; the mail is still untested there. **Never run for real:** the dice bot through this code (it ran for real in the former Charmancer on several servers), migration 9 on the maintainer's real database, the merged app on the real Unraid. The maintainer tests these and reports back.

## Checking a change

```
npm test
```

```
npm run typecheck -w @chronomancer/engine -w @chronomancer/server
```

```
node scripts/build.mjs
```

The web part cannot be type-checked in a sandbox without the React types: the build and `bash scripts/e2e/run.sh` are what check it (look at the screenshots). See [testing.md](testing.md).

## Releases

Every push to `main` is a release; batch related work into one push. Details: [releases.md](releases.md).

## Next

Stages 4 and 5 of the [roadmap](roadmap.md) are done; what comes next is up to the maintainer. The next step is his, outside the code: renaming the domain, the repository, the image, the container and the OAuth redirect addresses (a list is in [deployment.md](deployment.md#moving-over-from-charmancer)), and moving his 5 to 6 sheets over from Charmancer. Not yet run for real: migrations 7, 8 and 9 on the maintainer's database, a friend request and an invitation between two real accounts, the data download, a roll through the bot, and mail.
