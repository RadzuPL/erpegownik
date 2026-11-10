# Tests: what exists and how to run it

🇵🇱 [Wersja polska](../pl/testing.md)

This page explains every kind of check in the repository, so that a new session (or a person) knows what each file is for. Nothing here is shipped: the image contains only the built app.

| Layer | Where | Run by | Blocks a release? |
|---|---|---|---|
| Unit and API tests | `apps/server/test/` | `npm test`, CI | yes |
| Type checks | `tsc` in each package | CI, `npm run typecheck -w <package>` | server: yes; web: no (informational) |
| Smoke test of the image | `scripts/smoke_test.sh`, `scripts/smoke_test.mjs` | CI, before publishing | yes |
| Browser suites | `scripts/e2e/` | by hand, in a sandbox with Chromium | no |

## Unit and API tests (`npm test`)

Plain `node:test`, run with `tsx`. No browser and no network. The whole server is started on a random port with a real SQLite file in a temporary folder and a mailer that only records what it would send. `helpers.ts` starts the app and gives test clients with their own fake IP.

- `api.test.ts`: accounts, the diary (systems, campaigns, sessions), the busy times, isolation between users (another user's data answers 404), validation, deleting an account (and the last administrator), static files and hardening.
- `groups.test.ts`: stage 2: strangers see nothing (404), invitation, claiming a typed name, a read-only member, statistics of a member, saving the form keeps the members, notifications, announcements, renewing a link, leaving and removing, a deleted account; polls (conflicts with the calendar, account and guest votes with the edit token, guests off, closing creates the session and notifies, the purge after 30 days).
- `stats.test.ts`: the yearly statistics against dates whose weekdays were worked out by hand.
- `migrations.test.ts`: the migrations run on an empty database and again without change.

## Type checks

```
npm run typecheck -w @chronomancer/server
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

It builds, starts the server on port 8099 with a fresh database in a temporary folder and a random admin password, then runs `shots.py` (seeds a year of sessions and saves screenshots of every page, desktop and phone, dark and light, to `/tmp/chronomancer-shots`; look at them) `flow.py` and `group.py` (stage 2 with three browsers: the organiser, a member who arrives through an invitation link and a guest on a phone width; invitation, joining, the read-only views, announcements and the bell, a poll voted by an account and by a guest, closing it, leaving). `flow.py` clicks through adding, editing and deleting a session, a campaign, busy times, the quick "it took place" action and deleting an account, and fails on a console error). Read the screenshots, do not only trust the exit code.
