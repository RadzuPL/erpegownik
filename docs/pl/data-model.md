# Erpegownik: model danych

🇬🇧 [English version](../en/data-model.md)

SQLite (`node:sqlite`), migracje jako kolejne wpisy w `MIGRATIONS` (`apps/server/src/db.ts`), nigdy edycja starego wpisu. Daty są zapisywane tak, jak je wpisał użytkownik (`YYYY-MM-DD` i `HH:MM`, czas lokalny), bez stref czasowych. Dla ekipy w jednym kraju to wystarcza; ankiety terminów z etapu 2 przyjmą to samo założenie.

Zasada nadrzędna: **uczestnik to konto albo wpis ręczny**. Dzięki temu da się zapisać sesję z kimś, kto nie ma konta, a później podpiąć konto bez przebudowy.

## Tabele etapu 1

- `users`, `sessions` (logowania), `tokens`, `identities`: konta, logowanie, aktywacja, reset hasła, Google.
- `systems`: `id`, `name`, `created_by` (właściciel systemu; każde konto ma własną listę, wspólnej nie ma).
- `campaigns`: `id`, `owner_id`, `name`, `system_id`, `description`, `status` (`active`, `paused`, `finished`), `visibility`, `created_at`, `transfer_to` (migracja 20: konto, któremu właściciel zaproponował kampanię i które jeszcze nie odpowiedziało; czyszczone, gdy odpowie, odejdzie, zostanie usunięte z kampanii lub usunięte; nigdy w eksporcie, bo to id cudzego konta).
- `campaign_members`: `campaign_id`, `user_id` (NULL dla wpisu ręcznego), `name` (dla wpisu ręcznego), `role` (`player`, `gm`). Właściciel ma zawsze własny wiersz.
- `sessions_log`: sesja. `id`, `owner_id`, `campaign_id` (NULL = sesja jednorazowa), `system_id` (gdy kampania ma system, wygrywa jej system i jest z nim zsynchronizowany), `date`, `time`, `duration_min`, `status` (`planned`, `played`, `cancelled`), `title`, `description`, `visibility` (`private`, `link`, `friends`, `public`), `capacity` (NULL = bez limitu), `created_at`.
- `session_participants`: `session_id`, `user_id` / `name` (jak wyżej), `role` (`player`, `gm`). Właściciel ma zawsze własny wiersz; statystyki liczą sesje, w których użytkownik ma taki wiersz.
- `busy_slots`: `id`, `user_id`, `date`, `from_time`, `to_time` (NULL = cały dzień). Bez opisu, żeby nie trzymać niczego ponad to, co potrzebne.

## Tabele etapu 2 (migracja 5)

- `campaign_members` trzyma teraz także **konta**: wiersz z ustawionym `user_id` i `name` jako imieniem członka w tej kampanii (puste = jego nazwa wyświetlana). Jeden wiersz na konto i kampanię (indeks unikalny). Wiersz prowadzącego ma `user_id` właściciela.
- `campaign_invites`: `campaign_id` (klucz główny: jeden link na kampanię), `token`, `created_at`, `expires_at`. Token jest zapisany wprost, celowo: prowadzący musi móc pokazać link ponownie. To link-uprawnienie, ważny 14 dni.
- `polls`: `id`, `owner_id`, `campaign_id` (SET NULL, gdy kampania znika), `token` (link, zapisany wprost z tego samego powodu), `title`, `description`, `allow_guests`, `status` (`open`, `closed`), `chosen_option_id`, `session_id` (sesja utworzona przy zamknięciu), `created_at`, `closed_at`.
- `poll_options`: `id`, `poll_id`, `date`, `time` (opcjonalnie), `position`.
- `poll_votes`: `id`, `poll_id`, `user_id` (konto) **albo** `guest_name` + `guest_token_hash` (gość; trzymany jest tylko skrót tokenu edycji). Jeden głos na konto i ankietę.
- `poll_answers`: `vote_id`, `option_id`, `answer` (`yes`, `maybe`, `no`).
- `announcements`: `id`, `campaign_id` **albo** `session_id` (dokładnie jedno), `author_id`, `text`, `created_at`, `edited_at` (ustawiane, gdy autor poprawi wpis; migracja 21).
- `notifications`: `id`, `user_id`, `kind`, `data` (tekst JSON: identyfikatory i imiona potrzebne do pokazania i podlinkowania wpisu), `channel` (`app`), `created_at`, `read_at`.

### Kto co czyta

Czytanie rozstrzyga jedno miejsce, `apps/server/src/access.ts`: sesję widzi jej właściciel, członek jej kampanii i konto wpisane jako jej uczestnik. Wszystko, co zapisuje, nadal przechodzi przez sprawdzanie właściciela. Obcy dostaje 404. Statystyki używają tych samych warunków (`VISIBLE_SESSION`, `ROLE_IN_SESSION`), więc rola członka pochodzi z kampanii, o ile sesja nie ma jego własnego wiersza.

### Goście i przechowywanie

Gość nie ma konta: ma podpis i token edycji (nagłówek `X-Guest-Token`, zapamiętany w przeglądarce i w osobistym linku). `purge` (przy starcie i raz dziennie) usuwa głosy gości 30 dni po zamknięciu ankiety. Usunięcie konta zmienia imię użytkownika w `campaign_members`, `session_participants` i `poll_votes` na *usunięty użytkownik*.

## Tabele etapu 3 (migracja 6)

- `sessions_log.signup_token`: link do zapisów na sesję (unikalny, gdy ustawiony; null = zapisy zamknięte). Zapisany wprost, z tego samego powodu co pozostałe linki. `sessions_log.capacity` (był już wcześniej) to limit **graczy sesji**; puste = bez limitu. `sessions_log.signup_capacity` (migracja 18) to limit **zapisów**, czyli miejsca dla osób z linku; puste = dla zapisów liczy się sam limit sesji, jak było, zanim pojawiły się dwa. Gdy ustawione są oba, zapisy zajmują najwyżej tyle, ile zostało w sesji po jej pozostałych graczach (zaproszeni, wpisani ręcznie, członkowie kampanii): `signupSeats()` w `routes/signups.ts`, używane przez `rebalance()`, sam zapis i każdy widok. Limit zapisów większy od limitu sesji jest odrzucany (`signup_over_capacity`). Migracja kopiuje stary limit do `signup_capacity` sesji z otwartymi zapisami, więc zachowuje swoje miejsca. Otwarcie zapisów ustawia `visibility` na `link` albo na `public`, gdy prowadzący zaznaczy *Pokaż na liście otwartych sesji* (strona `/open` wylicza sesje `public`, zaplanowane, od dziś, z linkiem); zamknięcie zapisów cofa je do `private`. Kolumna `visibility` dopuszczała `public` od początku, więc nie ma na to migracji.
- `session_signups`: `id` (kolejność zapisów), `session_id` (kaskada), `user_id` (kaskada), `name` (tak, jak osoba wpisała na tę sesję, inaczej jej nazwa wyświetlana), `status` (`confirmed`, `waiting`), `created_at`. Jeden wiersz na konto i sesję (unikalny indeks). Kto jest potwierdzony, wynika z kolejności i pojemności: pierwsze `capacity` wierszy; `rebalance()` w `routes/signups.ts` po każdej zmianie wyrównuje statusy i wysyła powiadomienia.
- Potwierdzony zapis ma też wiersz w `session_participants` (rola `player`, ustawione `user_id`), przez który sesja jest widoczna dla tego konta i liczy się w jego statystykach; oczekujący go nie ma. Usunięcie konta oddaje jego miejsca następnym w kolejce (`leaveAll`).
- `session_absences` (migracja 19): `session_id` (kaskada), `user_id` (kaskada), `created_at`; klucz główny (`session_id`, `user_id`). Konto, które **nie było** na sesji swojej kampanii (sesja odbyła się bez niego). Organizator może oznaczyć każde konto, które jest w sesji, osoba tylko siebie, nigdy wiersza organizatora; `PUT /api/sessions/:id/absence` z `{userId, absent}`. Oznaczona sesja zostaje na liście osoby i w jej kalendarzu (`absent` w sesji, `absent` i `canMarkAbsent` na liście uczestników), ale `COUNTED_SESSION` w `access.ts` pomija ją w **jej** statystykach, a `playersOf()` nie liczy jej do limitu graczy. Cudze liczby się nie zmieniają. Jest w eksporcie danych osoby (`partOf.absences`).
- `identities.provider` przyjmuje teraz także `discord` (identyfikatorem jest numeryczne id z Discorda).

## Tabele etapu 4 (migracja 7)

- `users.searchable` (0 albo 1, domyślnie 0): czy zalogowane konta mogą znaleźć to konto po nazwie wyświetlanej. Profil bez nazwy nigdy nie jest wyszukiwalny (serwer odmawia, a wyczyszczenie nazwy wyłącza widoczność).
- `users.ui` (tekst JSON, domyślnie `{}`, migracja 15): jak wysokie są pola tekstowe kart i notatek, w wierszach, według miejsca (`<id szablonu>:<id pola>`, `note`): `{"areas": {"coc7-modern:description": 9}}`. Trzymane przy koncie, żeby było tak samo na każdym urządzeniu; limity w `ui-prefs.ts` (od 2 do 60 wierszy, 200 pól), zmiana przez `PATCH /api/auth/me` z `ui`, wchodzi do eksportu danych. `tour` to części samouczka, które konto ma jeszcze zobaczyć (`start`, `campaign`, `sheet`): nowe konto zaczyna ze wszystkimi, pominięcie zostawia pustą listę, a konto założone przed samouczkiem nie ma żadnej.
- `friendships`: `requester_id`, `addressee_id`, `status` (`pending`, `accepted`), `created_at`, `accepted_at`. Jeden wiersz na parę, niezależnie od tego, kto prosił (unikalny indeks na parze, mniejszy id pierwszy). Oba klucze obce kaskadowo, więc usunięcie konta usuwa jego znajomości i prośby. Odrzucona albo cofnięta prośba jest po prostu usuwana.

- `invitations` (migracja 8): `campaign_id` albo `session_id` (dokładnie jedno), `inviter_id`, `invitee_id`, `created_at`. Jeden wiersz na cel i osobę (unikalny indeks). Wiersz znika po przyjęciu, odrzuceniu i cofnięciu; wszystkie cztery klucze obce są kaskadowe, a zakończenie znajomości usuwa zaproszenia między tą dwójką.

## Tabele etapu 5 (migracja 9)

- (`users.discord_allowed` istniało od migracji 10, a migracja 14 je usunęła: kto może rzucać na Discordzie, rozstrzyga przy każdym rzucie to, co dana osoba ma wolno na serwerze i kanale, a nie przełącznik.)
- `characters`: karta. `id`, `owner_id` (kaskada), `template_id`, `template_version`, `name` (wyliczane z wartości), `data` (JSON z **samym tym, co wpisał użytkownik**), `settings` (JSON: cel rzutów, zasady opcjonalne i domowe; zapisywane przy wyraźnej zmianie, osobno od wartości), `received_from` (kto przysłał ją jako kopię, inaczej puste), `rev` (liczy zapisane zmiany wartości; zapis ze starszym `rev` jest odrzucany kodem 409), `settings_rev` i `avatar_rev` (to samo dla ustawień i obrazka; migracja 11), `created_at`, `updated_at`.
- `user_avatars`: `user_id` (klucz główny, kaskada), `mime`, `data` (BLOB); migracja 22. Obrazek **konta**, w osobnej tabeli jak obrazki kart; `users.avatar_at` trzyma czas ostatniej zmiany, który jest też wersją w adresie (`/api/users/:id/avatar?v=`). Kto może go czytać, rozstrzyga `mayViewAccount` w `access.ts`.
- `character_avatars`: `character_id` (klucz główny, kaskada), `mime`, `data` (BLOB), `updated_at`. Osobna tabela, żeby czytanie karty nigdy nie ciągnęło bajtów obrazka.
- `roll_log` (migracja 25): `id`, `campaign_id` (kaskada), `session_id` (kaskada; pusty = *poza sesją*), `user_id` (po usunięciu konta puste), `user_name` (nazwa wyświetlana, a bez niej imię w tej kampanii; `deleted user` po usunięciu konta), `character_name`, `request` i `result` (JSON z `RollRequest` i `RollResult` silnika), `created_at`. Zapisuje go `recordRoll` po rzucie karty, w której ustawieniach wskazano kampanię (`logCampaign`); najwyżej 300 wierszy na parę (kampania, sesja), żaden starszy niż 180 dni (`purgeRolls`); czytają go właściciel i członkowie kampanii; w eksporcie jako `partOf.rolls`.
- `character_links`: `token` (klucz główny; klucz, zapisany jak jest, nigdy w eksporcie), `character_id` (kaskada), `kind` (`snapshot` albo `live`; po jednym każdego rodzaju na kartę), `template_id`, `template_version`, `data` (JSON: wpisane wartości z chwili `taken_at`, po `sanitizeValues`; tylko migawka), `taken_at` (migawka), `created_at`; migracja 24 (przejęła wiersze `character_shares` z migracji 23 jako migawki z tymi samymi tokenami i usunęła tamtą tabelę). Jeden wiersz = jeden link do podglądu karty tylko do odczytu (`/v/<token>`); link „zawsze aktualny” nie ma kopii i czyta kartę przy otwarciu; notatki i ustawienia nigdy się nie pokazują. Wyłączenie linku usuwa wiersz.
- `character_notes`: `id`, `character_id` (kaskada), `title`, `body`, `rev` (liczy zmiany notatki; migracja 11), `created_at`, `updated_at`. Czyta i zapisuje tylko właściciel; administrator i MG dostają „nie znaleziono".
- `campaign_members.character_id` (SET NULL, gdy karta znika): karta, którą uczestnik wstawił do kampanii. Można wstawić tylko własną kartę; jedna na uczestnika i kampanię.
- `session_participants.character_id` (SET NULL, gdy karta znika; migracja 17): karta, którą konto przyniosło na jedną sesję. Można wstawić tylko własną kartę uczestnika. Dla tej sesji wygrywa z kartą z kampanii; członek kampanii, który nie ma w sesji własnego wiersza, używa karty z kampanii i wybiera ją w kampanii (`409 pick_in_campaign` na sesji). Kartę w sesji czyta się jak kartę w kampanii (`accessTo`): ludzie z sesji widzą imię postaci, gracza i obrazek; uczestnik z rolą `gm` (a dla kogoś bez wiersza: z rolą `gm` w kampanii) czyta całą kartę tylko do odczytu, nigdy notatek.

Kto czyta kartę, rozstrzyga `apps/server/src/access.ts` (`accessTo`): właściciel; administrator (tylko do odczytu); uczestnik kampanii, w której karta jest (MG czyta całą kartę tylko do odczytu, gracz tylko imię postaci, gracza i obrazek). Cała reszta to „nie znaleziono". Szczegóły: [characters.md](characters.md).

## Webhooki Discorda (migracja 10)

- `discord_webhooks`: `channel_id` (klucz główny), `webhook_id`, `token`, `created_at`. Webhook, który bot do rzutów zrobił na kanale, żeby rzut mógł iść imieniem i obrazkiem gracza. Jeden wiersz na kanał. **Token jest sekretem** (kto go ma, może pisać na tym kanale): czyta go tylko bot i nigdy nie ma go w odpowiedzi, logu ani eksporcie danych użytkownika. Nic innego nie wskazuje na tę tabelę, więc nie ma kaskady; wiersz, którego nikt już nie używa, jest nieszkodliwy i zostaje zastąpiony, gdy bot zrobi nowy webhook.

## Nowości (migracja 12)

- `news`: `id`, `title` (najwyżej 120 znaków), `body` (zwykły tekst, najwyżej 4000 znaków, może być pusty), `lang` (`all`, `pl` albo `en`: w jakim języku strony wpis się pokazuje), `published_at`, `updated_at`. Pisze je wyłącznie administrator, czyta **każdy**, zalogowany czy nie, przez `GET /api/news` (od najnowszej, filtr `lang` przepuszcza też `all`, od 1 do 50 wpisów, z limitem na adres IP). Tekst pokazuje się jako tekst, nigdy jako HTML. Wpis nie ma autora ani związku z kontem, więc nie trafia do eksportu danych użytkownika i nic się do niego nie kaskaduje. Edycja zachowuje `published_at`.

## Link do znajomych (migracja 13)

- `friend_links`: `user_id` (klucz główny, kaskada: jeden link na konto), `token` (unikalny), `created_at`. Token jest przechowywany tak, jak jest, celowo: właściciel musi móc pokazać link ponownie, tak jak inne linki. To klucz, więc nigdy nie trafia do eksportu danych użytkownika. Nowy link zastępuje wiersz, wyłączenie linku go usuwa.

## Dokładane w kolejnych etapach (bez przebudowy)

- Etap 4, dalej: eksport danych użytkownika.

## Tabele agentów AI (migracja 16)

- `api_tokens`: `id`, `user_id` (kaskada), `name`, `token_hash` (SHA-256, unikalny; samego tokenu nie zapisuje się nigdy), `prefix` (pierwsze znaki, do rozróżniania), `scope` (`read` albo `write`), `created_at`, `expires_at` (NULL = bez końca), `last_used_at`. Najwyżej 10 na konto.
- `api_events`: `user_id` (kaskada), `token_id`, `tool`, `summary`, `created_at`. Co zapisał agent; trzymane ostatnie 200 na konto, czyta je tylko właściciel.
- `import_batches`: `id`, `user_id` (kaskada), `campaign_id`, `created_at`, `count`. Wskazuje na nią `sessions_log.import_batch` (NULL dla całej reszty): *Cofnij import* usuwa sesje z tą wartością i wiersz partii.
- Żadna z trzech nie jest w eksporcie danych użytkownika. Patrz [mcp.md](mcp.md).

## Karty wspólne (migracja 27)

- `campaign_shared_cards`: `campaign_id`, `kind` (`shared` szablonu), `character_id`, `set_at`; klucz główny `(campaign_id, kind)`, więc kampania ma jedną kartę każdego rodzaju. `ON DELETE CASCADE` od kampanii i od karty. Kod usuwa wiersz, gdy właściciel karty przestaje być MG kampanii albo ją opuszcza (`dropSharedOf`). Jest w eksporcie konta jako `partOf.sharedCards`. To nie klucz i nie sekret.

## Tagi kart (migracja 32)

- `card_tags`: `id`, `owner_id` (kaskada), `name` (jak wpisano, od 1 do 30 znaków), `name_key` (nazwa zamieniona przez serwer na małe litery razem z polskimi, których `COLLATE NOCASE` by nie zamienił; unikalna w obrębie właściciela), `created_at`. Tag należy do jednego konta i widzi go tylko ono.
- `character_tags`: `character_id` (kaskada), `tag_id` (kaskada); klucz główny `(character_id, tag_id)`. Serwer przypina tylko tagi właściciela do jego własnych kart, a karta nigdy nie zmienia właściciela, więc jedno zawsze pasuje do drugiego.
- W eksporcie konta jako `cardTags` (każdy tag z nazwami jego kart); nie ma ich w pliku karty. Filtry listy *Moje karty* to ustawienie przeglądarki (`erpegownik.cardFilters`), nie tabela.

## Usuwanie konta

Konto użytkownika jest usuwane, a wszystko, co należy tylko do niego (kampanie i sesje bez innych kont, zajęte terminy, logowania), znika. Wiersze uczestnictwa w cudzych kampaniach i sesjach zostają jako anonimowe: `user_id` przechodzi w NULL, a `name` w „usunięty użytkownik". Kampania, której właścicielem był usuwany użytkownik, znika razem z kontem, **razem ze wszystkimi sesjami i ankietami**, choćby miała innych członków: sama nikomu nie przechodzi. Kto chce ją zachować, najpierw ją przekazuje (zobacz [założenia](concept.md#kampanie)).

## Statystyki

Liczone na żądanie zapytaniami SQL po `session_participants` użytkownika dla sesji ze statusem `played` w wybranym roku albo we wszystkich latach razem (`GET /api/stats?year=all`; bez `year` jest to bieżący rok). Obok sum, podziału na systemy, miesiące i dni tygodnia, kampanii i współgraczy odpowiedź ma sesje i godziny każdego roku (`byYear`, zawsze ze wszystkich lat), średnią długość sesji, najbardziej zajęty miesiąc i prowadzących wpisanych z imienia (`gms`, ta sama zasada co przy współgraczach: konta się nie liczą). Przy wszystkich latach średnia sesji kampanii „w tym roku” i „w całym życiu” to ta sama liczba. Nic nie jest zapisywane osobno, więc poprawka danych poprawia też statystyki.
