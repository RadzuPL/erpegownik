# Erpegownik: etapy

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
- **Eksport danych użytkownika (zrobione).** *Ustawienia konta*, zakładka *Konto*, *Pobierz plik z danymi*: `GET /api/account/export`, jeden plik JSON (`chronomancer-data-<data>.json`, format `erpegownik-export`, wersja 2, 10 na godzinę). W nim: konto (e-mail, nazwa, język, sposób logowania), własne systemy, kampanie z członkami i ogłoszeniami, sesje z uczestnikami i ogłoszeniami, ankiety terminów z opcjami i głosami, zajęte terminy, znajomi i powiadomienia oraz to, w czym konto brało udział bez bycia właścicielem (kampanie, sesje, zapisy, głosy). Nigdy nie ma w nim skrótu hasła, tokenów sesji i resetu ani linków działających jak klucz (zaproszeń, ankiet, zapisów), a inni ludzie występują pod wybraną nazwą, bez adresu e-mail i bez id. Importu nie ma: plik to kopia do zachowania, z tej samej decyzji co przy kalendarzach.
- **Lista otwartych sesji dla odwiedzających bez konta (zrobione).** `/open` i `GET /api/open` działają bez logowania: ekran logowania ma link *Otwarte sesje*, a lista pokazuje datę, system, czas trwania, wybraną nazwę prowadzącego i liczbę wolnych miejsc. Odwiedzający nigdy nie widzi imion zapisanych, nie dostaje sekcji *Moje zapisy* ani *Zaproszenia*; kliknięcie otwiera stronę pod linkiem, a *Zaloguj się, żeby się zapisać* (albo przycisk na tej stronie) prowadzi do logowania i z powrotem. Sam zapis nadal wymaga konta. Bez logowania lista jest ograniczona po adresie IP. Sesje, przy których prowadzący już zaznaczył pole, stały się od razu widoczne dla wszystkich; podpowiedź przy polu mówi o tym wprost.
- Opcjonalnie: powiadomienia na Discordzie.

## Etap 5: karty postaci (złączone z Charmancera)

Zbudowany. Karty, kości i bot do rzutów pochodzą z dawnego Charmancera; nowe jest to, jak łączą się z dziennikiem: jedno konto, jeden zestaw kampanii, jedna aplikacja Discorda.

- Karty postaci do Zewu Cthulhu 7. edycji (współczesna karta badacza) i Maga: Wstąpienie, z automatycznym liczeniem, nadpisywaniem, autozapisem, który nigdy nie nadpisuje nowszej pracy (`rev`, 409 `card_changed`), PL/EN, podpowiedziami, obrazkiem, notatkami z sesji i zakładką **Ustawienia** z zasadami opcjonalnymi. Reguły, na których stoją, z numerami stron podręczników: [rules.md](rules.md). Format szablonów: [templates.md](templates.md).
- Kości: rzut przy każdej cesze i umiejętności, pula kości na karcie Maga, dziennik rzutów z pchnięciem, Szczęściem i rozwojem, wolne kości. Rzuty zostają w przeglądarce albo idą przez bota na kanał Discorda wybrany dla karty; administrator decyduje, kto może używać Discorda. Ustawienie: [deployment.md](deployment.md#bot-do-rzutów-na-discordzie).
- Eksport i import karty do pliku, druk / PDF, **Wyślij kopię** na inne konto: [export.md](export.md), [characters.md](characters.md). Pliki o dawnej nazwie (`charmancer-card`) są nadal czytane; nic ich już nie zapisuje.
- Karty w kampaniach: uczestnik wstawia do kampanii jedną swoją kartę; MG je czyta, gracze widzą imiona i obrazki ([characters.md](characters.md)). Administrator czyta każdą kartę (tylko do odczytu), dzienniki zostają zamknięte.
- Strona **Ustawienia** administratora dostała stan bota do rzutów, link dodający go do serwera oraz procesor i pamięć kontenera; strona **Użytkownicy** liczbę kart i **Zezwól na Discord**; jest nowa zakładka **Wszystkie karty**.
- Eksport danych użytkownika zawiera karty (format `erpegownik-export`, wersja 2).
- Jedna aplikacja Discorda obsługuje i logowanie, i bota do rzutów.
- **Discord, osobno dla każdego (zrobione).** *Połącz z Discordem* (strona konta i ustawienia karty; tylko zakres `identify`, zapamiętywany jest sam numer konta Discorda, bez tokenu) sprawia, że listy serwerów i kanałów zawierają to, z czego dana osoba może korzystać, sprawdza dostęp ponownie przy każdym rzucie i podpisuje każdą wiadomość imieniem i obrazkiem tej osoby na danym serwerze. Dostęp liczony jest z ról i nadpisań kanałów własnym tokenem bota (po jednym członku, bez uprzywilejowanego uprawnienia): `discord-perms.ts`, `DiceBotApi.access`. **Jeszcze nie sprawdzone na prawdziwym Discordzie**; algorytm jest z dokumentacji Discorda i przetestowany na fałszywym API. **Webhooki (zrobione, ten sam status):** tam, gdzie bot ma *Manage Webhooks*, rzut idzie imieniem i obrazkiem gracza przez webhook, który bot robi raz na kanał (`discord_webhooks`, migracja 10); gdzie nie ma, pisze sam, z imieniem nad tytułem. Nie sprawdzone na prawdziwym Discordzie.
- Kości z ekipą (na wzór [rolldicewithfriends.com](https://www.rolldicewithfriends.com/); układ pokoju to moja interpretacja opisu, strony pokoju serwisu nie dało się otworzyć z piaskownicy): link **Kości z ekipą** na górnej belce, dla wszystkich, zalogowanych i nie. `/teamdice` pyta o nazwę pokoju; `/teamdice/?room=<nazwa>` to pokój, który otwiera się od razu, bez żadnego pytania. Nikt nie wybiera nicka: **postać** wpisuje się w turlaczu (do 30 znaków, może zostać pusta, zmienia się razem z następnym rzutem), a rzut jest podpisany *Postać – gość* albo *Postać – nazwa konta*, więc można grać postacią bez zmiany nazwy konta. Nazwa konta pochodzi z sesji na serwerze, nigdy z żądania, a nazwy wyświetlane są unikalne między kontami (`PATCH /api/auth/me` odpowiada 409 `display_name_taken`; porównanie bez wielkości liter i bez nadmiarowych spacji, `names.ts`), więc gość nie podszyje się pod zalogowanego; osoba bez nazwy wyświetlanej jest gościem. Strona to pasek kości na górze (każda narysowana jako własny kształt z liczbą ścianek w środku) i pod nim historia, najnowsze na górze, kto jest w pokoju i **Kopiuj link do pokoju**. System wybiera się nad kośćmi: wolne kości (k4 do k100, do 50 w rzucie, modyfikator), **Mroczny Graal**, **Zew Cthulhu** (k100 do wartości 1-200, do dwóch kości premiowych lub karnych) i **Mag** (atrybut + zdolność przeciw trudności, specjalizacja, wybuchające dziesiątki). Wybór pokoju pokazuje 8 ostatnich pokoi, w których była ta przeglądarka (w `localStorage` przeglądarki, dla gości i zalogowanych tak samo; serwer nie trzyma listy, więc nie idzie ona za kontem na inne urządzenie), każdy z krzyżykiem do usunięcia. Pokoje żyją tylko w pamięci serwera (ostatnie 100 rzutów, zapomniane kilka godzin po wyjściu ostatniej osoby i przy każdym restarcie), nic nie trafia do bazy. Zmiany idą przez Server-Sent Events; kości pochodzą z silnika jak każdy inny rzut. Testy: `apps/server/test/teamdice.test.ts`, `scripts/e2e/teamdice.py`. Niesprawdzone: strumień przez prawdziwy tunel Cloudflare i proxy Unraida.
- Mroczny Graal (podręcznik to wydanie rozszerzone, dostarczone przez opiekuna; reguły sprawdzone niżej): silnik (`packages/engine/src/graal.ts`) rzuca i czyta test, turlacz kości z ekipą ma go jako system, jest też karta postaci (`templates/graal/`, jednostronicowa karta z gry: imię, opis, pięć Archetypów z kośćmi przydzielonymi i pozostałymi, Skaza z tekstem na każdy poziom, Wiatr Spaczenia z tekstem na każdy poziom, ekwipunek, notatki; PL i EN, z wersją do druku). **Rzuty z karty**: 🎲 przy *kościach obecnie* każdego Archetypu rzuca test (Kość Testu + kości, które postaci zostały teraz + Kości Graala wybrane na pasku rzutów, 0-10 przyciskami − i +), do logu po prawej, a gdy karta jest ustawiona na Discorda, na kanał (ten rzut robi serwer, jak każdy inny). Przycisk **Sam test** rzuca bez Archetypu. Wiatr Spaczenia jest czytany z karty: przy 6 rzut liczy też dwójkę jako Zagładę i to mówi. Log rysuje kości jako kafelki, jak w kościach z ekipą (Zagłada na czerwono, anulowana kość przekreślona, szóstka na zielono, kości Graala przyciemnione), z dużym wynikiem po prawej, i mówi, gdy Wiatr Spaczenia rośnie (moje odczytanie s. 7, zob. niżej). Obok tej linijki jest przycisk **Podnieś Wiatr Spaczenia (do N)**: podnosi kropki `wind` o jeden, raz na rzut (rzut to pamięta), nigdy powyżej 6; Wiatr nigdy nie rośnie bez kliknięcia, bo ta reguła to moje odczytanie. Starszy rzut zachowuje swój przycisk, dopóki ktoś go nie użyje. Testu Graala nie da się forsować ani poprawiać (w podręczniku s. 6-9 nie ma niczego takiego). Niezrobione: pomocnik tworzenia, który liczy sześć kości. Testy: `packages/engine/test/graal.test.ts`, `graal-template.test.ts`, `apps/server/test/discord.test.ts`, `scripts/e2e/graal.py`. Niesprawdzone: rzut na prawdziwy kanał Discorda.

Jeszcze nie sprawdzone naprawdę (zobacz [handover.md](handover.md)): migracja 9 na bazie opiekuna, rzut przez bota na prawdziwym serwerze, całość złączonej aplikacji na prawdziwym Unraidzie.

Dalej, z dawnego Charmancera, nierozpoczęte:

1. **Udostępnianie**: link tylko do odczytu do migawki karty (z możliwością odwołania).
2. **Mag, dalsze kroki:** kreator tworzenia postaci (budżety punktów i tabele kosztów są w uwagach [rules.md](rules.md)), Sfera Tradycji.
3. **Mroczny Graal, dalej:** skutki Wiatru Spaczenia pokazane obok, pomocnik tworzenia, który liczy sześć kości.
4. **Kreator** tworzenia postaci (przycisk jest już na ekranie, wyszarzony).
5. **Kampanie, dalej**: reszta publicznego profilu postaci dla współgraczy, dziennik rzutów całej kampanii dla wszystkich w niej.
6. Kości, dalej: rzuty utraty Poczytalności zapisywane jako `1/1D6`, podniesienie sukcesu Szczęściem, Siła Woli wydawana na sukces i akcje przedłużone i opozycyjne w Magu (s. 81–82), rzuty przeciwstawne między dwiema kartami, historia rzutów na serwerze.
7. Więcej zasad opcjonalnych i domowych per karta; D&D 3.5e (najpierw sprawdzić silnik pod kątem kumulowania się premii); wyjście do Roll20 / Foundry; konektor MCP do pytań o postacie.

### Znane ograniczenia kart

- Licznik zapisów chroni tylko wartości karty. Notatki, ustawienia i obrazek nie mają licznika: dwa okna zmieniające tę samą notatkę nadal się nadpisują (wygrywa ostatni zapis).
- Wysyłanie na Discorda sprawdzono tylko na fałszywym API Discorda. Pierwszy prawdziwy rzut na twoim serwerze to pierwszy prawdziwy test; jeśli bot nie może pisać na kanale, karta to mówi i zachowuje rzut.
- Historia rzutów jest tylko w przeglądarce, osobno dla każdej karty, i tylko ostatnie 60 wpisów.
- Limity szybkości żyją w pamięci i zerują się po restarcie.
- Części webowej kart nie da się sprawdzić typami w piaskownicy (brak typów Reacta): sprawdzają je build i zestawy przeglądarkowe.

## Pomysły na „kiedyś"

Lista rośnie szybciej niż kod, więc pomysły, które nie mają jeszcze miejsca w modelu, trzymamy tutaj i nie wciągamy do etapów:

- Wspólna tożsamość dla całej rodziny aplikacji (jedno logowanie).
- Statystyki wspólne dla ekipy (za zgodą uczestników).
