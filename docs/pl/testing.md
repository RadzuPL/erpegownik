# Testy: co jest i jak je uruchomić

🇬🇧 [English version](../en/testing.md)

Ta strona wyjaśnia każdy rodzaj sprawdzania w repozytorium, żeby nowa sesja (albo człowiek) wiedziała, do czego służy każdy plik. Nic z tego nie trafia do obrazu: zawiera on tylko zbudowaną aplikację.

| Warstwa | Gdzie | Kto uruchamia | Blokuje wydanie? |
|---|---|---|---|
| Testy jednostkowe i API | `packages/engine/test/`, `apps/server/test/` | `npm test`, CI | tak |
| Sprawdzenie typów | `tsc` w każdym pakiecie | CI, `npm run typecheck -w <pakiet>` | serwer: tak; web: nie (informacyjnie) |
| Test dymny obrazu | `scripts/smoke_test.sh`, `scripts/smoke_test.mjs` | CI, przed publikacją | tak |
| Zestawy przeglądarkowe | `scripts/e2e/` | ręcznie, w piaskownicy z Chromium | nie |

## Testy jednostkowe i API (`npm test`)

Zwykły `node:test`, uruchamiany przez `tsx`. Bez przeglądarki i bez sieci. Cały serwer startuje na losowym porcie z prawdziwym plikiem SQLite w katalogu tymczasowym i z wysyłką poczty, która tylko zapisuje, co by wysłała. `helpers.ts` uruchamia aplikację i daje klientów testowych z własnym fałszywym IP.

- `packages/engine/test/`: silnik kart postaci osobno: kości i ich statystyka (`dice.test.ts`; testy statystyczne używają prawdziwej losowości z progiem p > 10⁻⁶, więc nie padają przypadkiem: zachowaj ten próg, dodając nowy), język wzorów (`expr.test.ts`), kontrola szablonów (`template.test.ts`), reguły Zewu Cthulhu i Maga (`coc7.test.ts`, `mage.test.ts`), Mroczny Graal (`graal.test.ts`: reguły ze s. 6-8 i dwa przykłady z podręcznika; `graal-template.test.ts`: karta), to, co zapisuje się z karty (`sanitize.test.ts`), plik karty z nadal czytaną starą nazwą (`cardfile.test.ts`).
- Karty postaci na serwerze: `characters.test.ts` (katalog systemów, karty, `rev` i 409, licznik ustawień, dostęp), `campaign-cards.test.ts` (wstawianie karty do kampanii; co widzą MG, gracz i obcy), `avatar.test.ts`, `notes.test.ts` (oba z licznikami obrazka i notatki: nieaktualne okno jest odrzucane, 409), `card-export.test.ts`, `rolls-actions.test.ts` (pchnięcie, Szczęście, rozwój), `dicebot.test.ts` i `dicebot-queue.test.ts` (bot do rzutów na fałszywym `DiceBotApi`), `admin-system.test.ts` (stan bota, obciążenie, liczby); `migrations.test.ts` uruchamia też migrację 9 na bazie z danymi; `user-export.test.ts` sprawdza, że eksport danych użytkownika zawiera karty i żadnego sekretu.
- `teamdice.test.ts`: pokoje Kości z ekipą (tylko w pamięci): nazwy postaci, goście i konta, nazwy wyświetlane unikalne wśród kont (409 `display_name_taken`), dołączanie i powrót po bilecie, cztery systemy, postać zmieniona razem z rzutem, limity, strumień ze zdarzeniami stanu i obecności, izolacja między pokojami. `dicebot.test.ts` ma też rzut Mrocznego Graala wykonany przez serwer i wysłany na atrapę Discorda oraz zasady Discorda osobno dla każdego: potrzebne połączone konto, każdy widzi tylko serwery i kanały otwarte dla niego, każda wiadomość jest podpisana, dostęp jest sprawdzany ponownie przy każdym rzucie, a `createDiceBot` na atrapie `fetch` liczy uprawnienia z ról i nadpisań (pyta tylko o pojedynczych członków, nigdy o całą listę). `dicebot.test.ts` kończy się przypadkami webhooków na fałszywym `fetch` (zrobiony raz i używany dalej, znajdowany ponownie, brak nagłówka `Authorization` przy wysyłce, powrót do własnej wiadomości bota, usunięty webhook robiony od nowa, odrzucane nazwy, 400, zgubiona odpowiedź nigdy nie wysyłana drugi raz i brak tokenu w błędzie, limit zapytań i obrazek jako plik, tabela `discord_webhooks`). `discord-perms.test.ts` to samo obliczenie osobno (właściciel, Administrator, kolejność nadpisań, timeout, Embed Links dla bota). `discord.test.ts` obejmuje też łączenie i odłączanie.
- `mailer.test.ts`: oba maile mają część HTML i część tekstową z tym samym linkiem, w obu językach; jedyny obrazek w HTML to logo, wskazane jako `cid:` i niesione w wiadomości (nic nie jest skądkolwiek ładowane: zdalny obrazek, skrypt, styl); adres jest osobnym linkiem, żeby Gmail nie malował go na niebiesko; polskie słowa nie mają czasowników z rodzajem ani sztywnych zwrotów; ukryte zdanie podglądu; adres wpisany ze znacznikami lub `$&` zostaje tekstem.
- `api.test.ts`: konta, dziennik (systemy, kampanie, sesje), zajęte terminy, izolacja między użytkownikami (cudze dane odpowiadają 404), walidacja, usuwanie konta (i ostatni administrator), pliki statyczne i utwardzenie.
- `groups.test.ts`: etap 2: obcy nic nie widzi (404), zaproszenie, wskazanie wpisanego imienia, członek tylko do odczytu, statystyki członka, zapis formularza zachowuje członków, powiadomienia, zapowiedzi, odnowienie linku, wyjście i usunięcie członka, usunięte konto; ankiety (kolizje z kalendarzem, głosy kont i gości z tokenem edycji, goście wyłączeni, zamknięcie tworzy sesję i powiadamia, czyszczenie po 30 dniach).
- `signups.test.ts`: etap 3: link do zapisów (tworzy go tylko właściciel), strona pod nim dla niezalogowanego (liczby, bez imion), miejsca i lista oczekujących w kolejności, potwierdzone konto jako uczestnik, awans po rezygnacji lub usunięciu, zmieniona pojemność sesji, zamykanie i odnawianie linku, usunięcie konta oddające miejsce dalej, `.ics` sesji i zaplanowanych (czas bez strefy, eskejpowanie, składanie linii, 404 dla obcego).
- `signups.test.ts` obejmuje też listę otwartych sesji: tylko `public`, zaplanowane od dziś, dostępne także dla odwiedzających bez konta (którzy nie dostają `own`, `mine` ani `mySignups`, nie widzą imienia zapisanej osoby i nie mogą się zapisać), bez adresów e-mail, wybór zachowany przy odnowieniu linku, wracający do „tylko z linkiem” po zamknięciu i ponownym otwarciu zapisów.
- `discord.test.ts`: logowanie przez Discorda na fałszywym `DiscordApi`: przekierowanie startowe i ciasteczko, nowe konto, ponowne logowanie, łączenie po zweryfikowanym adresie, niepotwierdzone konto aktywowane z wyrzuceniem hasła, zablokowane, niezgodny i powtórzony stan, odmowy bez ujawniania szczegółów oraz `createDiscord` na fałszywym `fetch` (parametry, brak sekretu w adresie, unieważnienie tokenu).
- `stats.test.ts`: statystyki roczne na datach, których dni tygodnia policzono ręcznie.
- `migrations.test.ts`: migracje przechodzą na pustej bazie i drugi raz bez zmian.

## Sprawdzenie typów

```
npm run typecheck -w @chronomancer/engine -w @chronomancer/server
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

Skrypt buduje, startuje serwer na porcie 8099 ze świeżą bazą w katalogu tymczasowym i losowym hasłem admina, po czym uruchamia `shots.py` (zasiewa rok sesji i zapisuje zrzuty każdej strony, na komputerze i telefonie, w ciemnym i jasnym motywie, do `/tmp/chronomancer-shots`; obejrzyj je) `flow.py` i `group.py` (etap 2 w trzech przeglądarkach: prowadzący, członek, który przychodzi przez link zaproszenia, i gość na szerokości telefonu; zaproszenie, dołączenie, widoki tylko do odczytu, zapowiedzi i dzwonek, ankieta z głosem konta i gościa, jej zamknięcie, wyjście z kampanii) i `open.py` (etap 3: strona pod linkiem do zapisów bez logowania i po zalogowaniu, sesja z jednym miejscem i druga osoba na liście oczekujących na szerokości telefonu, awans, usunięcie przez prowadzącego, zamknięcie linku, plik `.ics` i link do Kalendarza Google, przycisk Discorda i jego przekierowanie startowe, lista otwartych sesji dla odwiedzającego bez konta (link na ekranie logowania, brak imion, logowanie i powrót do listy); `run.sh` uruchamia w tym celu serwer z fałszywymi ustawieniami Discorda, nic nie jest wysyłane do Discorda). `invite.py` (zaproszenia: ze strony kampanii i z sesji, znajomy widzi je w Zapisach, jedno przyjmuje, drugie odrzuca) i `friends.py` (znajomi: przełącznik widoczności profilu, wyszukiwanie, które nie pokazuje adresu e-mail, prośba, dzwonek, przyjęcie, usunięcie, pobranie pliku z danymi ze strony konta) i `menu.py` (menu główne: dwie rozwijane grupy, menu konta z wpisem administratora i bez niego, zakładki obu obszarów ustawień, zamykanie klawiszem Escape i kliknięciem obok, jasny motyw i szerokość telefonu). `flow.py` przeklikuje dodawanie, edycję i usuwanie sesji, kampanię, zajęte terminy, szybkie „Odbyła się” i usunięcie konta, a błąd w konsoli kończy porażką). `cards.py` obejmuje karty postaci: założenie karty przez stronę, autozapis przeżywający przeładowanie, wersję do druku bez menu i stopki, dwa konta wstawiające karty do jednej kampanii (MG otwiera kartę gracza tylko do odczytu, gracz widzi cudze imię bez linku, obcy dostaje 404), eksport pod nową nazwą i import pliku ze starą (`charmancer-card`), strony administratora (**Wszystkie karty**, kolumny w **Użytkownikach**, kafelki **Ustawień**), ciemny i jasny motyw oraz szerokość telefonu bez przewijania na boki. `conflicts.py` obejmuje dwa okna jednego konta na tej samej karcie (potrzebuje konta, które tworzy `cards.py`): notatka zmieniona w obu (nieaktualne okno dostaje komunikat, wczytuje zapisany tekst albo zachowuje swój, a notatka usunięta w drugim oknie zostawia tekst na ekranie), ustawienia zmienione w obu oraz obrazek ustawiony w obu (nieaktualne okno pokazuje zapisany stan i mówi o tym, druga próba przechodzi). `graal.py` obejmuje kartę Mrocznego Graala: wybór systemu, pięć Archetypów (kości pozostałe teraz idą za przydzielonymi, dopóki nie wpisze się niższej liczby), Skazę i Wiatr z okienkiem na każdy poziom, 🎲 przy każdym Archetypie, Kości Graala z kontrolki (po rzucie wracają do 0), Wiatr na 6, przycisk podnoszący Wiatr (kości ustawione z góry: oferowany raz, zapamiętany po przeładowaniu), wersję do druku oraz eksport wczytany z powrotem importem (przypadek pliku karty, której systemu serwer nie miał). `teamdice.py` obejmuje Kości z ekipą w kilku prawdziwych przeglądarkach naraz: link dla gościa (który nie ma menu członka), złą nazwę pokoju, pokój otwierający się bez pytań, znajomego otwierającego skopiowany link, ten sam rzut na obu stronach bez przeładowania, system Mroczny Graal (5 kości, w tym 2 Graala), zalogowaną osobę podpisaną nazwą wyświetlaną i gościa, który wpisuje ją jako postać i nadal jest gościem. Czytaj zrzuty, nie ufaj samemu kodowi wyjścia.

`discord.py` działa na atrapie Discorda (`fake-discord-serve.mts` uruchamia własny, drugi serwer z fałszywym botem na dwóch serwerach i fałszywą stroną logowania, która odsyła przeglądarkę od razu z powrotem): ustawienia karty najpierw proszą o połączenie, przycisk łączenia wraca na tę samą kartę, listy zawierają tylko serwer, na którym osoba jest, i kanały, w których może pisać, wiadomość testowa i rzut są podpisane imieniem osoby z Discorda, odłączenie na stronie konta (rzut nadal się liczy, ale nie jest wysyłany) i ponowne połączenie. Nigdy nie łączy się z Discordem.
