# Erpegownik: założenia

Erpegownik to aplikacja dla graczy i mistrzów gry RPG. Łączy trzy potrzeby, które na co dzień rozwiązuje się osobno:

1. **Grafik**: umówić się z ekipą na termin sesji i trzymać terminarz.
2. **Dziennik**: wiedzieć, ile sesji się zagrało, w jakich systemach, ile było kampanii i jak długie. Na koniec roku z tego wychodzą statystyki.
3. **Karty postaci**: trzymać karty swoich postaci w jednym miejscu, z policzonymi za ciebie wartościami pochodnymi, i rzucać kośćmi z karty.

Erpegownik powstał ze złączenia dwóch aplikacji tego samego autora, dziennika sesji *Chronomancer* i menedżera kart postaci *Charmancer*, bo obie miały konta, kampanie i graczy, a łącznik między nimi byłby trzecią rzeczą do utrzymywania. Datamancer i Melomancer zostają osobnymi aplikacjami; łączy je tylko wygląd.

## Użytkownicy i konta

- Rejestracja dowolna: e-mail z hasłem albo OAuth (Google i Discord).
- Konto użytkownika widzi tylko to, co sam wpisał albo co zostało mu udostępnione (kampania, sesja, ankieta).
- Profil jest domyślnie niewidoczny. Właściciel może go udostępnić do wyszukiwania po nazwie wyświetlanej (etap 4); widać tylko nazwę, nigdy adresu e-mail.
- Znajomi (etap 4): prośba, którą druga osoba przyjmuje. Ekipę nadal można zaprosić linkiem.
- **Usuwanie konta jest dostępne od początku.** Dane wspólne (sesje i kampanie z innymi uczestnikami) są anonimizowane: uczestnik zamienia się w „usunięty użytkownik". Kampania usuwana przez jedynego MG znika razem z sesjami.
- **Eksport danych** jest jednym z ostatnich etapów, żeby nie przebudowywać go przy każdej nowej rzeczy. Model danych od początku wiąże wszystko z `user_id`, żeby eksport był możliwy.
- Dane osobowe w rozumieniu RODO to m.in. adres e-mail, nazwa wyświetlana i dostępność (zajęte terminy). Dlatego: polityka prywatności, usuwanie konta, brak importu cudzych kalendarzy.

## Funkcje

### Sesje
Dodaj sesję: bez kampanii albo z kampanią, system, data, godzina, MG (ręcznie lub ze znajomych/wyszukiwalnych), opis, liczba graczy, lista graczy. Sesja ma status (zaplanowana, odbyta, odwołana), opcjonalny czas trwania i pole widoczności (prywatna, tylko z linkiem, znajomi, publiczna).

### Kampanie
Dodaj kampanię jako gracz albo jako MG: system, MG, krótki opis, liczba osób, lista osób. Kampania MG ma dodatkowe opcje:
- **Zaproponuj terminy**: gracze dostają powiadomienie z linkiem do ekranu, na którym zaznaczają pasujące terminy (domyślnie zajęte według ich wewnętrznego kalendarza). Na tej podstawie MG wyznacza termin następnej sesji, który dodaje się graczom do kalendarza. Gracz musi wcześniej przyjąć zaproszenie do kampanii.
- **Zapowiedzi MG**: wpisy przypięte do kampanii albo do sesji („co będzie na sesji").

### Ankieta terminów z linkiem
MG generuje link do wyznaczenia spotkania. Gracz z kontem głosuje jako on sam. Osoba bez konta może zagłosować, wpisując dowolny podpis. Ankieta działa też bez kampanii, jako samodzielne narzędzie.
- Głos gościa można poprawić tokenem zapisanym w przeglądarce (i w linku), a cudzego głosu nie można ruszyć.
- MG decyduje, czy ankieta dopuszcza gości.
- Głos pod podpisem nie dodaje się do kalendarza żadnego konta.
- Dane gości są kasowane po jakimś czasie od zamknięcia ankiety.

### Zapisy na sesje
Sesje otwarte z opisem, datą i liczbą miejsc. Zalogowani gracze (konto z hasłem, Google albo Discord) zapisują się przez link i zajmują miejsce; gdy miejsca się skończą, kolejne osoby trafiają na listę oczekujących i wskakują, gdy ktoś zrezygnuje. Dostępne przez link (pole widoczności sesji to `link`); polem wyboru prowadzący wystawia też sesję (`public`) na stronie otwartych sesji, którą widzi każdy, także bez konta; zapisać się można tylko z kontem. Imiona widzi tylko prowadzący; strona pod linkiem pokazuje liczby. Eksport: plik `.ics` i link do Kalendarza Google (zobacz roadmapę, etap 3).

### Kalendarz
Wewnętrzny kalendarz aplikacji, bez integracji z kalendarzami zewnętrznymi. Przycisk „+" dodaje pojedynczą sesję albo zaznacza termin jako zajęty (bez podawania, co się w nim robi).
- **Brak importu** z Google, Apple itp. (ze względu na dane).
- Eksport (niski priorytet): plik .ics przy sesji i link „dodaj do Kalendarza Google" bez OAuth.

### Karty postaci
Karta należy do jednego konta. System gry to dane (szablon ze strukturą i etykietami w obu językach), więc nowy system to folder, a nie przebudowa; są Zew Cthulhu 7. edycja i Mag: Wstąpienie. Zapisuje się tylko to, co wpisał gracz; resztę (połowy i piątki wartości, punkty wytrzymałości, pule kości i tak dalej) się liczy, więc poprawiony wzór poprawia każdą kartę. Na karcie jest rzucanie kośćmi: wyniki pochodzą ze źródła losowości systemu operacyjnego, w przeglądarce albo, gdy karta jest skierowana na kanał Discorda, z serwera przez bota do rzutów. Kartę można wyeksportować do pliku, wczytać z powrotem jako nową, wydrukować (PDF z przeglądarki) i wysłać jako kopię na inne konto.

W kampanii każdy uczestnik wstawia jedną swoją kartę; MG je czyta (tylko do odczytu), gracze widzą tylko imię postaci, nazwę gracza i obrazek. Administrator czyta każdą kartę (tylko do odczytu), ale nie dzienniki innych osób. Szczegóły: [characters.md](characters.md), [templates.md](templates.md), [export.md](export.md), [rules.md](rules.md).

### Statystyki
Osobna sekcja ze statystykami sesji, terminów i kampanii: liczba sesji w roku, systemy, liczba kampanii, średnia liczba sesji na kampanię, sesje jako gracz i jako MG, godziny, rozkład po miesiącach, najdłuższa kampania i inne. Sesje można dopisywać wstecz, żeby raport roczny obejmował także to, co było przed Erpegownikiem.

### Powiadomienia
Wbudowane w aplikację. Zdarzenia zapisywane są w tabeli z polem „kanał", więc dołożenie Discorda (bot albo webhook) albo maila nie wymaga przebudowy. Bot na Discordzie nie jest wykluczony.

## Czego nie robimy (na razie)

- Importu zewnętrznych kalendarzy.
- Publicznej wyszukiwarki ludzi i sesji (do czasu, aż będzie potrzebna i będzie moderacja).
- Własnego Discorda z botem do powiadomień (furtka zostaje w modelu). Bot do rzutów wysyła wyłącznie rzuty z kart postaci.
- Wyjścia do Roll20 ani Foundry; kreatora tworzenia kart; linku do udostępnienia karty tylko do odczytu (zobacz [roadmapę](roadmap.md)).

## Wdrożenie

Jeden kontener (obraz na GitHub Container Registry), szablon na Unraid, tunel i subdomena w Cloudflare, tak jak pozostałe aplikacje. Szczegóły w `deployment.md`.
