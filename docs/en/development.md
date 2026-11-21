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
| `apps/server` | HTTP API and static files on plain `node:http`, SQLite via the built-in `node:sqlite`, sessions, e-mail, Google sign-in. Routes in `src/routes/` (`auth`, `google`, `discord`, `diary`, `calendar`, `stats`, `admin`, `meta`, `characters`, `campaign-cards`, `dicebot`), the database and its migrations in `src/db.ts`, input checks in `src/validate.ts`. |
| `packages/engine` | The calculation engine of the character sheets, shared by the server and the browser (`@chronomancer/engine`): dice, the expression language, templates, card file, rule modules. Details: [templates.md](templates.md). |
| `templates/` | The game systems as data: JSON structure and one label file per language ([templates.md](templates.md)). |
| `apps/web` | React single-page app (no router or UI library): `src/pages/`, the shared pieces in `src/ui.tsx`, texts in `src/i18n.tsx`, styles in `src/styles.css`. |
| `scripts/build.mjs` | esbuild build of web + server into `dist/`. |
| `scripts/e2e/` | Browser suites, see [testing.md](testing.md). |
| `unraid/` | The Unraid template and the icon. |

Every push to `main` is a release: tests, an image that is started and checked, publication to GitHub Container Registry, then a `vX.Y.Z` tag and a GitHub release whose notes come from the commit messages. See [releases.md](releases.md).

## Credits and licence

Erpegownik is the result of merging two apps, the session diary Chronomancer and the character-sheet manager Charmancer, and a sibling of Datamancer and Melomancer: separate applications with the same look and way of deployment. The list of RPG systems offered at the start contains only names of published games.

The field list of the Call of Cthulhu sheet follows the community sheet *Karta Badacza – współczesna* by Krzysztof „graywulf" Stępień; the field list of the Mage sheet follows the sheet printed on p. 296 of the Polish handbook *Mag: Wstąpienie*. Erpegownik ships none of their artwork and no rulebook text, only field names, trait names, base values and formulas. Check the licensing of those names before making the repository public. A licence for Erpegownik has not been chosen yet.

The fan sheets of Mroczny Graal (universal, pirate, Harry Potter, Star Wars, Pokémon, Ilvermorny) follow sheets made by hobbyists and shared on the Imaginarium Discord server, which translated the game into Polish; the authors are not known to the maintainer. They are fan works and are treated so: Erpegownik takes only the field names, the Archetype names and the layout, ships none of their artwork, logos or crests, and claims no right to the brands in them. Check the licensing of those names before making the repository public.
