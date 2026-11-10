# Development, layout, credits and licence

🇵🇱 [Wersja polska](../pl/development.md)

For a new session start with [handover.md](handover.md): it has the map of the code and how to check a change.

## Development

Node 22.13 or newer.

```bash
npm install
npm test
node scripts/build.mjs
ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD='change-me-please-123' DATA_DIR=./data node dist/server.mjs
```

Layout:

| Path | What |
|---|---|
| `apps/server` | HTTP API and static files on plain `node:http`, SQLite via the built-in `node:sqlite`, sessions, e-mail, Google sign-in. Routes in `src/routes/` (`auth`, `google`, `diary`, `calendar`, `stats`, `admin`, `meta`), the database and its migrations in `src/db.ts`, input checks in `src/validate.ts`. |
| `apps/web` | React single-page app (no router or UI library): `src/pages/`, the shared pieces in `src/ui.tsx`, texts in `src/i18n.tsx`, styles in `src/styles.css`. |
| `scripts/build.mjs` | esbuild build of web + server into `dist/`. |
| `scripts/e2e/` | Browser suites, see [testing.md](testing.md). |
| `unraid/` | The Unraid template and the icon. |

Every push to `main` is a release: tests, an image that is started and checked, publication to GitHub Container Registry, then a `vX.Y.Z` tag and a GitHub release whose notes come from the commit messages. See [releases.md](releases.md).

## Credits and licence

Chronomancer is a sibling of Charmancer, Datamancer and Melomancer: separate applications with the same naming, look and way of deployment. The server, the account code and the look of the header and the footer follow Charmancer. The list of RPG systems offered at the start contains only names of published games. A licence has not been chosen yet.
