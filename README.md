# Chronomancer

**PL:** Aplikacja dla graczy i mistrzów gry RPG: dziennik sesji i kampanii, kalendarz, umawianie terminów z ekipą i statystyki roczne (ile sesji, w jakich systemach, ile kampanii, jak długich). Self-hostowana, jeden kontener (Node 22, TypeScript, React, SQLite). Z rodziny aplikacji Charmancer, Datamancer, Melomancer.

**EN:** An app for RPG players and game masters: a log of sessions and campaigns, a calendar, scheduling dates with the group and yearly statistics (how many sessions, in which systems, how many campaigns, how long). Self-hosted, one container (Node 22, TypeScript, React, SQLite). Part of the family with Charmancer, Datamancer and Melomancer.

Status: stages 1 (log, calendar, statistics) and 2 (campaigns with a group) are built; stages 3–4 are on the roadmap. The repository is private for now.

## Features / Funkcje

| Feature / Funkcja | Stage / Etap |
|---|---|
| Accounts: e-mail + password with activation, Sign in with Google, password reset, deleting the account / Konta: e-mail + hasło z aktywacją, logowanie przez Google, reset hasła, usuwanie konta | 1 |
| Sessions and campaigns, as a player or a GM, past ones too / Sesje i kampanie, jako gracz lub MG, także wsteczne | 1 |
| Your own list of RPG systems, editable / Własna lista systemów RPG, z edycją | 1 |
| Month calendar with busy times / Kalendarz miesięczny z zajętymi terminami | 1 |
| Yearly statistics / Statystyki roczne | 1 |
| PL/EN, light and dark theme / PL/EN, motyw jasny i ciemny | 1 |
| Invitations to a campaign by link, members with a read-only view / Zaproszenia do kampanii linkiem, członkowie z widokiem tylko do odczytu | 2 |
| Date polls with a link, guests can vote; the chosen date becomes a session / Ankiety terminów z linkiem, głosują też goście; wybrany termin staje się sesją | 2 |
| Announcements on a campaign and a session, in-app notifications / Zapowiedzi przy kampanii i sesji, powiadomienia w aplikacji | 2 |
| Session sign-ups, .ics export, Discord login / Zapisy na sesje, eksport .ics, logowanie przez Discorda | 3 |
| Friends, searchable profiles, data export / Znajomi, wyszukiwalne profile, eksport danych | 4 |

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
