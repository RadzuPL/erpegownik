# Erpegownik

**PL:** Aplikacja dla graczy i mistrzów gry RPG: dziennik sesji i kampanii, kalendarz, umawianie terminów z ekipą, statystyki roczne oraz karty postaci (Zew Cthulhu 7. ed., Mag: Wstąpienie, Mroczny Graal) z rzutami kośćmi, także na Discordzie, oraz pokoje do wspólnych rzutów z ekipą. Self-hostowana, jeden kontener (Node 22, TypeScript, React, SQLite). Powstała ze złączenia dwóch aplikacji, Chronomancera (dziennik sesji) i Charmancera (karty postaci). Datamancer i Melomancer to osobne aplikacje.

**EN:** An app for RPG players and game masters: a log of sessions and campaigns, a calendar, scheduling dates with the group, yearly statistics, and character sheets (Call of Cthulhu 7th ed., Mage: The Ascension, Mroczny Graal) with dice rolls, also on Discord, and rooms for rolling dice together with friends. Self-hosted, one container (Node 22, TypeScript, React, SQLite). It was made by merging two apps, Chronomancer (the session diary) and Charmancer (character sheets). Datamancer and Melomancer are separate apps.

Status: stages 1 to 5 are built (stage 5 = the character sheets brought over from Charmancer). The repository, the image (`ghcr.io/radzupl/erpegownik`), the container and the domain are named Erpegownik; the database file, the cookies, the browser storage keys and the package scope still say `chronomancer` on purpose (renaming them would log everybody out or start an empty database).

## Features / Funkcje

| Feature / Funkcja | Stage / Etap |
|---|---|
| Accounts: e-mail + password with activation, Sign in with Google and Discord, password reset, deleting the account / Konta: e-mail + hasło z aktywacją, logowanie przez Google i Discorda, reset hasła, usuwanie konta | 1 |
| Sessions and campaigns, as a player or a GM, past ones too / Sesje i kampanie, jako gracz lub MG, także wsteczne | 1 |
| Your own list of RPG systems, editable / Własna lista systemów RPG, z edycją | 1 |
| Month calendar with busy times / Kalendarz miesięczny z zajętymi terminami | 1 |
| Statistics for a year or for all years / Statystyki dla roku albo wszystkich lat | 1 |
| PL/EN, light and dark theme / PL/EN, motyw jasny i ciemny | 1 |
| Invitations to a campaign by link, members with a read-only view / Zaproszenia do kampanii linkiem, członkowie z widokiem tylko do odczytu | 2 |
| Date polls with a link, guests can vote; the chosen date becomes a session / Ankiety terminów z linkiem, głosują też goście; wybrany termin staje się sesją | 2 |
| Announcements on a campaign and a session, in-app notifications / Zapowiedzi przy kampanii i sesji, powiadomienia w aplikacji | 2 |
| Handing a campaign over to a member (an offer they accept), the GM as a role of the campaign who reads the sheets and writes announcements without owning it / Przekazanie kampanii członkowi (propozycja, którą przyjmuje), MG jako rola w kampanii, który czyta karty i pisze ogłoszenia, nie będąc właścicielem | 4 |
| Open sessions: sign-up link, seats and a waiting list, an optional public list of open sessions, visible without an account (signing up needs one) / Sesje otwarte: link do zapisów, miejsca i lista oczekujących, opcjonalna publiczna lista otwartych sesji, widoczna bez konta (zapis wymaga konta) | 3 |
| .ics export and an "add to Google Calendar" link (no import) / Eksport .ics i link „dodaj do Kalendarza Google” (bez importu) | 3 |
| Sign in with Discord / Logowanie przez Discorda | 3 |
| A picture of the account: uploaded and cropped from a bigger image (drag and zoom), or taken from Google / Discord (when the account is made with it, and with a button on the Account page); shown small next to the name in the top bar and in the lists of people; the same crop in front of the picture of a character / Obrazek konta: wgrywany i kadrowany z większego zdjęcia (przeciąganie i powiększanie) albo pobierany z Google / Discorda (przy zakładaniu konta tym logowaniem i przyciskiem na stronie Konto); mały obok nazwy w górnym pasku i na listach osób; to samo kadrowanie przed obrazkiem postaci | 5 |
| Friends and profiles that can be found by name (hidden by default) / Znajomi i profile do znalezienia po nazwie (domyślnie ukryte) | 4 |
| Invitations to a campaign or a session addressed to a friend, answered under Sign-ups / Zaproszenia do kampanii i sesji adresowane do znajomego, z odpowiedzią w Zapisach | 4 |
| Download all your data as one JSON file / Pobranie wszystkich swoich danych jednym plikiem JSON | 4 |
| A list of open sessions for visitors without an account / Lista otwartych sesji dla gości bez konta | 4 |
| Character sheets for Call of Cthulhu 7th ed., Mage: The Ascension and Mroczny Graal (five Archetypes with the dice given and the dice left, the Taint and the Wind of Corruption, a 🎲 at every Archetype): automatic calculation, tooltips, autosave that never overwrites newer work from another window (also for notes, settings and the picture), picture, session notes / Karty postaci do Zewu Cthulhu 7. ed., Maga: Wstąpienie i Mrocznego Graala (pięć Archetypów z kośćmi przydzielonymi i pozostałymi, Skaza i Wiatr Spaczenia, 🎲 przy każdym Archetypie): automatyczne liczenie, podpowiedzi, autozapis, który nie nadpisze nowszej pracy z innego okna (także notatek, ustawień i obrazka), obrazek, notatki z sesji | 5 |
| Dice on the sheet (test, bonus/penalty dice, push, Luck, development, dice pools), a log of rolls; optionally posted to a Discord channel by the dice bot, which lists only the servers and channels open to the person and signs the message with their name, or posts it under their name and picture where the bot may make webhooks / Kości na karcie (test, kości bonusowe i kary, pchnięcie, Szczęście, rozwój, pule kości), dziennik rzutów; opcjonalnie wysyłane na kanał Discorda przez bota, który pokazuje tylko serwery i kanały otwarte dla danej osoby i podpisuje wiadomość jej imieniem albo pisze jej imieniem i obrazkiem tam, gdzie bot może robić webhooki | 5 |
| **Team dice** / Kości z ekipą: a link in the top bar, open to everybody (no account needed): type a room name and you are in; the character you play is typed in the roller and every roll is signed *Character – guest* or *Character – account name*; a strip of dice, a choice of system (free dice, Mroczny Graal, Call of Cthulhu, Mage), a link to copy; rooms live in the server's memory only. Display names of accounts are unique. / Link na górnej belce, otwarty dla wszystkich (konto niepotrzebne): wpisz nazwę pokoju i jesteś w środku; postać wpisuje się w turlaczu, a rzut jest podpisany *Postać – gość* albo *Postać – nazwa konta*; pasek kości, wybór systemu (wolne kości, Mroczny Graal, Zew Cthulhu, Mag), link do skopiowania; pokoje żyją tylko w pamięci serwera. Nazwy wyświetlane kont są unikalne. | 5 |
| A character in a campaign: the GM reads the sheet (read only), the players see the name and the picture / Postać w kampanii: MG czyta kartę (tylko do odczytu), gracze widzą imię i obrazek | 5 |
| A character in a session: a friend who accepted an invitation brings a sheet of their own, the GM of the session (also one the organiser names) reads the sheets read only, everybody sees who plays what / Postać na sesji: znajomy, który przyjął zaproszenie, wybiera własną kartę, MG sesji (także wskazany przez organizatora) czyta karty tylko do odczytu, wszyscy widzą, kto kim gra | 5 |
| Sessions and campaigns on tabs, a warning before leaving with unsaved changes, a limit of players and a separate limit of sign-ups, taking a participant out of a session, marking a campaign member as absent from one session so that it does not count in their statistics / Sesje i kampanie na zakładkach, ostrzeżenie przed wyjściem z niezapisanymi zmianami, limit graczy i osobny limit zapisów, usuwanie uczestnika z sesji, oznaczanie członka kampanii jako nieobecnego na jednej sesji, żeby nie liczyła mu się do statystyk | 5 |
| Export and import of a sheet to a file, print / PDF, send a copy to another account / Eksport i import karty do pliku, druk / PDF, wysłanie kopii na inne konto | 5 |
| A friend link (`/f/<token>`): send it to anybody and they become your friend with one click, also when your profile is hidden; a new account is told to set a display name and to decide whether it can be found / Link do znajomych (`/f/<token>`): wyślij go komukolwiek, a ta osoba jednym kliknięciem zostanie Twoim znajomym, także gdy profil jest ukryty; nowe konto dostaje powiadomienie, żeby ustawić nazwę wyświetlaną i zdecydować, czy można je znaleźć | 5 |
| A start page for visitors: what Erpegownik does, with small pictures, the sign-in box beside it, and the latest news written by an administrator (a public list at `/news`, per language of the page) / Strona główna dla gości: co robi Erpegownik, z małymi obrazkami, okienko logowania obok i najnowsze nowości pisane przez administratora (publiczna lista pod `/news`, według języka strony) | 5 |
| A question about cookies with a real choice (necessary only, or also remember language, theme and recent rooms on this device), a public Privacy policy (`/privacy`) and Terms (`/terms`) in Polish and English, naming the controller you set in `OPERATOR_NAME` and `CONTACT_EMAIL` / Pytanie o cookies z prawdziwym wyborem (tylko niezbędne albo także zapamiętywanie języka, motywu i ostatnich pokoi na tym urządzeniu), publiczna Polityka prywatności (`/privacy`) i Regulamin (`/terms`) po polsku i angielsku, z administratorem ustawionym w `OPERATOR_NAME` i `CONTACT_EMAIL` | 4 |
| Connect your own AI agent (MCP): a personal token and one address; the agent adds already played sessions with a preview and an undo, and can read the diary, never delete / Podłącz własnego agenta AI (MCP): osobisty token i jeden adres; agent dodaje odbyte sesje z podglądem i cofnięciem oraz czyta dziennik, niczego nie kasuje | 4 |
| Administrator: all sheets (read only), users, news, and a Settings page with the version and a check for a newer release, uptime, state of the dice bot, load of the container and statistics / Administrator: wszystkie karty (tylko do odczytu), użytkownicy, nowości oraz strona Ustawienia z wersją i sprawdzaniem nowszego wydania, czasem działania, stanem bota, obciążeniem kontenera i statystykami | 5 |

## Documentation / Dokumentacja

| | PL | EN |
|---|---|---|
| Założenia / Concept | [docs/pl/concept.md](docs/pl/concept.md) | [docs/en/concept.md](docs/en/concept.md) |
| Etapy / Roadmap | [docs/pl/roadmap.md](docs/pl/roadmap.md) | [docs/en/roadmap.md](docs/en/roadmap.md) |
| Agenci AI (MCP) / AI agents (MCP) | [docs/pl/mcp.md](docs/pl/mcp.md) | [docs/en/mcp.md](docs/en/mcp.md) |
| Model danych / Data model | [docs/pl/data-model.md](docs/pl/data-model.md) | [docs/en/data-model.md](docs/en/data-model.md) |
| Postacie i kampanie / Characters and campaigns | [docs/pl/characters.md](docs/pl/characters.md) | [docs/en/characters.md](docs/en/characters.md) |
| Szablony systemów / Templates | [docs/pl/templates.md](docs/pl/templates.md) | [docs/en/templates.md](docs/en/templates.md) |
| Eksport, import i druk karty / Export, import and print | [docs/pl/export.md](docs/pl/export.md) | [docs/en/export.md](docs/en/export.md) |
| Reguły z podręczników / Rules checked against the books | [docs/pl/rules.md](docs/pl/rules.md) | [docs/en/rules.md](docs/en/rules.md) |
| Wdrożenie / Deployment | [docs/pl/deployment.md](docs/pl/deployment.md) | [docs/en/deployment.md](docs/en/deployment.md) |
| Konfiguracja / Configuration | [docs/pl/configuration.md](docs/pl/configuration.md) | [docs/en/configuration.md](docs/en/configuration.md) |
| Wydania / Releases | [docs/pl/releases.md](docs/pl/releases.md) | [docs/en/releases.md](docs/en/releases.md) |
| Testy / Testing | [docs/pl/testing.md](docs/pl/testing.md) | [docs/en/testing.md](docs/en/testing.md) |
| Rozwój / Development | [docs/pl/development.md](docs/pl/development.md) | [docs/en/development.md](docs/en/development.md) |
| Przekazanie sesji / Handover | [docs/pl/handover.md](docs/pl/handover.md) | [docs/en/handover.md](docs/en/handover.md) |
