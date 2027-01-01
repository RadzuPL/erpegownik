# Erpegownik: założenia

🇬🇧 [English version](../en/concept.md)

Erpegownik to aplikacja dla graczy i mistrzów gry RPG. Łączy trzy potrzeby, które na co dzień rozwiązuje się osobno:

1. **Grafik**: umówić się z drużyną na termin sesji i trzymać terminarz.
2. **Dziennik**: wiedzieć, ile sesji się zagrało, w jakich systemach, ile było kampanii i jak długo trwały. Na koniec roku wychodzą z tego statystyki.
3. **Karty postaci**: trzymać karty swoich postaci w jednym miejscu, z wartościami pochodnymi policzonymi za ciebie, i rzucać kośćmi prosto z karty.

Aplikację stawia się na własnym serwerze (jeden kontener), więc dane drużyny zostają u tego, kto ją prowadzi.

## Użytkownicy i konta

- Rejestracja e-mailem z hasłem albo przez Google lub Discorda. Administrator może zamknąć rejestrację.
- Konto widzi tylko to, co samo wpisało, i to, co mu udostępniono (kampania, sesja, ankieta, karta).
- Profil jest domyślnie niewidoczny. Właściciel może pozwolić, żeby inni znajdowali go po nazwie wyświetlanej; adres e-mail nie jest nigdy pokazywany innym graczom.
- Znajomi: prośba, którą druga osoba przyjmuje, albo link do znajomych. Drużynę można też zaprosić linkiem.
- **Konto można usunąć w każdej chwili.** Dane wspólne (sesje i kampanie z innymi uczestnikami) są anonimizowane: uczestnik zamienia się w „usunięty użytkownik”. Kampania usuwana przez jej właściciela znika razem z sesjami.
- **Eksport danych**: wszystko, co należy do konta, można pobrać jednym plikiem JSON.
- Dane osobowe w rozumieniu RODO to m.in. adres e-mail, nazwa wyświetlana i zajęte terminy. Dlatego aplikacja ma politykę prywatności, usuwanie konta i nie importuje cudzych kalendarzy.

## Funkcje

### Samouczek
Nowe konto dostaje krótki samouczek z trzech części: na stronie startowej, na stronie kampanii i na własnej karcie postaci. Każda pokazuje się przy pierwszym wejściu na swoją stronę: dymek mówi, co gdzie kliknąć, a ramka wskazuje to miejsce. Strona pod dymkiem działa normalnie. **Pomiń samouczek** wyłącza wszystkie części naraz, a **Ustawienia konta** → **Samouczek** → **Włącz samouczek od początku** uruchamia go ponownie. Konta założone przed samouczkiem mają go wyłączony.

### Sesje
Sesja może należeć do kampanii albo być jednostrzałem. Ma system, datę, godzinę, czas trwania, MG, opis, listę graczy, status (zaplanowana, odbyta, odwołana) i widoczność. Uczestnikiem jest konto albo imię wpisane ręcznie, więc da się prowadzić dziennik także z ludźmi, którzy nie mają konta.

### Kampanie
Kampania ma system, MG, opis i listę członków. Członkowie dołączają linkiem albo zaproszeniem od znajomego i widzą kampanię tylko do odczytu; zmienia ją właściciel. MG pisze zapowiedzi przy kampanii i przy sesji, a kampanię można przekazać innemu członkowi.

### Ankieta terminów
MG wysyła link z kilkoma terminami. Konto głosuje jako ono samo (terminy kolidujące z jego kalendarzem zaczynają od „nie”), gość bez konta pod dowolnym podpisem, o ile ankieta go dopuszcza. Wybrany termin staje się sesją. Dane gości są kasowane 30 dni po zamknięciu ankiety.

### Zapisy na sesje
Sesja otwarta ma link do zapisów i liczbę miejsc. Zalogowani gracze zajmują miejsca, a gdy ich zabraknie, trafiają na listę oczekujących i wskakują, gdy ktoś zrezygnuje. Prowadzący może też wystawić sesję na publicznej liście otwartych sesji, widocznej bez konta (zapis wymaga konta). Imiona zapisanych widzi tylko prowadzący.

### Kalendarz
Wewnętrzny kalendarz miesięczny. Przycisk „+” dodaje sesję albo zaznacza termin jako zajęty, bez podawania powodu. Sesję można wyeksportować do pliku `.ics` albo dodać do Kalendarza Google zwykłym linkiem. Aplikacja nie importuje zewnętrznych kalendarzy.

### Karty postaci
Karta należy do jednego konta. System gry to dane (szablon ze strukturą i etykietami w obu językach), więc nowy system to folder, a nie przebudowa aplikacji. Zapisuje się tylko to, co wpisał gracz; resztę (połówki i piątki wartości, punkty życia, pule kości) się liczy, więc poprawiony wzór poprawia każdą kartę. Rzuty pochodzą z kryptograficznego źródła losowości, w przeglądarce albo na serwerze, gdy rzut ma zobaczyć ktoś inny (kanał Discorda, dziennik kampanii).

W kampanii każdy członek wstawia jedną swoją kartę; MG czyta ją w całości (tylko do odczytu), pozostali gracze widzą podstawy: imię postaci, gracza i obrazek. Administrator czyta każdą kartę (tylko do odczytu), ale nie dzienniki innych osób. Szczegóły: [characters.md](characters.md), [templates.md](templates.md), [export.md](export.md), [rules.md](rules.md).

### Statystyki
Liczba sesji w roku, systemy, kampanie, średnia liczba sesji na kampanię, sesje jako gracz i jako MG, godziny, rozkład po miesiącach, najdłuższa kampania i inne. Sesje można dopisywać wstecz (ręcznie albo przez [agenta AI](mcp.md)), żeby raport roczny obejmował też to, co było przed Erpegownikiem. Wykres kołowy pokazuje, jaką część odbytych sesji zajmuje każdy system: sześć najczęstszych ma własne kolory, reszta trafia do jednego szarego kawałka. Statystyki są liczone na żądanie, nigdy zapisywane.

### Powiadomienia
Wbudowane w aplikację. Zdarzenia są zapisywane z polem „kanał”, więc dołożenie poczty albo Discorda nie wymaga przebudowy.

## Czego aplikacja świadomie nie robi

- Nie importuje zewnętrznych kalendarzy.
- Nie ma publicznej wyszukiwarki ludzi; profile są ukryte, dopóki właściciel nie zdecyduje inaczej.
- Bot na Discordzie wysyła wyłącznie rzuty z kart, nie powiadomienia.
- Nie eksportuje kart do Roll20 ani Foundry (na razie, zobacz [plany](roadmap.md)).

## Wdrożenie

Jeden kontener (obraz w GitHub Container Registry), gotowy szablon dla Unraida, a do wystawienia w internecie dowolne odwrotne proxy albo Cloudflare Tunnel. Szczegóły: [deployment.md](deployment.md).
