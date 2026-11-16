# Chronomancer

**PL:** Aplikacja dla graczy i mistrzów gry RPG: dziennik sesji i kampanii, kalendarz, umawianie terminów z ekipą i statystyki roczne (ile sesji, w jakich systemach, ile kampanii, jak długich). Self-hostowana, jeden kontener (Node 22, TypeScript, React, SQLite). Z rodziny aplikacji Charmancer, Datamancer, Melomancer.

**EN:** An app for RPG players and game masters: a log of sessions and campaigns, a calendar, scheduling dates with the group and yearly statistics (how many sessions, in which systems, how many campaigns, how long). Self-hosted, one container (Node 22, TypeScript, React, SQLite). Part of the family with Charmancer, Datamancer and Melomancer.

Status: stages 1 (log, calendar, statistics), 2 (campaigns with a group) and 3 (open sessions, calendar export, Discord) are built; stage 4 is on the roadmap. The repository is private for now.

## Features / Funkcje

| Feature / Funkcja | Stage / Etap |
|---|---|
| Accounts: e-mail + password with activation, Sign in with Google and Discord, password reset, deleting the account / Konta: e-mail + hasło z aktywacją, logowanie przez Google i Discorda, reset hasła, usuwanie konta | 1 |
| Sessions and campaigns, as a player or a GM, past ones too / Sesje i kampanie, jako gracz lub MG, także wsteczne | 1 |
| Your own list of RPG systems, editable / Własna lista systemów RPG, z edycją | 1 |
| Month calendar with busy times / Kalendarz miesięczny z zajętymi terminami | 1 |
| Yearly statistics / Statystyki roczne | 1 |
| PL/EN, light and dark theme / PL/EN, motyw jasny i ciemny | 1 |
| Invitations to a campaign by link, members with a read-only view / Zaproszenia do kampanii linkiem, członkowie z widokiem tylko do odczytu | 2 |
| Date polls with a link, guests can vote; the chosen date becomes a session / Ankiety terminów z linkiem, głosują też goście; wybrany termin staje się sesją | 2 |
| Announcements on a campaign and a session, in-app notifications / Zapowiedzi przy kampanii i sesji, powiadomienia w aplikacji | 2 |
| Open sessions: sign-up link, seats and a waiting list, an optional public list of open sessions, visible without an account (signing up needs one) / Sesje otwarte: link do zapisów, miejsca i lista oczekujących, opcjonalna publiczna lista otwartych sesji, widoczna bez konta (zapis wymaga konta) | 3 |
| .ics export and an "add to Google Calendar" link (no import) / Eksport .ics i link „dodaj do Kalendarza Google” (bez importu) | 3 |
| Sign in with Discord / Logowanie przez Discorda | 3 |
| Friends and profiles that can be found by name (hidden by default) / Znajomi i profile do znalezienia po nazwie (domyślnie ukryte) | 4 |
| Invitations to a campaign or a session addressed to a friend, answered under Sign-ups / Zaproszenia do kampanii i sesji adresowane do znajomego, z odpowiedzią w Zapisach | 4 |
| Download all your data as one JSON file / Pobranie wszystkich swoich danych jednym plikiem JSON | 4 |
| A list of open sessions for visitors without an account / Lista otwartych sesji dla gości bez konta | 4 |

## Documentation / Dokumentacja

| | PL | EN |
|---|---|---|
| Założenia / Concept | [docs/pl/concept.md](docs/pl/concept.md) | [docs/en/concept.md](docs/en/concept.md) |
| Etapy / Roadmap | [docs/pl/roadmap.md](docs/pl/roadmap.md) | [docs/en/roadmap.md](docs/en/roadmap.md) |
| Model danych / Data model | [docs/pl/data-model.md](docs/pl/data-model.md) | [docs/en/data-model.md](docs/en/data-model.md) |
| Wdrożenie / Deployment | [docs/pl/deployment.md](docs/pl/deployment.md) | [docs/en/deployment.md](docs/en/deployment.md) |
| Konfiguracja / Configuration | [docs/pl/configuration.md](docs/pl/configuration.md) | [docs/en/configuration.md](docs/en/configuration.md) |
| Wydania / Releases | [docs/pl/releases.md](docs/pl/releases.md) | [docs/en/releases.md](docs/en/releases.md) |
| Testy / Testing | [docs/pl/testing.md](docs/pl/testing.md) | [docs/en/testing.md](docs/en/testing.md) |
| Rozwój / Development | [docs/pl/development.md](docs/pl/development.md) | [docs/en/development.md](docs/en/development.md) |
| Przekazanie sesji / Handover | [docs/pl/handover.md](docs/pl/handover.md) | [docs/en/handover.md](docs/en/handover.md) |
