# Chronomancer: notes for an agent working on this repository

**New session? Read `docs/en/handover.md` next** (where everything is, what is done and open, how to check a change). The idea, the stages and the data model are in `docs/en/concept.md`, `roadmap.md` and `data-model.md`.

A self-hosted diary of tabletop RPG sessions (Node 22, TypeScript, React, SQLite): sessions and campaigns, an internal calendar with busy times, yearly statistics. A sibling of Charmancer (`https://github.com/RadzuPL/charmancer`), built the same way and looking the same, with a muted yellow accent. It runs as one container on the maintainer's Unraid server, published through a Cloudflare tunnel on its own subdomain. This file only holds what the code does not tell you and what already cost time.

## Working with the maintainer

- He writes Polish. Answer in Polish, conclusion first, then the details. Write the code, the commits and the docs in English, with the Polish docs next to the English ones (see "Documentation").
- Say what you verified and what you could not. A real Docker host, a real Unraid, a real SMTP server, a real Google and a real Cloudflare are not available from the sandbox: he tests those and reports back. Do not invent facts, logs or tool capabilities.
- Links as full `https://` URLs, commands in separate copy-ready code blocks, complete (no "add this after that"). Configuration steps with the exact names of the fields and buttons.
- He is often busy: do the work, do not ask for permission for things that are clearly part of the request, and keep step-by-step instructions to the next step.
- Never paste or store a password or a token. If you see one in something he pasted, tell him to change it.
- Do not describe how to authorise Docker against GHCR: the package is made public before the first installation.

## Releases: every push is one

- Every push to `main` tests, builds, starts and checks the image, publishes `ghcr.io/radzupl/chronomancer` and creates a GitHub release with the next patch number (`scripts/next_version.sh`). That includes a push that only changes docs. Batch related work into one push.
- `[minor]` or `[major]` bump those parts, but only when they end the commit **subject**. Never write those words at the end of a subject by accident (an agent session cannot delete tags or releases). The Monday 03:41 UTC schedule makes its own release. Details: `docs/en/releases.md`.
- Commit messages end with the attribution trailer your harness asks for. The text of a release is made from the commit messages (`scripts/release_notes.py`), so write the body of a commit for the person who reads the release: what changed and why it matters. Trailers are filtered out.
- CI is the only place where the Docker image is built and run. Watch a run with `gh run list -R RadzuPL/chronomancer --limit 1`; a failure is easiest to read in the annotations of the job.

## Checking a change before you push

```
npm test
```

```
npm run typecheck -w @chronomancer/server
```

```
node scripts/build.mjs
```

UI changes are checked in a real browser: `bash scripts/e2e/run.sh` (Playwright for Python, Chromium) saves screenshots to `/tmp/chronomancer-shots`; look at them, in dark and light and on a phone width. The web app cannot be type-checked in the sandbox (no React types): the build and the browser suites are what check it. If the npm registry is not reachable, the tools that happen to be installed globally are enough (`tsx` runs the tests, `esbuild` builds, `tsc` checks types; link the packages into `node_modules` by hand, it is git-ignored) and do not try to route around the block.

## Decisions that stand

- **Only what the user typed is stored.** Dates and times as typed (`YYYY-MM-DD`, `HH:MM`), no time zones. Statistics are computed on request, never stored.
- **A participant is an account or a name typed in by hand** (`session_participants`, `campaign_members`; `user_id` may be empty). The owner always has a row of their own. Stages 2 to 4 build on this, so do not turn it into a plain list of strings.
- **Someone else's data answers 404, never 403.** Everything that writes goes through the owner checks in `routes/diary.ts`. E-mail addresses go to administrators only.
- **Account deletion** (`POST /api/auth/delete-account`; a POST because DELETE has no body here): password accounts confirm with the password, Google-only ones (`NO_PASSWORD`) with their address; the last active administrator is refused (`last_admin`); the user's own data goes, the name in shared rows becomes `deleted user`.
- **Deleting a campaign** keeps its sessions as one-shots unless `?sessions=delete`. A system in use is not deleted (`in_use`). A session takes the system and the role of its campaign unless given.
- **No import from external calendars**, by decision (data safety). The export (.ics, a link to Google Calendar without OAuth) exists since stage 3: floating local times, no time zone.
- **A group (stage 2).** Reading is decided in one place, `access.ts` (`VISIBLE_SESSION`, `ROLE_IN_SESSION`, `MEMBER_CAMPAIGN`): the owner, a member of the campaign, an account listed as a participant. A member reads and changes nothing; every write still goes through the owner checks, and a stranger gets 404. Members are rows of `campaign_members` with `user_id` set (one per account, unique index). Invitation and poll tokens are **stored as they are on purpose** (the organiser must be able to show the link again; invitations expire after 14 days); a guest's edit token is only a hash (`X-Guest-Token`). Guest votes are purged 30 days after a poll closes. Notifications go through `notify()` only. `/p/<token>` is the one page that works without signing in; the link a signed-out user wanted is kept in `sessionStorage` (`chronomancer.next`) and the shell follows it after the login, so `Login` must not navigate by itself.
- **Open sessions (stage 3).** `sessions_log.signup_token` is the link (`/s/<token>`, works signed out, stored as it is like the other links); `session_signups` keeps the order and **everything goes through `rebalance()`** in `routes/signups.ts` (a sign-up, a cancellation, a removal, a changed capacity in `PUT /api/sessions/:id`, an account deletion via `leaveAll`): the first `capacity` rows are confirmed, the rest wait, and each change of place is a notification. A confirmed account is also a row of `session_participants`, which is how it sees the session; a waiting one has none. The page behind the link shows numbers, never names; the names go to the organiser only. `visibility` is `link`, or `public` when the organiser ticks the checkbox: `GET /api/open` lists the public, planned sessions from today on with their tokens, **for anybody, signed in or not** (page `/open`, menu *Zapisy*, and a link on the login screen; a visitor gets numbers and the organiser's chosen name, never the names of those who signed up, and no `own`, `mine` or `mySignups`; limited by IP when signed out). Signing up stays with accounts (`POST /api/open/:token/signup` answers 401 to a visitor); closing sign-ups sets `private` again and a new link starts as `link`. Accounts become participants by signing up or through a campaign, never by being typed in.
- **Sign in with Discord (stage 3)** (`discord.ts`, `routes/discord.ts`, `accounts-oauth.ts`): same rules as Google, in one shared `resolveUser`; the key is Discord's numeric id; no `id_token`, so the profile comes from `/users/@me` and `verified` must be true. The state cookie is `chr_oauth` with a path per provider and `OAuthStates` is keyed by provider. The maintainer confirmed it against a real Discord on 2026-11-15; the Developer Portal steps in `deployment.md` are still from memory. The usual failure is `invalid_client (HTTP 401)` from pasting the bot token instead of the OAuth2 client secret, which has nothing to do with the tunnel.
- **Friends and findable profiles (stage 4).** `users.searchable` is off by default and is refused without a display name (clearing the name turns it off); a search (`GET /api/friends/search`, 3 characters at least, 10 results) returns `id`, `name`, `relation` and never an e-mail address. A hidden profile answers `POST /api/friends/requests` with 404 like a missing one, unless that person already asked us (then it is agreed at once). A request needs a name of one's own. Declining, taking back and ending a friendship are the same `DELETE /api/friends/:id` and tell nobody. `areFriends()` gates addressed invitations: only a friend can be invited by name.
- **Invitations to a friend (stage 4)** (`routes/invitations.ts`, table `invitations`, migration 8): the owner of a campaign or of a *planned* session invites a friend; the invited person sees the name of the campaign or the date of the session and who asks, never the campaign or session itself (404 until accepted), and answers on *Sign-ups*. Accepting needs a display name and does what the link or a sign-up does: a `campaign_members` row (and `member_joined` to the owner) or a `session_participants` row (and `invitation_accepted`). It does not go through `rebalance()` and ignores `capacity`, which is about sign-ups by link. Declining and taking back tell nobody. A row dies with the friendship, the campaign, the session and the account, and is deleted when the person joins by the link.
- **Export of the user's data (stage 4)** (`user-export.ts`, `GET /api/account/export`): one JSON file, built on request, never stored. It must never hold what protects an account (the password hash, session, activation and reset tokens) nor what works as a key (invitation, poll and sign-up tokens, also inside the `data` of a notification: `userId`, `token` and `invitationId` are stripped), nor another account's e-mail address or id; other people are their chosen name. A new table with a user's data goes into it, and `user-export.test.ts` has the check for secrets. Raise `EXPORT_VERSION` when a field is renamed or removed. There is no import, on purpose.
- **Open registration**: an account is active only after the e-mailed link, an administrator pressing *Activate*, or Google confirming the address. With no SMTP the app works and the administrator activates accounts.
- **Sign in with Google** (`google.ts`, `oauth-state.ts`, `routes/google.ts`): optional, on when both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set; hand-written on `fetch` (authorization code + PKCE, no library). The key of an account is Google's `sub` (`identities`), never the e-mail. An existing account with the same *verified* address is linked; an unconfirmed (`pending`) one becomes active and its password is thrown away; a blocked one stays blocked. The secret, the code and the tokens never reach a log, an error or a response. This code is shared with Charmancer, where it was checked against a real Google on 2026-11-03; in Chronomancer the maintainer confirmed it on the real server on 2026-11-13, but the unconfirmed-account case has only run against a fake. Say so.
- No framework on the server (`node:http`) and no router or UI library in the web app, on purpose. The only runtime dependency is `nodemailer`, loaded lazily. The database is the built-in `node:sqlite`; all access is in `apps/server/src/db.ts`.
- Everything user-facing exists in Polish and English (`apps/web/src/i18n.tsx`, which TypeScript keeps in step).
- **Colours**: dark is the default in `:root`, light is `:root[data-theme='light']`; a colour goes in as a variable in both sets, never as a hex in a rule. The accent is a muted yellow: `--accent` for fills and borders, `--accent-text` where the accent is text (links, headings). Both were checked for contrast. Charts: one series, one colour, no legend, bars at most 24 px wide, values on hover and focus (`data-tip`), the data also as a table.
- **The top bar** (`chrome.tsx`) is copied from Charmancer: the name in a frame at the right edge, the theme button cycling automatic, light, dark, the language switch. Do not set a height on those three controls (one flex row, `align-items: stretch`). The footer is `Chronomancer <version> · by Radzu`. **The menu is grouped** (`NavMenu` for *Sessions* and *Planner*, `UserMenu` for the name, one `useDropdown` for closing, Escape and the arrow keys): the group buttons keep the `.nav` class on the container (the e2e suites wait for it) and are lit while the page belongs to the group; the account pages (`/account`, `/systems`) and the administrator pages (`/admin/users`, `/admin/settings`) have a tab bar each (`subnav.tsx`). A new page goes into a group and into the right tab bar, not into the top level. *Sign-ups* has *My sign-ups* on top: `mySignups` in `GET /api/open` (empty for a visitor). Above it, *Invitations* (`GET /api/invitations`): what friends addressed to you and you have not answered.

## Invariants

- No inline scripts or styles: the CSP is `script-src 'self'`. State-changing requests must be JSON and a foreign `Origin` is refused. The one exception is `GET /api/auth/google/callback`, protected by a `state` that must equal the `cm_oauth` cookie.
- Everything that comes in is checked (`validate.ts`). Anything user-controlled is rendered by React, never as HTML.
- Tokens (activation, reset, session) are stored only as SHA-256 hashes, passwords with scrypt. Sign-up and "forgot password" answer the same whether or not the address exists.
- Database changes are a new entry at the end of `MIGRATIONS` in `apps/server/src/db.ts`, never an edit of an old one.
- `unraid/chronomancer.xml`, the command in `docs/*/deployment.md` that creates it, and the variables in `config.ts` and the tables in `docs/*/configuration.md` must agree; `apps/server/test/docs.test.ts` fails when they do not.

## Gotchas that already bit

- A block comment containing `*/` (for example a path like `docs/*/x.md`) ends the comment early.
- `pkill -f 'node dist/server.mjs'` also matches the shell that contains that text and kills it. Kill by pid, or use `pkill -x node`.
- Tests that log in as the admin more than a few times hit the per-account login limit: log in once per suite. A test that registers many users from one address hits the registration limit: the test clients send distinct `X-Forwarded-For` values with `TRUST_PROXY` on.
- Chromium reports expected 4xx answers (a 403 for an inactive account) as console errors; filter those in browser tests. The CSP also blocks `wait_for_function` with a string in Playwright: use `expect(locator)`.
- The smoke test and the e2e suites write to the admin's diary: run them against a fresh instance.
- A CSS `1fr` grid column grows to the width of a wide table inside it: use `minmax(0, 1fr)`. A `.btn-row .btn` is `flex: 1`; buttons that should keep their size need `.sm` or `.btn-row.inline`.

## Documentation

A feature is not done until it is in `docs/en/` and `docs/pl/` and, when a user can see it, in the feature table of the single bilingual `README.md`, and, when an environment variable changes, in `unraid/chronomancer.xml`, the command in the deployment docs, `.env.example` and the tables of `docs/*/configuration.md`.
