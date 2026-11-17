# Podsumowanie projektu: jak zacząć nową sesję

🇬🇧 [English version](../en/handover.md)

## Czym jest

Erpegownik to self-hostowany zestaw narzędzi dla grup RPG: dziennik sesji i kampanii z wewnętrznym kalendarzem, ankietami terminów, otwartymi zapisami i statystykami rocznymi **oraz** karty postaci (Zew Cthulhu 7. ed., Mag: Wstąpienie) z kośćmi, które potrafią pisać na Discordzie. To dwie dawne aplikacje w jednej: dziennik sesji *Chronomancer* (podstawa tego kodu) i menedżer kart *Charmancer* (przeniesiony jako `packages/engine`, `templates/` oraz części `characters`, `dicebot` i `campaign-cards`). Repozytorium (`RadzuPL/erpegownik`), obraz (`ghcr.io/radzupl/erpegownik`), kontener, szablon Unraida i domena nazywają się Erpegownik od 2026-11-16. Nazwy, które nadal mówią `chronomancer` (plik bazy `chronomancer.sqlite`, ciasteczka `chr_session` i `chr_oauth`, klucze pamięci przeglądarki `chronomancer.*`, zakres pakietów `@chronomancer/*`), zostały **celowo**: zmiana ciasteczka wylogowuje wszystkich, a zmiana pliku bazy zaczyna od pustej bazy, i nikt ich nie widzi. Tylko to, co widzi człowiek, mówi Erpegownik. Pomysł, etapy i model danych są w [concept.md](concept.md), [roadmap.md](roadmap.md) i [data-model.md](data-model.md).

## Gdzie co jest

| Co | Gdzie |
|---|---|
| Baza, migracje (tylko dopisywane) | `apps/server/src/db.ts` |
| Trasy: dziennik (systemy, kampanie, sesje) | `apps/server/src/routes/diary.ts` |
| Trasy: zajęte terminy, statystyki | `apps/server/src/routes/calendar.ts`, `stats.ts` |
| Trasy: zaproszenia, członkowie, zapowiedzi | `apps/server/src/routes/groups.ts` |
| Trasy: ankiety terminów (także czyszczenie danych gości) | `apps/server/src/routes/polls.ts` |
| Trasy i pomocnik: powiadomienia | `apps/server/src/routes/notifications.ts`, `notify.ts` |
| Kto może czytać sesję albo kampanię | `apps/server/src/access.ts` |
| Konta, usuwanie konta, Google | `apps/server/src/routes/auth.ts`, `google.ts` |
| Sprawdzanie wejścia | `apps/server/src/validate.ts` |
| Strony i wspólne elementy UI | `apps/web/src/pages/`, `apps/web/src/ui.tsx`, `apps/web/src/social.tsx` (członkowie, zaproszenie, zapowiedzi, dzwonek) |
| Znajomi, wyszukiwanie, przełącznik widoczności profilu | `apps/server/src/routes/friends.ts`, `apps/web/src/pages/Friends.tsx` |
| Zaproszenia do znajomego | `apps/server/src/routes/invitations.ts`, `apps/web/src/invitations.tsx` (panel właściciela), `apps/web/src/pages/OpenList.tsx` (odpowiedź) |
| Eksport danych użytkownika | `apps/server/src/user-export.ts` (co w nim jest i czego nigdy nie ma), trasa w `routes/export.ts`, przycisk w `pages/Account.tsx` |
| Pasek u góry: rozwijane grupy, menu konta, zakładki obu obszarów ustawień | `apps/web/src/chrome.tsx` (`NavMenu`, `UserMenu`, wspólny `useDropdown`), `apps/web/src/subnav.tsx` (`AccountTabs`, `AdminTabs`), trasy w `App.tsx` |
| Karty postaci: trasy, dostęp, obrazek, notatki, eksport/import | `apps/server/src/routes/characters.ts`, `avatar.ts`, `access.ts` (`accessTo`), `packages/engine/src/cardfile.ts`; karta w `apps/web/src/sheet/` (`Sheet.tsx`, `rolls.tsx`, `tips.tsx`, `print.tsx`, `notes.tsx`, `avatar.tsx`), listy w `pages/Characters.tsx`, `NewCharacter.tsx`, `AdminCards.tsx` |
| Karty w kampanii | `apps/server/src/routes/campaign-cards.ts`, `apps/web/src/campaign-cards.tsx` (panel na stronie kampanii, i dla organizatora, i dla uczestnika) |
| Silnik i systemy gier | `packages/engine/src/` (kości, język wyrażeń, szablony, moduły reguł), `templates/<system>/`; zobacz [templates.md](templates.md) |
| Bot do rzutów (tylko REST, bez gateway) | `apps/server/src/dicebot.ts` (`DiceBotApi`), `routes/dicebot.ts`, `rollbook.ts`; **nie** `discord.ts`, który jest logowaniem |
| Administrator: stan bota, obciążenie kontenera | `apps/server/src/routes/admin.ts`, `sysload.ts`, `apps/web/src/pages/AdminSettings.tsx` |
| Teksty (PL i EN, zgodność pilnuje TypeScript) | `apps/web/src/i18n.tsx` |
| Kolory (zmienne w zestawie ciemnym i jasnym; górny pasek ma własny zestaw `--bar-*`, taki sam w obu motywach) | `apps/web/src/styles.css` |
| Logo (karton z rzeczami do gry), font (Inter, podzbiór) | `apps/web/public/logo-mark.svg` (karton, także ikona karty), `logo.svg` / `logo-ink.svg` (karton z napisem zamienionym na krzywe, na ciemną i na jasną stronę), `wordmark.svg` / `wordmark-ink.svg` (sam napis, dla karty logowania, gdzie pod nim stoi dopisek), `apps/web/public/fonts/` (z licencją); to samo logo trafia do maili jako `apps/server/src/mail-logo.ts`; wszystko odbudowuje `scripts/make_logo.py` |

## Jak to działa, w skrócie

- Daty i godziny są trzymane tak, jak wpisano (`RRRR-MM-DD`, `GG:MM`), bez stref czasowych: sesja o 18:00 jest o 18:00 dla wszystkich.
- Uczestnik sesji lub kampanii to konto **albo** imię wpisane ręcznie (`user_id` puste); właściciel zawsze ma własny wiersz uczestnika. Na tym budują kolejne etapy.
- Statystyki liczą się na żądanie z odbytych sesji użytkownika; nic nie jest przechowywane.
- Cudze dane zawsze odpowiadają 404, nigdy 403. Wszystko, co zapisuje, przechodzi przez sprawdzanie właściciela w `diary.ts`.
- Usunięcie konta kasuje własne dane użytkownika, a we współdzielonych zamienia go na `deleted user`.
- **Każde konto ma własną listę systemów** (`systems.created_by`); wspólnej listy nie ma. Nowe konto zaczyna bez systemów i dodaje je przy tworzeniu kampanii lub sesji albo na `/systems`, gdzie też je przemianowuje i usuwa (`POST`/`PUT`/`DELETE /api/systems`); system w użyciu nie da się usunąć. Nazwy są unikalne w obrębie jednej listy, bez rozróżniania wielkości liter; dwie osoby mogą mieć „D&D 5e”. Migracja 4 usunęła listę startową: kto używał któregoś z jej systemów, dostał własną kopię. Klucz kanoniczny do powiązania systemu z szablonem Erpegownika można dodać później jako kolumnę, która może być pusta, bez zmian w istniejących danych.
- **Sesja kampanii, która ma system, zawsze ma ten system.** System efektywny to `COALESCE(campaign.system_id, session.system_id)` (lista, filtry, statystyki); serwer wymusza go przy tworzeniu i zmianie, zmiana systemu kampanii kopiuje go do jej sesji, a migracja 3 naprawiła wiersze sprzed zmiany. Własny system wybiera tylko sesja jednorazowa albo sesja kampanii bez systemu, a formularz pokazuje system kampanii tylko do odczytu.
- Godziny wybiera się co 5 minut (`step=300` w każdym polu godziny); serwer nadal przyjmuje dowolne `HH:MM`.
- Sesja nazywa się wszędzie **„Kampania: Sesja”** (`sessionName` w `ui.tsx`: listy, komórki kalendarza); bez tytułu jest tylko kampania, jednorazówka ma tylko tytuł, a bez niego *Jednorazówka*. Linia pod nazwą to system, czas trwania i liczba osób.
- **Grupa** (etap 2): konto dołącza do kampanii linkiem zaproszenia i dostaje wiersz w `campaign_members`. Członek **czyta** kampanię i wszystkie jej sesje (`access.ts`, jedno miejsce) i niczego nie zmienia: każdy zapis nadal przechodzi przez sprawdzanie właściciela. Cudze dane odpowiadają 404, także kampania i sesja kogoś innego. Aplikacja pokazuje widok tylko do odczytu (`SessionView`, `CampaignView`), gdy `mine` jest fałszem; formularze oferują wyłącznie kampanie z `mine`.
- **Sesje otwarte** (etap 3, `routes/signups.ts`): link to `sessions_log.signup_token`, strona to `/s/<token>` (działa bez logowania, jak `/p/<token>`; odwiedzający, który musi się zalogować, wraca przez `chronomancer.next`). `session_signups` trzyma kolejność; potwierdzony albo oczekujący wynika z kolejności i pojemności i liczy to `rebalance()`, przez które przechodzi każda zmiana (zapis, rezygnacja, usunięcie, zmieniona pojemność w `PUT /api/sessions/:id`, usunięcie konta przez `leaveAll`). Potwierdzone konto ma też wiersz w `session_participants`, więc `access.ts` nie potrzebuje nowej reguły. Strona pod linkiem pokazuje liczby, nigdy imiona; imiona dostaje tylko prowadzący. `visibility` to `link` albo, po zaznaczeniu pola przez prowadzącego, `public`; `GET /api/open` zwraca publiczne zaplanowane sesje od dziś razem z tokenami każdemu (gość nie dostaje `own`, `mine` ani `mySignups`, a imion zapisanych nie widzi nigdy; limit po IP), a strona `/open` je pokazuje, także bez logowania (ekran logowania ma do niej link); zapisać się nadal można tylko z kontem. `GET /api/sessions/:id` zwraca `signup` (prowadzący) i `mySignup`.
- **Eksport**: `ics.ts` buduje plik (czas lokalny bez strefy, CRLF, składanie linii co 75 oktetów, `UID` z identyfikatora sesji); `routes/export.ts` oddaje jedną sesję i zaplanowane, tylko to, co użytkownik może widzieć. `signups.tsx` ma link do Kalendarza Google (`googleCalendarUrl`) i panele.
- **Logowanie przez Discorda**: `discord.ts` (bez `id_token`: profil z `/users/@me`), `routes/discord.ts`, `accounts-oauth.ts` (reguły łączenia kont wspólne z Google), ciasteczko stanu `chr_oauth` na ścieżkę dostawcy. Reguły jak przy Google; ustawienie w `deployment.md`.
- **Linki są uprawnieniami.** Token zaproszenia i token ankiety są zapisane wprost (prowadzący musi znów zobaczyć link); token edycji gościa jest zapisany tylko jako skrót. Linki zaproszeń wygasają po 14 dniach. `/p/<token>` działa bez logowania; przy wyłączonych gościach prosi o logowanie. Link, który wymaga logowania, jest zapamiętany w `sessionStorage` (`chronomancer.next`), a po zalogowaniu powłoka przenosi tam użytkownika.
- Zamknięcie ankiety kampanii tworzy planowaną sesję kampanii na wybrany dzień; członkowie widzą ją wszędzie, gdzie widać sesje (lista, kalendarz, start).
- Powiadomienia to wiersze w `notifications` (`channel` = `app`); `notify()` to jedyne miejsce, które je zapisuje. Dzwonek pyta `/api/notifications/count` co minutę i po przeczytaniu listy.
- Górny pasek jest ciemny w obu motywach, z żółtą linią pod spodem; logo w nim to obrazek, więc nie potrzebuje fontu. Tekst to Inter (`/fonts/`, nasze własne pliki: żadnych zapytań do cudzych stron); w jasnym motywie waga tekstu to 500, bo ciemny tekst na jasnym tle wygląda cieniej niż jasny na ciemnym.
- Akcent to przygaszony żółty: `--accent` i `--accent-text` w obu zestawach kolorów. Kolor wchodzi jako zmienna, nigdy jako hex w regule.
- Bez skryptów i stylów inline (CSP to `script-src 'self'`); motyw to `public/theme.js`.
- **Karty postaci** (przeniesione z Charmancera, zobacz [characters.md](characters.md), [rules.md](rules.md), [templates.md](templates.md), [export.md](export.md)). Reguły, które przeszły bez zmian: zapisuje się tylko to, co wpisał użytkownik, a wartości pochodne się przelicza; kartę zmienia tylko właściciel (`owned()` w `routes/characters.ts`), a czyta się ją tak, jak mówi `access.ts` (właściciel, administrator i MG tylko do odczytu, gracz tylko imię i obrazek, ktokolwiek inny 404, nigdy 403); zapis wartości pilnuje `rev` (409 `card_changed`, brak `rev` = zapis bezwarunkowy); kości pochodzą wyłącznie z `packages/engine/src/dice.ts` (`crypto.getRandomValues` z odrzucaniem, nigdy `Math.random`); reguły w nim mają numery stron w [rules.md](rules.md), a reguła, której nie ma w podręczniku, jest oznaczonym założeniem; **reguł RPG się nie zgaduje**: poproś opiekuna o stronę podręcznika (*Księga Strażnika*, *Mag: Wstąpienie*) i podawaj numery stron w dokumentacji.
- **Dwie rzeczy z Discorda, jedna aplikacja.** `discord.ts` + `routes/discord.ts` to *logowanie* (`DISCORD_CLIENT_ID` + `DISCORD_CLIENT_SECRET`); `dicebot.ts` + `routes/dicebot.ts` to *bot do rzutów* (`DISCORD_BOT_TOKEN`, wiadomości przez REST, kolejka na kanał respektująca nagłówki limitów, `allowed_mentions: {parse: []}`, token nigdy nie trafia do logu, błędu, bazy ani odpowiedzi). `GET /api/config` mówi `discordEnabled` (logowanie) i `diceBotEnabled` (bot). Żeby rzucać na Discordzie, użytkownik potrzebuje `users.discord_allowed` (administratorzy zawsze mogą). **Osobno dla każdego:** `GET /api/account/discord/link` zaczyna przepływ OAuth tylko do połączenia (zakres `identify`, `OAuthPending.link` = id konta, `returnTo` ograniczony do `/account` lub `/c/<id>`), wraca na ten sam callback co logowanie i zostawia w `identities` wyłącznie id z Discorda (token jest wyrzucany, `email` jest pusty); `POST /api/account/discord/unlink` (409 `last_sign_in` dla konta bez innego sposobu wejścia). Listy, ustawienia i każdy rzut idą przez `DiceBotApi.guildsFor` / `access` (`dicebot.ts`, obliczenie w `discord-perms.ts`, odpowiedzi pamiętane 30 s): osoba, która nie jest członkiem, nie ma kanału do pisania albo której bot nie może obsłużyć, nie dostaje serwera ani kanału, a rzut odpowiada wtedy `discord_no_access` (sam rzut i tak się liczy). Linia autora w embedzie pochodzi z zapytania o członka, nigdy z przeglądarki. Typowa pomyłka: token bota wklejony tam, gdzie ma być klucz tajny OAuth2.
- **Kości z ekipą** (`/teamdice`, publiczne, na górnej belce dla wszystkich): `apps/server/src/teamdice.ts` (`Rooms`, wszystko w pamięci: nic nie trafia do bazy) i `routes/teamdice.ts` (`POST /api/teamdice/join`, `POST /api/teamdice/roll`, `GET /api/teamdice/stream`, strumień Server-Sent Events ze zdarzeniem `state` przy każdym połączeniu, potem `roll` i `members`); strona to `apps/web/src/pages/TeamDice.tsx`. **Bez nicka.** Uczestnik to bilet (losowy token, trzymany w `sessionStorage`; wysyłany w treści albo w zapytaniu) plus nazwa postaci (wpisana w turlaczu, do 30 znaków, może być pusta, zapamiętana w `localStorage`, wysyłana z `join` i z każdym rzutem) plus konto: nazwa wyświetlana pochodzi z sesji na serwerze (nigdy z treści żądania), a osoba bez nazwy wyświetlanej jest gościem. Rzut pokazuje się jako *Postać – gość* albo *Postać – nazwa konta* (`Name` w `TeamDice.tsx`). Nazwy wyświetlane są unikalne między kontami (`names.ts`, `nameKey`; `PATCH /api/auth/me` odpowiada 409 `display_name_taken`), i to powstrzymuje gościa przed podszyciem się pod zalogowanego. Systemy pokoju to `free`, `graal`, `coc7` i `mage` (`rollSystem`): każdy rzuca silnik (`rollDice`, `rollGraal`, `rollPercentile`, `rollPool`) z `app.rng`; odrzucony rzut nie zajmuje miejsca w historii i nie zmienia postaci; postać zmieniona rzutem od razu trafia do listy obecnych. Limity i kody błędów są na początku `teamdice.ts`, każdy z testem. Zamknięcie strony przerywa strumień, co nie może wyrzucać biletu (`pagehide` w `Connected`). Belka jest rysowana także dla odwiedzających, ale jako `.guest-nav` (odwiedzający widzi tylko link do Kości z ekipą): `.nav` to menu zalogowanego, więc zestawy testów czekające na `.nav` nadal znaczą „zalogowany”.
- **Mroczny Graal**: `packages/engine/src/graal.ts` (kości: jedna Kość Testu + Kości Archetypu + Kości Graala, jedynki anulują najwyższe, `windRises`; jako rodzaj żądania `graal` w unii `RollRequest`: `archetype` 0-10, `graal` 0-10, `windSix`; wynik `GraalRollResult` niesie `label`; kości z ekipą wołają `rollGraal` bezpośrednio) i karta `templates/graal/` (`sheet.json` + `sheet.pl.json` + `sheet.en.json`, szablon `"roll": "graal"`). Karta rzuca: `roll: true` przy polach `<id>_now` daje `GraalButton` (`sheet/rolls.tsx`; podpis rzutu to etykieta `group.<id>`), Kości Graala wybiera się w `GraalBar` (`RollCtl.graal`, po rzucie wraca do 0), Wiatr jest czytany z pola `wind` (walidator go wymaga). Log rysuje rzut Graala jako kafelki (`GraalBody`, klasy `td-*` kości z ekipą), a obok „Wiatr rośnie” jest przycisk (`data-wind-raise`), który podnosi `wind` o jeden przez prop `wind` w `RollBar` i zapamiętuje to we wpisie (`windRaised`, `RollCtl.markWindRaised`). Rzut lokalny robi przeglądarka, rzut na Discorda serwer (`windSix` od przeglądarki jest przyjmowane na słowo: zmienia tylko rzut właściciela karty). Jej pola `levels` same ustawiają słowa wokół okienek etykietami `<id>.rating|level|placeholder|none|hidden` (`docs/pl/templates.md`). Reguły i strony: `docs/pl/roadmap.md`, „Mroczny Graal: sprawdzone z podręcznikiem”.
- **Stan klienta**: `useAuth().systems` to własna lista systemów dziennika użytkownika; `useAuth().catalog` to systemy gier mające szablony kart (`/api/catalog/systems`). Nie mylić.

## Co jest zrobione

Etapy 1 do 3, dotychczasowy etap 4 (znajomi, profile do znalezienia po nazwie, zaproszenia adresowane do znajomych, eksport danych użytkownika) z [roadmapy](roadmap.md): konta (e-mail, Google, Discord), sesje otwarte z zapisami i listą oczekujących, eksport .ics i link do Kalendarza Google, dziennik, kalendarz z zajętymi terminami, statystyki, usuwanie konta, strony administratora, zaproszenia do kampanii, członkowie z widokiem tylko do odczytu, ankiety terminów z głosowaniem gości, zapowiedzi, powiadomienia w aplikacji, PL/EN, jasny i ciemny motyw, obraz, szablon Unraida, dokumentacja; oraz etap 5, karty postaci z kośćmi, bot do rzutów, karty w kampaniach, eksport/import/druk karty.

Znane ograniczenia etapu 2: statystyki członka liczą całą historię kampanii, także sprzed jego dołączenia; osoby wpisane w sesji obok członków to same imiona; sesja członka używa systemu kampanii; jeden link zaproszenia na kampanię; brak powiadomień e-mailem; konto bez nazwy wyświetlanej widnieje w ankiecie jako *(bez nazwy)* (dołączenie do kampanii pyta o imię, głosowanie nie).

## Niesprawdzone z piaskownicy

Prawdziwy host Dockera, prawdziwy Unraid, prawdziwy serwer SMTP, prawdziwy Google i prawdziwy tunel Cloudflare są poza zasięgiem piaskownicy, w której powstaje kod. Kod poczty i Google sprawdzono 2026-11-03 w dawnym Charmancerze (ten sam kod); opiekun potwierdził logowanie przez Google na prawdziwym serwerze dawnego Chronomancera 2026-11-13 (przypadek niepotwierdzonego konta działał tylko na atrapie), a logowanie przez Discorda 2026-11-15; poczta nadal nie jest tam sprawdzona. **Nigdy nie uruchomione naprawdę:** bot do rzutów w tym kodzie (w dawnym Charmancerze działał naprawdę na kilku serwerach), migracja 9 na prawdziwej bazie opiekuna, złączona aplikacja na prawdziwym Unraidzie. Te rzeczy testuje opiekun i zgłasza wyniki.

## Sprawdzanie zmiany

```
npm test
```

```
npm run typecheck -w @chronomancer/engine -w @chronomancer/server
```

```
node scripts/build.mjs
```

Części webowej nie da się sprawdzić typami w piaskownicy bez typów Reacta: sprawdzają ją build i `bash scripts/e2e/run.sh` (obejrzyj zrzuty). Zobacz [testing.md](testing.md).

## Wydania

Każdy push do `main` to wydanie; łącz powiązane prace w jeden push. Szczegóły: [releases.md](releases.md).

## Dalej

Etapy 4 i 5 z [roadmapy](roadmap.md) są zrobione, a zmiana nazwy na Erpegownik jest zrobiona wszędzie (domena, repozytorium, obraz i kontener; zobacz [deployment.md](deployment.md#przeniesienie-instalacji-na-nazwe-obrazu-erpegownik)). Co dalej, zdecyduje właściciel; otwarte sprawy są w [roadmap.md](roadmap.md) („Next, from the former Charmancer, not started” i znane ograniczenia). Zobaczone naprawdę na serwerze właściciela (2026-11-16): mail z resetem hasła przez jego SMTP, rzuty na Discordzie pod własnym imieniem i obrazkiem gracza oraz kości z ekipą w dwóch przeglądarkach naraz przez tunel Cloudflare. Jeszcze nie sprawdzone naprawdę: prośba o znajomość i zaproszenie między dwoma prawdziwymi kontami oraz pobranie pliku z danymi.
