# Systemy i szablony kart

🇬🇧 [English version](../en/templates.md)

System gry to **dane**, nie kod: folder w [templates/](../../templates) ze strukturą w JSON i osobnym plikiem etykiet na każdy język. Serwer wczytuje i waliduje wszystko przy starcie i odmawia uruchomienia z uszkodzonym szablonem. Te same pliki używa przeglądarka, więc karta liczy się tak samo w edytorze i na serwerze.

```
templates/
  coc7/                     <- jeden folder na system, nazwany jak id systemu
    system.json             <- nazwa systemu i jego wersje kart
    modern.json             <- struktura jednej karty (pola, formuły)
    modern.pl.json          <- etykiety po polsku
    modern.en.json          <- etykiety po angielsku
```

## system.json

```json
{
  "id": "coc7",
  "name": { "pl": "Zew Cthulhu 7. edycja", "en": "Call of Cthulhu 7th Edition" },
  "variants": [
    { "id": "modern", "file": "modern", "name": { "pl": "Karta badacza – współczesna", "en": "Investigator sheet – modern" } }
  ]
}
```

Ekran *Nowa postać* pokazuje systemy, a po wyborze systemu jego `variants` (wersje karty). `file` to nazwa pliku bez `.json`.

## Struktura karty (modern.json)

Najwyższy poziom: `id` (unikalne, np. `coc7-modern`), `system`, `variant`, `version` (liczba całkowita, patrz *Wersje*), `rules` (opcjonalny moduł reguł, patrz niżej) i `sections`.

**Sekcja** ma `id`, `layout` (`grid` domyślnie, `stack` dla długich pól tekstowych, `skills` dla dwukolumnowej listy umiejętności posortowanej alfabetycznie w bieżącym języku), `fields` i opcjonalny `tab`. Karta pokazuje jedną zakładkę naraz: sekcje o tym samym `tab` są razem na jednej zakładce (każda zachowuje swój nagłówek), a sekcja bez `tab` jest osobną zakładką. Sekcja z `"band": "<id>"` należy do części papierowej karty: kolejne sekcje z tym samym pasem są rysowane razem, z etykietą `band.<id>` biegnącą pionowo po lewej (na telefonie u góry; profile w Delta Green). Sekcja z `"beside": true` stoi obok poprzedniej na szerokim ekranie (Stany i Szczęście obok Cech w Tajemnicach Pętli; kolejne z wiersza dzielą jedną kolumnę), a na wąskim pod nią. Sekcja z `"side": true` nie jest zakładką: stoi w lewej kolumnie karty, pod wizytówką postaci, na każdej zakładce (punkty, zdrowie, stany); na telefonie te sekcje są pierwszą zakładką, „Stan”. Zakładki idą w kolejności pierwszej sekcji. Otwarta zakładka jest w adresie (`#<id zakładki>`), więc po odświeżeniu strony karta wraca do niej.

Typy pól (każde pole ma `id` w `lower_snake_case`, unikalne w karcie, i może mieć `group`: kolejne pola z tą samą grupą rysowane są w jednej ramce):

| `type` | Co dostaje użytkownik | Dodatkowe właściwości |
|---|---|---|
| `text` | jednowierszowe pole | |
| `textarea` | pole wielowierszowe | `rows` |
| `checkbox` | pole wyboru | |
| `number` | pole liczbowe | `min`, `max`, `base`, `formula`, `thresholds`, `roll`, `test` |
| `skill` | wiersz: nazwa, baza, wartość, ½, ⅕ | `base` (liczba) lub `formula`, `roll`, `test`, `mark`, `named` |
| `dots` | klikalne kropki (lub kwadraciki) | `max` (domyślnie 5), `min` (domyślnie 0), `base`, `formula`, `shape` (`dot` albo `box`), `pool`, `defaultAttribute`, `temp`, `markFirst` (kropki stoją przed nazwą) |
| `tug` | jedna linia pól dzielona przez dwie liczby | `other` (id drugiej liczby), `max` (domyślnie 20) |
| `levels` | okienko tekstowe na każdą kropkę innego pola `dots` | `of` (to pole), `max` |
| `computed` | wyliczona wartość tylko do odczytu | `formula` (wymagana), `format` (`dice` pokazuje D jako K po polsku), `thresholds`, `roll`, `test` |
| `table` | edytowalne wiersze | `columns`, `fixedRows`, `rolls` |

Pola `number` i `skill` podlegają jednej regule: **wartość wpisana przez użytkownika, a gdy jej nie ma `formula`, a gdy jej nie ma `base`, a gdy i tego nie ma puste.** Wartość wyliczona jest widoczna jako podpowiedź w kolorze akcentu; wpisanie własnej liczby to nadpisanie, a przycisk **↺** wraca do wartości wyliczonej. Zapisywane jest tylko to, co wpisał użytkownik, nigdy wartość pochodna, więc zmiana formuły naprawia wszystkie istniejące karty.

`thresholds: true` pokazuje ½ i ⅕ wartości (zaokrąglone w dół). Umiejętności pokazują je zawsze.

Pole `dots` podlega tej samej regule co `number` (wartość wpisana, a gdy jej nie ma formuła, a gdy jej nie ma baza): wartość domyślna jest rysowana kolorem akcentu, kliknięcie ostatniej zapełnionej kropki cofa o jedną, a `min` to najniższa wartość, jaką da się kliknąć (atrybuty w Magu nie schodzą poniżej 1).

**Pomoce puli w `dots`.** `defaultAttribute` przy zdolności (`pool: "ability"`) wskazuje atrybut, który zwykle do niej pasuje: kliknięcie nazwy zdolności na karcie ustawia w turlaczu oba (gracz może tam zmienić atrybut). To wygoda karty, nie reguła podręcznika, a test sprawdza, że wskazuje atrybut puli. `temp: true` przy atrybucie pozwala dodać kropki tymczasowe na scenę (czar dający dodatkowe kropki): są zapisane pod `<id>_temp` (0–5, więc żadne inne pole nie może mieć takiego id), liczą się jako kości w puli (turlacz pokazuje *Inteligencja (3+2)*), nie liczą się do czterech kropek potrzebnych specjalizacji, a przycisk *Koniec sceny* je zeruje.

**Dwie liczby na jednej linii (`tug`).** Pole `tug` rysuje `max` pól: liczba z jego własnego `id` wypełnia je od lewej, liczba z `other` od prawej (Mag: Kwintesencja i Paradoks), a razem nigdy nie zajmują więcej niż linia. Obie są zapisane jako zwykłe liczby pod własnymi id i dla formuł są zwykłymi polami; obie potrzebują etykiety `.desc`. Zapis, który dałby im więcej niż linia, obcina drugą do tego, co zostało, zamiast zostać odrzucony.

**Tekst dla każdej kropki (`levels`) i małe zakładki (`layout: "tabs"`).** Pole `levels` pokazuje tyle okienek tekstowych, ile kropek ma teraz śledzone pole `dots` (`of`) (Mag: co daje każda kropka Sfery), a nad nimi sam poziom do zmiany; teksty są zapisane jako lista pod własnym `id`, a tekst dla kropki powyżej bieżącego poziomu jest zachowany, tylko niepokazywany. Słowa wokół okienek są domyślnie z Maga („Poziom Sfery”, „Kropka 1:”); szablon może je ustawić sam etykietami `<id>.rating` (nagłówek przy drugim rzędzie kropek; **pusty** usuwa ten rząd, dla cechy, której własne pole `dots` jest już na karcie), `<id>.level` (z `{n}` na numer), `<id>.placeholder`, `<id>.none` i `<id>.hidden` (z `{levels}`): Mroczny Graal robi tak dla Skazy i Wiatru Spaczenia. Etykieta `<id>.effect.<n>` (n to poziom) drukuje nad okienkiem tego poziomu krótką linię w przygaszonym kolorze: Wiatr Spaczenia ma tam tabelę swoich skutków. Linia nie jest zapisywana i nie drukuje się z kartą. **Wiatr jest opcjonalny** w szablonie z `"roll": "graal"`: karta bez pola `wind` (fanowskie karty bez niego) rzuca bez reguły Wiatru 6, a jej wyniki nigdy nie mówią, że Wiatr rośnie (`noWind` w żądaniu); pole o nazwie `wind` musi być liczbą albo kropkami. Pole tekstowe `<grupa>_name` w tej samej grupie co Archetyp (karta uniwersalna) jest nazwą rzutu tego Archetypu w dzienniku. W sekcji z `"layout": "stack"` okienka zajmują cały wiersz pod cechą. Sekcja z `"layout": "tabs"` robi z każdej `group` małą zakładkę (każde jej pole musi ją mieć; zakładka nazywa się etykietą `group.<id>` i pokazuje poziom, gdy ma pole `levels`): dziewięć Sfer to jedna taka sekcja, a każda grupa to okienko opisu i pole `levels`. Wydruk pomija grupę, która nie ma ani kropki, ani tekstu.

**Umiejętności z nazwą.** `skill` z `"named": true` dostaje obok nazwy małe pole tekstowe na to, czego dotyczy (*Język Obcy*: jaki język). Tekst jest zapisany w wartościach pod `<id umiejętności>_name` (więc żadne inne pole nie może mieć takiego id), ma najwyżej 60 znaków i wchodzi do nazwy rzutu (*Język Obcy (angielski)*). Na karcie Zewu Cthulhu: oba języki, Nauka, Sztuka/Rzemiosło, Pilotowanie i Sztuka Przetrwania.

**Zaznaczenia do rozwoju.** `skill` z `"mark": true` dostaje pole wyboru („użyta z sukcesem", do fazy rozwoju). Zaznaczenie zapisuje się w wartościach pod `<id umiejętności>_used` (zapisywane jest tylko ustawione), więc żadne inne pole nie może mieć takiego id. W Zewie Cthulhu mają je wszystkie umiejętności poza Mitami Cthulhu i Majętnością (Księga Strażnika, s. 106). Panel *Faza rozwoju* pojawia się nad listą umiejętności, gdy coś jest zaznaczone (albo wyrzucone i czeka na zastosowanie).

**Rzuty.** Na najwyższym poziomie szablon może mieć `"roll": "percentile"`, `"roll": "pool"` albo `"roll": "graal"`. Przy `percentile` (Zew Cthulhu) każde pole `number` lub `skill` z `"roll": true` dostaje przycisk 🎲, który rzuca 1K100 przeciw wartości pola. Przy `pool` (Mag) pola `dots` z `"pool": "attribute"` lub `"pool": "ability"` oferuje kreator puli nad kartą; `"pool": "single"` (także na polu `number`) to cecha rzucana sama, bez zdolności (Mag: Arete, stała Siła Woli), a kliknięcie jej nazwy ją wybiera. Przy `graal` (Mroczny Graal) każde pole `number` z `"roll": true` to Archetyp: jego 🎲 rzuca Kością Testu, tyloma k6, ile wynosi wartość pola, i Kośćmi Graala wybranymi na pasku rzutów (rzut nazywa etykieta `group.<id>`); karta potrzebuje pola `wind` (`number` albo `dots`), a przy 6 dwójka też jest Zagładą. `test` mówi, czym jest rzut, bo podręcznik pozwala na co innego po porażce: `skill` (domyślnie: umiejętność lub cecha, można forsować i obniżać Szczęściem), `combat` (atak albo unik: tylko Szczęście), `luck` i `sanity` (ani jedno, ani drugie; test Poczytalności nie ma też kości premiowych ani karnych). Pola `computed` też mogą mieć `roll` (Unik). **Tabela** z `"rolls": { "name": "weapon", "attack": "normal", "damage": "damage", "malfunction": "malfunction" }` dostaje w każdym wierszu przycisk ataku przy kolumnie liczbowej i przycisk obrażeń przy kolumnie tekstowej: tekst jest czytany jako kości (`1K3 + MO`, `2K6+2`; D lub K; plus i minus), `MO` albo `DB` zastępuje pole `damage_bonus` karty, a numer usterki jest brany z jego kolumny, gdy jest liczbą. Test zawodzi, gdy flagi nie zgadzają się z `roll` szablonu albo kolumny wskazane w `rolls` mają zły typ. Każda karta ma też ostatnią zakładkę **Ustawienia**, która nie należy do szablonu: trzyma ustawienia tej jednej karty (dokąd idą jej rzuty, później zasady opcjonalne i domowe). Zapisują się w osobnej kolumnie, obok wartości, nigdy w nich.

**Rzuty Year Zero i kreator postaci.** `"roll": "yearzero"` (Tajemnice Pętli, Tajemnice Powodzi) wymaga pól `number` (lub `dots`) z `"pool": "attribute"` i `"pool": "ability"` (karty Pętli i Powodzi trzymają je jako liczby, jak na drukowanej karcie; kliknięcie nazwy wybiera je na pasku rzutu), a każda umiejętność ma mieć `defaultAttribute`; pasek rzutu rzuca Cechę + Umiejętność + kości premiowe minus Stany (pola wyboru o id `cond_nervous`, `cond_scared`, `cond_tired`, `cond_hurt`, `cond_exhausted`). Szczęście, Duma, Wstyd i Blizny wynikają z pól `luck` / `luck_now`, `pride` i `shame` (`textarea` z `"mark": true`: pole „użyta w tej Tajemnicy” po prawej stronie etykiety, zapisane jako `<id>_used`, etykieta `<id>.mark`) i tabeli `scars` (z kolumną `used` typu `checkbox`, zapisaną jako 1): karta bez nich ich nie użyje. Blok **`creation`** na najwyższym poziomie tworzy kreator: `{ kind: 'yearzero', fields: { name, type, age, item }, age: { min, max }, attributePoints: 'age' albo liczba, attributeMin, attributeMax, skillPoints, keySkillMax, otherSkillMax, page, text: [id pól tekstowych], types: [{ id, page, keySkills: [trzy id umiejętności], items: [id przedmiotów] }] }`. Etykiety to `creation.type.<id>` i `creation.item.<id>` (w obu językach; sprawdza je test), pola w `fields` i `text` muszą istnieć i być tekstowe, a umiejętności kluczowe muszą być umiejętnościami karty. Kreator zapisuje tylko wpisane wartości, więc nic więcej w karcie się nie zmienia.

Kolejne pola z tą samą `group` są rysowane w jednej ramce; jeśli plik etykiet ma wpis `group.<id grupy>`, staje się on tytułem ramki („Fizyczne", „Talenty"...). Wpis `group.<id grupy>.after` to krótkie słowo za polami ramki; gdy wszystkie pola ramki to zaznaczone pola wyboru, słowo jest wyróżnione (Delta Green: „adaptacja” za trzema okienkami). Ramki i okienka tekstowe stojące obok siebie w jednym wierszu mają wysokość najwyższego z nich; okienko tekstowe zapamiętuje tylko wysokość, którą rozciągnięto je ręcznie. Pole tekstowe, którego etykieta jest taka sama jak tytuł sekcji, nie powtarza jej (zostaje tylko dla czytników ekranu), a etykieta `<id pola>.placeholder` daje dłuższemu tekstowi podpowiedź w pustym okienku.

Kolumna może mieć `"width"` (jej udział w tabeli w procentach: podaj go wszystkim, tabela układa się wtedy według nich), a kolumna `textarea` z `"inline": true` jest komórką wiersza (jedna linia, rośnie z tekstem, można ją rozciągnąć ręką) zamiast linii pod wierszem (karta Pokémon). **Tabela** ma `columns` typu `text`, `number`, `select`, `choice`, `dots` (oceniane w kropkach, `max` domyślnie 5), `textarea` (dłuższy tekst, który stoi pod swoim wierszem, na całą szerokość tabeli) lub `computed` (z `formula`). Kolumna `choice` wybiera jeden z kilku rodzajów, `options`, których etykiety to `<tabela>.<kolumna>.<opcja>`; tabela z `"rowIds": true` daje każdemu wierszowi własny id (zapisany jako `_id`), a tabela z `"skills": {"prefix", "name", "base", "value", "combat"}` to tabela dodatkowych umiejętności: każdy wiersz ma 🎲, nazywa się *Rodzaj (Nazwa)* (*Walka Wręcz (Bicz)*), a wiersze rodzajów z listy `combat` i te bez rodzaju można wskazać jako umiejętność broni kolumną `select` z `"plus": "<ta tabela>"` (zapisane jako `<tabela>:<id wiersza>`; usunięta umiejętność nie daje wartości). Kolumna `select` ma `options`, listę id pól `number` lub `skill`; wiersz zapisuje wybrane id, a wybory są pokazane z etykietami tych pól. Kolumna `number` z `"from": "<kolumna select>"` bierze wartość z pola wybranego w tej kolumnie tego samego wiersza, chyba że wpiszesz liczbę (tabela broni: umiejętność wybrana w *Umiejętność* daje *Norm.*, a z nią *Wym.* i *Ekstr.*). W formule kolumny sama nazwa odnosi się najpierw do innej kolumny tego samego wiersza, potem do pola karty. `fixedRows` to wiersze, które ma każda karta i których nikt nie edytuje, np. „Nieuzbrojony": `{ "id": "unarmed", "cells": { "weapon": { "textKey": "weapon_unarmed" }, "normal": { "formula": "sk_brawl" } } }`. `textKey` to klucz etykiety, więc tekst podąża za językiem.

## Formuły

Mały, bezpieczny język (bez JavaScriptu, nic nie da się wykonać):

- liczby, `+ - * / %`, nawiasy, porównania `< <= > >= == !=`, `&&`, `||`, `!`;
- nazwy pól (a w tabeli także kolumn);
- funkcje `floor`, `ceil`, `round`, `abs`, `min`, `max`, `coalesce(a, b, ...)` (pierwsza niepusta wartość) i `if(warunek, wtedy, inaczej)`;
- **puste pole daje pusty wynik**, więc wartości pochodne są puste, dopóki nie uzupełnisz danych; tam, gdzie „puste" ma liczyć się jak zero, użyj `coalesce(x, 0)`. Dzielenie przez zero też daje pusty wynik.

Przykłady z karty Zewu Cthulhu:

```
floor((con + siz) / 10)          punkty wytrzymałości
99 - coalesce(sk_mythos, 0)      maksymalna poczytalność
floor(dex / 2)                   unik
floor(coalesce(value, base) / 2) połowa własnej umiejętności
```

## Moduły reguł

To, co nie mieści się w jednowierszowej formule, trafia do kodu. `"rules": "coc7"` udostępnia te funkcje (źródło: [packages/engine/src/rules/coc7.ts](../../packages/engine/src/rules/coc7.ts)):

| Funkcja | Wynik |
|---|---|
| `build(x)` | Krzepa dla S+BC |
| `damage_bonus(x)` | Modyfikator obrażeń dla S+BC, np. `+1D4` |
| `move(str, dex, siz, age)` | Ruch z karą za wiek (nigdy poniżej −5 z księgi) |
| `cr_spending(cr, era)`, `cr_cash(cr, era)`, `cr_assets(cr, era)` | Poziom wydatków, gotówka i dobytek dla Majętności, z Tabeli II (`era` to `"modern"` albo `"classic"`) |

Nowy system z własnymi tabelami dodaje moduł obok i rejestruje go w `rules/index.ts`.

## Etykiety

`modern.pl.json` i `modern.en.json` to płaskie słowniki: `"<id pola>": "tekst"`, `"section.<id sekcji>": "tytuł"`, `"tab.<id zakładki>": "nazwa zakładki"` (wymagane dla każdego użytego `tab`; sekcja bez `tab` bierze tytuł z `section.`), `"<id tabeli>.<id kolumny>": "nagłówek"`, każdy `textKey` użyty w stałym wierszu oraz opcjonalnie `"<id pola>.full": "Siła"` (pełna nazwa skróconej cechy: karta i log pokazują *Siła (S)*, a samą pełną nazwę, gdy to to samo słowo). Do dymków: `"<id pola>.desc"` mówi jednym zdaniem, czym jest pole, a `"<id pola>.how"` mówi, jak liczona jest wartość automatyczna (podaj stronę, gdy ma ją podręcznik); bez `.how` pole z formułą pokazuje formułę z nazwami pól, a umiejętność z `base` pokazuje wartość bazową. Dymek dodaje liczby, które karta ma teraz (*KON 60 · BC 65 → 12*). Pisz to własnymi słowami: repozytorium nie kopiuje niczego z podręczników. Test zawodzi, gdy brakuje etykiety w którymś języku, gdy pole `number`, `skill`, `dots` lub `computed` nie ma `.desc` albo gdy pole automatyczne nie ma `.how`.

## Sprawdzenia, które robią się same

Przy starcie serwera i w `npm test`: id są unikalne, każda formuła się parsuje, każda nazwa i funkcja użyta w formule istnieje, żadne pola nie odwołują się do siebie w kółko, a każda etykieta istnieje po polsku i po angielsku. Błąd zatrzymuje start z komunikatem wskazującym winowajcę.

## Dodawanie systemu

1. Utwórz `templates/<id systemu>/system.json`, `<karta>.json`, `<karta>.pl.json`, `<karta>.en.json`.
2. Uruchom `npm test` i popraw to, co zgłosi.
3. Jeśli system potrzebuje tabeli lub reguły, której formuła nie wyrazi, dodaj moduł reguł.
4. Zbuduj obraz od nowa. Istniejące karty innych systemów pozostają nietknięte.

System może być całą rodziną: `templates/wod/` (Świat Mroku) ma mieć po jednej karcie na grę, każda jako osobny wpis w `variants`. Postać zapamiętuje **id swojego szablonu** (`mage-handbook`), nigdy folder ani id systemu, więc przeniesienie karty do innego systemu albo zmiana jej `variant` nie rusza postaci, plików eksportu ani linków; nie wolno zmieniać tylko `id` wewnątrz szablonu. Nazwa folderu musi być równa `id` w `system.json`.

## Karty wspólne i Stany rodzajów

Dwa opcjonalne klucze szablonu (`schema.ts`, `validate.ts`):

- `"shared": "headquarters"` oznacza kartę jako kartę danego **rodzaju**, której kampania ma jedną i którą edytują wszyscy jej członkowie (patrz [characters.md](characters.md#karty-wspólne-kampanii)). Rodzaj to krótkie id; etykieta `shared.name` daje jego nazwę w obu językach. Karta statku innego systemu użyje `"shared": "ship"`.
- `"conditions": [{ "id", "attributes", "fields", "exhausted" }]` (tylko karty Year Zero, `roll: "yearzero"`): Stany są **rodzajów**. `attributes` to id pól `pool: attribute`; `fields` to id pól wyboru, które zabierają kość; `exhausted` to pole wyboru skrajnego stanu rodzaju, po którym karta nie rzuca. Każdy Atrybut musi być w dokładnie jednym rodzaju. Karta bez klucza `conditions` (Pętla i Powódź) ma cztery Stany, które liczą się w każdym rzucie.
- Etykieta `yz.item` zmienia nazwę przycisku *Wyjątkowy Przedmiot* na pasku rzutów, gdy gra nazywa go inaczej.

Typ pola `health` (tor zdrowia Świata Mroku): pole na każdy poziom (`levels`, domyślnie 7), puste albo `/` stłuczenie, `X` śmiertelne, `*` ciężkie; zapisywane jako lista liczb 0-3, formuły widzą numer najgłębszego zaznaczonego pola; etykiety `<id>.level.<n>` i `<id>.state.<1-3>`. Kolumna `supply` z `"reset": true` dostaje pod tabelą przycisk, który czyści zużyte pola we wszystkich wierszach (etykieta `<tabela>.<kolumna>.reset`). Karta `pool` z polem `arete` ma na pasku rzutów drugi tryb, *Magia* (stałe identyfikatory: `mageCtl` w `apps/web/src/sheet/Sheet.tsx`). Wartości ze starszej wersji szablonu podnosi `upgradeCard` (`packages/engine/src/upgrade.ts`) przy imporcie pliku karty (tekst, dla którego nowy układ nie ma pola, staje się notatką nowej karty); bazę przenosi migracja, która robi to samo.

**Podpowiedzi, lustra, wybór z listy i kalkulator PD** (Mag, wersja 6). Pole `text` albo kolumna `text` tabeli z `suggest: "<lista>"` podpowiada przy pisaniu nazwy z `suggestions.<lista>` szablonu (etykiety `suggest.<lista>.<pozycja>`; wybrana nazwa zapisuje się jako tekst w języku karty, inny tekst też przechodzi). Pole `text` z `mirror: "<id>"` pokazuje inne pole tekstowe drugi raz: nic nie zapisuje, czyta i pisze do tamtego (Mag: nazwy Natury i Postawy nad ich opisami); wydruk i narzędzia MCP go pomijają. Pole `text` z `options` to wybór z listy (etykiety `<id>.<opcja>`, zapisany identyfikator). Blok `xp` (`spent`, `available`, `groups` z `fields`, `per`, `first`, `freebie`, `affinity`) steruje kalkulatorem pod grupą PD wydanych: następna kropka kosztuje wartość razy `per` (`first`, gdy cechy jeszcze nie ma; Sfera wskazana polem `affinity.field` kosztuje `affinity.per`), a *Kup* dodaje kropkę i koszt w jednej zmianie (`xpPrice` w `packages/engine/src/xp.ts`).

**Pytania po grze** (Vaesen). Blok `advancement` (`pool`: pole liczbowe z punktami, `questions`: id pytań, `page`: strona podręcznika) dodaje obok pola `pool` przycisk, który otwiera okno z pytaniami (etykiety `adv.<id>`, tytuł `adv.title`, podpowiedź `adv.hint`). Odpowiedzi żyją tylko w oknie; *Zaakceptuj* dopisuje do `pool` jeden punkt na „tak”, nie ponad `max` pola. To samo robi narzędzie MCP `accept_advancement` (`advancementAward` w `packages/engine/src/advancement.ts`). Podklucz `spend` (`cost`, `skills`, opcjonalnie `talents`: `table`, `name`, `description`) dodaje pod polem przyciski wydawania punktów: `cost` punktów podnosi o jeden jedną z `skills` (nie ponad `max` pola) albo dopisuje wiersz talentu do tabeli (`spendAdvancement`).

**Rzut na regenerację** (Vaesen). Blok `regeneration` (`gifts` i `flaws`: `table`, `name`, `kind`, `permanent`; `page`) wymaga `conditions`: rodzaje Darów i Skaz (kolumna `choice`) to id rodzajów Stanów, a kości to suma ich Cech. Tabele muszą mieć `rowIds`, a `permanent` jest kolumną `checkbox`. Przycisk stoi pod tabelą `flaws`; rozliczenie robi `settleRegeneration` w `packages/engine/src/regeneration.ts`. Nie ma do tego narzędzia MCP.

**Inne klucze z Vaesen.** Pole `computed` z `"format": "name"` pokazuje etykietę `<id>.<liczba>` zamiast liczby (standard życia). `opposed` (`attribute`, `skill`) na polu `computed` daje kostkę, która ustawia pasek rzutów na tę Cechę, umiejętność i wartość pola, opisane jako test przeciwstawny (etykieta `<id>.opposed`). Etykieta `<id>.alone` to nazwa pola poza jego sekcją (dziennik rzutów, kreator), gdy zwykła etykieta opiera się na tytule sekcji („Wartość” w sekcji Zasobność).

## Wersje

Każda karta pamięta `version` szablonu, z którym była ostatnio zapisana. Gdy zmieniasz szablon tak, że **zmieniasz nazwę lub usuwasz** id pola, podnieś `version` i zaplanuj, jak mają przejść stare dane; dodanie pól, zmiana etykiet i zmiana formuł nie wymagają niczego.

## Źródło karty Zewu Cthulhu

Lista pól wzoruje się na społecznościowej *Karcie Badacza – współczesnej* autorstwa Krzysztofa „graywulfa" Stępnia. Nazwy umiejętności i wartości bazowe są takie, jak na niej wydrukowano (sprawdzone z Księgą Strażnika); Jeździectwo dodano, bo księga podaje je jako umiejętność standardową, a drukowana karta je pomija. To, co sprawdzono z Księgą Strażnika, razem z numerami stron, jest w [regułach](rules.md) w części *Reguły sprawdzone z Księgą Strażnika*.

**Kreator rodzaju archetypowego i sekcje publiczne.** Blok `creation` z `"kind": "archetype"` (Vaesen) opisuje kreator drugiego kształtu: grupy wiekowe z punktami na Cechy i umiejętności (`ages`), granice Cechy i umiejętności oraz tej najlepszej z archetypu (`attributeMin`, `attributeMax`, `bestAttributeMax`, `skillMax`, `bestSkillMax`) i `archetypes` z najlepszą Cechą i umiejętnością, talentami do wyboru i przedziałem Zasobności; etykiety to `creation.archetype.<id>`, `creation.talent.<id>`, `creation.age.<id>`. Blok bez `kind` (albo `"kind": "yearzero"`) to starszy kreator Tajemnic Pętli i Powodzi. Sekcja z `"public": true` to **podstawy** karty: jedyna część, którą czytają pozostali gracze kampanii albo sesji (serwer filtruje wartości; karta bez takiej sekcji jest dla nich niewidoczna jak dotąd); każdy szablon postaci tak oznacza swoją sekcję tożsamości. W szablonie Year Zero `"roll": true` na polu `number` daje przycisk kostki, który rzuca tyloma kośćmi **zwyczajnie** (bez forsowania i Szczęścia): Zasobność w Vaesen. Pasek rzutów dolicza też kości z tabel *Rynsztunek* i *Broń* (`gear_mod`, `weapon_mod`) i odejmuje karę pancerza od testów Gibkości (`armor_penalty`).

**Pola i klucze dodane dla OBSCURE.** Kolumna tabeli z polem `number` przyjmuje `min` i `max` (domyślnie 0 i 9999; modyfikator może być ujemny) oraz `align: "left"` (liczby domyślnie wyrównują się do prawej; kolumny Modyfikator i Dostępność w tabelach ekwipunku lepiej wyglądają z lewej). Pole `{"type": "afterlife", "part": "switch"}` to znacznik, że postać nie żyje; `{"type": "afterlife", "part": "ghost", "of": "<id przełącznika>"}` to rewers karty: rodzaj ducha jest pod swoim `id` (`bad` lub `helpful`), a sześć pól pod `<id>_<rodzaj>_<1-3>`; etykiety to `<id>.<rodzaj>` i `<id>.<rodzaj>.<1-3>`. Kolumna `{"type": "supply", "max": 12, "dice": "1d6"}` to zapas: jej komórka to liczba pól, zużyte są pod `<kolumna>_used`, a kości, którymi rzucono, pod `<kolumna>_dice` (przycisk rzutu pojawia się, gdy kości są znane). Pole `dots` z `"maxFrom": "<id pola>"` pokazuje tyle pól, ile mówi tamto pole, nie więcej niż jego `max`. `textarea` z `"wide": true` zajmuje osobną linię w sekcji siatkowej (tak samo `checkbox` z długą etykietą, pole Pierwszej Pomocy w Delta Green); sekcja z `"single": true` ma jedną kolumnę niezależnie od szerokości. W bloku `creation` `supply` przy kategorii wskazuje kolumnę zapasu, a przy przedmiocie jego własne kości (`2d6`). Sekcja z `"when": "<id przełącznika>"` istnieje tylko, gdy przełącznik jest włączony: bez zakładki, bez rysowania, bez druku. `"roll": "obscure"` robi z paska rzutów Test Wysiłku i wymaga pól `pe` i `pl`. Blok `creation` z `"kind": "obscure"` opisuje kreator (Energia, flashbacki, liczba elementów i propozycje ekwipunku w każdej tabeli).

**Pola i klucze dodane dla Keplera.** Blok `creation` z `"kind": "kepler"` opisuje kreator: pola, do których pisze (`fields`), kolumny dwóch tabel, które wypełnia (`columns`), `skillMax`, `freePoints`, `archetypeRaise`, `traitsAtStart`, `extraCost` i `startCredits`, miejsca `slots` (pole tekstowe i pole `dots` każdego miejsca na umiejętność dodatkową; poziom wydrukowany przy miejscu to `base` tego pola `dots`), listę `extraSkills`, `firearms`, `archetypes` (po cztery id umiejętności: pole karty albo umiejętność dodatkowa) i `traits` (`group` sprawia, że cechy z jednej grupy się wykluczają, `pain` to to, co cecha dodaje do Progu Bólu). Etykiety: `creation.archetype.<id>` (`.desc`, `.kit`), `creation.trait.<id>` (`.desc`), `creation.extra.<id>`, `creation.firearm.<id>`, `creation.kit.base`, `creation.base.knife`. Walidator sprawdza, że każda umiejętność z archetypu istnieje, a miejsca to różne pola. `roll: "kepler"` na szablonie i `roll: true` na polu `dots` dają polu przycisk kostki, który rzuca pulę Keplera przeciw jego poziomowi (umiejętność dodatkowa bierze nazwę z pola tekstowego `<id>_name`); walidator wymaga pola liczbowego `willpower`. Pole `dots` z `grow: true` tylko rośnie: jego `base` i kropki zapisane wcześniej nie dają się cofnąć, nie ma strzałki resetu, a kłódka nad umiejętnościami karty blokuje każdą zmianę, dopóki jej nie otworzysz. Cecha ma `vitality` obok `pain`, a blok `creation` nazywa dwa pola modyfikatorów `painMod` i `vitalityMod` (karta dodaje je do 3 i do Wytrzymałości). Kolumna tabeli nie może mieć id pola karty: kolumny Keplera to `trait_name`, `weapon_name` itd.

**Klucze dodane dla Delta Green.** `"percentileRules": "dg"` (tylko z `"roll": "percentile"`) sprawia, że rzuty karty są rzutami Delta Green: jeden poziom sukcesu, krytyk na dublu albo 01 i krytyczna porażka na dublu albo 00, modyfikator ±20 albo ±40 na pasku rzutów zamiast kości premiowych i karnych, bez forsowania i Szczęścia; zaznaczenie umiejętności (`mark`) jest proponowane po **porażce**, a panel rozwoju dodaje 1K4 do każdej zaznaczonej zamiast rzutu ponad nią. Wiersze umiejętności nie mają kolumn ½ i ⅕. Pole `number` z `"times": 5` pokazuje obok liczbę razy pięć, a jego 🎲 rzuca pod tym iloczynem (cecha ×5). Moduł reguł `dg` daje `damage_mod(str)`, modyfikator obrażeń od Siły jako tekst (`-1`, `0`, `+2`), którym zastępowane jest `MO` w obrażeniach broni.

**Blok tworzenia Delta Green.** Blok `creation` z `"kind": "deltagreen"` opisuje kreator: `page`, `fields` (id imienia, profesji, pracodawcy, narodowości, płci, wieku, tabeli Więzi i jej kolumn `bondName` / `bondValue`, motywacji, zaburzeń, `extraSkills`, `san`, `bp`, `occult`, `unnatural`, `cha`, `pow`), `statistics`, `arrays`, `bonus` (`count`, `points`, `cap`), `kinds` (umiejętność z nazwą → rodzaj wiersza dodatkowej umiejętności dla drugiej takiej), `languageKind`, `professions` (`id`, `bonds`, `skills` i `options` jako `{skill, value, spec?, pick?}` albo `{alt: [...], value}`, `choose`) i `numbers` (opcjonalne: numery pól papierowej karty, kluczem jest rola z `fields`, `statistics` albo `derived`, wyświetlane przed etykietami kreatora) i `traumas` (`id`, `occult`, `san` jako liczba albo `"pow"`, opcjonalnie `cha`, `pow`, `adapt`, `skills` z `skillBonus`, `unnatural`, `dropBond`, `disorder`). Etykiety: `creation.profession|spec|trauma.<id>` (`.desc` przy traumach) i `creation.disorder`. Wymaga `percentileRules: "dg"`; walidator sprawdza pola, rodzaje względem opcji przedrostka dodatkowych umiejętności i to, że `choose` nie przekracza liczby opcji.

**Pola i klucze dodane dla Iron Angels.** `roll: "ironangels"` i blok `ironangels` w szablonie wskazują pola, których potrzebują kości: `power` (Cecha → pole tekstowe z opcjami `k8`/`k10`), `mental` (Cechy, których forsowanie kosztuje obrażenie psychiczne), `armorSkills`, `cortexSkills` i `cortex`, `recognition` i `recognitionSkills` (dodane PR k6), `armorPoints`, `damage` (`physical`, `mental`: pola kropek), `talents` (tabela i kolumna), `weapons` (tabela, kolumny nazwy i modyfikatora, opcjonalnie `damage`: Obrażenia Bazowe), a opcjonalnie `holoComSkills` (Umiejętności z hełmem, które potrzebują przełącznika HoloCom), `determination` (pole kropek albo liczby) i `critical` (`physical`, `mental`: pola liczb z Progiem Krytycznym). `doublePush` jest nadal przyjmowany i pomijany. Swobodny rzut `dice` może mieć `unit: "lowest"`: wynikiem jest najniższa kość. Blok `creation` z `"kind": "ironangels"` opisuje kreator: `fields`, `pr`, `serviceMax`, liczby Cech (`attributePoints`, `attributeMin`, `attributeMax`, `mainMax`), liczby Umiejętności (`skillPoints`, `specSkillMax`, `otherSkillMax`, `professionalMin`, `professionalMax`), `coin`, `profSlots` (Cecha → pola `name` i `level`), `archetypes` (z `flaws`), `specializations` (`main`, trzy `skills`, `talents`), `roles` (`skill`, `attribute`, `maxPr`), `turningPoints`, `relations`, `upgrades` (`field`, `max`), `cargo`, `gearPort`, `weapons` i `gear` (`damage`, `mod`, `range`, `gearPort`, który może wynosić 0,5, `only`), `freeWeapon`, `tables` i `text`. Etykiety: `creation.archetype|flaw|spec|talent|role|prof|turning|rank|relation|upgrade|weapon|gear.<id>` (z `.desc`, a dla broni i wyposażenia `.traits`) i `creation.decimal`. Walidator sprawdza, że każde wskazane pole istnieje i ma właściwy typ.

**Pojazdy Iron Angels.** Blok `ironangelsVehicle` (z `roll: "ironangels"`, zamiast `ironangels`) wskazuje `ai` (`auto`, `assist`: kości teraz, zwykle wyliczane), `aiLoss`, `armor`, `hull`, `hullDamage` (kropki) i `weapons` (tabela, `name`, `mod`, opcjonalnie `damage`, `count` i `points`) oraz opcjonalnie `altitude` (pole liczby ze strefami wysokości). Blok `creation` z `"kind": "ironangels-vehicle"`: `page`, `fields` (kind, model, squad, crew, hull, armor, aiAuto, aiAssist, powerCore, mass, length, speed), `weapons` (tabela i jej kolumny), `models` (`kind`, `crew`, `hull`, opcjonalnie `armor` i `powerCore`, `ai` jako dwie liczby, `mass`, `length`, `starter`) i `vehicleWeapons` (`dmg`, `mod`, `range`, `cost`, `rocket`, `fits`). Etykiety: `creation.model.<id>` i `.speed`, `creation.kind.<rodzaj>`, `creation.vweapon.<id>` i `.traits`, `creation.range.<zasięg>`, `creation.decimal`. Rzut ze `strain: "ai"` forsuje się bez obrażeń, a forsowanie rzuca kość komplikacji (`complication`).
