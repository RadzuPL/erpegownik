# Karty postaci, kampanie i kto co widzi

🇬🇧 [English version](../en/characters.md)

Karty postaci trafiły do Erpegownika z dawnego Charmancera, osobnej aplikacji, którą wchłonął Erpegownik. Karta należy do **jednego konta**; kampania to ta z dziennika sesji (zobacz [założenia](concept.md)). Obie rzeczy spotykają się w jednym miejscu: uczestnik kampanii **wstawia do niej jedną ze swoich kart**.

## Kto co widzi

| | Własna karta | Karta kogoś innego | Obrazek, imię postaci i nazwa gracza kogoś innego |
|---|---|---|---|
| **Właściciel** | wszystko, i tylko on ją zmienia | – | – |
| **Administrator** | wszystko | wszystko, **tylko do odczytu**, każda karta w systemie (**Ustawienia administratora** → **Wszystkie karty**) | wszystko |
| **MG** kampanii | wszystko | cała karta każdej postaci, którą uczestnik tej kampanii w niej umieścił, **tylko do odczytu** | tak |
| **Gracz** kampanii | wszystko | nic (karta odpowiada „nie znaleziono”) | tak, dla postaci wstawionych do tej samej kampanii |
| Ktokolwiek inny | – | nic („nie znaleziono”) | nic |

Tylko do odczytu znaczy dokładnie to: karta otwiera się z wyłączonymi polami, bez zakładki **Ustawienia**, bez kolumny rzutów, nic się nie zapisuje. Dokąd idą rzuty karty, to sprawa właściciela i inni tego nie widzą. **Notatki** karty (zakładka *Notatki z sesji*) to jedyna rzecz, której administrator i MG nigdy nie widzą: należą tylko do właściciela, a kopia karty wysłana komuś ich nie zabiera.

Administrator czytający każdą kartę to reguła przeniesiona z Erpegownika. Dotyczy **wyłącznie** kart: dziennik innych osób (sesje, ankiety, zajęte terminy) pozostaje przed administratorem zamknięty („nie znaleziono”), jak dotąd.

## Kampanie

- Kampanię zakłada, zmienia i usuwa jej organizator w części dziennikowej (**Sesje** → **Moje kampanie**). Uczestnicy wchodzą przez link zaproszenia, zaproszenie adresowane do znajomego albo przez wpisanie ich z imienia i przejęcie tego wpisu przy dołączaniu. Zobacz [założenia](concept.md).
- **MG** to rola uczestnika w kampanii: organizator, który wybrał *MG* jako własną rolę, albo osoba, która dołączyła jako wpis wpisany przez organizatora jako MG. Pozostali są **graczami**. Kampania może mieć kilku MG.
- **Uczestnik wybiera postać**, która idzie do kampanii, na stronie kampanii (sekcja **Postacie w kampanii**, pole **Twoja postać w tej kampanii**), spośród własnych kart: jedna na kampanię, zmieniana albo cofana w każdej chwili. Nikt nie wstawia cudzej karty. Ta sama karta może być w kilku kampaniach.
- Sekcja pokazuje każdego uczestnika z jego kartą. MG i właściciel karty ją otwierają (MG tylko do odczytu); gracz widzi u innych imię postaci, nazwę gracza i obrazek, a imię nie jest linkiem.
- Wyjście z kampanii, usunięcie z niej albo usunięcie karty wyjmuje kartę z kampanii. Kto nie jest uczestnikiem, nie widzi tej sekcji („nie znaleziono”).
- Adresy e-mail nigdy nie są pokazywane graczom ani MG, tylko administratorowi.

Nazwa gracza na liście to to, co wpisano w polu **Gracz** na karcie; gdy jest puste, nazwa wyświetlana konta.

## Nazwa konta

Każde konto ma **nazwę wyświetlaną** (twoja nazwa przy prawej krawędzi górnego paska → **Zmień nazwę**). To ją widzą inni w kampanii zamiast adresu e-mail i ona sama wpisuje się w pole **Gracz** na kartach: pole pokazuje ją, dopóki nic się w nim nie wpisze, a to, co wpisane, wygrywa (jak przy innych polach liczonych: zapisuje się tylko to, co wpisał użytkownik). Osoba bez nazwy wyświetlanej widnieje jako „(bez nazwy)”.

## Wysyłanie kopii karty

W **Moich kartach** przycisk **Wyślij kopię** przy karcie, potem **adres e-mail konta odbiorcy**. Odbiorca dostaje **własną kopię** na swojej liście, z dopiskiem „Od: *nazwa*”: wartości i obrazek, bez żadnych ustawień nadawcy (dokąd idą rzuty, zasady opcjonalne) i z **pustym polem Gracz**, więc pokazuje nazwę odbiorcy. Oryginał się nie zmienia, a kopia należy w całości do odbiorcy (zmiana kopii niczego nie zmienia w oryginale). Tak MG przekazuje graczowi gotową postać.

- Każde konto może wysyłać swoje karty na każde aktywne konto (najwyżej 10 na minutę). API przyjmuje też id osoby, która jest z nadawcą w jednej kampanii; ekran pyta o adres e-mail.
- Nieznany adres daje odpowiedź „nie ma aktywnego konta z takim adresem”: każdy zalogowany może więc sprawdzić, czy adres ma tu konto. To cena za to, że wiadomo, dlaczego nic nie poszło.
- Odbiorca, który ma już 200 kart, nie dostanie kolejnej.

## Link do podglądu tylko do odczytu

Na **Moje karty** przycisk **Udostępnij** przy karcie, potem **Utwórz link**. Link (`https://<host>/v/<token>`) otwiera kartę **tylko do odczytu dla każdego, kto go ma, zalogowanego lub nie**, w układzie wersji do druku (biała kartka, wszystkie sekcje jedna po drugiej; na telefonie jedna kolumna, powiększona, a szeroka tabela przewija się w swojej sekcji).

- **To migawka.** Link pokazuje wpisane wartości z chwili utworzenia linku albo ostatniego odświeżenia. Późniejsze zmiany są niewidoczne, dopóki właściciel nie naciśnie **Odśwież migawkę** (link zostaje ten sam); panel mówi, że karta zmieniła się od migawki. Migawka to osobna kopia (`character_shares`), więc nie przesuwa się przypadkiem, a usunięcie karty ją zabiera.
- **Co w niej jest:** wpisane wartości (sprawdzane jak przy zapisie) i szablon. **Czego nigdy nie ma:** notatek, ustawień (dokąd idą rzuty, reguły opcjonalne), obrazka, adresu e-mail i nazwy konta (pole *Gracz* pokazuje tylko to, co w nim wpisano).
- **Jeden link na kartę.** **Wyłącz link** pyta dwa razy i zabija go na zawsze; nowy link to nowy adres, stary pozostaje martwy. Usunięta karta albo konto zabiera swój link.
- **Token jest kluczem** (43 znaki, zapisany jak jest, żeby właściciel mógł zobaczyć link ponownie, nigdy w pliku z danymi). Kto go ma, może czytać podgląd, więc wysyła się go tylko tym, którym chce się pokazać kartę. Nieznany, wyłączony albo usunięty link odpowiada *nie znaleziono*; odpowiedzi są ograniczone na adres (300 na godzinę), mają `X-Robots-Tag: noindex` (strona również), a API nigdy nie jest buforowane.
- API: `GET`, `POST`, `PUT`, `DELETE /api/characters/:id/share` (tylko właściciel, cudza karta odpowiada 404; `POST` daje 409 `already_shared`, gdy link już jest, `PUT` odświeża) oraz publiczne `GET /api/shared/:token`, które samo niesie szablon, bo odwiedzający nie może czytać `/api/templates`. Kod: `apps/server/src/routes/character-share.ts`, `apps/web/src/sheet/share.tsx` (panel), `SharedCard` w `apps/web/src/sheet/print.tsx` (strona). Testy: `apps/server/test/character-share.test.ts`, `scripts/e2e/share.py`.

## Dwa okna na jednej karcie

Wszystko, co karta trzyma, ma licznik, więc okno otwarte od dawna nie nadpisze po cichu tego, co zapisało inne okno albo urządzenie. Serwer odmawia zmiany, która podaje starszy numer (409), i niczego nie zapisuje; bez numeru wygrywa ostatnia zmiana, jak dawniej.

- **Wartości** (`characters.rev`, 409 `card_changed`): autozapis staje, a karta proponuje **Wczytaj zapisaną** albo **Zachowaj moją**.
- **Notatka** (`character_notes.rev`, 409 `note_changed`): te same dwa przyciski pod tą notatką; do wyboru notatka przestaje się zapisywać. Notatka usunięta w innym oknie dostaje oznaczenie **Usunięta** i zostawia swój tekst na ekranie, żeby dało się go skopiować; nic nie jest ponawiane.
- **Ustawienia** (`characters.settings_rev`, 409 `settings_changed`) i **obrazek** (`characters.avatar_rev`, 409 `avatar_changed`): to pojedyncze działania, nie pisanie, więc bez przycisków: karta wczytuje zapisany stan, mówi, że zmieniono go w innym oknie, a Ty robisz to jeszcze raz, jeśli nadal chcesz. Licznik obrazka leży na karcie, nie w jego własnym wierszu, żeby usunięcie obrazka i ustawienie nowego nie przywróciło starego numeru.

Liczniki to liczby całkowite, które tylko rosną (znacznik czasu mógłby być taki sam dla dwóch zapisów w tej samej milisekundzie). Notatki, ustawienia i obrazek zmienia tylko właściciel, jak wszystko na karcie.

## Gdzie to jest w kodzie

`apps/server/src/access.ts` (`accessTo`, `mayReadCard`, `shareCampaign`) w jednym miejscu rozstrzyga, kto może czytać kartę; wszystko, co zapisuje, przechodzi przez sprawdzenie właściciela w `apps/server/src/routes/characters.ts`. Karty kampanii obsługuje `apps/server/src/routes/campaign-cards.ts`, wybór trzyma kolumna `campaign_members.character_id` (migracja 9). Karty sesji obsługuje `apps/server/src/routes/session-cards.ts` (`GET /api/sessions/:id/cards`, `PUT /api/sessions/:id/character`, `PUT /api/sessions/:id/participants/:rowId/role`, tę ostatnią wywołuje tylko organizator) i kolumna `session_participants.character_id` (migracja 17); `accessTo` czyta obie. Zobacz też [model danych](data-model.md).
