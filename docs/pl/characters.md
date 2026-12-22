# Karty postaci, kampanie i kto co widzi

🇬🇧 [English version](../en/characters.md)

Karta należy do **jednego konta**; kampania to ta z dziennika sesji (zobacz [założenia](concept.md)). Obie rzeczy spotykają się w jednym miejscu: uczestnik kampanii **wstawia do niej jedną ze swoich kart**.

## Kto co widzi

| | Własna karta | Karta kogoś innego | Obrazek, imię postaci i nazwa gracza kogoś innego |
|---|---|---|---|
| **Właściciel** | wszystko, i tylko on ją zmienia | – | – |
| **Administrator** | wszystko | wszystko, **tylko do odczytu**, każda karta w systemie (**Ustawienia administratora** → **Wszystkie karty**) | wszystko |
| **MG** kampanii | wszystko | cała karta każdej postaci, którą uczestnik tej kampanii w niej umieścił, **tylko do odczytu** | tak |
| **Gracz** kampanii | wszystko | tylko **podstawy**: sekcje, które szablon oznacza `public` (sekcja tożsamości: postać, gracz, wiek, archetyp), także z sesji, do której karta jest przyniesiona; reszta odpowiada „nie znaleziono” | tak, dla postaci wstawionych do tej samej kampanii |
| Ktokolwiek inny | – | nic („nie znaleziono”) | nic |

Tylko do odczytu znaczy dokładnie to: karta otwiera się z wyłączonymi polami, bez zakładki **Ustawienia**, bez kolumny rzutów, nic się nie zapisuje. Dokąd idą rzuty karty, to sprawa właściciela i inni tego nie widzą. **Notatki** karty (zakładka *Notatki z sesji*) to jedyna rzecz, której administrator i MG nigdy nie widzą: należą tylko do właściciela, a kopia karty wysłana komuś ich nie zabiera.

To, że administrator czyta każdą kartę, dotyczy **wyłącznie** kart: dziennik innych osób (sesje, ankiety, zajęte terminy) pozostaje przed administratorem zamknięty („nie znaleziono”), jak dotąd.

## Kampanie

- Kampanię zakłada, zmienia i usuwa jej organizator w części dziennikowej (**Sesje** → **Moje kampanie**). Uczestnicy wchodzą przez link zaproszenia, zaproszenie adresowane do znajomego albo przez wpisanie ich z imienia i przejęcie tego wpisu przy dołączaniu. Zobacz [założenia](concept.md). Link zaproszenia otwarty bez konta mówi, kto zaprasza i do jakiej kampanii; po rejestracji (także gdy link aktywacyjny otworzy się w nowej karcie) albo po zalogowaniu wraca się do niego.
- **MG** to rola uczestnika w kampanii: organizator, który wybrał *MG* jako własną rolę, albo osoba, która dołączyła jako wpis wpisany przez organizatora jako MG. Pozostali są **graczami**. Kampania może mieć kilku MG.
- **Uczestnik wybiera postać**, która idzie do kampanii, na stronie kampanii (sekcja **Postacie w kampanii**, pole **Twoja postać w tej kampanii**), spośród własnych kart: jedna na kampanię, zmieniana albo cofana w każdej chwili. Nikt nie wstawia cudzej karty. Ta sama karta może być w kilku kampaniach. Gracz, który nie wstawił jeszcze karty, ma na początku strony kampanii panel **Twoja postać**: **Zrób kartę postaci** otwiera nową kartę w systemie tej kampanii i od razu ją do niej wstawia, a obok można wybrać jedną z gotowych.
- Sekcja pokazuje każdego uczestnika z jego kartą. MG i właściciel karty ją otwierają (MG tylko do odczytu); gracz widzi u innych imię postaci, nazwę gracza i obrazek, a imię otwiera podstawy tej karty (tylko do odczytu).
- Wyjście z kampanii, usunięcie z niej albo usunięcie karty wyjmuje kartę z kampanii. Kto nie jest uczestnikiem, nie widzi tej sekcji („nie znaleziono”).
- Adresy e-mail nigdy nie są pokazywane graczom ani MG, tylko administratorowi.

Nazwa gracza na liście to to, co wpisano w polu **Gracz** na karcie; gdy jest puste, nazwa wyświetlana konta.

## Tagi i filtry listy *Moje karty*

- **Tag jest tylko Twój.** Sam go nazywasz i przypinasz do swoich kart; nikt inny go nie widzi (ani MG, ani administrator na liście wszystkich kart). Ta sama nazwa na innym koncie to osobny tag tamtego konta. Jedna karta może mieć do 20 tagów, konto do 100, nazwa ma od 1 do 30 znaków. Nazwy różniące się tylko wielkością liter (*Aktywne*, *aktywne*) to jeden tag.
- **Nadawanie tagów:** przycisk **Tagi** przy karcie otwiera jej tagi jako duże przyciski: dotknięcie dodaje tag albo go zdejmuje, a pole **Nowy tag** tworzy tag i od razu przypina go do karty. Wszystko zapisuje się od razu.
- **Filtrowanie:** nad listą jest przycisk każdego tagu (z liczbą kart, które go mają). Kliknięcie pokazuje tylko karty z tym tagiem; kilka tagów naraz zawęża listę (karta musi mieć **każdy** wybrany tag). **Bez tagu** pokazuje karty, które nie mają żadnego, co pomaga uporządkować resztę. Obok: **System** i **Kampania** (kampanie, do których przypięto Twoje karty; **Bez kampanii** dla pozostałych) oraz szukanie po imieniu. **Wyczyść filtry** pokazuje znów wszystko; obok widać, ile kart jest na liście.
- **Zapamiętywanie:** system, kampania i wybrane tagi zostają do następnej wizyty (w przeglądarce, jako ustawienie `erpegownik.cardFilters`, tylko jeśli zgoda na zapamiętywanie ustawień jest włączona). Szukany tekst nie jest zapamiętywany. Zapamiętany tag, który usunięto, sam wypada z filtra.
- **Zarządzanie:** **Zarządzaj tagami** pokazuje listę Twoich tagów: wpisz nową nazwę, żeby zmienić nazwę tagu (karty go zachowują), **Usuń** (dwa kliknięcia) zdejmuje tag ze wszystkich kart; karty zostają.
- Tagów nie ma w pliku karty i nie przechodzą z kopią wysłaną na inne konto. Są w eksporcie danych konta (`cardTags`: każdy tag z nazwami jego kart).
- API: `GET /api/characters` zwraca `tags` (tagi konta), a przy każdej karcie `tags` (identyfikatory) i `campaigns`; `PUT /api/characters/:id/tags` (`{tags: [nazwy]}`: karta ma potem dokładnie te tagi, nowa nazwa tworzy tag); `GET`/`POST /api/card-tags`, `PATCH`/`DELETE /api/card-tags/:id`. Cudza karta albo cudzy tag odpowiada 404. Agent AI czyta, filtruje i ustawia je przez MCP (`list_characters`, `get_character`, `set_character_tags`; zobacz [MCP](mcp.md#tagi-kart)). Kod: `apps/server/src/routes/card-tags.ts`, `apps/web/src/card-tags.tsx`, `apps/web/src/pages/Characters.tsx`. Testy: `apps/server/test/card-tags.test.ts`, `scripts/e2e/tags.py`.

## Obrazek postaci

Okrągłe pole obok imienia u góry karty to jej obrazek (zmienia go tylko właściciel). Kliknięcie otwiera okno z trzema drogami:

- **Wklej** obrazek: zrób wycinek ekranu (w Windows *Win+Shift+S*, na Macu *Cmd+Ctrl+Shift+4*) albo skopiuj obrazek w przeglądarce i naciśnij **Ctrl+V** (**⌘V** na Macu), gdy okno jest otwarte. Na telefonie skopiuj obrazek albo zrób zrzut ekranu i stuknij **Wklej**; przeglądarka może zapytać, czy strona może odczytać schowek.
- **Upuść** plik na okno albo od razu na okrągłe pole.
- **Wybierz plik** z dysku (PNG, JPEG, WebP lub GIF, najwyżej 20 MB).

Obrazek otwiera się potem w kadrowaniu: przeciągnij go, powiększ suwakiem albo kółkiem myszy, a **Użyj tego kadru** zachowuje to, co jest w kółku, jako kwadrat 256 pikseli. Wklejenie albo upuszczenie innego obrazka przy otwartym kadrowaniu podmienia kadrowany obrazek. Obrazek konta (**Ustawienia konta** → **Obrazek konta**) wybiera się w tym samym oknie. Obrazek na kartę może też wstawić agent AI (`set_character_avatar`, zob. [Agenci AI](mcp.md#karty-postaci)).

## Nazwa konta

Każde konto ma **nazwę wyświetlaną** (twoja nazwa przy prawej krawędzi górnego paska → **Zmień nazwę**). To ją widzą inni w kampanii zamiast adresu e-mail i ona sama wpisuje się w pole **Gracz** na kartach: pole pokazuje ją, dopóki nic się w nim nie wpisze, a to, co wpisane, wygrywa (jak przy innych polach liczonych: zapisuje się tylko to, co wpisał użytkownik). Osoba bez nazwy wyświetlanej widnieje jako „(bez nazwy)”. Konto bez nazwy dostaje tę, pod którą osoba dołącza do kampanii z linku, o ile nie używa jej już inne konto; nazwa ustawiona wcześniej się nie zmienia.

## Udostępnianie karty: kopia albo link

W **Moich kartach** przycisk **Udostępnij** przy karcie otwiera jeden panel z dwiema częściami.

**Wyślij kopię.** Jedno pole: *Znajomy, gracz lub e-mail*. Po kliknięciu w pole widać znajomych, a potem osoby z Twoich kampanii; wpisywanie zawęża listę, a od 3 liter szuka też wśród osób, które zgodziły się być wyszukiwane (nigdy po adresie e-mail); wpisany adres e-mail zamienia się w opcję *Wyślij na adres…*. Wybierasz osobę (albo wpisujesz adres) i naciskasz **Wyślij**. Odbiorca dostaje **własną kopię** na swojej liście, z dopiskiem „Od: *nazwa*”: wartości i obrazek, bez żadnych ustawień nadawcy (dokąd idą rzuty, zasady opcjonalne) i z **pustym polem Gracz**, więc pokazuje nazwę odbiorcy. Oryginał się nie zmienia, a kopia należy w całości do odbiorcy. Tak MG przekazuje graczowi gotową postać.

- Każde konto może wysyłać swoje karty na każde aktywne konto (najwyżej 10 na minutę). Po id serwer przyjmuje znajomego, osobę z jednej kampanii z nadawcą i wyszukiwalny profil; każdego innego tylko po dokładnym adresie e-mail.
- Nieznany adres daje odpowiedź „nie ma aktywnego konta z takim adresem”: każdy zalogowany może więc sprawdzić, czy adres ma tu konto. To cena za to, że wiadomo, dlaczego nic nie poszło.
- Odbiorca, który ma już 200 kart, nie dostanie kolejnej.

**Linki do podglądu.** Najwyżej dwa linki na kartę, każdy tworzy się przyciskiem **Utwórz**, a wyłącza przyciskiem **Wyłącz** (pyta dwa razy). Oba otwierają **prawdziwą kartę, tylko do odczytu, tak jak widzi ją MG**, dla każdego, kto ma link, zalogowanego lub nie: te same zakładki i pola, nic nie da się wpisać, nie ma kości, zakładek *Notatki* i *Ustawienia*, a notka u góry mówi, czym jest ten widok. Odwiedzający nie potrzebuje konta i widzi pasek gościa.

- **Zawsze aktualny** pokazuje kartę taką, jaka jest w tej chwili, przy każdym otwarciu. Ten należy wysłać MG, który nie chce się logować.
- **Migawka** pokazuje wpisane wartości z chwili utworzenia linku albo ostatniego odświeżenia. Późniejsze zmiany są niewidoczne, dopóki właściciel nie naciśnie **Odśwież** (link zostaje ten sam); panel mówi, że karta zmieniła się od tamtej pory. Migawka to osobna kopia (`character_links`), więc nie przesuwa się przypadkiem.
- **Co pokazuje link:** wpisane wartości (sprawdzane jak przy zapisie, więc stary szablon czyta się tak jak przy zapisie), szablon z etykietami, nazwy systemu i **obrazek karty w stanie z teraz** (także w migawce: obrazek nie jest kopiowany). **Czego nigdy nie ma:** notatek, ustawień (dokąd idą rzuty, reguły opcjonalne), adresu e-mail i nazwy konta (pole *Gracz* pokazuje tylko to, co w nim wpisano).
- **Wyłączenie linku** zabija go na zawsze; nowy link to nowy adres, stary pozostaje martwy. Usunięta karta albo konto zabiera swoje linki.
- **Token jest kluczem** (43 znaki, zapisany jak jest, żeby właściciel mógł zobaczyć link ponownie, nigdy w pliku z danymi). Kto go ma, może czytać podgląd, więc wysyła się go tylko tym, którym chce się pokazać kartę. Nieznany, wyłączony albo usunięty link odpowiada *nie znaleziono*; odpowiedzi są ograniczone na adres (300 na godzinę), mają `X-Robots-Tag: noindex` (strona również), a dane karty nigdy nie są buforowane.
- API: `GET /api/characters/:id/links`, `POST` (`{kind: 'snapshot' | 'live'}`, 409 `already_shared`, gdy taki link już jest), `PUT .../links/snapshot` (odświeżenie), `DELETE .../links/:kind` (tylko właściciel, cudza karta odpowiada 404) oraz publiczne `GET /api/shared/:token` i `GET /api/shared/:token/avatar`; publiczna odpowiedź niesie własny szablon, etykiety i nazwy systemu, bo odwiedzający nie może czytać `/api/templates` ani katalogu. Kod: `apps/server/src/routes/character-share.ts`, `apps/web/src/sheet/share.tsx` (panel), `Sheet` w `apps/web/src/sheet/Sheet.tsx` z propem `token` (strona `/v/<token>`). Testy: `apps/server/test/character-share.test.ts`, `scripts/e2e/share.py`, `scripts/e2e/cards.py`.

## Karty wspólne kampanii

Niektóre gry mają kartę całej grupy: Siedziba w Vaesen, kiedyś statek innego systemu. Szablon oznacza taką kartę kluczem `shared` (patrz [templates.md](templates.md#karty-wspólne-i-stany-rodzajów)); kampania ma **najwyżej jedną kartę każdego rodzaju**.

- **Kartę ustawia tylko MG kampanii i tylko własną** (strona kampanii → **Uczestnicy** → **Wspólne karty**: wybierz kartę, **Ustaw dla wszystkich**; **Zastąp obecną**, gdy jakaś już jest). Dzięki temu nie pojawi się kilka konkurujących Siedzib. Pozostali członkowie dostają powiadomienie (*MG ustawia wspólną kartę …*).
- **Każdy członek kampanii otwiera ją i zmienia jej wartości**, niezależnie od MG i od właściciela, z tym samym sprawdzaniem co przy każdym zapisie (dwa okna: późniejsze dowie się o tym i wybierze *wczytaj zapisaną* albo *zostaw moją*). Członek **nie ma notatek, ustawień, zmiany zdjęcia, linków, eksportu, wysyłania ani usuwania** tej karty: to zostaje przy właścicielu (strony odpowiadają „nie znaleziono”). Karta mówi o tym w uwadze u góry.
- **Gracz, który chce własną Siedzibę**, robi kartę w *Moich kartach*, potem na stronie kampanii wybiera ją i MG i naciska **Wyślij kopię** (ta sama kopia co *Wyślij kopię* w *Moich kartach*). MG dostaje ją jako własną kartę i ustawia z panelu. Oryginał zostaje graczowi.
- MG zdejmuje kartę menu **⋯** wiersza (**Zdejmij z kampanii**); karta zostaje u właściciela i nikt inny jej już nie otwiera. Schodzi też, gdy jej właściciel opuści kampanię, zostanie usunięty, przestanie być MG, przekaże kampanię albo usunie kartę lub konto.
- Kartę czytają ci, którzy mogą czytać każdą kartę kampanii, a poza tym każdy członek (jako `editor`; `access.ts`). Administrator czyta ją tylko do odczytu, jak zawsze.
- **MG, który nie ma czego wstawić, może zrobić kartę na miejscu**: gdy system gry kampanii ma taką kartę (Vaesen), panel *Wspólne karty* (na stronie kampanii i na stronie sesji) pokazuje pole z nazwą i przycisk **Utwórz Siedzibę**. Karta powstaje na koncie MG, jest od razu ustawiona i otwiera się przyciskiem *Otwórz*; na jeden rodzaj można zrobić tylko jedną (druga próba odpowiada 409 `slot_taken`: zastąp ją własną kartą). Gracz nie dostaje takiej propozycji. System gry z dziennika jest dobierany do systemów kart po nazwie, luźno (wielkość liter, interpunkcja, nazwa zawierająca drugą), więc działa i *Vaesen. Mityczne istoty*, i *Vaesen*.
- **Właściciel wspólnej karty dowiaduje się o tym na jej arkuszu** (informacja nad kartą: w jakich kampaniach inni zmieniają jej wartości), bo karta nie należy już wyłącznie do niego.
- Sesja jednorazowa nie ma kampanii, więc nie ma wspólnej karty (niezrobione: potrzebowałaby osobnej tabeli).

## Układ karty

Każda karta ma ten sam układ. Z lewej: wizytówka postaci (obrazek, imię, system i rodzaj karty, stan zapisu), a pod nią to, na co gracz patrzy przez całą grę (punkty, zdrowie, stany, cechy pochodne; szablon wskazuje te sekcje kluczem `"side": true`). W środku zakładki karty. Z prawej panel **Rzuty**: najnowszy rzut jest rozwinięty, starsze są zwinięte do jednej linii (co i z jakim wynikiem) i rozwijają się po kliknięciu. Na węższym ekranie (poniżej 1440 px) rzuty schodzą pod wizytówkę, a poniżej 900 px wszystko stoi w jednej kolumnie. Do poprzedniej strony wraca przycisk *wstecz* przeglądarki; wersja do druku jest w zakładce **Ustawienia**. Każdy system ma na karcie trochę własnego charakteru (krój nagłówków, paski sekcji, ramki), ale nie własne kolory.

## Karta Vaesen

Karta postaci i Siedziba Vaesen wyglądają jak papierowe karty z podręcznika (na siedzibie dane i Historia stoją obok siebie, jak na papierze): ramki sekcji i nazwy sekcji rozstrzelonymi wersalikami na paskach, w kolorach całej aplikacji (jasnym i ciemnym motywie). Karta postaci ma cztery zakładki: *Postać*, *Cechy i stany* (Cechy z umiejętnościami w dwóch kolumnach, obok Stany fizyczne i psychiczne, Zasobność i Rozwój), *Rynsztunek* i *Historia* (dowolnie długi tekst o przeszłości postaci oraz Pamiątka). Umiejętność z wartością 0 ma zwykłą nazwę (nadal można na nią rzucać, samą Cechą), a blade jest tylko jej puste pole, a drobne napisy karty są większe niż w reszcie aplikacji.

**Talenty, Przewagi, Dary i Skazy** to listy z przyciskiem **Dodaj**. Talent ma nazwę i opis; talentów może być dowolnie wiele. Przewaga ma treść, umiejętność, którą wspiera, i pole *Wykorzystana*; wykorzystana jest wyszarzona i przekreślona. Dary i Skazy to dwie osobne listy: nazwa, rodzaj (fizyczny albo psychiczny), umiejętność, modyfikator, pole *Trwały* i opis.

**Pasek rzutów** podpowiada to, co karta wie o rzucie:
- *Przewaga*: lista niewykorzystanych Przewag wybranej umiejętności (albo bez umiejętności), +2 kości; po rzucie Przewaga zostaje zaznaczona jako wykorzystana.
- Dar lub Skaza wybranej umiejętności: przełącznik z jej modyfikatorem (Skazę włączasz, gdy MG ją uruchomi).
- *Akcja w walce*: atak bronią z tabeli *Broń* (jej umiejętność i modyfikator), unik (Gibkość), parowanie bronią (Walka wręcz) albo bez broni (Siła). Kostka przy umiejętności broni wybiera jej atak na pasku. W dzienniku rzut ma nazwę akcji, np. „Atak: Rewolwer” albo „Unik”.
- *Targowanie*: kostka przy modyfikatorze Zasobności ustawia Empatię, Manipulację i modyfikator standardu życia; w dzienniku rzut jest opisany jako test przeciwstawny. Stronę BN-a rzuca MG.

**Zasobność** pokazuje Wartość, nazwę standardu życia, modyfikator i Kapitał (tabela z s. 73 jest w dymku). **Rynsztunek** ma kolumny Przedmiot, Modyfikator i Efekt; Dostępności nie ma, bo sprawdza się ją w podręczniku przy zakupie. **Broń** ma kolumnę Umiejętność, a przycisk **Akcje w walce…** pod tabelą otwiera ściągawkę akcji wolnych i szybkich. **Osłona** jest osobną sekcją obok Pancerza.

**Wydawanie Punktów doświadczenia.** Gdy postać ma co najmniej 5 PD, pod polem pojawiają się przyciski **+ Umiejętność** i **+ Talent**. Pierwszy pyta, którą umiejętność podnieść o jeden (najwyżej do 5), drugi o nazwę i opis talentu (można wkleić tekst z podręcznika). *Zaakceptuj* odejmuje 5 PD, zapisuje zmianę na karcie i dopisuje wpis do dziennika rzutów na ekranie.

**Rzut na regenerację.** Pod Skazami jest przycisk **Rzut na regenerację…**. Okno pokazuje osobno rodzaj fizyczny (Krzepa + Koordynacja) i psychiczny (Logika + Empatia), jeśli postać ma w nim Dar albo Skazę, które nie są trwałe; można dodać kości (np. z ulepszeń siedziby). Rzut trafia do dziennika rzutów (i do dziennika kampanii) jak każdy inny i nie da się go forsować. Potem gracz zaznacza, najwyżej tyle, ile było sukcesów, które Skazy usunąć i które Dary utrwalić. *Zaakceptuj* usuwa wybrane Skazy, pozostałe oznacza jako trwałe, wybrane Dary oznacza jako trwałe, a pozostałe usuwa. Wynik trafia jako wpis do dziennika na ekranie.

**Pytania po Tajemnicy.** Obok Punktów doświadczenia postaci i obok Punktów rozwoju siedziby jest przycisk **Pytania po Tajemnicy…**. Otwiera okno nad kartą z pytaniami z podręcznika (osiem dla postaci, siedem dla siedziby). Zaznacz te, na które odpowiedź brzmi „tak”, i naciśnij **Zaakceptuj**: każde „tak” to jeden punkt dopisany do pola, a okno się zamyka. **Anuluj** albo Esc zamyka okno bez zmian. Odpowiedzi nie są zapisywane, przy następnej Tajemnicy okno jest puste. Wspólną siedzibę może tak rozwijać każdy członek kampanii. Agent AI robi to samo narzędziem `accept_advancement` (patrz [mcp.md](mcp.md#pytania-po-grze-vaesen)).

## Wolne kości

Pole *Wolne kości* i obrażenia broni czytają zapis z kości (`D` albo `K`), liczb całkowitych, `+`, `-`, `*` (lub `×`) i nawiasów, na przykład `1K6+2` albo `(2K6+6)*5`; `2K6/2` dzieli sumę na pół w dół. Mnożenie wiąże mocniej niż dodawanie i odejmowanie. Kości są losowane po jednej, od lewej do prawej (`packages/engine/src/dice.ts`: `parseTree`, `rollTree`), a dziennik pokazuje całość z wynikiem każdej kości: `(2K6 [1, 4] + 6) × 5`, potem `Suma: 55`. Limity (zabezpieczenia, nie zasady): 100 kości w 20 składnikach, kość najwyżej o 1000 ścianach, liczba najwyżej 9999, nawiasy zagnieżdżone najwyżej na 10 poziomów i wynik najwyżej miliard (`too_big`). Zwykłe `1K6+2` jest rzucane i zapisywane dokładnie jak dotąd; tylko zapis z nawiasami lub mnożeniem ma w wyniku `layout`. Dzielenia nie ma (`/2` po kościach to znacznik połowy).

## Wynik rzutu poza ekranem

Panel rzutów stoi obok karty tylko na szerokim ekranie; na telefonie i na mniejszym laptopie jest pod kartą. Gdy po rzucie nowy wpis nie jest widoczny, wynik pokazuje się na dole ekranu na kilka sekund. Naciśnięcie go przewija do panelu, a × go zamyka.

## Dziennik rzutów kampanii

Karta ma ustawienie *Dziennik kampanii* (`logCampaign` w ustawieniach, zakładka *Ustawienia*): żadna albo jedna z kampanii, do których karta jest przypięta (`GET /api/characters/:id/log-campaigns`; każdą inną serwer odrzuca z 400 `invalid_target`). Przypięcie karty do jedynej kampanii ustawia je, gdy nie ma jeszcze celu; odpięcie je czyści (`PUT /api/campaigns/:id/character`).

Z celem rzut idzie przez serwer (`POST /api/characters/:id/roll`, z `today`, czyli datą z przeglądarki), a `recordRoll` (`routes/roll-log.ts`) zapisuje go w `roll_log`: sesja kampanii z datą `today` (najwcześniejsza według godziny; odwołana się nie liczy; data oddalona o więcej niż dwa dni od serwerowej jest ignorowana) albo brak sesji (*Poza sesją*). Nigdy przyszła sesja, nigdy sesja jednorazowa. Pchnięcie i dokupione Szczęście to też rzuty i zapisują się tak samo. Odpowiedź zawiera `logged`; karta oznacza wpis *zapisano w dzienniku kampanii* albo mówi, że do dziennika nie trafił. Na pasku rzutów przycisk *Do kampanii* jest domyślnie włączony i po każdym rzucie włącza się z powrotem; wyłączony to rzut wykonany w przeglądarce, który nie trafia ani do dziennika, ani na Discorda.

Odczyt: `GET /api/sessions/:id/rolls` (ostatnie 300) i `GET /api/campaigns/:id/rolls?sessions=5` (do 50 sesji z rzutami, każda z 50 najnowszymi, na końcu *Poza sesją*), dla właściciela i członków kampanii; każdy inny dostaje 404. Otwarta strona pyta ponownie co 15 sekund, dopóki jest widoczna. Przechowywanie: 300 wierszy na sesję, 180 dni (`purgeRolls`, przy starcie i raz dziennie); zobacz [legal.md](legal.md).

## Dwa okna na jednej karcie

Wszystko, co karta trzyma, ma licznik, więc okno otwarte od dawna nie nadpisze po cichu tego, co zapisało inne okno albo urządzenie. Serwer odmawia zmiany, która podaje starszy numer (409), i niczego nie zapisuje; bez numeru wygrywa ostatnia zmiana, jak dawniej.

- **Wartości** (`characters.rev`, 409 `card_changed`): autozapis staje, a karta proponuje **Wczytaj zapisaną** albo **Zachowaj moją**.
- **Notatka** (`character_notes.rev`, 409 `note_changed`): te same dwa przyciski pod tą notatką; do wyboru notatka przestaje się zapisywać. Notatka usunięta w innym oknie dostaje oznaczenie **Usunięta** i zostawia swój tekst na ekranie, żeby dało się go skopiować; nic nie jest ponawiane.
- **Ustawienia** (`characters.settings_rev`, 409 `settings_changed`) i **obrazek** (`characters.avatar_rev`, 409 `avatar_changed`): to pojedyncze działania, nie pisanie, więc bez przycisków: karta wczytuje zapisany stan, mówi, że zmieniono go w innym oknie, a Ty robisz to jeszcze raz, jeśli nadal chcesz. Licznik obrazka leży na karcie, nie w jego własnym wierszu, żeby usunięcie obrazka i ustawienie nowego nie przywróciło starego numeru.

Liczniki to liczby całkowite, które tylko rosną (znacznik czasu mógłby być taki sam dla dwóch zapisów w tej samej milisekundzie). Notatki, ustawienia i obrazek zmienia tylko właściciel, jak wszystko na karcie.

## Gdzie to jest w kodzie

`apps/server/src/access.ts` (`accessTo`, `mayReadCard`, `shareCampaign`) w jednym miejscu rozstrzyga, kto może czytać kartę; wszystko, co zapisuje, przechodzi przez sprawdzenie właściciela w `apps/server/src/routes/characters.ts`. Karty kampanii obsługuje `apps/server/src/routes/campaign-cards.ts`, wybór trzyma kolumna `campaign_members.character_id` (migracja 9). Karty sesji obsługuje `apps/server/src/routes/session-cards.ts` (`GET /api/sessions/:id/cards`, `PUT /api/sessions/:id/character`, `PUT /api/sessions/:id/participants/:rowId/role`, tę ostatnią wywołuje tylko organizator) i kolumna `session_participants.character_id` (migracja 17); `accessTo` czyta obie. Zobacz też [model danych](data-model.md).

**Otwieranie karty z sesji albo kampanii.** *Wróć* na karcie prowadzi na stronę, z której osoba przyszła (sesja, strona kampanii, lista kart), a nie zawsze na listę kart; gdy kartę otwarto wprost (nowa karta przeglądarki, zakładka), prowadzi na listę. Świeżo utworzona karta zastępuje w historii formularz, który ją utworzył, więc *Wróć* nie wraca do pustego kreatora. Na stronie sesji MG widzi wspólne karty kampanii (Siedzibę) w panelu *Wspólne karty* i stamtąd je otwiera.

**OBSCURE** (horror found footage): pasek rzutów to Test Wysiłku (wydane PE karta odejmuje sama, Kości Lęku biorą się z PL, Przewaga i modyfikator wybranego ekwipunku są opcją). Gdy postać umiera, zaznacz to na zakładce *Postać* (pyta o potwierdzenie): pojawia się zakładka *Umarłeś* z rewersem karty, przycisk rzuca kością po śmierci (czat i log kampanii dostają tylko liczbę), a wynik ustawia aktywny rodzaj ducha, który można też przełączyć ręcznie; trzy pola odhaczasz tylko w aktywnym. *Cofnij śmierć* wraca do żywej karty. Przed śmiercią nie ma nic do oglądania. Remis w Teście Wysiłku (wynik równy ST) to *Remis*: nic się nie dzieje i nie tracisz PE. Urządzenia i broń mają zapas: wpisz liczbę pól albo naciśnij przycisk kości (bateria to k6 półgodzin, aparat z wyświetlaczem lub Polaroid 2k6 zdjęć, broń palna k6 nabojów, ręczne flary k3) i zaznaczaj pola w miarę zużycia; kreator potrafi sam wylosować ekwipunek (k6 na kolumnę każdej tabeli ze s. 16) i od razu rzuca zapas każdego wybranego przedmiotu.

**Kepler** (system autorski; zob. [rules.md](rules.md)): karta z umiejętnościami podstawowymi, bojowymi, zaawansowanymi i dodatkowymi jako kółkami (po sześć; poziom, którego nie zmieniłeś, to ten wydrukowany), zakładka Postać z Żywotnością i Siłą Woli (każda z maksimum: Wytrzymałość i Wola plus modyfikatory cech; bieżącą wartość tracisz i wydajesz sam), Inicjatywą (obliczana) i Progiem Bólu (3 plus modyfikator cech), Cechami z ich działaniem, doświadczeniem, kredytami, ekwipunkiem i tabelą broni. Kreator ma cztery kroki: imię i **archetyp** (podnosi cztery umiejętności; te, dla których karta nie ma linii, trafiają w wybrane przez ciebie miejsce), **cechy** (trzy; te, które się zastępują, nie są oferowane razem), **punkty wolne** (cztery, nic powyżej poziomu 4; umiejętność dodatkowa wpisana w miejsce kosztuje punkt, niezależnie od kropek miejsca) i ekwipunek (broń palna, wyposażenie podstawowe i archetypu, które możesz poprawić). Punkty to kropki, jak na karcie, a kropki wydrukowane i archetypu są nieruchome: klikasz tylko te, które dokupujesz.

**Iron Angels** (zob. [rules.md](rules.md), z numerami stron): karta z czterema Cechami i ich Umiejętnościami jako kropki, Kośćmi Potęgi Siły i Zręczności, miejscem na Umiejętność Profesjonalną pod każdą Cechą, wyliczoną Odpornością (fizyczną i psychiczną) z kratkami obrażeń, Progiem Krytycznym rany i urazu, talentami, Skazą i Hiperdopaminą, Punktami Doświadczenia i Determinacji, kontraktami sponsorskimi (najwyżej PR × 2), Auronem-7 (Punkty Pancerza, Energia, GearPort, Ulepszenia) i tabelami broni i wyposażenia. Pasek rzutów bierze Cechę i Umiejętność (albo kliknięcie w ich nazwy), modyfikator i broń; dodaje Kość Potęgi, Kość Pancerza przy włączonym *W Auronie* (Celność i Percepcja tylko z *HoloCom*; k12 z *Overheat*; z Cortexem także do Oceny sytuacji i Technologii) i PR k6 do Charyzmy, a Punkt Determinacji może dać jeden automatyczny sukces. Pokazuje sukcesy każdej kości, a z bronią także obrażenia ataku (Obrażenia Bazowe i Trafienia Krytyczne); forsowanie w logu zaznacza obrażenie na karcie i można je powtarzać, każde z numerem, żeby MG widział, ile ich było. Ponad Odporność forsowanie podnosi Próg Krytyczny, a pasek pokazuje Ranę Krytyczną albo Uraz z tego Progu; przycisk *Farciarz (3k6)* rzuca trzy kości talentu i podaje najniższą. *Rzut Obrony* rzuca Punktami Pancerza. Kreator idzie ścieżką tworzenia z podręcznika w dziewięciu krokach: PR, wiek, służba i imię; Archetyp i Skaza (wylosowana albo wybrana); Specjalizacja i Talent; Rola (trzy z podręcznika do PR 2 albo własna); Punkt Zwrotny, Relacje i Cel; moneta na Kości Potęgi i 14 punktów na Cechy; 13 punktów na Umiejętności; opis; Ulepszenia Aurona (tyle, ile PR), broń i wyposażenie w limicie GearPort i nazwa SQUADu.

**Karta pojazdu Iron Angels** (s. 54–59, karta pojazdów z lipca 2026): jeden pojazd na kartę z klasą lub nazwą, rodzajem (ironwing, transporter, inny) i SQUADem, kratki uszkodzeń do Kadłuba, dane techniczne (załoga, Kadłub, pancerz, Poziom SI jako dwie liczby, PowerCore, masa, długość, prędkość max.), poziomy SI utracone przez błędy krytyczne, wyliczone obrażenia taranowania i konfiguracja uzbrojenia (z liczbą sztuk i punktami Kadłuba każdego wiersza). Pasek rzutów ma *Test SI* (pojazd sam: pierwsza cyfra SI jako k6 plus modyfikator broni; forsowanie nie zadaje obrażeń, tylko rzuca kość komplikacji, a 2 zapisuje na karcie utracony poziom SI), *Obronę pojazdu* (pancerz jako k6), sumę punktów Kadłuba zajętych przez broń, ostrzeżenia o broni ponad Kadłub i o zniszczonym pojeździe podpowiedź dla pilota w Asyście, który rzuca ze swojej karty, oraz 3 Punkty Akcji pojazdu autonomicznego. Z wybraną bronią *Test SI* pokazuje obrażenia trafienia, a *Zużyj 1 szt.* odlicza pocisk. *Naprawa (1 pkt)* zdejmuje kratkę uszkodzeń po naprawie w polu, *Dok* czyści uszkodzenia i utracone poziomy SI, a *Katastrofa* rzuca obrażenia rozbicia (k3 plus strefy wysokości wpisane na karcie). Kreator: model z tabeli na s. 58 (pojazdy startowe SQUADu oznaczone), potem broń, którą ten model przyjmuje, w limicie jego punktów Kadłuba, i SQUAD.

**Kropki tylko rosną.** Kropki zaznaczonej na karcie nie da się cofnąć, można tylko dokupić kolejne (kropkę dodaną w tej wizycie można jeszcze cofnąć; nie ma strzałki resetu). Nad umiejętnościami jest **kłódka**, zamknięta przy każdym otwarciu karty: dopóki jest zamknięta, żadnej kropki nie da się zmienić, więc otwórz ją tylko po to, żeby dokupić poziom. To zabezpieczenie karty w przeglądarce, a nie coś, co wymusza serwer: zapisane wartości można nadal zmienić importem albo innym klientem.

**Kości.** Pasek rzutów ma liczbę kości (sześć, o jedną mniej przy szybkim ataku) i rodzaj kości (zwykłe, silne, słabe); przycisk kostki przy umiejętności (i przy umiejętności dodatkowej, pod nazwą wpisaną w jej miejscu) rzuca pulę przeciw jej poziomowi. Sukces to kość równa poziomowi lub niższa, 1 liczy się jak dwa sukcesy (1 i 2 na silnych kościach, nigdy dwa na słabej); ściana „0” to wartość 10. W logu kość, która dała sukces, jest zaznaczona, podwójna mocniej, porażka jest przekreślona. Kość, która nie jest zerem, można przerzucić raz (kliknij ją), a każdy punkt Siły Woli kupuje jeden sukces, najwyżej dwa (przycisk *Kup sukces*, który skreśla punkt Siły Woli). Oba działania są kolejnymi wpisami logu. Co pochodzi od autora, a co jest interpretacją, opisuje [rules.md](rules.md).
