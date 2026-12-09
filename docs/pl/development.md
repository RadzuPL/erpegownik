# Rozwój

🇬🇧 [English version](../en/development.md)

## Uruchomienie lokalne

Potrzebny jest Node 22.13 lub nowszy.

```bash
npm install
npm test
node scripts/build.mjs
ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD='change-me-please-123' DATA_DIR=./data node dist/server.mjs
```

Aplikacja wstaje pod http://localhost:3000. Zmienne środowiskowe można też trzymać w pliku `.env` (wzór: [.env.example](../../.env.example)) i uruchamiać przez `npm run dev`.

## Układ repozytorium

| Ścieżka | Zawartość |
|---|---|
| `apps/server` | API HTTP i pliki statyczne na gołym `node:http`, SQLite przez wbudowane `node:sqlite`, sesje, poczta, logowanie przez Google i Discorda, bot do rzutów, MCP. Trasy w `src/routes/`, baza i migracje w `src/db.ts`, sprawdzanie danych wejściowych w `src/validate.ts`, kto co widzi w `src/access.ts`. |
| `packages/engine` | Silnik kart postaci, wspólny dla serwera i przeglądarki: kości, język wyrażeń, szablony, plik karty, moduły reguł i kreatory. Szczegóły: [templates.md](templates.md). |
| `templates/` | Systemy gier jako dane: struktura w JSON i plik etykiet na każdy język ([templates.md](templates.md)). |
| `apps/web` | Aplikacja jednostronicowa w Reakcie, bez routera i biblioteki UI: `src/pages/`, wspólne elementy w `src/ui.tsx`, teksty w `src/i18n.tsx`, style w `src/styles.css`. |
| `scripts/build.mjs` | Build esbuildem: aplikacja webowa i serwer do `dist/`. |
| `scripts/e2e/` | Testy w przeglądarce, zobacz [testing.md](testing.md). |
| `unraid/` | Szablon kontenera dla Unraida i ikona. |

Kilka nazw wewnętrznych (plik bazy `chronomancer.sqlite`, zakres pakietów `@chronomancer/*`) pochodzi z roboczej nazwy projektu sprzed premiery. Zostają celowo: zmiana nazwy pliku bazy oznaczałaby pustą bazę po aktualizacji.

## Zasady, których pilnuje kod

- Zapisywane jest tylko to, co wpisał użytkownik. Daty i godziny tak, jak je wpisano, bez stref czasowych. Statystyki i wartości pochodne na kartach są liczone na bieżąco.
- Cudze dane odpowiadają 404, nigdy 403. Dostęp do odczytu rozstrzyga jedno miejsce, `apps/server/src/access.ts`.
- Kości pochodzą wyłącznie z `packages/engine/src/dice.ts` (`crypto.getRandomValues`, nigdy `Math.random`). Rzut widoczny dla innych (Discord, dziennik kampanii) wykonuje serwer.
- Bez frameworka na serwerze i bez biblioteki UI w przeglądarce. Jedyna zależność uruchomieniowa to `nodemailer`.
- Wszystko, co widzi użytkownik, istnieje po polsku i po angielsku.
- Zmiana bazy to nowa migracja na końcu `MIGRATIONS` w `apps/server/src/db.ts`, nigdy edycja starej.
- CSP `script-src 'self'`: żadnych skryptów ani stylów inline.

## Wydania

Każdy push do `main` jest wydaniem: testy, obraz uruchamiany i sprawdzany testem dymnym, publikacja w GitHub Container Registry, tag `vX.Y.Z` i release z notatkami z komunikatów commitów. Szczegóły: [releases.md](releases.md).

## Zgłoszenia i zmiany

Błędy i propozycje zgłaszaj w [Issues](https://github.com/RadzuPL/erpegownik/issues). Pull request powinien przechodzić `npm test`, sprawdzenie typów (`npm run typecheck -w @chronomancer/engine -w @chronomancer/server`) i build; zmiana widoczna dla użytkownika potrzebuje tekstów w obu językach i wpisu w dokumentacji w `docs/pl/` i `docs/en/`. Reguła gry wymaga numeru strony podręcznika w [rules.md](rules.md).

## Źródła i prawa

Erpegownik jest nieoficjalnym narzędziem fanowskim i nie jest związany z wydawcami ani autorami obsługiwanych gier. Nazwy gier i ich znaki należą do właścicieli.

- Repozytorium nie zawiera tekstów, grafik, logotypów ani skanów z podręczników. Szablony mają nazwy pól i cech, wartości bazowe, wzory i krótkie podpowiedzi napisane własnymi słowami, z numerem strony, żeby regułę dało się sprawdzić we własnym egzemplarzu.
- Lista pól karty Zewu Cthulhu wzoruje się na społecznościowej *Karcie Badacza – współczesnej* autorstwa Krzysztofa „graywulfa” Stępnia; lista pól karty Maga na karcie z polskiego podręcznika *Mag: Wstąpienie*; karta Delta Green na Karcie Agenta z polskiego startera.
- Fanowskie karty do Mrocznego Graala (uniwersalna, piracka, Harry Potter, Gwiezdne wojny, Pokémon, Ilvermorny) powstały na wzór kart udostępnionych przez społeczność graczy. Erpegownik bierze z nich tylko nazwy pól, nazwy Archetypów i układ, bez grafik, logo i herbów, i nie rości sobie praw do marek, które w nich występują.
- Iron Angels to wydana gra; karty biorą z niej tylko nazwy, liczby i układ opublikowanych kart postaci i pojazdu. Kepler to system autorski niezależnego twórcy; prawa do niego należą do autora.
- Lista systemów proponowana nowemu kontu zawiera wyłącznie nazwy wydanych gier.

## Licencja

Kod: [GNU AGPL-3.0](../../LICENSE). Licencja obejmuje kod Erpegownika, nie prawa do obsługiwanych gier. Czcionka Inter: [SIL Open Font License](../../apps/web/public/fonts/OFL.txt) (https://github.com/rsms/inter).
