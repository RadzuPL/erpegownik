# Polityka prywatności, regulamin i pytanie o cookies

🇬🇧 [English version](../en/legal.md)

Strony `/privacy` i `/terms` (publiczne, po polsku i angielsku) oraz karta, która pyta, co wolno przeglądarce zapamiętać. Są potrzebne, bo instancja jest otwarta dla ludzi, których administrator nie zna, a Google wymaga od aplikacji z logowaniem publicznej polityki prywatności i regulaminu.

**Te teksty to przygotowana podstawa, nie porada prawna.** Opisują to, co robi kod; za ich zgodność z jego instancją odpowiada administrator. Przeczytaj listę na końcu, zanim otworzysz instancję dla obcych.

## Gdzie co jest

| Co | Gdzie |
|---|---|
| Teksty w obu językach, jako dane | `apps/web/src/legal.ts` (`legalDoc(kind, lang, operator)`, `LEGAL_DATE`) |
| Strony | `apps/web/src/pages/Legal.tsx` (`Legal` oraz `LegalNote`, zdanie pod formularzami logowania i rejestracji); trasy `/privacy` i `/terms` w `PUBLIC_PAGES` w `App.tsx`; linki w `SiteFooter` (`chrome.tsx`) |
| Kto jest administratorem danych | `OPERATOR_NAME` i `CONTACT_EMAIL` (`config.ts`, `operator` w `GET /api/config`, `AppConfig.operator`). Puste jest dozwolone: strony pokazują wtedy ostrzeżenie i piszą „administrator tej instancji”. |
| Podmioty przetwarzające w sekcji 4 polityki | `PRIVACY_PROXY` i `PRIVACY_MAIL` (`processor()` w `config.ts`, `operator.proxy` i `operator.mail` w `GET /api/config`, `processorsPl` / `processorsEn` w `legal.ts`); domyślnie `cloudflare` i `google` |
| Pytanie o pamięć przeglądarki | `apps/web/src/consent.ts` (magazyn, `getPref` / `setPref`, `useConsent`), `cookies.tsx` (karta), `public/theme.js` (motyw, który działa przed Reactem i ma własną kopię reguły) |

## Co wolno przeglądarce zapamiętać

Bez pytania zapisujemy tylko to, bez czego serwis nie zrobi tego, o co prosi osoba: ciasteczka `erp_session` i `erp_oauth`, zapis odpowiedzi (`erpegownik.consent`, 12 miesięcy, potem pytanie wraca) oraz trochę `sessionStorage` (`erpegownik.next`, bilet kości drużynowych, wybrana zakładka karty). Cała reszta to **ustawienia** i idzie przez `getPref` / `setPref`: język, motyw, ostatnie pokoje / postać / system kości drużynowych, dziennik rzutów karty, klucz gościa ankiety. Bez zgody osoby (`level` `all`) żyją w pamięci otwartej strony; do `localStorage` nie trafia nic. Zgoda zapisuje to, co jest w pamięci; odmowa kasuje każdy klucz `erpegownik.*` / `erpegownik:*` (oraz stare `chronomancer.*`) poza zapisem odpowiedzi. Nic nie jest kasowane, zanim osoba odpowie: stary dziennik rzutów jest do tego czasu tylko ukryty.

**Nowa rzecz w pamięci przeglądarki** jest ustawieniem, chyba że serwis bez niej nie zrobi tego, o co poproszono. Ustawienia idą przez `getPref` / `setPref` (nigdy bezpośrednio przez `localStorage`: `rg localStorage apps/web/src` ma pokazywać tylko `consent.ts` oraz pomocniki `read` / `write` w `TeamDice.tsx`, które kierują tam); rzeczy niezbędne dopisz też do listy w polityce (sekcja 7).

Obie odpowiedzi to takie same przyciski obok siebie, żaden nie jest wyróżniony; link *Ustawienia cookies* w stopce otwiera kartę ponownie; Escape zamyka ponownie otwartą kartę.

## Fakty, na których opierają się teksty

Gdy któryś się zmieni, zmień odpowiednie zdanie w tym samym commicie.

- Linki do podglądu karty tylko do odczytu (`character_links`, migracje 23 i 24): tworzy je wyłącznie właściciel na *Moje karty* (**Udostępnij**), do dwóch na kartę. Każdy ma losowy token; każdy z linkiem, zalogowany lub nie, widzi prawdziwą kartę tylko do odczytu, tak jak MG (bez notatek, ustawień i nazwy konta; **obrazek postaci jest widoczny**). Link *zawsze aktualny* nie zapisuje nic poza tokenem i pokazuje kartę taką, jaka jest przy otwarciu; link *migawka* zapisuje też kopię wpisanych wartości z chwili utworzenia lub ostatniego odświeżenia (obrazek migawki jest bieżący). Odpowiedzi są ograniczone na adres i mają `noindex`. Właściciel odświeża migawkę albo wyłącza link (wiersz jest usuwany); linki znikają też razem z kartą i z kontem. Token jest kluczem, więc nie ma go w pliku z danymi. Sama karta jest w pliku jak dotąd.
- Dziennik rzutów kampanii (`roll_log`, migracja 25): rzut karty, w której ustawieniach wskazano kampanię (i którego gracz nie zostawił lokalnie przyciskiem *Do kampanii*), wykonuje serwer i zapisuje razem z kampanią, sesją tej kampanii z danego dnia (albo bez sesji: „poza sesją”), kontem (id i nazwa wyświetlana, a gdy konto jej nie ma, imię w tej kampanii), nazwą postaci, zapytaniem, wynikiem i czasem. Czytają go uczestnicy kampanii (właściciel i członkowie), nikt inny, administratorzy też nie. Najwyżej 300 wierszy na sesję (i na grupę „poza sesją”), żaden starszy niż 180 dni (`purgeRolls` w `routes/roll-log.ts`, przy starcie i raz dziennie); znikają z sesją i kampanią; po usunięciu konta nazwa zamienia się w `deleted user`; są w eksporcie (`partOf.rolls`).
- Oznaczenia nieobecności (`session_absences`): z których sesji kampanii konto było nieobecne; widzą je organizator i sama osoba, wpływają tylko na statystyki tej osoby, są w eksporcie i znikają razem z kontem lub sesją.
- Link zaproszenia do kampanii (`GET /api/invites/:token`): każdy, kto go ma, także bez konta, widzi nazwę kampanii, system i nazwę wyświetlaną organizatora. Wpisane imiona uczestników, z których można wybrać swoje, widzi dopiero zalogowana osoba.
- Obrazek konta (`user_avatars`, `users.avatar_at`, migracja 22): wgrany przez osobę (przycięty i zmniejszony do 256 px przez przeglądarkę, PNG/JPEG/WebP, najwyżej 300 KB, sprawdzany jeszcze raz przez serwer) albo pobrany raz z Google (`picture` z id_token) lub Discorda (hash avatara z `/users/@me`): gdy konto zakłada właśnie to logowanie oraz gdy osoba naciśnie *Weź z Google / z Discorda*. Pobierany tylko z `*.googleusercontent.com` i `cdn.discordapp.com` przez https (`picture-import.ts`); żaden token nie jest zachowywany. Widzą go osoby, które widzą też nazwę tej osoby (`mayViewAccount` w `access.ts`: ona sama, administrator, znajomy lub oczekujące zaproszenie, jedna kampania lub sesja, organizator i zapisani), trafia do pliku z danymi i znika razem z kontem.
- Dla konta zapisujemy: e-mail, skrót scrypt, nazwę wyświetlaną, język, daty, `searchable`, `ui` (wysokość w wierszach pól tekstowych, które człowiek rozciągnął, i części samouczka do pokazania: nic więcej, a serwer do niczego tego nie używa); sesje: skrót klucza, daty i User-Agent (bez IP); tożsamości: identyfikator dostawcy i e-mail (imię z Google nigdy nie jest zapisywane; zakresy `openid email profile`, Discord `identify email`, a do powiązania `identify`).
- Tagi kart (`card_tags`, `character_tags`, migracja 32): nazwy, które właściciel nadaje swoim kartom; widzi je tylko on (ani MG, ani administrator); znikają razem z tagiem, kartą i kontem; w eksporcie jako `cardTags`. Filtry listy *Moje karty* to ustawienie przeglądarki `erpegownik.cardFilters` (system, kampania, identyfikatory tagów).
- Wspólna karta kampanii (`campaign_shared_cards`, migracja 27): mistrz gry wkłada do kampanii jedną ze swoich kart (rodzaj `shared` jej szablonu: siedziba); każdy członek tej kampanii czyta wtedy całą kartę i może zmieniać jej wartości (nigdy notatek, ustawień, obrazka, linków, eksportu ani usunięcia, które zostają przy właścicielu). Wiersz zawiera kampanię, rodzaj, kartę i czas, i znika razem z kampanią oraz z kartą. Karta jest wyjmowana z kampanii, gdy mistrz gry przestaje nim być (odchodzi, zostaje usunięty, zostaje graczem, przekazuje kampanię). W eksporcie członka jako `partOf.sharedCards` (kampania, rodzaj, nazwa karty i jej właściciela); właściciel ma samą kartę wśród `cards`.
- Przechowywanie: sesje `SESSION_DAYS` (30), czyszczone co godzinę; aktywacja 24 h, reset 1 h, zaproszenia 14 dni; głosy gości 30 dni po zamknięciu ankiety; rzuty kampanii 180 dni (i 300 na sesję); przeczytane powiadomienia 90 dni; pokoje kości tylko w pamięci (pusty 2 h, osoba 5 min po zamknięciu strumienia, ostatnie 100 rzutów). `purgeExpired` w `routes/auth.ts`, `purge` w `routes/polls.ts`.
- Agenci AI (MCP): `api_tokens` (nazwa, SHA-256 tokenu, jego pierwsze 10 znaków, uprawnienia `read` lub `write`, daty utworzenia, ważności i ostatniego użycia; znika z kontem), `api_events` (co zapisał agent: narzędzie i krótki tekst, ostatnie 200 na konto, czyta je tylko właściciel), `import_batches` (jedno uruchomienie importu, z sesjami, które stworzył). Sam token jest pokazany raz i nigdzie nie zapisany; żadna z tych tabel nie trafia do eksportu danych (to klucz, a dziennik dotyczy agentów, nie osoby). Tekst, który agent czyta z dziennika, trafia do dostawcy tego agenta: tekst polityki o tym mówi.
- Niepotwierdzone konta: usuwane po 7 dniach, gdy instancja ma pocztę.
- Adresy IP: tylko w pamięci, do limitów (`security.ts`); dziennik serwera ma błędy z metodą i adresem, przyczyny nieudanych logowań oraz, bez SMTP, odbiorcę i temat wiadomości.
- Kto co widzi: gracz z tej samej kampanii albo sesji widzi podstawy cudzej karty (tylko sekcję z tożsamością, nigdy resztę ani notatki); administrator widzi e-maile i karty (bez notatek), ale nie dziennik innych; prowadzący kampanię albo sesję widzi karty przypięte do kampanii albo przyniesione na sesję (bez notatek) i może tam pisać ogłoszenia (prowadzącym kampanii jest jej właściciel z rolą MG albo członek, któremu właściciel nadał tę rolę; prowadzącym sesji jest jej organizator z rolą MG albo konto, które organizator wskaże); kampanię można przekazać członkowi, który się zgodzi, i wtedy ona, jej sesje i ankiety należą do nowego właściciela, a dotychczasowy zostaje w niej jako gracz; odwiedzający widzą liczby miejsc, nigdy nazwisk.
- Poczta: tylko aktywacja i reset hasła; jedyny obrazek to logo w treści wiadomości.
- Brak analityki, reklam, cudzych skryptów i czcionek (Inter jest serwowany z `/fonts/`). Jedyne wychodzące zapytanie serwera, które nie jest pocztą ani wywołaniem Discorda czy Google, to sprawdzanie aktualizacji (`UPDATE_CHECK`, `updates.ts`): anonimowy GET z ostatnim wydaniem repozytorium z `api.github.com`, z nazwą i wersją programu, bez żadnych danych użytkowników. Dlatego nie wymaga zdania w polityce; gdyby kiedyś niosło cokolwiek o człowieku, wymagałoby.
- Minimalny wiek 16 lat (do zmiany przez administratora; polski wiek zgody cyfrowej to 16).

## Przed otwarciem instancji dla obcych

Teksty opisują instancję w typowym układzie i zawierają kilka założeń, które każdy administrator powinien sprawdzić u siebie:

- **Serwis jest bezpłatny** (Regulamin, sekcja 1).
- **Podmioty przetwarzające** (Polityka, sekcja 4): domyślnie ruch idzie przez Cloudflare (tunel i domena), a poczta przez SMTP Google. Jeśli Twoja instancja stoi za innym proxy albo wysyła pocztę inaczej, ustaw `PRIVACY_PROXY` i `PRIVACY_MAIL` (nazwa dostawcy albo `none`, zobacz [konfigurację](configuration.md)).
- **Minimalny wiek** to 16 lat (polski wiek zgody cyfrowej).
- **Kopie zapasowe**: tekst mówi, że dane „mogą w nich zostać przez jakiś czas”, bez okresu. Jeśli masz określony okres przechowywania kopii, wpisz go.
- **Niepotwierdzone konta** są usuwane po 7 dniach (`purgeExpired`, `PENDING_DAYS` w `routes/auth.ts`, co godzinę), **tylko gdy instancja ma pocztę**: bez niej konta aktywuje administrator, więc oczekujące nie znika. Sekcja 5 Polityki mówi o 7 dniach; instancja bez poczty powinna zmienić to zdanie.
- **Administrator danych** (`OPERATOR_NAME`, `CONTACT_EMAIL`): serwis otwarty dla obcych musi go wskazywać. W praktyce imię i nazwisko (pseudonim nikogo nie identyfikuje) albo firma, oraz adres, który ktoś czyta. Adres domowy nie jest potrzebny.
- **Akceptacja regulaminu** następuje przez korzystanie z serwisu (zdanie pod formularzami), nie przez pole wyboru. Pole z zapisaną datą byłoby mocniejszym dowodem i wymagałoby małej migracji.

Daty tekstów: `LEGAL_DATE` w `legal.ts` (2026-11-19). Zmieniaj przy każdej zmianie sensu; o ważnych zmianach informujemy w serwisie.
