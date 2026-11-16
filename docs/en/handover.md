# Project summary: how to start a new session

🇵🇱 [Wersja polska](../pl/handover.md)

## What it is

Chronomancer is a self-hosted diary of tabletop RPG sessions: the user keeps their sessions and campaigns, an internal calendar with busy times, and gets yearly statistics (sessions, hours, systems, campaigns, averages). It is a sibling of Charmancer (same stack, look and deployment). The idea, the stages and the data model are in [concept.md](concept.md), [roadmap.md](roadmap.md) and [data-model.md](data-model.md).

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
| Texts (PL and EN, kept in step by TypeScript) | `apps/web/src/i18n.tsx` |
| Colours (variables in the dark and the light set) | `apps/web/src/styles.css` |

## How it works, in short

- Dates and times are stored as typed (`YYYY-MM-DD`, `HH:MM`), with no time zones: a session at 18:00 is at 18:00 for everybody.
- A participant of a session or a campaign is an account **or** a name typed in by hand (`user_id` is empty); the owner always has a participant row of their own. That is what later stages build on.
- The statistics are computed on request from the user's played sessions; nothing is stored.
- Someone else's data always answers 404, never 403. Everything that writes goes through the owner's checks in `diary.ts`.
- Deleting an account removes the user's own data and renames the user in what is shared (`deleted user`).
- **Every account has its own list of systems** (`systems.created_by`); there is no shared list. A new account starts with none and adds systems while creating a campaign or a session, or on `/systems`, where they can also be renamed and deleted (`POST`/`PUT`/`DELETE /api/systems`); a system in use cannot be deleted. Names are unique within one list, case-insensitive; two users may both have "D&D 5e". Migration 4 removed the starting list: whoever used one of its systems got their own copy. A canonical key to link a system with a Charmancer template can be added later as a nullable column, with no change for existing data.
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

## What is done

Stages 1 to 3 and stage 4 so far (friends, profiles that can be found by name, invitations addressed to friends, export of the user's data) of the [roadmap](roadmap.md): accounts (e-mail, Google, Discord), open sessions with sign-ups and a waiting list, the .ics export and the Google Calendar link, the diary, the calendar with busy times, the statistics, deleting an account, the administrator pages, invitations to a campaign, members with a read-only view, date polls with guest voting, announcements, in-app notifications, PL/EN, light and dark, the image, the Unraid template, the documentation.

Known limits of stage 2: a member's statistics count the whole history of the campaign, also from before they joined; the people a session lists besides the members are typed names only; a member's session uses the system of the campaign; one invitation link per campaign; no e-mail notifications; an account without a display name shows as *(no name)* in a poll (joining a campaign asks for a name, voting does not).

## Not verified from the sandbox

A real Docker host, a real Unraid, a real SMTP server, a real Google and a real Cloudflare tunnel are not reachable from the sandbox where the code is written. The code of mail and Google is shared with Charmancer, where both were checked on 2026-11-03. In Chronomancer itself the maintainer confirmed the Google sign-in on the real server on 2026-11-13 (the case of an unconfirmed account has only run against a fake); the mail is still untested there, and the Discord sign-in was confirmed on the real server on 2026-11-15. The maintainer tests these and reports back.

## Checking a change

```
npm test
```

```
npm run typecheck -w @chronomancer/server
```

```
node scripts/build.mjs
```

The web part cannot be type-checked in a sandbox without the React types: the build and `bash scripts/e2e/run.sh` are what check it (look at the screenshots). See [testing.md](testing.md).

## Releases

Every push to `main` is a release; batch related work into one push. Details: [releases.md](releases.md).

## Next

Stage 4 of the [roadmap](roadmap.md) is done; what comes next is up to the maintainer. Not yet run for real: migrations 7 and 8 on the maintainer's database, a friend request and an invitation between two real accounts, the data download, and mail.
