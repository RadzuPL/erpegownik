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
| `apps/server` | API HTTP i pliki statyczne na gołym `node:http`, SQLite przez wbudowane `node:sqlite`, sesje, poczta, logowanie przez Google. Trasy w `src/routes/` (`auth`, `google`, `discord`, `diary`, `calendar`, `stats`, `admin`, `meta`, `characters`, `campaign-cards`, `dicebot`), baza i jej migracje w `src/db.ts`, sprawdzanie wejścia w `src/validate.ts`. |
| `packages/engine` | Silnik obliczeń kart postaci, wspólny dla serwera i przeglądarki (`@chronomancer/engine`): kości, język wyrażeń, szablony, plik karty, moduły reguł. Szczegóły: [templates.md](templates.md). |
| `templates/` | Systemy gier jako dane: struktura w JSON i jeden plik etykiet na język ([templates.md](templates.md)). |
| `apps/web` | Aplikacja jednostronicowa w Reakcie (bez routera i biblioteki UI): `src/pages/`, wspólne elementy w `src/ui.tsx`, teksty w `src/i18n.tsx`, style w `src/styles.css`. |
| `scripts/build.mjs` | Build esbuildem: web + serwer do `dist/`. |
| `scripts/e2e/` | Zestawy przeglądarkowe, zobacz [testing.md](testing.md). |
| `unraid/` | Szablon Unraida i ikona. |

Każdy push do `main` to wydanie: testy, obraz, który jest uruchamiany i sprawdzany, publikacja w GitHub Container Registry, potem tag `vX.Y.Z` i release na GitHubie z notatkami z komunikatów commitów. Zobacz [releases.md](releases.md).

## Podziękowania i licencja

Erpegownik powstał ze złączenia dwóch aplikacji, dziennika sesji Chronomancer i menedżera kart postaci Charmancer, i jest rodzeństwem Datamancera i Melomancera: osobnych aplikacji o tym samym wyglądzie i sposobie wdrożenia. Lista systemów RPG oferowana na starcie zawiera wyłącznie nazwy wydanych gier.

Lista pól karty Zewu Cthulhu wzoruje się na społecznościowej *Karcie Badacza – współczesnej* autorstwa Krzysztofa „graywulfa" Stępnia; lista pól karty Maga na karcie wydrukowanej na s. 296 polskiego podręcznika *Mag: Wstąpienie*. Erpegownik nie zawiera ich grafik ani tekstów z podręczników, tylko nazwy pól, nazwy cech, wartości bazowe i wzory. Przed upublicznieniem repozytorium sprawdź licencję tych nazw. Licencja Erpegownika nie została jeszcze wybrana.

Fanowskie karty do Mrocznego Graala (uniwersalna, piracka, Harry Potter, Gwiezdne wojny, Pokémon, Ilvermorny) powstały na wzór kart hobbystów, wrzuconych na serwer Discord Imaginarium, który tłumaczył grę na polski; opiekun nie zna ich autorów. To prace fanowskie i tak je traktujemy: Erpegownik bierze tylko nazwy pól, nazwy Archetypów i układ, nie zawiera ich grafik, logo ani herbów i nie rości sobie praw do marek, które w nich występują. Przed upublicznieniem repozytorium sprawdź licencje tych nazw.
