# Chronomancer: etapy

Kolejność: najpierw rzecz, która działa przy jednym użytkowniku i od razu daje pożytek (dziennik i statystyki), na końcu „społeczność", która jest najdroższa i najmniej potrzebna małej ekipie.

## Etap 1: dziennik, kalendarz, statystyki (gotowy)

- Konta: e-mail z hasłem (aktywacja linkiem albo przez administratora), Google OAuth, reset hasła, zmiana nazwy i hasła.
- **Usuwanie konta** (z potwierdzeniem hasłem lub e-mailem).
- Każde konto ma własną listę systemów RPG (na początku pusta; dodawanie przy kampanii lub sesji, zmiana nazwy i usuwanie na stronie *Moje systemy*). Sesja kampanii dostaje jej system.
- Kampanie (jako gracz albo MG): system, MG, opis, status, uczestnicy wpisani ręcznie.
- Sesje: z kampanią albo bez, data, godzina, czas trwania, system, uczestnicy (ręcznie), status, opis. Dopisywanie wstecz.
- Kalendarz miesięczny z „+": nowa sesja albo zajęty termin.
- Statystyki roczne (wybór roku).
- Panel administratora: użytkownicy (aktywacja, blokada).
- PL/EN, jasny i ciemny motyw, przygaszony żółty akcent.
- Wdrożenie: obraz w GHCR, szablon Unraid, dokumentacja.

## Etap 2: kampanie z ekipą

Zbudowany; na prawdziwym serwerze jeszcze nie działał (zobacz [handover.md](handover.md)).

- Zaproszenia do kampanii linkiem (jeden link na kampanię, ważny 14 dni, można go odnowić i wyłączyć). Kto go otworzy, loguje się, może wskazać „to ja" przy imieniu wpisanym przez prowadzącego i zostaje członkiem. Kampania przyjmuje najwyżej 50 kont.
- Członek widzi kampanię i wszystkie jej sesje **tylko do odczytu**; zmienia wszystko wyłącznie prowadzący. Członek może wyjść, prowadzący może usunąć członka. Statystyki członka liczą sesje kampanii, do których należy (także te zagrane, zanim dołączył).
- Ankiety terminów z linkiem (`/p/<token>`): od 2 do 20 terminów, odpowiedzi *tak / może / nie*, najlepszy termin jest oznaczony. Konta głosują jako one same (terminy, które kolidują z zajętym terminem albo inną planowaną sesją, zaczynają od *nie*); goście głosują pod podpisem i dostają osobisty link z tokenem edycji (token jest też zapamiętany w przeglądarce). Prowadzący decyduje, czy goście są wpuszczani. Dane gości znikają 30 dni po zamknięciu ankiety.
- Zamknięcie ankiety wybiera termin: ankieta kampanii tworzy planowaną sesję kampanii (widać ją w kalendarzach członków), ankieta bez kampanii może utworzyć sesję z osobami, które odpowiedziały *tak*.
- Zapowiedzi prowadzącego przy kampanii i przy sesji.
- Powiadomienia w aplikacji (tabela `notifications` z polem `channel`, na razie tylko `app`): dzwonek w menu z liczbą nieprzeczytanych i strona z listą. Rodzaje: ktoś dołączył / wyszedł, usunięto Cię, nowa ankieta, wybrany termin, zapowiedź.

Świadomie pominięte: powiadomienia e-mailem (pole `channel` zostawia drzwi otwarte), drugi prowadzący, kilka linków zaproszenia na kampanię, gość w kampanii (gość tylko głosuje w ankietach).

## Etap 3: zapisy na sesje i eksporty kalendarza

- Sesje otwarte: miejsca, zapisy, lista rezerwowa. Dostęp przez link (widoczność „tylko z linkiem").
- Eksport .ics i link „dodaj do Kalendarza Google".
- Logowanie przez Discord.

## Etap 4: społeczność

- Znajomi, wyszukiwalne profile (domyślnie niewidoczne), publiczna lista otwartych sesji.
- Eksport danych użytkownika.
- Opcjonalnie: powiadomienia na Discordzie.

## Pomysły na „kiedyś"

Lista rośnie szybciej niż kod, więc pomysły, które nie mają jeszcze miejsca w modelu, trzymamy tutaj i nie wciągamy do etapów:

- Wspólna tożsamość dla całej rodziny aplikacji (jedno logowanie).
- Statystyki wspólne dla ekipy (za zgodą uczestników).
