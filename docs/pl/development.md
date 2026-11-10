# Rozwój, układ, podziękowania i licencja

🇬🇧 [English version](../en/development.md)

Nową sesję zacznij od [handover.md](handover.md): jest tam mapa kodu i sposób sprawdzania zmiany.

## Rozwój

Node 22.13 lub nowszy.

```bash
npm install
npm test
node scripts/build.mjs
ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD='change-me-please-123' DATA_DIR=./data node dist/server.mjs
```

Układ:

| Ścieżka | Co |
|---|---|
| `apps/server` | API HTTP i pliki statyczne na gołym `node:http`, SQLite przez wbudowane `node:sqlite`, sesje, poczta, logowanie przez Google. Trasy w `src/routes/` (`auth`, `google`, `diary`, `calendar`, `stats`, `admin`, `meta`), baza i jej migracje w `src/db.ts`, sprawdzanie wejścia w `src/validate.ts`. |
| `apps/web` | Aplikacja jednostronicowa w Reakcie (bez routera i biblioteki UI): `src/pages/`, wspólne elementy w `src/ui.tsx`, teksty w `src/i18n.tsx`, style w `src/styles.css`. |
| `scripts/build.mjs` | Build esbuildem: web + serwer do `dist/`. |
| `scripts/e2e/` | Zestawy przeglądarkowe, zobacz [testing.md](testing.md). |
| `unraid/` | Szablon Unraida i ikona. |

Każdy push do `main` to wydanie: testy, obraz, który jest uruchamiany i sprawdzany, publikacja w GitHub Container Registry, potem tag `vX.Y.Z` i release na GitHubie z notatkami z komunikatów commitów. Zobacz [releases.md](releases.md).

## Podziękowania i licencja

Chronomancer to rodzeństwo Charmancera, Datamancera i Melomancera: osobne aplikacje o tym samym nazewnictwie, wyglądzie i sposobie wdrożenia. Serwer, kod kont oraz wygląd nagłówka i stopki wzorują się na Charmancerze. Lista systemów RPG oferowana na starcie zawiera wyłącznie nazwy wydanych gier. Licencji jeszcze nie wybrano.
