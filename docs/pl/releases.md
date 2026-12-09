# Wersje i wydania

🇬🇧 [English version](../en/releases.md)

Numeracja i wydania działają dokładnie tak jak w Erpegowniku i Melomancerze, więc jeden nawyk obejmuje wszystkie projekty.

## Co dzieje się przy każdym pushu do `main`

Workflow [.github/workflows/build.yml](../../.github/workflows/build.yml) to potok wydań. Przechodzi przez niego każdy push do `main`, **także taki, który zmienia tylko dokumentację**, więc łącz powiązane zmiany w jeden push.

1. **Testy**: sprawdzenie typów serwera, potem wszystkie testy (`npm test`). Sprawdzenie typów części webowej też się odpala, ale tylko informuje.
2. **Wersję** wylicza [scripts/next_version.sh](../../scripts/next_version.sh) (niżej).
3. **Obraz jest budowany i uruchamiany**, a test dymny ([scripts/smoke_test.sh](../../scripts/smoke_test.sh), [scripts/smoke_test.mjs](../../scripts/smoke_test.mjs)) rozmawia z nim: wersja zwracana przez `/api/health`, aplikacja webowa i jej pliki z hashami, nagłówki bezpieczeństwa, logowanie admina, pusta lista systemów nowego konta, kampania z sesjami i liczone z nich statystyki, konto czekające na aktywację, a potem aktywne, jeden użytkownik niewidzący danych drugiego, usunięcie konta, właściciel pliku bazy (`PUID:PGID`) i serwer niedziałający jako root. Porażka tutaj zatrzymuje wydanie.
4. **Obraz jest publikowany** do `ghcr.io/radzupl/erpegownik` jako `:X.Y.Z` i `:latest`.
5. **Notatki wydania** powstają z komunikatów commitów ([scripts/release_notes.py](../../scripts/release_notes.py)).
6. **Tag `vX.Y.Z` i release na GitHubie** powstają na końcu, dopiero po wysłaniu obrazu, więc nieudany build nie zużywa numeru.

## Numeracja

| Sytuacja | Wynik |
|---|---|
| Nie ma jeszcze tagu `vX.Y.Z` | `0.1.0` |
| Zwykły push | najnowszy tag z podniesioną **ostatnią** liczbą (`0.1.4` → `0.1.5`) |
| **Temat** commita kończy się `[minor]` | rośnie środkowa liczba, ostatnia wraca do zera (`0.1.4` → `0.2.0`) |
| **Temat** commita kończy się `[major]` | rośnie pierwsza liczba (`0.1.4` → `1.0.0`) |
| Commit ma już tag (ponowne uruchomienie) | ta sama wersja, numer się nie spala |
| Poniedziałkowy rebuild | rośnie ostatnia liczba, nawet gdy nic nie zacommitowano (temat z `[minor]`/`[major]` od ostatniego tagu nadal się liczy) |

Liczy się tylko pierwsza linia komunikatu i tylko jej sam koniec. Te same słowa w treści komunikatu, w pliku czy w opisie pull requesta nic nie zmieniają. Z sesji agenta nie da się usunąć tagu ani release'u, więc nigdy nie kończ tematu tymi słowami przypadkiem.

Żeby zobaczyć numer, który dostałby następny push:

```bash
bash scripts/next_version.sh
```

## Poniedziałkowy rebuild

Co poniedziałek o 03:41 UTC potok uruchamia się sam, ze świeżym obrazem bazowym (poprawki bezpieczeństwa Node) i najnowszymi wersjami zależności, bo obraz powstaje bez pliku blokady. To osobne wydanie, nazwane `vX.Y.Z (weekly rebuild)`. Do 2026-12-07 podnosił środkową liczbę (stąd v0.4.0 i v0.5.0 bez zmian w kodzie); od 2026-12-09 podnosi ostatnią, jak zwykły push, więc środkowa liczba znów coś znaczy. Jego notatki wymieniają wszystko, co wydano od poprzedniego poniedziałkowego rebuildu.

## Gdzie widać wersję

W stopce każdej strony, w `/api/health`, w etykiecie obrazu `org.opencontainers.image.version` i w linii logu przy starcie kontenera.

## Sprawdzanie wydania

```bash
gh run list -R RadzuPL/erpegownik --limit 3
```

```bash
git fetch --tags && git tag --list 'v[0-9]*.[0-9]*.[0-9]*' --sort=-v:refname | head -n 5
```

Same wydania są na https://github.com/RadzuPL/erpegownik/releases. Uruchomienie można też wywołać ręcznie: *Actions* → *Test, build and release* → *Run workflow*.

## Obraz i repozytorium

Obraz trafia do GitHub Container Registry. Dopóki repozytorium i pakiet są prywatne, Unraid go nie pobierze; pakiet robisz publicznym przed pierwszą instalacją (strona pakietu → *Package settings* → *Change visibility*) i wtedy logowanie nie jest potrzebne.
