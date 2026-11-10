# Testy: co jest i jak je uruchomić

🇬🇧 [English version](../en/testing.md)

Ta strona wyjaśnia każdy rodzaj sprawdzania w repozytorium, żeby nowa sesja (albo człowiek) wiedziała, do czego służy każdy plik. Nic z tego nie trafia do obrazu: zawiera on tylko zbudowaną aplikację.

| Warstwa | Gdzie | Kto uruchamia | Blokuje wydanie? |
|---|---|---|---|
| Testy jednostkowe i API | `apps/server/test/` | `npm test`, CI | tak |
| Sprawdzenie typów | `tsc` w każdym pakiecie | CI, `npm run typecheck -w <pakiet>` | serwer: tak; web: nie (informacyjnie) |
| Test dymny obrazu | `scripts/smoke_test.sh`, `scripts/smoke_test.mjs` | CI, przed publikacją | tak |
| Zestawy przeglądarkowe | `scripts/e2e/` | ręcznie, w piaskownicy z Chromium | nie |

## Testy jednostkowe i API (`npm test`)

Zwykły `node:test`, uruchamiany przez `tsx`. Bez przeglądarki i bez sieci. Cały serwer startuje na losowym porcie z prawdziwym plikiem SQLite w katalogu tymczasowym i z wysyłką poczty, która tylko zapisuje, co by wysłała. `helpers.ts` uruchamia aplikację i daje klientów testowych z własnym fałszywym IP.

- `api.test.ts`: konta, dziennik (systemy, kampanie, sesje), zajęte terminy, izolacja między użytkownikami (cudze dane odpowiadają 404), walidacja, usuwanie konta (i ostatni administrator), pliki statyczne i utwardzenie.
- `stats.test.ts`: statystyki roczne na datach, których dni tygodnia policzono ręcznie.
- `migrations.test.ts`: migracje przechodzą na pustej bazie i drugi raz bez zmian.

## Sprawdzenie typów

```
npm run typecheck -w @chronomancer/server
```

```
npm run typecheck -w @chronomancer/web
```

CI uruchamia oba. Porażka pierwszego zatrzymuje wydanie, drugie tylko informuje (część webowa potrzebuje typów Reacta, których w piaskownicy nie zawsze da się zainstalować; tam sprawdzają ją build i zestawy przeglądarkowe).

## Test dymny obrazu

`scripts/smoke_test.sh <obraz>` uruchamia zbudowany obraz Dockera i puszcza na niego `scripts/smoke_test.mjs`: zdrowie i wersja, aplikacja webowa i jej nagłówki bezpieczeństwa, logowanie admina, pusta lista własnych systemów nowego konta, kampania z sesjami i statystyki z nich, nowe konto czekające na aktywację, to że jeden użytkownik nie otworzy cudzej sesji, oraz usunięcie konta. Sprawdza też właściciela plików w `/data` i to, że kontener zrzuca uprawnienia. CI uruchamia go przy każdym pushu przed publikacją obrazu. Ręcznie, na **świeżej** instancji z wyłączoną pocztą (sprawdzenie statystyk zakłada pusty dziennik):

```
node scripts/smoke_test.mjs <url> <e-mail admina> <hasło admina>
```

Rejestruje użytkownika jednorazowego i zapisuje w dzienniku admina, więc nie kieruj go na instancję, na której Ci zależy.

## Zestawy przeglądarkowe (`scripts/e2e/`)

Napisane po to, żeby **zobaczyć interfejs w prawdziwej przeglądarce** (Playwright dla Pythona, Chromium): błędy układu i zepsute kliknięcia nie oblewają testu jednostkowego. Nie są częścią `npm test`, CI ich nie uruchamia i nie ma ich w obrazie.

```
bash scripts/e2e/run.sh
```

Skrypt buduje, startuje serwer na porcie 8099 ze świeżą bazą w katalogu tymczasowym i losowym hasłem admina, po czym uruchamia `shots.py` (zasiewa rok sesji i zapisuje zrzuty każdej strony, na komputerze i telefonie, w ciemnym i jasnym motywie, do `/tmp/chronomancer-shots`; obejrzyj je) oraz `flow.py` (przeklikuje dodawanie, edycję i usuwanie sesji, kampanię, zajęte terminy, szybkie „Odbyła się” i usunięcie konta, a błąd w konsoli kończy porażką). Czytaj zrzuty, nie ufaj samemu kodowi wyjścia.
