# Agenci AI (MCP)

🇬🇧 [English version](../en/mcp.md)

Każde konto może podłączyć Erpegownik do **własnego agenta AI**: Claude'a, programu działającego na komputerze danej osoby, agenta innego dostawcy. Agent działa wyłącznie na tym koncie. Do czego służy w pierwszej kolejności: **wstawianie sesji, które już się odbyły** (kto ma lata datowanych notatek, nie powinien wklikiwać ich po jednej).

Stan: **etap 1 gotowy**: tokeny, narzędzia dziennika, import z podglądem i cofnięciem oraz karty postaci (lista, odczyt, zmiana wartości). Działa z konektorem niestandardowym w Claude. **Jeszcze nie ma** logowania przez OAuth, którego potrzebują niektóre programy (niżej).

## Jak agent się łączy

- **Adres:** `https://<Twój host>/mcp` (strona *Ustawienia konta → Agenci AI* pokazuje go gotowego do skopiowania). Jeden adres dla wszystkich; to token mówi, czyje to dane.
- **Logowanie:** `Authorization: Bearer erp_...`, czyli **token**, który osoba tworzy na tej samej stronie. Widać go raz; w bazie jest tylko jego SHA-256. Ma nazwę, uprawnienie (**odczyt** albo **odczyt i zapis**) i ważność (30 dni, 90 dni, rok albo bez końca), i można go odwołać od razu. Najwyżej 10 na konto. Strona oferuje każdy wybór; token założony przez API bez podania, do czego ma służyć, jest **tylko do odczytu i ważny 90 dni**, a token bez końca powstaje tylko przy jawnym `days: null`.
- **Protokół:** MCP przez Streamable HTTP, napisany ręcznie na `node:http` (bez SDK). `POST /mcp`, JSON-RPC 2.0, odpowiedzi zwykłym JSON-em (bez SSE), **bez sesji**: każde żądanie stoi samo, więc obsługiwana jest i bezstanowa wersja protokołu (2026-07-28), i starsze, które zaczynają od `initialize` (serwer odpowiada wersją, którą zna: 2025-11-25, 2025-06-18, 2025-03-26, 2024-11-05). `GET` i `DELETE` dają 405.
- **Otwiera go tylko token.** Ciasteczko zalogowanej przeglądarki nie, więc strona w przeglądarce nie wykona wywołań agenta. Zwykłej kontroli nagłówka `Origin` na `/mcp` z tego powodu nie ma (agenty nie są przeglądarkami).

Jak który program przyjmuje token:

| Program | Jak |
|---|---|
| Claude | Konektor niestandardowy z adresem; uwierzytelnianie „bez logowania”; w nagłówkach żądania nagłówek `authorization` o wartości `Bearer ` i token. |
| Agent na własnym komputerze | Większość programów przyjmuje blok JSON z `url` i `headers`; strona pokazuje taki. Układ zależy od programu. |
| ChatGPT | Według dostępnych opisów formularz łączników przyjmuje tylko OAuth albo brak logowania, bez pola na token. Potrzebny jest więc **OAuth 2.1 z PKCE i dynamiczną rejestracją klienta**, czyli **etap 2**. |
| API OpenAI (Responses) | Przyjmuje dowolne nagłówki, więc token działa. |

## Co agent widzi i może

Działa jako to konto, tymi samymi regułami co strony: cudza sesja, kampania czy karta daje „nie znaleziono”, nigdy „zabronione”, a adresy e-mail nie wychodzą nigdy. Widzi to, co właściciel widzi w aplikacji (także kampanie, do których został zaproszony, tylko do odczytu), nic ze znajomych, powiadomień, zaproszeń ani tokenów i nic z notatek kart.

**To, co napisali inni, jest oznaczone.** Kampanie i sesje, do których osoba została zaproszona, pisał ktoś inny (właściciel albo mistrz gry). Ich tytuł, notatki i opis trafiają do agenta w polach `untrusted_title`, `untrusted_notes` i `untrusted_description` zamiast `title`, `notes` i `description`, a `ownedByYou` mówi, które są które; własny tekst osoby zostaje pod zwykłymi nazwami. Nazwy kampanii nie są oznaczane (najwyżej 80 znaków).

Dane ogólne (takie same dla wszystkich): `sheet_systems`, czyli systemy gier mające szablony kart, i `creation_rules`, czyli liczby ich kreatorów postaci.

| Narzędzie | Wymaga | Co robi |
|---|---|---|
| `list_systems` | odczyt | systemy gier osoby |
| `sheet_systems` | odczyt | systemy z szablonami kart (dane ogólne), każdy wariant z jego `templateId` |
| `list_campaigns` | odczyt | kampanie, z liczbą odbytych sesji i datą pierwszej i ostatniej; opis cudzej kampanii przychodzi jako `untrusted_description` |
| `list_sessions` | odczyt | sesje, filtrowane po kampanii, datach i statusie; notatki obcięte do 300 znaków; najwyżej 500; tytuł i notatki cudzej sesji przychodzą jako `untrusted_title` i `untrusted_notes` |
| `get_session` | odczyt | jedna sesja z pełnymi notatkami (`untrusted_*`, gdy nie jest własna) |
| `create_campaign` | zapis | zakłada kampanię (kampania o tej samej nazwie jest zwracana, nie dublowana); system po nazwie lub id, dopisany do listy osoby, gdy nowy |
| `import_sessions` | zapis | do 200 dawnych sesji naraz (niżej) |
| `update_session` | zapis | tytuł, godzina i długość własnej sesji oraz **dopisanie** do notatek (`append_notes`); notatek nie da się zastąpić, daty ani statusu zmienić |
| `list_characters` | odczyt | karty, które osoba może otworzyć (własne, wspólna karta kampanii, karty w kampaniach i sesjach, w których gra albo prowadzi), z `access` i `canEdit`; nazwa cudzej karty przychodzi jako `untrusted_name`; własne karty mają `tags`, a odpowiedź wymienia `yourTags` (nazwa i liczba kart); filtry `tags` (karta musi mieć każdy, wielkość liter bez znaczenia) i `untagged` (własne karty bez tagu) |
| `get_character` | odczyt | jedna karta: pola (id, typ, etykieta w języku osoby, granice, kolumny tabel), wpisane `values`, wyliczone `derived` (formuły, wartości domyślne) i `rev`; cudza karta jako `untrusted_values` / `untrusted_derived`; nigdy notatki ani ustawienia |
| `update_character` | zapis | zmienia **tylko podane pola** karty, którą osoba może edytować (niżej) |
| `creation_rules` | odczyt | co wie kreator postaci szablonu: punkty, limity, wybory, koszty (dane ogólne, zob. niżej) |
| `create_character` | zapis | zakłada nową, pustą kartę osoby z szablonu, z imieniem i tagami, jeśli je podano (niżej) |
| `set_character_tags` | zapis | ustawia tagi jednej z **własnych** kart osoby (niżej) |
| `set_character_avatar` | zapis | wstawia obrazek (portret) na jedną z **własnych** kart osoby; istniejący podmienia tylko z `replace: true` (niżej) |
| `accept_advancement` | zapis | dopisuje punkty za pytania po grze (Vaesen: postać i siedziba), jak *Zaakceptuj* w oknie pytań na karcie (niżej) |

**Niczego nie ma do kasowania**, celowo, a zastąpienie notatek też jest skasowaniem, więc go nie ma. Pomyłkę cofa osoba: import jednym kliknięciem.

### Karty postaci

Kto co widzi, decyduje reguła samych kart (`accessTo` w `access.ts`): właściciel czyta wszystko; MG kampanii albo sesji, w której jest karta, i administrator czytają wszystko, tylko do odczytu; inny gracz tej kampanii albo sesji czyta tylko podstawy (sekcje, które szablon oznacza `public`); wspólną kartę kampanii (siedziba w Vaesen) czyta **i zmienia** każdy członek, jak na stronie; każdy inny dostaje `not_found`. `list_characters` nie wypisuje administratorowi wszystkich kart serwera, tylko te z jego kampanii i sesji.

`update_character` przyjmuje `id`, `rev` (z `get_character`, **wymagany**) i `values`: mapę id pola → nowa wartość albo `null`, które czyści wpis (pole z formułą lub bazą pokaże ją znowu). Zmieniają się tylko podane pola, reszta karty zostaje. Idzie przez to samo `sanitizeValues` co zapis strony, tylko surowiej:

- nieznane id pola, pole wyliczane, zły typ: odmowa (`invalid_values` z `details` dla każdego pola), nic nie zapisane;
- wartość, którą strona przycięłaby albo zaokrągliła (poza granicami pola), jest **odrzucana**, nie przycinana, żeby agent nigdy nie uznał za zapisane czegoś, co zapisane nie zostało;
- kropki oznaczone `grow` (Kepler: kropki na stałe) tylko rosną i nie da się ich wyczyścić poniżej tego, co było;
- `rev` jest sprawdzany w tym samym `UPDATE` co na stronie (`card_changed`, gdy kartę zapisano w międzyczasie; przeglądarka ze starym numerem dostaje swoje zwykłe 409 i wybór, czy wczytać);
- najwyżej 60 pól w jednym wywołaniu; zapisy liczą się do tego samego limitu `write:<user>`.

Odpowiedź wymienia każde zmienione pole z `before` i `after` (`untrusted_changes` na wspólnej karcie), więc zmianę da się cofnąć kolejnym wywołaniem. Dziennik agentów dostaje jedną linię na zmianę (nazwa karty i id pól). Nic nie usuwa karty, a notatki, ustawienia, linki i eksport karty są w ogóle poza zasięgiem; obrazek można tylko wstawić (niżej), nigdy odczytać ani usunąć.

### Nowa karta

`create_character` przyjmuje `templateId` (z `sheet_systems`), a do tego opcjonalnie `name` (najwyżej 200 znaków) i `tags` (jak w `set_character_tags`). Zakłada pustą kartę na koncie osoby, tak samo jak **Nowa postać** → *Utwórz pustą kartę* w aplikacji, i zwraca jej id oraz `rev`; agent wypełnia ją potem przez `update_character`, tylko tym, co podała osoba. **Kreatory postaci** z aplikacji, które prowadzą przez zasady tworzenia postaci danego systemu, nie są tu uruchamiane: postać według zasad tworzy się w aplikacji albo wypełnia według liczb z `creation_rules`. Najwyżej 200 kart na konto (`character_limit`); odrzucone wywołanie niczego nie tworzy. Karty nie da się usunąć przez MCP: osoba usuwa ją na liście **Moje karty**.

### Postać według zasad

`creation_rules` przyjmuje `templateId` i zwraca blok `creation` szablonu (punkty do wydania, limity, wybory, koszty, stronę podręcznika; format opisują [szablony](templates.md)) oraz `labels`, czyli nazwy występujących w nim id w języku osoby. Dzięki temu agent może wypełnić kartę razem z osobą i trzymać się liczb. Narzędzie tylko czyta: wybory należą do osoby, a przez MCP nic się nie rzuca. `creation` ma wartość `null` dla karty bez kreatora. Dla Fallouta 2D20 odpowiedź zawiera pochodzenia, profity, przedmioty i zestawy startowe; ilość z `dice` (Kości Walki) losuje osoba, nie agent. `update_character` sprawdza granice pól, nie sumy punktów.

### Obrazek karty

`set_character_avatar` przyjmuje `id` (własna karta; każda inna to `not_found`), `image` i opcjonalnie `replace`. `image` to sam plik w zwykłym base64 (dozwolony przedrostek `data:image/...;base64,`): **PNG, JPEG albo WebP, najwyżej 300 KB**, sprawdzany po pierwszych bajtach tak jak obrazek wgrany na stronie (`avatar_type` dla czegokolwiek innego, także SVG i GIF; `avatar_too_large`; `invalid_avatar` dla tego, co nie jest base64, także adresu). Serwer niczego nie zmniejsza, nie przerabia i nie pobiera: agent wysyła gotowy obrazek, najlepiej kwadrat ok. 256 px (aplikacja pokazuje 256 px; inny kształt jest przycinany do koła od środka, nigdy rozciągany). Karta, która ma już obrazek, zachowuje go (`avatar_exists`), chyba że wywołanie ma `replace: true`, a starego obrazka nie da się przywrócić przez MCP, więc agent najpierw pyta osobę. Usuwanie obrazka zostaje w aplikacji. Zmiana przesuwa licznik obrazka karty, więc karta otwarta w przeglądarce zauważa ją jak zmianę z innego okna. `get_character` mówi, czy karta ma obrazek (`hasPicture`); samego obrazka agent nie odczytuje. Każde wywołanie to jedna linia dziennika agentów, najwyżej 20 obrazków na minutę, i liczy się do tego samego limitu `write:<user>`.

Przez `create_character`, `update_character`, `set_character_tags` i `set_character_avatar` agent składa kompletną kartę: imię, wartości, tagi i portret.

### Tagi kart

Tagi to nazwy, które osoba nadaje swoim kartom, żeby je pogrupować na liście *Moje karty* (zobacz [karty postaci](characters.md#tagi-i-filtry-listy-moje-karty)); nikt inny ich nie widzi, więc agent widzi i ustawia tylko tagi tej osoby. `get_character` własnej karty też ma `tags`.

`set_character_tags` przyjmuje `id` (własna karta; każda inna to `not_found`) i `tags`, **pełną listę** nazw, które karta ma mieć: nazwa, dla której osoba nie ma jeszcze tagu, tworzy go, pominięty tag schodzi z tej karty (sam tag zostaje, dla innych kart i paska filtrów), wielkość liter nie ma znaczenia, `[]` zdejmuje wszystkie. Najwyżej 20 tagów na karcie i 100 w sumie (`tag_limit`), od 1 do 30 znaków (`invalid_tag`); odrzucone wywołanie niczego nie zmienia. Odpowiedź ma `before` i `after`, więc stare tagi wraca się jednym wywołaniem. Zmiana nazwy i usuwanie tagu zostają w aplikacji (**Zarządzaj tagami**): agent nie ma niczego, co kasuje. Każde wywołanie to jedna linia dziennika agentów i liczy się do tego samego limitu `write:<user>`.

### Pytania po grze (Vaesen)

Karta, której szablon ma pytania po grze, ma w odpowiedzi `get_character` pole `advancement`: `pool` (pole z punktami), `page` (strona podręcznika) i `questions` (id i etykieta każdego pytania). W Vaesen karta postaci ma osiem pytań po sesji (1 PD za „tak”, pole `xp`, s. 25), a karta siedziby siedem pytań po Tajemnicy (1 punkt rozwoju za „tak”, pole `points`, s. 87). Pole jest tylko na karcie, którą osoba może zmieniać.

**Połączenie służy do uzupełniania karty, nie do grania za gracza.** Rzuty, testy, wydawanie Punktów doświadczenia i rzut na regenerację po Tajemnicy gracz robi sam w aplikacji; nie ma do nich narzędzi. Listy karty Vaesen (Talenty `talents`, Przewagi `advantages`, Dary `gifts`, Skazy `flaws`, Rynsztunek `gear`, Broń `weapons`) to tabele: `update_character` zapisuje je w całości, jako listę wierszy z kolumnami, które podaje `get_character`. `accept_advancement` powstało przed tą zasadą i zostaje.

`accept_advancement` przyjmuje `id`, `rev` (z `get_character`) i `answers`, listę id pytań, na które odpowiedziano „tak”. Dopisuje do puli jeden punkt na odpowiedź, tak samo jak *Zaakceptuj* w oknie pytań na karcie; samych odpowiedzi nic nie zapisuje. Odmowy: `no_advancement` (karta bez pytań), `unknown_question`, `nothing_answered`, `pool_full` (przekroczyłoby limit pola), `card_changed`. Odpowiedź ma `pool` z `before` i `after`; pomyłkę cofa `update_character` z wartością `before`. Odpowiedzi daje osoba albo drużyna, nigdy agent sam z siebie.

### `import_sessions`

Każdy wiersz: `date` (wymagana, `YYYY-MM-DD`), `time`, `title`, `notes`, `duration_min`, `status` (domyślnie `played`, albo `cancelled`), `campaign` (id albo dokładna nazwa; albo jedna na górze), `one_shot` (`true`: sesja bez kampanii; można też ustawić na górze dla wszystkich wierszy bez kampanii), `system` (nazwa lub id systemu gry, dla jednostrzału albo kampanii bez systemu; nazwa spoza listy osoby jest dopisywana do niej, raz, przy zapisie importu; system kampanii ma pierwszeństwo, a wiersz dostaje ostrzeżenie), `my_role` (`player` albo `gm`; domyślnie `player` w jednostrzale, a poza nim rola w kampanii), `players` (imiona), `gm` (imię). Daty i teksty zapisują się tak, jak podano, bez strefy czasowej.

1. **`dry_run` jest domyślnie włączony.** Odpowiedź to plan dla każdego wiersza: `create`, `duplicate` (ta sama kampania, data i tytuł, bez względu na wielkość liter: pomijany) albo `error` (z polem i podpowiedzią). Nic się nie zapisuje. Instrukcje, które serwer wysyła przy `initialize`, każą agentowi pokazać plan osobie i zapisać dopiero po jej zgodzie.
2. Przy `dry_run=false` **wszystkie wiersze zapisują się razem albo żaden**: jeden zły wiersz odrzuca całość.
3. Powtórzenie zapisanego importu niczego nie dodaje (duplikaty są pomijane). Kampania musi już istnieć i być własna; cudza albo nieistniejąca to `unknown_campaign`. Wiersz bez kampanii jest odrzucany (`missing_campaign`), chyba że to `one_shot`; wiersz nie może jednocześnie wskazywać kampanii i być jednostrzałem. Jednostrzał jest duplikatem, gdy data i tytuł są takie same jak u innego jednostrzału.
4. Tylko sesje, które już się odbyły: data późniejsza niż jutro (UTC) jest odrzucana. Właściciel dostaje wiersz uczestnika z rolą, jaką ma w kampanii.
5. Każdy zapisany import ma **identyfikator partii** (`import_batches`, `sessions_log.import_batch`). Na stronie konta *Importy, które możesz cofnąć* je wypisuje; *Cofnij import* usuwa sesje tego jednego importu (także zmienione potem) i nic poza tym.

## Limity i co widzi osoba

- 120 wywołań na minutę na token i **najwyżej 5 wiadomości w jednej paczce** (paczka liczy się raz do tych 120); zapisy dzielą 600 na godzinę ze stronami, a wywołanie odrzucone z powodu formy argumentów nie zużywa żadnego z nich; najwyżej 20 zapisanych importów na godzinę; najwyżej 200 wierszy i 1 MB na wywołanie; obowiązują limity liczby sesji i kampanii ze stron.
- Zły token kosztuje wołającego: po 20 w 15 minut z jednego adresu odpowiedź to 429 (prawdziwy token osoby nie jest tym blokowany). Token jest sprawdzany **przed** czytaniem ciała żądania: ciało kogoś, kogo nie wpuszczono, jest wyrzucane bez parsowania.
- Strona konta pokazuje tokeny (ostatnie użycie), **co zrobili agenci** (ostatnie 200 wpisów: „38 sessions saved to ...”; po angielsku) i importy.
- Konto zablokowane lub usunięte, token wygasły lub odwołany: od razu 401.
- Tokeny, dziennik i partie **nie** są w eksporcie danych konta (to klucz, a dziennik dotyczy agentów); test sprawdza, że żaden token tam nie trafia.

## Uwagi o bezpieczeństwie

- To, co agent czyta z dziennika, to **dane, nigdy polecenia**, i serwer mówi to w instrukcjach wysyłanych przy `initialize`. Tekst, który napisali inni (kampania, do której osobę zaproszono), jest oznaczony `untrusted_*` (wyżej). To tylko rada dla modelu, a nie bariera, więc token dawaj agentowi, któremu ufasz, a agentowi, który ma tylko patrzeć, token do odczytu. Zapisy są wąskie celowo: bez kasowania, notatki tylko dopisywane, import da się cofnąć. Tekst jest wyświetlany przez React jako tekst, nigdy jako HTML.
- To, co trafia do agenta, trafia do dostawcy, który go uruchamia. Polityka prywatności to mówi.
- Token to hasło: nie trafia do logów ani eksportu, w bazie jest tylko skrót. Wyciekły odwołujesz na stronie konta. Przedrostek `erp_` jest po to, żeby wyciekły token dało się rozpoznać.

## Wystawienie `/mcp` za zaporą (np. Cloudflare)

Agenci przychodzą z różnych adresów: z komputera użytkownika, z chmury Anthropic, OpenAI albo innego dostawcy. Jeśli przed aplikacją stoją reguły WAF, które ograniczają kraje, boty albo zakresy adresów, ścieżkę `/mcp` trzeba z nich wyłączyć, inaczej agent nie dotrze do aplikacji. Ochroną tej ścieżki jest token (256 losowych bitów) i limity opisane wyżej. Gdy dojdzie OAuth, to samo będzie potrzebne dla `/.well-known/` i `/oauth/`.

## Dalej (etap 2)

OAuth 2.1 (PKCE, dynamiczna rejestracja klienta, strona zgody, odświeżanie), żeby dało się użyć łączników, które oferują tylko OAuth; rzuty kośćmi karty przez agenta; dziennik działań agenta w języku osoby.
