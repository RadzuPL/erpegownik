# Erpegownik: notes for an agent working on this repository

**New session? Read `docs/en/handover.md` next** (where everything is, what is done and open, how to check a change), then the note in `docs/agent/` for the area you are about to change (table under "Decisions that stand"): the detailed decisions live there, so that this file stays small enough to load. The idea, the stages and the data model are in `docs/en/concept.md`, `roadmap.md` and `data-model.md`. Do not load the rulebooks to continue: every rule taken from them, with its page, is in the tables of `docs/en/rules.md`.

A self-hosted toolkit for tabletop RPG groups (Node 22, TypeScript, React, SQLite): a diary of sessions and campaigns with an internal calendar, date polls, open sign-ups and yearly statistics, and character sheets (Call of Cthulhu 7th ed., World of Darkness with Mage: The Ascension, Mroczny Graal with fan sheets, Tajemnice Pętli and Powodzi, Vaesen, OBSCURE, Delta Green, and the homebrews Kepler and Iron Angels; `templates/`) with dice that can post to Discord, and team dice rooms. It is two former apps merged: the session diary **Chronomancer** (the base of this code) and the character-sheet manager **Charmancer** (its code lives on as `packages/engine`, `templates/` and the `characters`, `dicebot`, `campaign-cards` parts; the old repository is archived). The look is the family's, with a muted yellow accent. Datamancer and Melomancer are separate apps. It runs as one container on the maintainer's Unraid server, published through a Cloudflare tunnel on its own subdomain. This file only holds what the code does not tell you and what already cost time.

## Names: what is renamed and what is not

The merge renamed what **people see** to *Erpegownik* (UI, e-mails, the footer, the title, the Discord embed footer, the `.ics` and export file names, the formats `erpegownik-export` and `erpegownik-card`). On 2026-11-16 the maintainer renamed the repository to `RadzuPL/erpegownik` and the deployment followed: the image `ghcr.io/radzupl/erpegownik` (a new GHCR package: it has to be made public once, and the old `chronomancer` image no longer gets releases), the Unraid template `unraid/erpegownik.xml`, the container, the example domain. On 2026-11-17 the maintainer had the **browser-side names** renamed too (everybody is logged out once and the saved settings were dropped, which he accepted because he was the only user): the cookies are `erp_session` / `erp_oauth`, the localStorage and sessionStorage keys `erpegownik.*` / `erpegownik:*`, the theme handle `ErpegownikTheme`; the consent module still sweeps the old `chronomancer.*` keys when somebody declines. What still says `chronomancer` is **on purpose**, and invisible to people: the database file `chronomancer.sqlite`, the package scope `@chronomancer/*`, the test host `chronomancer.test`. Do not rename those on your own: a renamed database file is an empty database. Card files written under the old name (`charmancer-card`) are still read (`CARD_FILE_LEGACY_FORMATS`); nothing writes them.

## Working with the maintainer

- He writes Polish. Answer in Polish, conclusion first, then the details. Write the code, the commits and the docs in English, with the Polish docs next to the English ones (see "Documentation").
- Say what you verified and what you could not. A real Docker host, a real Unraid, a real SMTP server, a real Google and a real Cloudflare are not available from the sandbox: he tests those and reports back. Do not invent facts, logs or tool capabilities.
- Links as full `https://` URLs, commands in separate copy-ready code blocks, complete (no "add this after that"). Configuration steps with the exact names of the fields and buttons.
- **RPG rules are never guessed.** The rules come from the Polish books he supplies: *Księga Strażnika* (Call of Cthulhu 7th edition) and the handbook *Mag: Wstąpienie* (Mage: The Ascension). When a rule is unclear, say which page you need, or read it from the PDF if he attached it, and give the page numbers in the docs (`docs/*/rules.md`). He plays with the book, so a page number is what lets him check you.
- He is often busy: do the work, do not ask for permission for things that are clearly part of the request, and keep step-by-step instructions to the next step.
- Never paste or store a password or a token. If you see one in something he pasted, tell him to change it.
- Do not describe how to authorise Docker against GHCR: the package is made public before the first installation.

## Releases: every push is one

- Every push to `main` tests, builds, starts and checks the image, publishes `ghcr.io/radzupl/erpegownik` and creates a GitHub release with the next patch number (`scripts/next_version.sh`). That includes a push that only changes docs. Batch related work into one push.
- `[minor]` or `[major]` bump those parts, but only when they end the commit **subject**. Never write those words at the end of a subject by accident (an agent session cannot delete tags or releases). The Monday 03:41 UTC schedule makes its own release, which raises the last number like a push (until 2026-12-07 it raised the middle one). Details: `docs/en/releases.md`.
- Commit messages end with the attribution trailer your harness asks for. The text of a release is made from the commit messages (`scripts/release_notes.py`), so write the body of a commit for the person who reads the release: what changed and why it matters. Trailers are filtered out.
- CI is the only place where the Docker image is built and run. Watch a run with `gh run list -R RadzuPL/erpegownik --limit 1`; a failure is easiest to read in the annotations of the job.

## Checking a change before you push

```
npm test
```

```
npm run typecheck -w @chronomancer/engine -w @chronomancer/server
```

```
node scripts/build.mjs
```

UI changes are checked in a real browser: `bash scripts/e2e/run.sh` (Playwright for Python, Chromium) saves screenshots to `/tmp/chronomancer-shots`; look at them, in dark and light and on a phone width. The web app cannot be type-checked in the sandbox (no React types): the build and the browser suites are what check it. If the npm registry is not reachable, the tools that happen to be installed globally are enough (`tsx` runs the tests, `esbuild` builds, `tsc` checks types; link the packages into `node_modules` by hand, it is git-ignored) and do not try to route around the block.

## Decisions that stand

The decisions that hold everywhere are below. Everything about one area is in its note in `docs/agent/` (English, like this file): read it before you change that area, and write a new decision there, not here.

- **Only what the user typed is stored.** Dates and times as typed (`YYYY-MM-DD`, `HH:MM`), no time zones. Statistics are computed on request, never stored.
- **A participant is an account or a name typed in by hand** (`session_participants`, `campaign_members`; `user_id` may be empty). The owner always has a row of their own. Stages 2 to 4 build on this, so do not turn it into a plain list of strings.
- **Someone else's data answers 404, never 403.** Everything that writes goes through the owner checks in `routes/diary.ts`. E-mail addresses go to administrators only.
- **Reading is decided in one place**, `apps/server/src/access.ts` (`VISIBLE_SESSION`, `COUNTED_SESSION`, `ROLE_IN_SESSION`, `MEMBER_CAMPAIGN`, `accessTo` for sheets); every write goes through the owner checks of its route. A new reader or writer goes through these, never around them.
- **Character sheets are data** (`templates/<system>/`: JSON structure, a label file per language, formulas in a small safe expression language, a rule module in code only for what a formula cannot say; never `eval`). The engine is `packages/engine`, shared by the browser and the server. Derived values are recalculated, never stored. When a template renames or removes a field id, raise its `version`.
- **Dice come from `packages/engine/src/dice.ts` only** (`crypto.getRandomValues` with rejection sampling, never `Math.random`). A roll that others see (Discord, a campaign log) is made by the server.
- No framework on the server (`node:http`) and no router or UI library in the web app, on purpose. The only runtime dependency is `nodemailer`, loaded lazily. The database is the built-in `node:sqlite`; all access is in `apps/server/src/db.ts`.
- Everything user-facing exists in Polish and English (`apps/web/src/i18n.tsx`, which TypeScript keeps in step).

| Area | Note | What is in it |
|---|---|---|
| Accounts, diary, groups, MCP | [docs/agent/accounts-and-groups.md](docs/agent/accounts-and-groups.md) | deleting accounts and campaigns, groups, open sessions and `rebalance()`, Discord and Google sign-in, friends, the friend link, invitations, the user export, e-mails, the AI agents door (MCP), two limits on a session, absence, handing a campaign over and the GM role, announcements, open registration, account pictures |
| The web app | [docs/agent/web-ui.md](docs/agent/web-ui.md) | the start page and the news, consent and the legal pages, tabs and unsaved forms, hint bubbles and lists of people, sticky bars, admin pages, client state, logo and font, colours, the top bar and the menu |
| Sheets, dice, Discord | [docs/agent/sheets-and-dice.md](docs/agent/sheets-and-dice.md) | saving with `rev`, who sees a sheet, the dice, the Discord dice bot and webhooks, the roll logs (sheet and campaign), settings, tooltips, pictures, share links, export and import, print, sending a copy, team dice rooms |
| Game systems | [docs/agent/game-systems.md](docs/agent/game-systems.md) | what is not built yet, Mage, Mroczny Graal and its fan sheets, Vaesen and shared cards, OBSCURE, Kepler, Iron Angels, Tajemnice Pętli and Powodzi |

## Reading his rulebooks

- They are scans with an OCR text layer. The PDF page numbers equal the printed ones. Extract text with `pdftotext`; where a page has two columns or a table, text comes out interleaved or skewed: render the page (`pdftoppm -r 130`) and read it as an image. Quick-reference pages near the end of a creation chapter (Mage pp. 138-139, Call of Cthulhu p. 38) summarise most rules.
- Use the books for names, numbers and page references only. Copy none of their prose, descriptive text or artwork into the repository.
- A character sheet printed in the book is the best source of the field list and the Polish names; English names are not in these books, so say in the docs that they are standard terms from memory.

## Invariants

- No inline scripts or styles: the CSP is `script-src 'self'`. State-changing requests must be JSON and a foreign `Origin` is refused. The one exception is `GET /api/auth/google/callback`, protected by a `state` that must equal the `erp_oauth` cookie.
- Everything that comes in is checked (`validate.ts`). Anything user-controlled is rendered by React, never as HTML.
- Tokens (activation, reset, session) are stored only as SHA-256 hashes, passwords with scrypt. Sign-up and "forgot password" answer the same whether or not the address exists.
- Database changes are a new entry at the end of `MIGRATIONS` in `apps/server/src/db.ts`, never an edit of an old one.
- `unraid/erpegownik.xml`, the command in `docs/*/deployment.md` that creates it, and the variables in `config.ts` and the tables in `docs/*/configuration.md` must agree; `apps/server/test/docs.test.ts` fails when they do not.

## Gotchas that already bit

- **A merge from a local clone of another repository can be weeks behind it.** The first merge of Charmancer was taken from a stale clone and left out the team dice and the whole Mroczny Graal system (the maintainer found it by importing a Graal card: `unknown_template`). Run `git fetch` and compare `HEAD` with `origin/main` before copying anything from a sibling repository.
- A block comment containing `*/` (for example a path like `docs/*/x.md`) ends the comment early.
- `pkill -f 'node dist/server.mjs'` also matches the shell that contains that text and kills it. Kill by pid, or use `pkill -x node`.
- Tests that log in as the admin more than a few times hit the per-account login limit: log in once per suite. A test that registers many users from one address hits the registration limit: the test clients send distinct `X-Forwarded-For` values with `TRUST_PROXY` on.
- Chromium reports expected 4xx answers (a 403 for an inactive account) as console errors; filter those in browser tests. The CSP also blocks `wait_for_function` with a string in Playwright: use `expect(locator)`.
- The smoke test and the e2e suites write to the admin's diary: run them against a fresh instance.
- The CSP has `img-src 'self' data:`: a picture chosen by the user cannot be decoded through a `blob:` address in an `<img>`. Use `createImageBitmap(file)` (`sheet/avatar.tsx`).
- Browser tests that script the dice replace `crypto.getRandomValues` for a 128-word `Uint32Array` (the buffer of `createRng`): put every value the page will draw into one queue before the first roll of that page load, because the buffer is filled once.
- A controlled checkbox in a browser suite (its state changes only after the save answers): Playwright's `check()` and `uncheck()` fail with "did not change its state"; use `click()`. A list that a `<select>` fills after it appears needs a wait for the option, not for the select (`discord.py` once flaked on that).
- A `scroll` event can arrive just after the `mouseover` that starts a tooltip (Playwright's `hover()` scrolls first): the layer checks `:hover` when its timer fires and does not cancel a pending bubble on scroll.
- A response sent before the request body was read can reset the connection: oversized bodies are read and discarded (up to a limit) before the 413 goes out.
- The CSS class `num` once right-aligned labels because a table rule used the same name: scope table helpers to `td.num`. When merging stylesheets, a block whose selector already exists can still be an *override that comes later* (`.card-item { flex-wrap: wrap; }` was lost that way once and made the sheet list scroll sideways on a phone).
- The `cards.py` e2e suite needs `TEMPLATES_DIR` (`run.sh` sets it) and gives the second account a display name (joining a campaign asks for one).
- A CSS `1fr` grid column grows to the width of a wide table inside it: use `minmax(0, 1fr)`. A `.btn-row .btn` is `flex: 1`; buttons that should keep their size need `.sm` or `.btn-row.inline`.

## Documentation

This file holds only what applies everywhere; a decision about one area goes into its note in `docs/agent/`. Keep this file under about 25 KB: a much bigger one is not loaded whole by a new session.

Rules taken from a book go into the verification tables of `docs/*/rules.md` with their page numbers. A feature is not done until it is in `docs/en/` and `docs/pl/` and, when a user can see it, in the feature table of the single bilingual `README.md`, and, when an environment variable changes, in `unraid/erpegownik.xml`, the command in the deployment docs, `.env.example` and the tables of `docs/*/configuration.md`.
