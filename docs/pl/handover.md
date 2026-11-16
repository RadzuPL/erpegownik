# Podsumowanie projektu: jak zacząć nową sesję

🇬🇧 [English version](../en/handover.md)

## Czym jest

Chronomancer to self-hostowany dziennik sesji RPG: użytkownik prowadzi swoje sesje i kampanie, wewnętrzny kalendarz z zajętymi terminami i dostaje statystyki roczne (sesje, godziny, systemy, kampanie, średnie). To rodzeństwo Charmancera (ten sam stos, wygląd i wdrożenie). Pomysł, etapy i model danych są w [concept.md](concept.md), [roadmap.md](roadmap.md) i [data-model.md](data-model.md).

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
| Teksty (PL i EN, zgodność pilnuje TypeScript) | `apps/web/src/i18n.tsx` |
| Kolory (zmienne w zestawie ciemnym i jasnym) | `apps/web/src/styles.css` |

## Jak to działa, w skrócie

- Daty i godziny są trzymane tak, jak wpisano (`RRRR-MM-DD`, `GG:MM`), bez stref czasowych: sesja o 18:00 jest o 18:00 dla wszystkich.
- Uczestnik sesji lub kampanii to konto **albo** imię wpisane ręcznie (`user_id` puste); właściciel zawsze ma własny wiersz uczestnika. Na tym budują kolejne etapy.
- Statystyki liczą się na żądanie z odbytych sesji użytkownika; nic nie jest przechowywane.
- Cudze dane zawsze odpowiadają 404, nigdy 403. Wszystko, co zapisuje, przechodzi przez sprawdzanie właściciela w `diary.ts`.
- Usunięcie konta kasuje własne dane użytkownika, a we współdzielonych zamienia go na `deleted user`.
- **Każde konto ma własną listę systemów** (`systems.created_by`); wspólnej listy nie ma. Nowe konto zaczyna bez systemów i dodaje je przy tworzeniu kampanii lub sesji albo na `/systems`, gdzie też je przemianowuje i usuwa (`POST`/`PUT`/`DELETE /api/systems`); system w użyciu nie da się usunąć. Nazwy są unikalne w obrębie jednej listy, bez rozróżniania wielkości liter; dwie osoby mogą mieć „D&D 5e”. Migracja 4 usunęła listę startową: kto używał któregoś z jej systemów, dostał własną kopię. Klucz kanoniczny do powiązania systemu z szablonem Charmancera można dodać później jako kolumnę, która może być pusta, bez zmian w istniejących danych.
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
- Akcent to przygaszony żółty: `--accent` i `--accent-text` w obu zestawach kolorów. Kolor wchodzi jako zmienna, nigdy jako hex w regule.
- Bez skryptów i stylów inline (CSP to `script-src 'self'`); motyw to `public/theme.js`.

## Co jest zrobione

Etapy 1 do 3 i dotychczasowy etap 4 (znajomi, profile do znalezienia po nazwie, zaproszenia adresowane do znajomych, eksport danych użytkownika) z [roadmapy](roadmap.md): konta (e-mail, Google, Discord), sesje otwarte z zapisami i listą oczekujących, eksport .ics i link do Kalendarza Google, dziennik, kalendarz z zajętymi terminami, statystyki, usuwanie konta, strony administratora, zaproszenia do kampanii, członkowie z widokiem tylko do odczytu, ankiety terminów z głosowaniem gości, zapowiedzi, powiadomienia w aplikacji, PL/EN, jasny i ciemny motyw, obraz, szablon Unraida, dokumentacja.

Znane ograniczenia etapu 2: statystyki członka liczą całą historię kampanii, także sprzed jego dołączenia; osoby wpisane w sesji obok członków to same imiona; sesja członka używa systemu kampanii; jeden link zaproszenia na kampanię; brak powiadomień e-mailem; konto bez nazwy wyświetlanej widnieje w ankiecie jako *(bez nazwy)* (dołączenie do kampanii pyta o imię, głosowanie nie).

## Niesprawdzone z piaskownicy

Prawdziwy host Dockera, prawdziwy Unraid, prawdziwy serwer SMTP, prawdziwy Google i prawdziwy tunel Cloudflare są poza zasięgiem piaskownicy, w której powstaje kod. Kod poczty i Google jest wspólny z Charmancerem, gdzie oba sprawdzono 2026-11-03. W samym Chronomancerze opiekun potwierdził logowanie przez Google na prawdziwym serwerze 2026-11-13 (przypadek niepotwierdzonego konta działał tylko na atrapie); poczta nadal nie jest tam sprawdzona, a logowanie przez Discorda opiekun potwierdził na prawdziwym serwerze 2026-11-15. Te rzeczy testuje opiekun i zgłasza wyniki.

## Sprawdzanie zmiany

```
npm test
```

```
npm run typecheck -w @chronomancer/server
```

```
node scripts/build.mjs
```

Części webowej nie da się sprawdzić typami w piaskownicy bez typów Reacta: sprawdzają ją build i `bash scripts/e2e/run.sh` (obejrzyj zrzuty). Zobacz [testing.md](testing.md).

## Wydania

Każdy push do `main` to wydanie; łącz powiązane prace w jeden push. Szczegóły: [releases.md](releases.md).

## Dalej

Etap 4 z [roadmapy](roadmap.md) jest zrobiony; co dalej, zdecyduje właściciel. Jeszcze nie sprawdzone naprawdę: migracje 7 i 8 na bazie właściciela, prośba o znajomość i zaproszenie między dwoma prawdziwymi kontami, pobranie pliku z danymi oraz poczta.
