# Privacy policy, terms and the cookie question

🇵🇱 [Wersja polska](../pl/legal.md)

The pages `/privacy` and `/terms` (public, in Polish and English) and the card that asks what the browser may keep. They exist because the instance is open to people the administrator does not know, and because Google asks an app that signs people in for a public privacy policy and terms of service.

**These texts are a drafted baseline, not legal advice.** They describe what the code does; the administrator is responsible for them being right for their instance. Read the list at the end before opening the instance to strangers.

## Where things are

| What | Where |
|---|---|
| The texts, both languages, as data | `apps/web/src/legal.ts` (`legalDoc(kind, lang, operator)`, `LEGAL_DATE`) |
| The pages | `apps/web/src/pages/Legal.tsx` (`Legal`, and `LegalNote`, the sentence under the sign-in and registration forms); routes `/privacy` and `/terms` in `PUBLIC_PAGES` in `App.tsx`; links in `SiteFooter` (`chrome.tsx`) |
| Who is the controller | `OPERATOR_NAME` and `CONTACT_EMAIL` (`config.ts`, `operator` in `GET /api/config`, `AppConfig.operator`). Empty is allowed: the pages then say so in a warning and write "the administrator of this instance". |
| The processors in section 4 of the policy | `PRIVACY_PROXY` and `PRIVACY_MAIL` (`processor()` in `config.ts`, `operator.proxy` and `operator.mail` in `GET /api/config`, `processorsPl` / `processorsEn` in `legal.ts`); `cloudflare` and `google` by default |
| The question about the browser's storage | `apps/web/src/consent.ts` (the store, `getPref` / `setPref`, `useConsent`), `cookies.tsx` (the card), `public/theme.js` (the theme, which runs before React and has its own copy of the rule) |

## What the browser may keep

Only what the service needs to do what the person asked is kept without asking: the cookies `erp_session` and `erp_oauth`, the record of the answer (`erpegownik.consent`, 12 months, then the question comes back) and some `sessionStorage` (`erpegownik.next`, the team dice ticket, the chosen tab of a sheet). Everything else is a **preference** and goes through `getPref` / `setPref`: the language, the theme, the recent rooms / character / system of the team dice, the roll log of a sheet, the key of a poll guest. Without the person's agreement (`level` `all`) these live in memory for as long as the page is open; nothing is written to `localStorage`. Agreeing writes what is in memory; declining deletes every `erpegownik.*` / `erpegownik:*` (and the old `chronomancer.*` ones) key except the record. Nothing is deleted before the person answers: an old roll log is hidden until then.

**A new thing in the browser's storage** is a preference unless the service cannot do what was asked without it. Preferences use `getPref` / `setPref` (never `localStorage` directly: `rg localStorage apps/web/src` must show `consent.ts` only, apart from the `read` / `write` helpers of `TeamDice.tsx`, which route to it); necessary things go in the list of the policy (section 7) as well.

The two answers are buttons of the same kind side by side, neither pushed; the footer link *Cookie settings* opens the card again; Escape closes a reopened card.

## Facts the texts rely on

Change the matching sentence in the same commit when one of these changes.

- Links to a read-only view of a sheet (`character_links`, migrations 23 and 24): made only by the owner on *My sheets* (**Share**), up to two per sheet. Each has a random token; anybody with the link, signed in or not, sees the real sheet read only, as a GM does (not the notes, the settings or the account name; **the picture of the character is shown**). An *always current* link keeps nothing but the token and shows the sheet as it is when opened; a *snapshot* link also keeps a copy of the typed values taken when it was made or last refreshed (the picture of a snapshot is the current one). The answers are limited per address and carry `noindex`. The owner refreshes a snapshot or turns a link off (the row is deleted); links also go with the sheet and with the account. The token is a key, so it is not in the data file. The sheet itself is in the file as before.
- Campaign roll log (`roll_log`, migration 25): a roll of a sheet whose settings name a campaign (and that the player did not keep local with the *To campaign* button) is made by the server and written with the campaign, the session of that campaign dated that day (or none: "outside a session"), the account (id and display name), the character's name, the request and the result, and the time. The people of the campaign (owner and members) read it; nobody else, administrators included. At most 300 rows per session (and per the "outside a session" group), none older than 180 days (`purgeRolls` in `routes/roll-log.ts`, at start and daily); deleted with the session and the campaign; with the account the name becomes `deleted user`; in the export (`partOf.rolls`).
- Marks of absence (`session_absences`): which sessions of a campaign the account was away from; the organiser and the person see them, they count nowhere else than in that person's statistics, they are in the export and go with the account or the session.
- The picture of an account (`user_avatars`, `users.avatar_at`, migration 22): uploaded by the person (cropped and shrunk to 256 px by the browser, PNG/JPEG/WebP, at most 300 KB, checked again by the server) or fetched once from Google (`picture` of the id_token) or Discord (the avatar hash of `/users/@me`): when the account is made by that sign-in, and when the person presses *Use my Google / Discord picture*. It is fetched only from `*.googleusercontent.com` and `cdn.discordapp.com` over https (`picture-import.ts`); no token is kept. It is shown to the people who also see the person's name (`mayViewAccount` in `access.ts`: themselves, an administrator, a friend or a pending request or invitation, one campaign or session, the organiser and the sign-ups), goes into the data file, and goes with the account.
- Stored for an account: e-mail, scrypt hash, display name, language, dates, `searchable`, `ui` (the height, in lines, of the text areas the person dragged: nothing else, and the server does not use it for anything); sessions hold a token hash, dates and the User-Agent (no IP); identities hold the provider's id and the e-mail (Google's name is never stored; scopes `openid email profile`, Discord `identify email`, and `identify` for linking).
- Shared card of a campaign (`campaign_shared_cards`, migration 27): a game master puts one of their own cards (the `shared` kind of its template: a headquarters) into a campaign; every member of that campaign then reads the whole card and may change its values (never the notes, settings, picture, links, export or deletion, which stay with the owner). The row holds the campaign, the kind, the card and the time, and goes with the campaign and with the card. It is taken out when the game master stops being one (leaves, is removed, becomes a player, hands the campaign over). In the export of a member as `partOf.sharedCards` (campaign, kind, name of the card and of its owner); the owner has the card itself among `cards`.
- Retention: sessions `SESSION_DAYS` (30), cleaned hourly; activation 24 h, reset 1 h, invitations 14 days; guest votes 30 days after a poll closes; campaign rolls 180 days (and 300 per session); read notifications 90 days; team dice rooms in memory only (empty 2 h, a person 5 min after the stream ends, last 100 rolls). `purgeExpired` in `routes/auth.ts`, `purge` in `routes/polls.ts`.
- AI agents (MCP): `api_tokens` (name, SHA-256 of the token, its first 10 characters, scope `read` or `write`, created, expires, last used; deleted with the account), `api_events` (what an agent wrote: tool and a short text, the last 200 per account, only the owner reads them), `import_batches` (one run of an import, with the sessions it made). The token itself is shown once and never stored; none of these tables is in the export of the data (a key, and the log is about the agents, not the person). The text an agent reads from the diary goes to the provider of that agent: the privacy text says so.
- Unconfirmed accounts: deleted after 7 days when the instance has e-mail.
- IP addresses: only in memory for rate limits (`security.ts`); the server log has errors with method and URL, sign-in failure reasons, and, with no SMTP, the recipient and subject of a mail.
- Who sees what: a player of the same campaign or session sees the basics of another player's sheet (the identity section only, never the rest or the notes); an administrator sees e-mails and sheets (not their notes) but no diary of others; a GM of a campaign or of a session sees the sheets pinned to the campaign or brought to the session (no notes) and may write announcements there (the GM of a campaign is its owner with the GM role there, or a member the owner gave that role; the GM of a session is its organiser with the GM role there, or an account the organiser names); a campaign can be handed over to a member who agrees, and then it, its sessions and polls belong to the new owner while the former owner stays in it as a player; visitors see numbers of open sessions, never names.
- Mail: activation and password reset only; the only picture is the logo inside the message.
- No analytics, ads, third-party scripts or fonts (Inter is served from `/fonts/`). The one outgoing request of the server that is not a mail, Discord or Google call is the update check (`UPDATE_CHECK`, `updates.ts`): an anonymous GET of the latest release of the repository from `api.github.com`, with the program's name and version and no user data. Not worth a sentence in the policy for that reason; if it ever carries anything about a person, it is.
- Minimum age 16 (the administrator may change it; the Polish age of digital consent is 16).

## Before you open an instance to strangers

The texts describe an instance in a typical setup and contain a few assumptions that every administrator should check for their own:

- **The service is free** (Terms, section 1).
- **Processors** (Policy, section 4): by default traffic goes through Cloudflare (the tunnel and the domain), and mail through Google's SMTP. If your instance sits behind another proxy or sends mail another way, set `PRIVACY_PROXY` and `PRIVACY_MAIL` (a provider's name, or `none`; see [configuration](configuration.md)).
- **Minimum age** is 16 (the Polish age of digital consent).
- **Backups**: the text says data "may stay in them for some time", with no period. If you keep backups for a set time, put it in.
- **Unconfirmed accounts** are deleted after 7 days (`purgeExpired`, `PENDING_DAYS` in `routes/auth.ts`, hourly), **only when the instance has e-mail**: without it an administrator activates accounts, so a waiting one is not dropped. The Policy's section 5 says 7 days; an instance with no mail should change that sentence.
- **The controller** (`OPERATOR_NAME`, `CONTACT_EMAIL`): a service open to strangers has to name one. In practice the full name (a pseudonym does not identify anybody) or the firm, and an address that is read. A home address is not needed.
- **The Terms are accepted** by using the service (a sentence under the forms), not by a checkbox. A checkbox with a stored date would be stronger evidence and a small migration.

Dates of the texts: `LEGAL_DATE` in `legal.ts` (2026-11-19). Change it with every change of meaning; people are told in the service of important changes.
