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

Zbudowany; logowanie przez Discorda potwierdzono na prawdziwym serwerze 2026-11-15, reszta etapu nie działała tam jeszcze (zobacz [handover.md](handover.md)).

- Sesje otwarte: prowadzący otwiera zapisy na zaplanowanej sesji i dostaje link (`/s/<token>`, widoczność sesji zmienia się na „tylko z linkiem"). Kto go otworzy, widzi sesję i liczbę wolnych miejsc; zapis wymaga konta (niezalogowany jest odsyłany do logowania i wraca). Pierwsze osoby zajmują miejsca (liczba miejsc to pojemność sesji, puste = bez limitu), kolejne trafiają na **listę oczekujących** i wskakują w kolejności, gdy ktoś zrezygnuje, zostanie usunięty albo prowadzący zwiększy liczbę miejsc; zmniejszenie jej cofa ostatnie osoby na listę. Potwierdzone konto jest uczestnikiem sesji, więc widać ją w jego kalendarzu i statystykach; oczekujące nie jest. Wszyscy zainteresowani dostają powiadomienie. Imiona zapisanych widzi tylko prowadzący; strona pod linkiem pokazuje liczby.
- Eksport: plik `.ics` jednej sesji albo wszystkich zaplanowanych (`/api/calendar.ics`) oraz link „dodaj do Kalendarza Google" (zwykły link, bez OAuth). Godziny zostają takie, jak wpisano: bez strefy czasowej, więc kalendarz pokaże je we własnej. Sesja bez godziny to wydarzenie całodniowe; bez czasu trwania plik nie ma końca (Kalendarz Google proponuje godzinę). Nadal **brak importu** z zewnętrznych kalendarzy, z decyzji.
- Logowanie przez Discorda (kod autoryzacji + PKCE, zakresy `identify email`, napisane ręcznie jak to przez Google; konto rozpoznaje się po identyfikatorze Discorda, istniejące konto łączy się tylko po zweryfikowanym adresie). Obaj dostawcy mają jedną funkcję dopasowania kont (`accounts-oauth.ts`).

- Lista otwartych sesji: pole wyboru *Pokaż na liście otwartych sesji* przy linku do zapisów (ustawia `visibility` sesji na `public`; bez niego jest `link`, jak dotąd). Każde **zalogowane** konto widzi wtedy sesję na stronie *Otwarte sesje* (menu *Zapisy*, `/open`): zaplanowaną, od dziś, z liczbą miejsc. Od etapu 4 widzą ją także odwiedzający bez konta (patrz niżej).
- Strona *Zapisy* zaczyna się od sekcji *Moje zapisy*: cudze sesje, na które się zapisałeś (zaplanowane, od dziś), każda z napisem *Ma miejsce* albo *Lista oczekujących* i Twoim miejscem w kolejce, także te spoza listy publicznej. Miejsce na liście oczekujących nie jest nigdzie indziej widoczne, bo nie czyni uczestnikiem.
- Menu jest pogrupowane: *Sesje* (*Moje sesje*, *Moje kampanie*, *Zapisy*), *Terminarz* (*Ustalanie terminów*, *Kalendarz*), *Statystyki*, dzwonek; pod nazwą *Ustawienia konta* (imię, hasło, moje systemy, usunięcie konta, jako zakładki) i, dla administratorów, *Ustawienia administratora* (użytkownicy, system), na końcu *Wyloguj*. `/admin` otwiera listę użytkowników. Adresy stron się nie zmieniły.

Świadomie pominięte: mail do zapisanych, zapis samym imieniem bez konta.

## Etap 4: społeczność

- **Znajomi i wyszukiwalne profile (zrobione).** Przełącznik *Pozwól innym znaleźć mnie po nazwie* (Ustawienia konta, zakładka *Znajomi*) jest domyślnie wyłączony i wymaga nazwy wyświetlanej: adres e-mail nigdy nie jest pokazywany. Zalogowane konto szuka po części nazwy (co najmniej 3 znaki, najwyżej 10 wyników, 60 wyszukań na godzinę) i widzi tylko nazwę. Prośba o znajomość wymaga zgody; gdy obie strony proszą się nawzajem, zgoda jest od razu. Znajomy nie widzi więcej niż obcy we wspólnej kampanii. Ukrycie profilu nie kończy znajomości. Każda strona może zakończyć znajomość, odrzucić prośbę albo ją cofnąć, druga strona nie dostaje o tym wiadomości. Żeby poprosić, trzeba mieć własną nazwę, by druga strona widziała, kto prosi. Ukryty profil odpowiada jak nieistniejący (404). Limit: 20 próśb na godzinę. Dwa konta o tej samej nazwie wyglądają w wynikach tak samo, a prośba idzie do konta za danym wierszem, więc można pomylić imienników.
- **Zaproszenia adresowane do znajomych (zrobione).** Właściciel kampanii (na jej stronie) albo zaplanowanej sesji (w jej formularzu) wybiera znajomego w sekcji *Zaproś znajomego*. Zaprosić można tylko znajomych. Zaproszony dostaje powiadomienie i widzi zaproszenie w *Zapisach*, w sekcji *Zaproszenia*: nazwa kampanii albo data sesji, system i kto prosi, a samej kampanii czy sesji nie widzi, dopóki nie przyjmie. *Przyjmij* czyni go członkiem kampanii albo graczem sesji (wymaga nazwy wyświetlanej, żeby inni widzieli, kto dołączył); *Odrzuć* i *Cofnij* nikogo nie powiadamiają. Zaproszenie kończy się wraz ze znajomością, kampanią, sesją (także gdy przestała być zaplanowana) albo kontem oraz gdy osoba dołączy linkiem. Przyjęte zaproszenie na sesję pomija jej limit miejsc: limit dotyczy zapisów linkiem.
- **Eksport danych użytkownika (zrobione).** *Ustawienia konta*, zakładka *Konto*, *Pobierz plik z danymi*: `GET /api/account/export`, jeden plik JSON (`chronomancer-data-<data>.json`, format `chronomancer-export`, wersja 1, 10 na godzinę). W nim: konto (e-mail, nazwa, język, sposób logowania), własne systemy, kampanie z członkami i ogłoszeniami, sesje z uczestnikami i ogłoszeniami, ankiety terminów z opcjami i głosami, zajęte terminy, znajomi i powiadomienia oraz to, w czym konto brało udział bez bycia właścicielem (kampanie, sesje, zapisy, głosy). Nigdy nie ma w nim skrótu hasła, tokenów sesji i resetu ani linków działających jak klucz (zaproszeń, ankiet, zapisów), a inni ludzie występują pod wybraną nazwą, bez adresu e-mail i bez id. Importu nie ma: plik to kopia do zachowania, z tej samej decyzji co przy kalendarzach.
- **Lista otwartych sesji dla odwiedzających bez konta (zrobione).** `/open` i `GET /api/open` działają bez logowania: ekran logowania ma link *Otwarte sesje*, a lista pokazuje datę, system, czas trwania, wybraną nazwę prowadzącego i liczbę wolnych miejsc. Odwiedzający nigdy nie widzi imion zapisanych, nie dostaje sekcji *Moje zapisy* ani *Zaproszenia*; kliknięcie otwiera stronę pod linkiem, a *Zaloguj się, żeby się zapisać* (albo przycisk na tej stronie) prowadzi do logowania i z powrotem. Sam zapis nadal wymaga konta. Bez logowania lista jest ograniczona po adresie IP. Sesje, przy których prowadzący już zaznaczył pole, stały się od razu widoczne dla wszystkich; podpowiedź przy polu mówi o tym wprost.
- Opcjonalnie: powiadomienia na Discordzie.

## Pomysły na „kiedyś"

Lista rośnie szybciej niż kod, więc pomysły, które nie mają jeszcze miejsca w modelu, trzymamy tutaj i nie wciągamy do etapów:

- Wspólna tożsamość dla całej rodziny aplikacji (jedno logowanie).
- Statystyki wspólne dla ekipy (za zgodą uczestników).
