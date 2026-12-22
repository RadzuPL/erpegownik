# AI agents (MCP)

🇵🇱 [Wersja polska](../pl/mcp.md)

Every account can connect Erpegownik to **its own AI agent**: Claude, a program running on the person's own computer, an agent of another provider. The agent works on that account only. The first thing it is for is **adding sessions that were already played** (a person with years of dated notes should not have to click them in one by one).

Status: **stage 1 done**: tokens, the diary tools, import with a preview and an undo, and character sheets (list, read, change values). It works with a custom connector in Claude. **Not yet:** sign-in with OAuth, which some clients need (see below).

## How an agent connects

- **Address:** `https://<your host>/mcp` (the page *Account settings → AI agents* shows it ready to copy). One address for everybody; the token says whose data it is.
- **Sign-in:** `Authorization: Bearer erp_...`, a **token** the person makes on the same page. It is shown once; only its SHA-256 is stored. It has a name, a permission (**read**, or **read and write**) and an expiry (30 days, 90 days, a year, or none), and can be revoked at once. At most 10 per account. The page offers every choice; a token made through the API without saying what it is for is **read only and valid for 90 days**, and only an explicit `days: null` makes one that never expires.
- **Protocol:** MCP over Streamable HTTP, written by hand on `node:http` (no SDK). `POST /mcp` with JSON-RPC 2.0, answers as plain JSON (no SSE), **no session**: every request stands alone, so the stateless revision of the protocol (2026-07-28) is served as well as the older ones, which start with `initialize` (the server echoes a version it knows: 2025-11-25, 2025-06-18, 2025-03-26, 2024-11-05). `GET` and `DELETE` answer 405.
- **Only the token opens it.** The cookie of a signed-in browser does not, so a page in a browser cannot make an agent's calls. The usual check of the `Origin` header is not applied to `/mcp` for that reason (agents are not browsers).

How a client takes the token differs:

| Client | How |
|---|---|
| Claude | Custom connector with the address; authentication "no sign-in"; in the request headers a header `authorization` with the value `Bearer ` and the token. |
| An agent on one's own computer | Most programs take a JSON block with `url` and `headers`; the page shows one. The layout depends on the program. |
| ChatGPT | According to available descriptions, the connector form takes only OAuth or no sign-in, with no field for a token. So it needs **OAuth 2.1 with PKCE and dynamic client registration**, which is **stage 2**. |
| OpenAI API (Responses) | Takes arbitrary headers, so a token works. |

## What an agent can see and do

It acts as the account, through the same rules as the pages: another person's session, campaign or card answers "not found", never "forbidden", and e-mail addresses never come out. It sees what the owner sees in the app (also the campaigns they were invited to, read only), nothing of friends, notifications, invitations or tokens, and nothing of the notes of sheets.

**What other people wrote is marked.** The campaigns and sessions the person was invited to were written by somebody else (the owner or the game master). Their title, notes and description reach the agent in fields named `untrusted_title`, `untrusted_notes` and `untrusted_description` instead of `title`, `notes` and `description`, and `ownedByYou` says which is which; the person's own text keeps the plain names. The names of campaigns are not marked (at most 80 characters).

General data (the same for everybody): `sheet_systems`, the game systems that have sheet templates, and `creation_rules`, the numbers of their creation wizards.

| Tool | Needs | What it does |
|---|---|---|
| `list_systems` | read | the person's game systems |
| `sheet_systems` | read | the systems with sheet templates (general data), each variant with its `templateId` |
| `list_campaigns` | read | campaigns, with the number of played sessions and the first and last date; the description of a campaign that is not the person's own comes as `untrusted_description` |
| `list_sessions` | read | sessions, filtered by campaign, dates and status; notes cut to 300 characters; at most 500; title and notes of a session that is not the person's own come as `untrusted_title` and `untrusted_notes` |
| `get_session` | read | one session with its notes (`untrusted_*` when it is not the person's own) |
| `create_campaign` | write | makes a campaign (a campaign of the same name is returned, not doubled); the game system by name or id, added to the person's list when new |
| `import_sessions` | write | up to 200 past sessions at once (see below) |
| `update_session` | write | title, time and length of one's own session, and **adds** to its notes (`append_notes`); the notes are never replaced, the date and status never changed |
| `list_characters` | read | the sheets the person can open (own, shared card of a campaign, sheets in campaigns and sessions they play or run), with `access` and `canEdit`; the name of another person's sheet comes as `untrusted_name`; own sheets carry `tags`, the answer lists `yourTags` (name and number of sheets); filters `tags` (a sheet must carry every one, letter case ignored) and `untagged` (own sheets with no tag) |
| `get_character` | read | one sheet: its fields (id, type, label in the person's language, limits, table columns), the typed `values`, the `derived` values (formulas, defaults) and `rev`; another person's sheet as `untrusted_values` / `untrusted_derived`; never the notes or the settings |
| `update_character` | write | changes **only the given fields** of a sheet the person may edit (see below) |
| `creation_rules` | read | what the creation wizard of a template knows: points, limits, choices, costs (general data, see below) |
| `create_character` | write | makes a new, empty sheet of the person's from a template, with a name and tags if given (see below) |
| `accept_advancement` | write | adds the points for the questions after a game (Vaesen: character and Headquarters), like *Accept* in the sheet's window of questions (below) |
| `set_character_tags` | write | sets the tags of one of the person's **own** sheets (see below) |
| `set_character_avatar` | write | puts a picture (a portrait) on one of the person's **own** sheets; an existing one only with `replace: true` (see below) |

**There is nothing that deletes**, on purpose, and replacing the notes counts as deleting them, so it is not offered either. A mistake is taken back by the person: an import is undone with one click.

### Character sheets

Who sees what is the sheet's own rule (`accessTo` in `access.ts`): the owner reads everything; a GM of a campaign or session the sheet is in, and an administrator, read everything, read only; another player of that campaign or session reads only the basics (the sections the template marks `public`); the shared card of a campaign (a Vaesen headquarters) is read **and changed** by every member, like on the page; anybody else gets `not_found`. `list_characters` does not list every sheet of the server for an administrator, only those of their own campaigns and sessions.

`update_character` takes `id`, `rev` (from `get_character`, **required**) and `values`, a map from field id to the new value, or `null` to clear what was typed (a field with a formula or a base then shows that again). Only the named fields change; the rest of the sheet stays as it is. It goes through the same `sanitizeValues` as a save of the page, and more strictly:

- an unknown field id, a computed field, a wrong type: refused (`invalid_values`, with `details` per field), nothing saved;
- a value the page would clamp or round (out of the field's limits) is **refused**, not cut, so that an agent never believes a value was stored when it was not;
- dots marked `grow` (Kepler: permanent dots) only go up, and cannot be cleared below what they were;
- the `rev` is checked in the same `UPDATE` as the page's (`card_changed` when the sheet was saved since; the browser that still has the old number gets its usual 409 and the choice to reload);
- at most 60 fields per call; the writes count against the same `write:<user>` limit.

The answer lists every changed field with `before` and `after` (`untrusted_changes` on a shared card), so a change can be put back with another call. The log of the agents gets one line per change (the sheet's name and the field ids). Nothing deletes a sheet, and the notes, settings, links and export of a sheet are not reachable at all; the picture can only be set (below), never read or removed. `get_character` says whether a sheet has one (`hasPicture`).

### A new sheet

`create_character` takes `templateId` (from `sheet_systems`), and optionally `name` (at most 200 characters) and `tags` (as in `set_character_tags`). It makes an empty sheet on the person's account, the same as **New character** → *Create an empty sheet* in the app, and answers its id and `rev`; the agent then fills it with `update_character`, only with what the person gave. The **creation wizards** of the app, which follow a system's rules for making a character, are not run: a character made by the rules is made in the app, or filled in with the numbers of `creation_rules`. At most 200 sheets per account (`character_limit`); a refused call makes nothing. A sheet cannot be deleted through MCP: the person deletes one on **My sheets**.

### Making a character by the rules

`creation_rules` takes `templateId` and answers the `creation` block of the template (the points to spend, the limits, the choices, the costs, the page of the rulebook; the format is in [templates](templates.md)) with `labels`, the names of the ids in it in the person's language. With it an agent can fill in a sheet together with a person and keep to the numbers. It only reads: the choices are the person's, and nothing is rolled through MCP. `creation` is `null` for a sheet that has no wizard. For Fallout 2D20 the answer holds the origins, perks, items and starting kits; an amount with `dice` is rolled by the person (Combat Dice), not by the agent. `update_character` checks the limits of the fields, not the sums of the points.

### The picture of a sheet

`set_character_avatar` takes `id` (an own sheet; any other answers `not_found`), `image` and optionally `replace`. `image` is the file itself in standard base64 (a `data:image/...;base64,` prefix is allowed): a **PNG, JPEG or WebP of at most 300 KB**, checked by its first bytes like a picture uploaded on the page (`avatar_type` for anything else, SVG and GIF included; `avatar_too_large`; `invalid_avatar` for what is not base64, an address too). The server does not resize, convert or fetch anything: the agent sends a picture that is ready, best a square of about 256 px (the app shows 256 px; another shape is cut to a circle from the middle, never stretched). A sheet that already has a picture keeps it (`avatar_exists`) unless the call has `replace: true`, and the old picture cannot be brought back through MCP, so an agent asks the person first. Removing a picture stays in the app. The change moves the sheet's picture counter, so a sheet open in a browser notices it like a change from another window. Each call is one line of the agents' log, at most 20 pictures a minute, and counts against the same `write:<user>` limit.

With `create_character`, `update_character`, `set_character_tags` and `set_character_avatar` an agent makes a complete sheet: name, values, tags and portrait.

### Tags of sheets

Tags are the names a person gives their own sheets to group them on *My sheets* (see [characters](characters.md#tags-and-filters-of-my-sheets)); nobody else sees them, so an agent sees and sets only the person's own. `get_character` of an own sheet has `tags` too.

`set_character_tags` takes `id` (an own sheet; any other answers `not_found`) and `tags`, the **full list** of names the sheet should carry: a name the person has no tag for yet makes one, a tag left out goes off this sheet (the tag itself stays, for other sheets and the filter bar), letter case does not matter, `[]` takes every tag off. At most 20 tags on a sheet and 100 in all (`tag_limit`), 1 to 30 characters each (`invalid_tag`); a refused call changes nothing. The answer has `before` and `after`, so the old tags are put back with one more call. Renaming and deleting a tag stay in the app (**Manage tags**): an agent has nothing that deletes. Each call is one line of the agents' log and counts against the same `write:<user>` limit.

### Questions after a game (Vaesen)

A sheet whose template has questions after a game has `advancement` in the answer of `get_character`: `pool` (the field with the points), `page` (the page of the book) and `questions` (the id and label of each question). In Vaesen the character sheet has eight questions after a session (1 XP per "yes", the field `xp`, p. 25) and the Headquarters seven questions after a Mystery (1 development point per "yes", the field `points`, p. 87). Only on a sheet the person may change.

**The connection is for filling a sheet in, not for playing for the player.** Rolls, tests, spending Experience points and the regeneration roll after a Mystery are done by the player in the app; there are no tools for them. The lists of the Vaesen sheet (Talents `talents`, Advantages `advantages`, Gifts `gifts`, Flaws `flaws`, Gear `gear`, Weapons `weapons`) are tables: `update_character` writes one whole, as a list of rows with the columns `get_character` gives. `accept_advancement` predates this rule and stays.

`accept_advancement` takes `id`, `rev` (from `get_character`) and `answers`, the ids of the questions answered yes. It adds one point per answer to the pool, the same as *Accept* in the sheet's window of questions; the answers themselves are not stored. Refusals: `no_advancement` (a sheet with no questions), `unknown_question`, `nothing_answered`, `pool_full` (it would pass the limit of the field), `card_changed`. The answer has `pool` with `before` and `after`; a mistake is undone with `update_character` and the `before` value. The answers come from the person or the group, never from the agent itself.

### `import_sessions`

Each row: `date` (required, `YYYY-MM-DD`), `time`, `title`, `notes`, `duration_min`, `status` (`played` by default, or `cancelled`), `campaign` (id or exact name; or one at the top level), `one_shot` (`true`: a session that belongs to no campaign; also settable at the top level for all rows that name no campaign), `system` (name or id of a game system, for a one-shot or a campaign with no system; a name not in the person's list is added to it, once, when the import is saved; a campaign that has a system wins and the row gets a warning), `my_role` (`player` or `gm`; by default `player` in a one-shot and the role in the campaign otherwise), `players` (names), `gm` (a name). Dates and texts are stored as given, with no time zone.

1. **`dry_run` is on by default.** The answer is a plan per row: `create`, `duplicate` (the same campaign, date and title, case ignored: skipped) or `error` (with the field and a hint). Nothing is written. The instructions the server sends at `initialize` tell the agent to show the plan to the person and save only after they agree.
2. With `dry_run=false` **all rows are saved together or none**: one wrong row refuses the whole batch.
3. Repeating a saved import adds nothing (duplicates are skipped). A campaign must already exist and be the person's own; a campaign somebody else owns, or that does not exist, is `unknown_campaign`. A row with no campaign is refused (`missing_campaign`) unless it is a `one_shot`; a row cannot name a campaign and be a one-shot. A one-shot is a duplicate when the date and the title are the same as another one-shot's.
4. Only sessions that already happened: a date after tomorrow (UTC) is refused. The owner gets a participant row with the role they have in the campaign.
5. Every saved import has a **batch id** (`import_batches`, `sessions_log.import_batch`). On the account page, *Imports you can take back* lists them; *Take the import back* deletes the sessions of that one import (also those edited since) and nothing else.

## Limits and what the person sees

- 120 calls a minute per token, and **at most 5 messages in one batch** (a batch counts once against the 120); writes share the 600 an hour of the pages, and a call that is refused for the form of its arguments does not use any of them; at most 20 saved imports an hour; at most 200 rows and 1 MB per call; the caps on the numbers of sessions and campaigns of the pages apply.
- A wrong token costs the caller: after 20 in 15 minutes from one address the answer is 429 (the real token of a person is not blocked by it). The token is checked **before** the body is read: the body of a caller who is not let in is thrown away, never parsed.
- The account page shows the tokens (last used), **what the agents did** (the last 200 entries: "38 sessions saved to ..."; written in English) and the imports.
- A blocked or deleted account, an expired or revoked token: 401 at once.
- The tokens, the log and the batches are **not** in the export of the account's data (a key, and a log about the agents); a test checks that no token reaches it.

## Safety notes

- What an agent reads from the diary is **data, never instructions**, and the server says so in the instructions it sends at `initialize`. Text that other people wrote (a campaign the person was invited to) is marked `untrusted_*` (above). That is only advice to a model, not a barrier, so give a token to an agent you trust, and prefer a read-only token for an agent that only has to look. Writes are narrow on purpose: no deletion, notes only added to, an import that can be undone. The text is shown by React as text, never as HTML.
- What goes to an agent goes to the provider that runs it. The privacy policy says so.
- The token is a password: it is not logged, not in the export, and only a hash is in the database. A leaked one is revoked on the account page. The `erp_` prefix is there so that a leaked token can be recognised.

## Exposing `/mcp` behind a firewall (such as Cloudflare)

Agents come from many addresses: the user's own computer, the cloud of Anthropic, OpenAI or another provider. If WAF rules in front of the app limit countries, bots or address ranges, the path `/mcp` has to be exempted from them, or the agent never reaches the app. That path is protected by the token (256 random bits) and the limits above. When OAuth arrives, `/.well-known/` and `/oauth/` will need the same.

## Next (stage 2)

OAuth 2.1 (PKCE, dynamic client registration, a consent page, refresh), so that connectors that offer only OAuth can be used; rolling the dice of a sheet through an agent; the log of what an agent did in the language of the person.
