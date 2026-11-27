# AI agents (MCP)

🇵🇱 [Wersja polska](../pl/mcp.md)

Every account can connect Erpegownik to **its own AI agent**: Claude, a program running on the person's own computer, an agent of another provider. The agent works on that account only. The first thing it is for is **adding sessions that were already played** (a person with years of dated notes should not have to click them in one by one).

Status: **stage 1 built** (tokens, the diary tools, import with a preview and an undo). **Not yet:** sign-in with OAuth, which some clients need (see below), and reading character sheets. Nothing here has been tried against a real Claude, ChatGPT or Cloudflare yet; it is tested against a plain HTTP client (`apps/server/test/mcp.test.ts`, `apps/server/test/mcp-hardening.test.ts`, `scripts/e2e/agents.py`).

## How an agent connects

- **Address:** `https://<your host>/mcp` (the page *Account settings → AI agents* shows it ready to copy). One address for everybody; the token says whose data it is.
- **Sign-in:** `Authorization: Bearer erp_...`, a **token** the person makes on the same page. It is shown once; only its SHA-256 is stored. It has a name, a permission (**read**, or **read and write**) and an expiry (30 days, 90 days, a year, or none), and can be revoked at once. At most 10 per account. The page offers every choice; a token made through the API without saying what it is for is **read only and valid for 90 days**, and only an explicit `days: null` makes one that never expires.
- **Protocol:** MCP over Streamable HTTP, written by hand on `node:http` (no SDK). `POST /mcp` with JSON-RPC 2.0, answers as plain JSON (no SSE), **no session**: every request stands alone, so the stateless revision of the protocol (2026-07-28) is served as well as the older ones, which start with `initialize` (the server echoes a version it knows: 2025-11-25, 2025-06-18, 2025-03-26, 2024-11-05). `GET` and `DELETE` answer 405. The 2026-07-28 behaviour was read from its changelog, not tried against a client.
- **Only the token opens it.** The cookie of a signed-in browser does not, so a page in a browser cannot make an agent's calls. The usual check of the `Origin` header is not applied to `/mcp` for that reason (agents are not browsers).

How a client takes the token differs:

| Client | How |
|---|---|
| Claude | Custom connector with the address; authentication "no sign-in"; in the request headers a header `authorization` with the value `Bearer ` and the token (this is how the maintainer's other connectors are added). |
| An agent on one's own computer | Most programs take a JSON block with `url` and `headers`; the page shows one. The layout depends on the program. |
| ChatGPT | According to the descriptions of third parties (not tried by us), the connector form takes only OAuth or no sign-in, with no field for a token. So it needs **OAuth 2.1 with PKCE and dynamic client registration**, which is **stage 2**. |
| OpenAI API (Responses) | Takes arbitrary headers, so a token works. |

## What an agent can see and do

It acts as the account, through the same rules as the pages: another person's session, campaign or card answers "not found", never "forbidden", and e-mail addresses never come out. It sees what the owner sees in the app (also the campaigns they were invited to, read only), nothing of friends, notifications, invitations or tokens, and nothing of the notes of sheets.

**What other people wrote is marked.** The campaigns and sessions the person was invited to were written by somebody else (the owner or the game master). Their title, notes and description reach the agent in fields named `untrusted_title`, `untrusted_notes` and `untrusted_description` instead of `title`, `notes` and `description`, and `ownedByYou` says which is which; the person's own text keeps the plain names. The names of campaigns are not marked (at most 80 characters).

General data (the same for everybody): `sheet_systems`, the game systems that have sheet templates.

| Tool | Needs | What it does |
|---|---|---|
| `list_systems` | read | the person's game systems |
| `sheet_systems` | read | the systems with sheet templates (general data) |
| `list_campaigns` | read | campaigns, with the number of played sessions and the first and last date; the description of a campaign that is not the person's own comes as `untrusted_description` |
| `list_sessions` | read | sessions, filtered by campaign, dates and status; notes cut to 300 characters; at most 500; title and notes of a session that is not the person's own come as `untrusted_title` and `untrusted_notes` |
| `get_session` | read | one session with its notes (`untrusted_*` when it is not the person's own) |
| `create_campaign` | write | makes a campaign (a campaign of the same name is returned, not doubled); the game system by name or id, added to the person's list when new |
| `import_sessions` | write | up to 200 past sessions at once (see below) |
| `update_session` | write | title, time and length of one's own session, and **adds** to its notes (`append_notes`); the notes are never replaced, the date and status never changed |

**There is nothing that deletes**, on purpose, and replacing the notes counts as deleting them, so it is not offered either. A mistake is taken back by the person: an import is undone with one click.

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

## Exposing `/mcp` (Cloudflare)

The maintainer's earlier connectors are open only to the address range of Anthropic (rules 1 and 5 of the zone, see his notes in Outline, collection *Cloudflare*). That does not fit here: an agent on someone's own computer, or one of OpenAI, comes from another address, and the zone's rule 2 (only PL and GB) and rule 3 (bots) would stop it before it reached the app. So **the path `/mcp` of the Erpegownik host is let through from everywhere**; the protection is the token (256 random bits) and the limits above. Rule 5 is not touched. When OAuth comes, `/.well-known/` and `/oauth/` need the same. The exact expression is written when it is put into the zone, from the state of the panel at that time. Not tried through the real tunnel.

## Next (stage 2)

OAuth 2.1 (PKCE, dynamic client registration, a consent page, refresh), so that connectors that offer only OAuth can be used; reading character sheets (read only, no notes); the log of what an agent did in the language of the person.
