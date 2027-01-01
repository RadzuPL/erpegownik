# Erpegownik

**Erpegownik** to aplikacja dla graczy i mistrzów gry RPG, którą stawiasz na własnym serwerze. Łączy w jednym miejscu dziennik sesji i kampanii, umawianie terminów z drużyną, roczne statystyki oraz karty postaci z rzutami kośćmi, także na Discordzie.

Jeden kontener Dockera (Node 22, TypeScript, React, SQLite), interfejs po polsku i angielsku, jasny i ciemny motyw, działa na komputerze i na telefonie.

🇬🇧 [English below](#english)

## Co potrafi

**Dziennik i planowanie**

- Krótki samouczek dla nowego konta, który można pominąć i włączyć ponownie w ustawieniach.
- Sesje i kampanie, jako gracz albo jako MG, także wpisywane wstecz.
- Kalendarz miesięczny z sesjami i zajętymi terminami, eksport do `.ics` i link „dodaj do Kalendarza Google”.
- Ankiety terminów pod linkiem; głosować mogą też goście bez konta, a wybrany termin od razu staje się sesją.
- Zaproszenia do kampanii linkiem albo bezpośrednio do znajomego, zapowiedzi MG, powiadomienia w aplikacji.
- Sesje otwarte: link do zapisów, limit miejsc, lista oczekujących i opcjonalna publiczna lista otwartych sesji.
- Statystyki za rok albo za wszystkie lata: liczba sesji, systemy (z wykresem kołowym), godziny, kampanie, kto najczęściej prowadzi.
- Przekazanie kampanii innemu członkowi i rola MG niezależna od właściciela kampanii.

**Karty postaci**

- Karty liczą wartości pochodne same, mają podpowiedzi, autozapis (który nie nadpisze nowszej zmiany z innego okna), obrazek postaci (z pliku, wklejony ze schowka, np. wycinek ekranu, albo upuszczony, potem kadrowany) i notatki z sesji.
- Rzuty kośćmi z karty, dziennik rzutów i opcjonalne wysyłanie rzutów na kanał Discorda przez bota.
- Kreatory postaci prowadzące krok po kroku przez tworzenie bohatera.
- Karta w kampanii: MG czyta karty graczy, gracze widzą imiona i obrazki postaci, rzuty trafiają do dziennika rzutów kampanii.
- Wspólne karty drużyny (np. Siedziba w Vaesen), które edytują wszyscy członkowie kampanii.
- Eksport i import karty do pliku, druk i PDF, wysłanie kopii na inne konto, linki do podglądu karty tylko do odczytu.
- Własne tagi kart (jedna karta może mieć ich kilka) i szybkie filtry listy: tagi jednym kliknięciem, system, kampania; filtry są zapamiętywane.

**Pozostałe**

- Kości z ekipą: pokoje do wspólnego rzucania pod linkiem, bez zakładania konta.
- Konta z e-mailem i hasłem, logowanie przez Google i Discorda, znajomi, eksport wszystkich swoich danych do JSON, usuwanie konta.
- Podłączenie własnego agenta AI przez [MCP](docs/pl/mcp.md): dopisywanie rozegranych sesji z podglądem i cofnięciem, czytanie i zmiana wartości kart, zakładanie kompletnych kart razem z tagami i portretem.
- Polityka prywatności, regulamin i pytanie o cookies z prawdziwym wyborem; żadnej analityki ani skryptów zewnętrznych.
- Panel administratora: użytkownicy, wszystkie karty (tylko do odczytu), nowości na stronie głównej, stan serwera i sprawdzanie nowszej wersji.

## Obsługiwane systemy

| System | Karta | Kreator | Rzuty z karty |
|---|---|---|---|
| Zew Cthulhu 7. edycja | Badacz (współczesny) | ✓ | test procentowy, kości premii i kary, forsowanie, Szczęście, rozwój |
| Delta Green | Karta Agenta, z numerowanymi polami i profilami papierowego formularza, we własnym wyglądzie (jasny i ciemny) | ✓ | test procentowy, krytyki na dublach, rozwój |
| Mag: Wstąpienie (Świat Mroku) | Mag | ✓ | pula kości, magia, Siła Woli, inicjatywa |
| Mroczny Graal | karta podstawowa i sześć kart fanowskich | ✓ | test z kośćmi Graala |
| Tajemnice Pętli, Tajemnice Powodzi | Dzieciak, Nastolatka | ✓ | pula Year Zero, forsowanie, Szczęście, Duma |
| Vaesen | Postać i Siedziba (wspólna karta), wygląd jak papierowa karta | ✓ | pula Year Zero, Stany fizyczne i psychiczne, pytania po Tajemnicy (PD postaci, punkty rozwoju siedziby), wydawanie PD, Przewagi, Dary i Skazy z rzutem na regenerację, akcje w walce |
| OBSCURE | Postać i rewers karty po śmierci | ✓ | Test Wysiłku |
| Kepler (system autorski) | Postać | ✓ | pula k10 |
| Fallout 2D20 | Człowiek (ghul, supermutant) i robot | ✓ | test 2k20, Kości Walki z lokalizacją trafienia, przerzuty za Szczęście |
| Iron Angels | Postać i pojazd | ✓ | pula k6 z Kośćmi Potęgi i Pancerza |

Systemy są danymi (`templates/`), nie kodem: nowy system to folder z plikami JSON. Opis formatu: [docs/pl/templates.md](docs/pl/templates.md). Reguły zaimplementowane w kartach, z numerami stron podręczników: [docs/pl/rules.md](docs/pl/rules.md).

## Szybki start

```bash
docker run -d --name erpegownik --restart unless-stopped -p 3000:3000 -v ./erpegownik-data:/data -e BASE_URL=http://localhost:3000 -e ADMIN_EMAIL=admin@example.com -e ADMIN_PASSWORD='zmien-to-haslo-123' ghcr.io/radzupl/erpegownik:latest
```

Otwórz http://localhost:3000 i zaloguj się kontem administratora. Bez ustawień SMTP poczta jest wyłączona, a nowe konta aktywujesz sam na stronie **Użytkownicy**.

Pełna instrukcja (Unraid, Cloudflare Tunnel, poczta, Google, Discord, bot do rzutów): [docs/pl/deployment.md](docs/pl/deployment.md). Wszystkie zmienne środowiskowe: [docs/pl/configuration.md](docs/pl/configuration.md).

## Dokumentacja

| Dla kogo | Dokument |
|---|---|
| Wszyscy | [Założenia i funkcje](docs/pl/concept.md) · [Plany](docs/pl/roadmap.md) |
| Gracze i MG | [Karty postaci i kampanie](docs/pl/characters.md) · [Eksport, import i druk karty](docs/pl/export.md) · [Agenci AI (MCP)](docs/pl/mcp.md) · [Reguły z podręczników](docs/pl/rules.md) |
| Administratorzy | [Wdrożenie](docs/pl/deployment.md) · [Konfiguracja](docs/pl/configuration.md) · [Prywatność i regulamin](docs/pl/legal.md) · [Wersje i wydania](docs/pl/releases.md) |
| Programiści | [Rozwój](docs/pl/development.md) · [Model danych](docs/pl/data-model.md) · [Szablony systemów](docs/pl/templates.md) · [Testy](docs/pl/testing.md) |

Notatki dla agentów AI pracujących nad kodem są w [CLAUDE.md](CLAUDE.md) i [docs/agent/](docs/agent/) (po angielsku).

## Prawa do systemów gier

Erpegownik to nieoficjalne narzędzie fanowskie, niezwiązane z wydawcami ani autorami obsługiwanych gier. Repozytorium nie zawiera tekstów, grafik ani logotypów z podręczników: tylko nazwy pól i cech, liczby, wzory i krótkie podpowiedzi własnymi słowami, z numerami stron, żeby każdy mógł sprawdzić regułę we własnym egzemplarzu. Nazwy gier należą do ich właścicieli. Kepler to system autorski niezależnego twórcy i prawa do niego należą do autora. Szczegóły: [docs/pl/development.md](docs/pl/development.md#źródła-i-prawa).

## Licencja

Kod jest udostępniony na licencji [GNU AGPL-3.0](LICENSE): możesz go używać, zmieniać i stawiać u siebie, a jeśli udostępniasz innym zmienioną wersję jako usługę, musisz udostępnić też jej kod. Licencja obejmuje kod Erpegownika, nie prawa do samych gier: nazwy systemów i treści z nich należą do ich właścicieli (zobacz wyżej). Czcionka Inter jest na licencji [SIL Open Font License](apps/web/public/fonts/OFL.txt).

---

<a id="english"></a>

# Erpegownik (English)

**Erpegownik** is a self-hosted app for tabletop RPG players and game masters. It brings together a diary of sessions and campaigns, scheduling with your group, yearly statistics, and character sheets with dice rolls, including rolls posted to Discord.

One Docker container (Node 22, TypeScript, React, SQLite), a Polish and English interface, light and dark themes, works on desktop and on a phone.

## Features

**Diary and planning**

- A short tutorial for a new account, which can be skipped and turned on again in the settings.
- Sessions and campaigns, as a player or as a GM, including past ones.
- A month calendar with sessions and busy times, `.ics` export and an "add to Google Calendar" link.
- Date polls behind a link; guests without an account can vote too, and the chosen date becomes a session.
- Campaign invitations by link or directly to a friend, GM announcements, in-app notifications.
- Open sessions: a sign-up link, a seat limit, a waiting list and an optional public list of open sessions.
- Statistics for one year or all years: number of sessions, systems (with a pie chart), hours, campaigns, who runs games for you most often.
- Handing a campaign over to another member, and a GM role that does not have to be the campaign's owner.

**Character sheets**

- Sheets work out derived values on their own, with tooltips, autosave (which never overwrites a newer change from another window), a character picture (from a file, pasted from the clipboard such as a screen snip, or dropped, then cropped) and session notes.
- Dice rolls from the sheet, a roll log, and optional posting of rolls to a Discord channel by a bot.
- Creation wizards that walk you through making a character.
- Sheets in a campaign: the GM reads the players' sheets, players see the characters' names and pictures, rolls go to the campaign's roll log.
- Shared group cards (such as the Headquarters in Vaesen) that every member of the campaign can edit.
- Export and import of a sheet to a file, print and PDF, sending a copy to another account, read-only view links.
- Your own tags on sheets (one sheet can carry several) and quick filters of the list: tags in one click, system, campaign; the filters are remembered.

**Other**

- Team dice: rooms for rolling dice together behind a link, no account needed.
- Accounts with e-mail and password, sign-in with Google and Discord, friends, export of all your data as JSON, account deletion.
- Connect your own AI agent over [MCP](docs/en/mcp.md): add sessions you already played with a preview and an undo, read sheets and change their values, make complete sheets with tags and a portrait.
- A privacy policy, terms and a cookie question with a real choice; no analytics and no third-party scripts.
- An administrator panel: users, all sheets (read only), news on the start page, server status and a check for a newer release.

## Supported systems

| System | Sheet | Wizard | Rolls from the sheet |
|---|---|---|---|
| Call of Cthulhu 7th edition | Investigator (modern) | ✓ | percentile test, bonus and penalty dice, push, Luck, development |
| Delta Green | Agent sheet, with the numbered boxes and profiles of the paper form, in a look of its own (light and dark) | ✓ | percentile test, criticals on doubles, development |
| Mage: The Ascension (World of Darkness) | Mage | ✓ | dice pool, magic, Willpower, initiative |
| Mroczny Graal | base sheet and six fan sheets | ✓ | test with Graal dice |
| Tales from the Loop, Things from the Flood | Kid, Teen | ✓ | Year Zero pool, push, Luck, Pride |
| Vaesen | Character and Headquarters (shared card), styled like the paper sheet | ✓ | Year Zero pool, physical and mental Conditions, questions after a Mystery (character XP, Headquarters development points), spending XP, Advantages, Gifts and Flaws with the regeneration roll, combat actions |
| OBSCURE | Character and the back of the card after death | ✓ | Effort Test |
| Kepler (independent system) | Character | ✓ | d10 pool |
| Fallout 2D20 | Human (ghoul, super mutant) and robot | ✓ | 2d20 test, Combat Dice with the hit location, rerolls for Luck |
| Iron Angels | Character and vehicle | ✓ | d6 pool with Power and Armour Dice |

Systems are data (`templates/`), not code: a new system is a folder of JSON files. The format: [docs/en/templates.md](docs/en/templates.md). The rules implemented in the sheets, with page numbers of the rulebooks: [docs/en/rules.md](docs/en/rules.md). Most of the supported games are published in Polish, so the sheets follow the Polish editions; English labels use standard terms.

## Quick start

```bash
docker run -d --name erpegownik --restart unless-stopped -p 3000:3000 -v ./erpegownik-data:/data -e BASE_URL=http://localhost:3000 -e ADMIN_EMAIL=admin@example.com -e ADMIN_PASSWORD='change-me-please-123' ghcr.io/radzupl/erpegownik:latest
```

Open http://localhost:3000 and sign in with the admin account. Without SMTP settings e-mail is off and you activate new accounts yourself on the **Users** page.

The full guide (Unraid, Cloudflare Tunnel, e-mail, Google, Discord, the dice bot): [docs/en/deployment.md](docs/en/deployment.md). All environment variables: [docs/en/configuration.md](docs/en/configuration.md).

## Documentation

| Audience | Documents |
|---|---|
| Everyone | [Concept and features](docs/en/concept.md) · [Roadmap](docs/en/roadmap.md) |
| Players and GMs | [Character sheets and campaigns](docs/en/characters.md) · [Export, import and print](docs/en/export.md) · [AI agents (MCP)](docs/en/mcp.md) · [Rules from the books](docs/en/rules.md) |
| Administrators | [Deployment](docs/en/deployment.md) · [Configuration](docs/en/configuration.md) · [Privacy and terms](docs/en/legal.md) · [Versions and releases](docs/en/releases.md) |
| Developers | [Development](docs/en/development.md) · [Data model](docs/en/data-model.md) · [System templates](docs/en/templates.md) · [Testing](docs/en/testing.md) |

Notes for AI coding agents are in [CLAUDE.md](CLAUDE.md) and [docs/agent/](docs/agent/).

## Rights to the game systems

Erpegownik is an unofficial fan tool, not affiliated with the publishers or authors of the supported games. The repository contains no text, artwork or logos from the rulebooks: only field and trait names, numbers, formulas and short hints in its own words, with page numbers so that anyone can check a rule in their own copy. Game names belong to their owners. Kepler is an independent system whose rights belong to its author. Details: [docs/en/development.md](docs/en/development.md#sources-and-rights).

## Licence

The code is released under the [GNU AGPL-3.0](LICENSE): you may use it, change it and host it yourself, and if you offer a modified version to others as a service, you have to publish its code too. The licence covers Erpegownik's code, not rights to the games themselves: system names and content belong to their owners (see above). The Inter font is under the [SIL Open Font License](apps/web/public/fonts/OFL.txt).
