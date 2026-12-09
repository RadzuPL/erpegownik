# Development

🇵🇱 [Wersja polska](../pl/development.md)

## Running locally

You need Node 22.13 or newer.

```bash
npm install
npm test
node scripts/build.mjs
ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD='change-me-please-123' DATA_DIR=./data node dist/server.mjs
```

The app comes up at http://localhost:3000. The environment variables can also live in a `.env` file (template: [.env.example](../../.env.example)) and be used with `npm run dev`.

## Repository layout

| Path | Contents |
|---|---|
| `apps/server` | HTTP API and static files on plain `node:http`, SQLite through the built-in `node:sqlite`, sessions, e-mail, Google and Discord sign-in, the dice bot, MCP. Routes in `src/routes/`, the database and migrations in `src/db.ts`, input checks in `src/validate.ts`, who sees what in `src/access.ts`. |
| `packages/engine` | The character sheet engine, shared by the server and the browser: dice, the expression language, templates, the card file, rule modules and wizards. Details: [templates.md](templates.md). |
| `templates/` | Game systems as data: a JSON structure and one label file per language ([templates.md](templates.md)). |
| `apps/web` | A React single-page app with no router or UI library: `src/pages/`, shared pieces in `src/ui.tsx`, texts in `src/i18n.tsx`, styles in `src/styles.css`. |
| `scripts/build.mjs` | esbuild build of the web app and the server into `dist/`. |
| `scripts/e2e/` | Browser tests, see [testing.md](testing.md). |
| `unraid/` | The Unraid container template and its icon. |

A few internal names (the database file `chronomancer.sqlite`, the package scope `@chronomancer/*`) come from the project's working name before release. They stay on purpose: renaming the database file would mean an empty database after an update.

## Rules the code keeps

- Only what the user typed is stored. Dates and times as typed, with no time zones. Statistics and the derived values of sheets are computed when needed.
- Somebody else's data answers 404, never 403. Read access is decided in one place, `apps/server/src/access.ts`.
- Dice come only from `packages/engine/src/dice.ts` (`crypto.getRandomValues`, never `Math.random`). A roll that others see (Discord, a campaign log) is made by the server.
- No framework on the server and no UI library in the browser. The only runtime dependency is `nodemailer`.
- Everything a user sees exists in Polish and in English.
- A database change is a new migration at the end of `MIGRATIONS` in `apps/server/src/db.ts`, never an edit of an old one.
- CSP `script-src 'self'`: no inline scripts or styles.

## Releases

Every push to `main` is a release: tests, an image that is started and checked by a smoke test, publication to GitHub Container Registry, a `vX.Y.Z` tag and a GitHub release with notes made from the commit messages. Details: [releases.md](releases.md).

## Issues and contributions

Report bugs and ideas in [Issues](https://github.com/RadzuPL/erpegownik/issues). A pull request should pass `npm test`, the type check (`npm run typecheck -w @chronomancer/engine -w @chronomancer/server`) and the build; a change a user can see needs texts in both languages and an entry in the docs in `docs/pl/` and `docs/en/`. A game rule needs the page number of the rulebook in [rules.md](rules.md).

## Sources and rights

Erpegownik is an unofficial fan tool and is not affiliated with the publishers or authors of the supported games. Game names and trademarks belong to their owners.

- The repository contains no text, artwork, logos or scans from the rulebooks. The templates hold field and trait names, base values, formulas and short hints written in the project's own words, with a page number, so that a rule can be checked in one's own copy.
- The field list of the Call of Cthulhu sheet follows the community sheet *Karta Badacza – współczesna* by Krzysztof "graywulf" Stępień; the Mage sheet follows the sheet in the Polish handbook *Mag: Wstąpienie*; the Delta Green sheet follows the Agent sheet of the Polish starter.
- The fan sheets of Mroczny Graal (universal, pirate, Harry Potter, Star Wars, Pokémon, Ilvermorny) follow sheets shared by the players' community. Erpegownik takes only the field names, the Archetype names and the layout, with no artwork, logos or crests, and claims no rights to the brands in them.
- Iron Angels is a published game; the sheets take only names, numbers and the layout of its published character and vehicle sheets. Kepler is an independent system; its rights belong to its author.
- The list of systems offered to a new account contains only names of published games.

## Licence

Code: [GNU AGPL-3.0](../../LICENSE). The licence covers Erpegownik's code, not rights to the supported games. The Inter font: [SIL Open Font License](../../apps/web/public/fonts/OFL.txt) (https://github.com/rsms/inter).
