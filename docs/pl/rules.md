# Reguły sprawdzone z podręcznikami

🇬🇧 [English version](../en/rules.md)

Każda reguła gry, z której korzystają karty i kości, z numerem strony podręcznika, żeby dało się ją sprawdzić z książką w ręku. Reguła, której nie ma w podręczniku, jest oznaczona jako założenie. Kod odsyła tutaj ze swoich komentarzy.

## Reguły sprawdzone z Księgą Strażnika

Numery stron to strony drukowane w *Księdze Strażnika* (zgadzają się z numerami stron w PDF-ie).

| Reguła | W Erpegowniku | Księga | Wynik |
|---|---|---|---|
| Maks. punkty wytrzymałości: (KON + BC) / 10 w dół | `hp_max` | s. 37, 38 | potwierdzone |
| Maks. punkty magii: MOC / 5 | `mp_max` | s. 38 (zaokrąglanie: s. 36) | potwierdzone |
| Poczytalność startowa równa MOC | `san_start` | s. 38 | potwierdzone |
| Maks. poczytalność: 99 − Mity Cthulhu | `san_max` | s. 171 (przykład: 99 → 96) | potwierdzone |
| Maks. szczęście: 99 | `luck_max` | s. 111 | potwierdzone; wartość startowa to 3K6 × 5 (s. 36, 38), rzut w kreatorze |
| ½ i ⅕ w dół | wszystkie umiejętności i cechy | s. 36 | potwierdzone |
| Modyfikator obrażeń i Krzepa, razem z „za każde kolejne 80 punktów" | `damage_bonus()`, `build()` | s. 37 (Tabela I), s. 39 | potwierdzone |
| Ruch 7 / 8 / 9 z S, ZR, BC | `move()` | s. 37–38 | potwierdzone |
| Kara za wiek do ruchu | `move()` | s. 37–38 | **poprawione**: −1 za dekadę, ale nigdy więcej niż −5 (wiek 80–90); pierwsza wersja dawała −6 dla 90 lat |
| Unik zaczyna od ½ ZR | `sk_dodge` | s. 83 | potwierdzone; wpis nie mówi, jak zaokrąglać, więc w dół wg ogólnej reguły ze s. 36 |
| Język Ojczysty zaczyna od WYK | `sk_language_own` | s. 36, 61 | potwierdzone |
| Wartości bazowe wszystkich 47 umiejętności z karty | umiejętności | s. 38, 61 | potwierdzone |
| Obrażenia bez broni 1K3 + modyfikator obrażeń | tabela uzbrojenia | s. 116–117 | potwierdzone |
| *Czasowa* i *Chwilowa niepoczytalność* | `insanity_indefinite`, `insanity_temporary` | s. 172 | potwierdzone: *chwilowa* to temporary (1K10 godzin), *czasowa* to indefinite |
| Pełne nazwy cech | etykiety `*.full` | s. 41 | potwierdzone |
| WYG i WYK nie mogą przekroczyć 99 | limity `app`, `edu` | s. 36, 41 | **dodane** |
| Jeździectwo (05%) | `sk_ride` | s. 38, 61 | **dodane**: standardowa umiejętność, której drukowana karta nie ma |
| Ciężka rana: obrażenia z jednego ataku równe co najmniej połowie maks. PW, w górę | `major_wound_threshold` | s. 132 (15 PW → 8 obrażeń) | **dodane** |
| Poziom wydatków, gotówka i dobytek z Majętności | `spending`, `cash_amount`, `assets_amount`, `cr_*()` | s. 50 (Tabela II) | **dodane** (tabela współczesna; tabela z lat 20. jest w kodzie na przyszłą kartę z lat 20.). Dla Majętności 99+ księga podaje dobytek „powyżej 100 mln"; pole startuje od 100 000 000 |

**Rzuty** (Zew Cthulhu):

| Reguła | W Erpegowniku | Księga | Wynik |
|---|---|---|---|
| Test procentowy to 1K100: kość dziesiątek i kość jedności, 00 i 0 razem to 100 | `rollPercentile()` | s. 101–102 | potwierdzone |
| Sześć rezultatów: krytyczny sukces przy 01; ekstremalny ≤ ⅕, trudny ≤ ½, normalny ≤ wartości; porażka powyżej | `successLevel()` | s. 101 | potwierdzone; ½ i ⅕ zaokrąglane w dół (s. 36) |
| Krytyczna porażka przy 100 albo 96–100, gdy wartość jest niższa niż 50 | `successLevel()` | s. 101 | potwierdzone |
| Kość premiowa: dodatkowa kość dziesiątek, bierze się niższą; kość karna: wyższą; po jednej z każdej się znoszą | `dice` w żądaniu, `rollPercentile()` | s. 102 (z przykładami 24 i 41, są w testach) | potwierdzone |
| Sukces zaznacza się przy umiejętności, ale nie wtedy, gdy pomogła kość premiowa | pole wyboru, przycisk na liście rzutów | s. 105 | potwierdzone |
| Brak pola przy Mitach Cthulhu i Majętności | `mark` pominięte przy obu | s. 106 | potwierdzone |
| Test rozwoju: jeden na zaznaczoną umiejętność, 1K100; wynik wyższy niż umiejętność albo powyżej 95: +1K10 (umiejętność może przekroczyć 100%); inaczej nic; potem zaznaczenia znikają | `rollDevelopment()`, panel *Faza rozwoju* | s. 106 (przykłady 55% → 58% i 20% z wynikiem 08 są w testach) | potwierdzone |
| Umiejętność, która osiągnie 90% lub więcej, daje 2K6 Poczytalności | `rollDevelopment()` | s. 106 (przykład Miecza 85% → 93% jest w testach) | **założone**: przyznawane, gdy umiejętność dochodzi do 90% z niższej wartości; podręcznik nie mówi, czy umiejętność, która już miała 90% lub więcej, dostaje to ponownie. Poczytalność rośnie do maksimum (`san_max`) i tylko wtedy, gdy pole bieżącej Poczytalności jest wypełnione |
| Nieudany test umiejętności lub cechy można forsować: druga i ostatnia próba, ta sama umiejętność i trudność; porażka daje Strażnikowi wolną rękę, sukces liczy się tak, jakby był pierwszy | przycisk **Forsuj**, `pushRoll()` | s. 95–96 | potwierdzone |
| Forsować można tylko testy umiejętności i cech: nie Szczęścia, Poczytalności, walki, obrażeń ani utraty Poczytalności, i nie testy przeciwstawne | każdy rzut niesie, co jest testowane (`test`: umiejętność, walka, szczęście, poczytalność); `canPush()` jest prawdziwe tylko dla umiejętności i cech | s. 96, 101 | potwierdzone. **Założone**: Unik, Walka Wręcz i obie umiejętności Broni Palnej to rzuty w walce, gdziekolwiek się je rzuca (karta oznacza je `test: "combat"`), tak samo jak przyciski ataku w tabeli broni |
| Forsowanie wymaga uzasadnienia gracza („jaką akcję podejmujesz, aby to zrobić?”) | przycisk najpierw zadaje to pytanie | s. 95 | potwierdzone |
| Szczęście: jeden punkt za jeden punkt zmiany wyniku, dowolna liczba do posiadanej, tylko własne rzuty; wydane punkty odejmuje się od Szczęścia | **Wydaj Szczęście**, `luckOptions()`, `spendLuck()`; Szczęście na karcie maleje | s. 110 | potwierdzone. Strona mówi o zmianie wyniku rzutu umiejętności lub cechy i nie ogranicza tego do porażki, więc można też **podnieść zwykły albo trudny sukces** (do trudnego lub ekstremalnego, ta sama cena za punkt): to interpretacja, **założone**. To **zasada opcjonalna** podręcznika, więc jest ustawieniem karty (*Zasady opcjonalne*), domyślnie włączonym |
| Szczęścia nie wydaje się na testy Szczęścia, rzuty na obrażenia, testy Poczytalności ani rzuty utraty Poczytalności | `canSpendLuck()`: nie jest oferowane przy testach `luck` i `sanity`; obrażenia i wolne kości to nie rzuty procentowe | s. 110 | potwierdzone. Strona wymienia dokładnie te wyjątki (testy Szczęścia, obrażenia, testy Poczytalności, rzuty utraty Poczytalności), więc rzut w walce można zmienić Szczęściem: wyczytane z listy, nie napisane wprost |
| Krytyczne porażki i sukcesy oraz usterki broni zostają, jakkolwiek wydasz Szczęście | `canSpendLuck()` jest fałszywe przy krytycznej porażce, krytycznym i ekstremalnym sukcesie (jedyny poziom wyżej to krytyczny); rzutu równego numerowi usterki broni lub wyższego (czytanego z tabeli, gdy jest liczbą) nie obniżysz | s. 111 | potwierdzone |
| Test Poczytalności rzuca się pod bieżącą Poczytalnością (sukces przy wyniku równym lub niższym) | 🎲 przy **Poczytalności** | s. 170 | potwierdzone |
| Test Szczęścia rzuca się pod bieżącym Szczęściem | 🎲 przy **Szczęściu** | s. 100 (mówi o wartości Szczęścia i o tym, kto rzuca w teście grupowym), s. 101–102 (reguła ogólna) | **założone**: to, że rzut jest zwykłym testem procentowym pod wartością, nie jest wypisane na przeczytanych stronach o Szczęściu |
| W teście Poczytalności nie ma kości premiowych ani karnych (jedyny wyjątek, samopomoc, nie jest zamodelowany) | przycisk Poczytalności zawsze rzuca bez nich, zarówno przeglądarka, jak i serwer | s. 170 (samopomoc: s. 185) | potwierdzone |
| Broń dodaje połowę modyfikatora obrażeń („1K6 + połowa MO”, „1K3 + 1/2 MO”; broń miotana i miotająca: tabela broni, s. 452; s. 119 dla łuków i proc) | w obrażeniach broni wpisane `1/2 MO`, `½MO`, `MO/2` lub `połowa MO` | s. 119, 452 | broń **potwierdzona**; sposób połowienia **założony**: podręcznik go nie podaje, więc zwykły modyfikator (−2, −1) dzieli się na pół w stronę zera, a modyfikator z kości (+1K4) jest rzucany, a jego suma dzielona na pół z zaokrągleniem w dół |
| Obrażenia rzuca się kośćmi i dodaje modyfikator obrażeń; obrażenia bez broni to 1K3 + modyfikator | przycisk **Obrażenia** broni: tekst kolumny (`1K3 + MO`, `2K6+2`, …) jest czytany jako kości, `MO` / `DB` zastępuje modyfikator karty; wolne kości mają ten sam zapis | s. 116–117 | potwierdzone. Suma jest pokazana tak, jak wypadła: ujemny modyfikator może zejść poniżej 0, a podręcznik nie był w tej sprawie sprawdzany |
| Po porażce albo forsujesz, albo wydajesz Szczęście; na forsowany rzut Szczęścia nie wydasz | po jednym i drugim przyciski znikają | s. 110 | potwierdzone |
| Umiejętności, której wynik zmieniono Szczęściem, nie zaznacza się do rozwoju | przycisk zaznaczenia nie jest oferowany przy rzucie zmienionym Szczęściem (`markable()`) | s. 111 | potwierdzone |
| Forsowanie krytycznej porażki | jest oferowane | s. 95–96 | **założone**: strony nie wykluczają krytycznej porażki (Szczęście przy krytycznej porażce jest wykluczone, patrz wyżej) |
| Rzut obniżony Szczęściem liczy się jako poziom, za który zapłacono | `spendLuck()` | s. 110 | **założone**: obniżony do 1 to ekstremalny sukces, a nie naturalny krytyczny (s. 111 mówi, że Szczęście nie wpływa na krytyki, co pasuje, ale nie mówi wprost, że krytyka nie można kupić) |
| Forsowany rzut ma tę samą trudność i te same kości premiowe lub karne co pierwszy | `pushRoll()` powtarza żądanie | s. 96 („zazwyczaj pozostają niezmienione”) | **założone** |
| Jedna kość premiowa lub karna; druga tylko w bardzo dobrych lub złych warunkach, z decyzji Strażnika | zasada opcjonalna karty *Kości premiowe i karne w jednym rzucie (najwyżej)*: domyślnie 1, na życzenie 2; serwer odmawia więcej | s. 102 (oraz s. 117, który ogranicza karę w manewrze do dwóch) | **domyślne ustawienie stołu**: jedna kość, tak jak gra grupa; dwie to skrajny przypadek z podręcznika |

Faza rozwoju, zostawione na później (s. 107): odzyskiwanie Poczytalności przez samopomoc, sprawdzenie Majętności, obniżanie limitów utraty Poczytalności; pola przy wierszach *Dodatkowych umiejętności*; rzuty rozwoju idą tam, gdzie ustawiono rzuty karty, jak każdy inny rzut (samo **Zastosuj zmiany** na Discorda nie idzie, tylko rzuty).

Nie pochodzi z księgi: angielskie nazwy umiejętności, sekcji i etykiet (księga jest polska); to standardowe terminy angielskie. Pola „+1 / −1" przy Ruchu na drukowanej karcie nie są wyjaśnione w rozdziale o tworzeniu postaci i nie są zamodelowane (użyj nadpisania pola `move`).

### Zew Cthulhu: kreator postaci

Liczby są w bloku `creation` pliku `templates/coc7/modern.json`, rachunki w `packages/engine/src/coccreation.ts`. Kroki: *Cechy*, *Wiek i Szczęście*, *Zawód*, *Umiejętności*, *Historia*. Przykład z podręcznika (s. 42) jest testem.

| Reguła lub fakt | W Erpegowniku | Podręcznik |
|---|---|---|
| S, KON, ZR, WYG, MOC to 3K6 × 5; BC, INT, WYK to (2K6 + 6) × 5 | `rolls`; rzut w kreatorze albo wpisane wyniki | s. 34–35, 38 |
| Wiek 15–90 lat. 15–19: 5 punktów mniej łącznie z S i BC, WYK −5, dwa rzuty na Szczęście i zostaje wyższy. 20–39: jeden test WYK. 40–49, 50–59, 60–69, 70–79, 80–90: łącznie 5, 10, 20, 40, 80 punktów mniej z S, KON i ZR, WYG −5, −10, −15, −20, −25 oraz 2, 3, 4, 4, 4 testy WYK | `ages`; zmiany z różnych przedziałów się nie sumują | s. 36, 38 |
| Test rozwoju WYK: 1K100 powyżej WYK daje 1K10, najwyżej do 99 | `cocRollEdu`; drugi test idzie już przeciw podniesionemu WYK | s. 36, 38, 42 |
| Szczęście to 3K6 × 5 | `cocRollLuck` | s. 36, 38 |
| 28 przykładowych zawodów po osiem umiejętności, ich Majętność i punkty (WYK × 4 albo WYK × 2 i cecha × 2) | `occupations` | s. 44–45 |
| Własny zawód ma najwyżej osiem umiejętności | *Własny zawód*: osiem dowolnych umiejętności, dowolna Majętność, sposób liczenia punktów wybiera gracz | s. 44 |
| Punkty zawodowe idą w umiejętności zawodu i w Majętność w jej widełkach; punkty zainteresowań (INT × 2) w dowolne oprócz Mitów Cthulhu; jedne i drugie dodają się do wartości bazowej; niewydane przepadają | `cocProblems`, `cocValues` | s. 40 |
| Poczytalność zaczyna od MOC, punkty Magii od MOC / 5, Wytrzymałości od (KON + BC) / 10 | `start` | s. 35, 37–38 |
| Sześć wpisów historii; kluczowa więź ma gwiazdkę | ostatni krok; ★ przed wpisem | s. 43, 48 |
| Gotówka, dobytek i poziom wydatków | liczy je karta z Majętności | s. 50 |

Założenia i to, czego nie ma w podręczniku:

- Wiek nie obniża żadnej cechy poniżej 1. Podręcznik nie podaje dolnej granicy, tylko mówi, co znaczy cecha równa 0.
- Umiejętność ma na początku najwyżej 99%. W podręczniku jest tylko limit opcjonalny, na przykład 75% (s. 52).
- *Broń Palna* bez podanej specjalizacji otwiera oba pola karty (krótka, karabin/strzelba), bo s. 40 pozwala wybrać jedną lub więcej. *Walka Wręcz* bez specjalizacji to *Bijatyka*. Inne specjalizacje obu dopisuje się na karcie.
- Farmer ma *Prowadzenie Samochodu*; *Powożenia*, które podręcznik podaje jako drugą możliwość, nie ma na współczesnej karcie.
- Majętność poza widełkami zawodu wymaga zgody Strażnika (przykład ze s. 42), więc kreator trzyma się widełek; zmienisz ją na karcie.
- Inne sposoby tworzenia Badacza (s. 52) nie są wbudowane; cechy, które z nich wychodzą, można wpisać. Losowe tabele historii (s. 47–48) to proza i nie są kopiowane.

## Mag: Wstąpienie: sprawdzone z podręcznikiem

Numery stron to strony polskiego podręcznika *Mag: Wstąpienie* (zgadzają się z numerami stron w PDF-ie). Karta jest ta z s. 296, a kroki tworzenia i tabele są streszczone na s. 138–139 i opisane na s. 86–87.

| Reguła lub fakt | W Erpegowniku | Podręcznik |
|---|---|---|
| Atrybuty w skali 1–5, każda postać zaczyna z jedną kropką w każdym | `strength` … `wits` (`min` 1, `max` 5, `base` 1) | s. 86 |
| Trzy grupy atrybutów: Fizyczne, Społeczne, Umysłowe (Siła, Zręczność, Wytrzymałość; Charyzma, Oddziaływanie, Wygląd; Percepcja, Inteligencja, Spryt) | trzy ramki sekcji *Atrybuty* | s. 86, 296 |
| 33 zdolności w trzech kolumnach po 11: Talenty, Umiejętności, Wiedza, w skali 0–5 | sekcja *Zdolności* | s. 296; limit 3 kropek na zdolność przy tworzeniu na s. 138 |
| „Do" to pełna nazwa umiejętności (Droga, podstawa sztuk walki), a „Znajomość" to pełna nazwa Wiedzy o ukrytych grupach | `s_do`, `k_lore` | s. 125, 130 |
| Dziewięć Sfer: Czas, Duch, Entropia, Korespondencja, Materia, Pierwsza, Siły, Umysł, Życie, w skali 0–5 | sekcja *Sfery* | s. 138, 296 |
| Sfera nie może być wyższa od Arete; na starcie żadna Sfera powyżej 3 | `arete_margin` (Arete minus najwyższa Sfera; ujemny = któraś Sfera za wysoka) | s. 87 |
| Arete w skali 1–10, zaczyna od 1 | `arete` | s. 87 |
| Siła Woli w skali 1–10, zaczyna od 5; kropki to wartość stała, kwadraciki to punkty bieżące | `willpower`, `willpower_points` (punkty bieżące podążają za stałą wartością, dopóki jakichś nie wydasz) | s. 83, 87 |
| Kwintesencja zaczyna się równa Pozycji Avatar, Paradoks od 0 | `quintessence`, `paradox` | s. 87 |
| Kwintesencja i Paradoks dzielą jedną linię 20 pól: Kwintesencja od jednego końca, Paradoks od drugiego, i nigdy nie zajmują więcej niż linia | pole `tug` w sekcji *Atuty*; obie liczby pozostają zwykłymi polami | **założenie**: z wydrukowanej karty (kółko), nie ze strony podręcznika; nie pytamy podręcznika, co się dzieje, gdy się spotkają, więc na karcie nie dzieje się nic poza tym, że żadna nie może już rosnąć |
| Siedem stopni zdrowia z karami: Poobijany 0, Zraniony −1, Lekko ranny −1, Ciężko ranny −2, Zmaltretowany −2, Okaleczony −5, Zmasakrowany (niezdolny do działania; utrata kolejnego poziomu to śmierć) | `hl_1` … `hl_7`, `wound_penalty` (kara najniższego zaznaczonego poziomu) | s. 139 |
| Każdy mag zaczyna z jednym rekwizytem na Sferę | `foci_list` (tabela: Sfera, rekwizyt, uwagi, utracony); dawne pole tekstowe `foci` stało się notatką karty (wersja 5, migracja 29) | s. 87 |
| Czternaście Pozycji: Avatar, Biblioteka, Fundacja, Marzenia, Mentor, Poufały, Przeznaczenie, Sanktuarium, Sprzymierzeńcy, Mienie, Tajemniczość, Talizman, Węzeł, Wpływy | `backgrounds` (dowolna nazwa i poziom, na karcie pięć wierszy) | s. 139 |
| Tabela walki: broń, „ST", obrażenia | `weapons` | s. 296 |

**Rzuty** (Mag):

| Reguła lub fakt | W Erpegowniku | Podręcznik |
|---|---|---|
| Jedna k10 za każdą kropkę cech, zwykle Atrybut plus Zdolność; najwyżej dwie Cechy; na kropki Sfer nigdy się nie rzuca | kreator puli (atrybut obowiązkowy, zdolność opcjonalna, bez Sfer) | s. 80 |
| Stopień Trudności 2–10, standardowo 6; kość równa lub wyższa to sukces; każda 10 jest sukcesem | `rollPool()` | s. 80 |
| Jeden dodany do Sumy daje jeszcze jedną kość | wybór *Kości +/−* | s. 79 |
| Każda 1 kasuje jeden sukces; więcej jedynek niż sukcesów to pech; bez jedynek i bez sukcesów to zwykła porażka | `rollPool()` | s. 80 |
| Stopnie sukcesu: 1 marginalny, 2 przeciętny, 3 pełny, 4 wybitny, 5 fenomenalny | tekst wyniku | s. 80 |
| Specjalizacja wymaga czterech kropek w cesze; każda 10 wyrzucona na tej cesze jest rzucana ponownie, pierwszy sukces zostaje, aż wypadnie coś innego niż 10 | wybór *Specjalizacja* | s. 88, 120 |
| Każda 10 na dowolnej kości jest następowana jeszcze jedną kością, i znowu, aż wypadnie coś innego niż 10 („do oporu”) | ustawienie karty *Wybuchające dziesiątki* (zakładka **Ustawienia**, domyślnie wyłączone); serwer bierze je z karty, nie z żądania; dodatkowe kości są oznaczone ↻ w logu | **zasada opcjonalna stołu, nie sprawdzona w podręczniku**: podręcznik daje to tylko specjalizacji (wyżej). Jedynka wśród dodatkowych kości kasuje sukces jak każda inna; zabezpieczenie to 100 dodatkowych kości. Przy włączonej zasadzie specjalizacja nic już nie dodaje. Potrzebna strona, jeśli to z podręcznika |

Na karcie jest też, i nie pochodzi z podręcznika: *kropki tymczasowe* atrybutu (`temp`: czar dodaje kropki na scenę, liczą się jako kości, nie do czterech kropek specjalizacji, a limit 5 to zabezpieczenie; sam czar nie jest odwzorowany, potrzebna strona), *zwykły atrybut* zdolności (`defaultAttribute`, wygoda dla turlacza, dobrana przez autora karty i łatwa do zmiany w `templates/wod/mage.json`), Pozycje oceniane w kropkach (0–5) z opisem, dowolne *Zalety* i *Wady* (nazwa i opis, ile trzeba), *Wiek* postaci oraz osobną zakładkę *Możliwości Sfer*: dziewięć małych zakładek, po jednej na Sferę, a w każdej okienko na opis (do wklejenia z podręcznika) i okienko na każdą kropkę, którą Sfera ma (tyle okienek, ile wynosi poziom; teksty dla kropek powyżej poziomu zostają zapamiętane i wracają po podniesieniu Sfery).

**Karta w wersji 4 (2026-12-07).** Zdrowie to jeden tor `health`: pole na każdy poziom, kliknięcie przechodzi przez stłuczenie `/`, śmiertelne `X`, ciężkie `*` (trzy rodzaje późniejszego Świata Mroku, wybrane celowo; 2. edycja może znać tylko zwykłe i ciężkie, potrzebna strona). Kara za rany (`wound_penalty`, s. 139) to kara najgłębszego zaznaczonego pola i schodzi z puli każdego rzutu (żeton na pasku, domyślnie włączony; odejmowanie kości to zwykłe odczytanie Świata Mroku, **do sprawdzenia na s. 139**). Stare zaznaczone pole stało się obrażeniem śmiertelnym (migracja 28), stare jedno pole doświadczenia stało się PD zdobytymi. Doszły: PD zdobyte / wydane / dostępne, tabela rekwizytów per Sfera (`foci_list`, z „utracony”), talizmany, stany tymczasowe z ST (`conditions`; „każdy rzut” włącza się samo, reszta to żetony), licznik użyć zalet z przyciskiem nowej opowieści, Historia, Awatar i Cele (pola karty, czytelne przez MCP).

**Karta w wersji 5 (2026-12-07, układ).** Pięć zakładek: *Postać* (dane; Arete, stała Siła Woli jako liczba z obecną jako kropki pod nią, linia Kwintesencji, obok tor zdrowia; stany tymczasowe; walka), *Atrybuty i Zdolności* (z Przewagami, doświadczeniem i Specjalizacjami), *Magia* (Sfery, rekwizyty, talizmany, ustawienia rzutów), *Możliwości magiczne* (co daje każda kropka Sfery) i *Historia i cechy* (Natura i Postawa z opisem, Zalety i Wady, historia, cele). Kliknięcie Arete albo stałej Siły Woli rzuca samą tę cechą (`pool: "single"`); ST to ta wybrana na pasku, książkowe ST rzutu na Siłę Woli nie są wbudowane. Pole Awatar zniknęło: Awatar to Przewaga (s. 87), więc migracja 29 wpisała jego tekst w opis wiersza Przewag o nazwie *Awatar* (istniejącego bez opisu, inaczej nowego); tekst ponad 5000 znaków albo pełna tabela dały notatkę. Zniknęło też pole *Rekwizyty: notatki* (rekwizyty są w tabeli), a jego tekst stał się notatką. Nic nie przepadło.

**Karta w wersji 6 (2026-12-09).** Ze stron polskiego podręcznika 2. edycji, odczytanych z obrazów stron (wszystko na **s. 139**: ta strona i s. 81 nie mają wydrukowanego numeru, zasłania go tabelka, więc policzono je od stron obok): 20 archetypów Natury i Postawy, 14 Pozycji (pisownia *Avatar* jak w książce; migracja 30 zmieniła nazwy wierszy *Awatar* zapisanych przez migrację 29), koszty PD (nowa Zdolność 3, nowa Sfera 10, Siła Woli i Wiedze × obecna wartość, Talenty i Umiejętności × 2, Atrybuty × 4, Sfera Tradycji × 7, inne Sfery × 8, Arete × 8; Sferę Tradycji wskazuje pole *Sfera Tradycji*), koszty wolnych punktów (Atrybut 5, Zdolność 2, Pozycja 1, Arete 4, Siła Woli 1, Sfera 7, 1 punkt = 4 Kwintesencji) i tabela zdrowia, z którą karta już się zgadzała (0, −1, −1, −2, −2, −5, niezdolny; na ostatnim poziomie pasek rzutu ostrzega, ale rzuca, świadoma decyzja). Angielskie nazwy archetypów i Pozycji to standardowe terminy z pamięci, nie z tej książki.

**Rzut na magię.** Z książki jest tylko to, że efekt magiczny to rzut na Arete, a Sfer się nie rzuca (s. 80). Wszystkie liczby ST to **pola karty** (`magic_*`, zakładka *Magia*), bo nie są potwierdzone dla 2. edycji: ST = najwyższa użyta Sfera + 3 (zbieżna) / + 4 (wulgarna), Kwintesencja −1 ST za punkt, najwyżej 3, odejmowana z toru; Paradoks +1 po magii wulgarnej i + najwyższa Sfera po pechu w magii wulgarnej (przyciskiem); ręczna korekta ST −5…+5 i stany; ST ponad 10 idzie jako 10 z ostrzeżeniem; brak rekwizytu to ostrzeżenie, nie zakaz. **Wszystko to założenia, potrzebne strony podręcznika.** Siła Woli (s. 81): żeton na pasku wydaje punkt na jeden automatyczny sukces w każdym rzucie; że jedynki go nie kasują, to **założenie**: s. 81 (przeczytana 2026-12-09) mówi tylko, że wydany punkt daje jeden automatyczny sukces, a nie, czy jedynka może go skasować. Z s. 81, **niezbudowane**: automatyczny sukces bez rzutu, gdy pula jest co najmniej równa ST (decyzja Narratora), i ponowna próba po porażce z ST +1 za każdym razem.

Założenia: jedynka z ponownego rzutu specjalizacji kasuje sukces jak każda inna (podręcznik tego nie rozstrzyga); specjalizacja przerzuca tylko kości wyspecjalizowanej cechy (s. 88: „na swej wyspecjalizowanej Cesze"); angielskie nazwy stopni to standardowe terminy; limit 30 kości w rzucie to zabezpieczenie, nie reguła. Jeszcze nie zrobione: dzielenie puli między akcje, akcje złożone i przeciwstawne (s. 81–82).

Nie pochodzi z podręcznika: angielskie nazwy (podręcznik jest polski), odczytanie „ST" z karty jako *Stopień Trudności* (termin ze s. 83) oraz limit 20 dla Kwintesencji i Paradoksu, który jest liczbą kwadracików policzonych na kółku wydrukowanym na karcie (w znalezionym tekście go nie podano).

### Mag: kreator postaci

Liczby są w bloku `creation` pliku `templates/wod/mage.json`, rachunki w `packages/engine/src/magecreation.ts`. Kroki: *Koncepcja*, *Atrybuty*, *Zdolności*, *Pozycje*, *Sfery*, *Wolne punkty*.

| Reguła lub fakt | W Erpegowniku | Podręcznik |
|---|---|---|
| 7, 5 i 3 punkty na trzy grupy Atrybutów, w kolejności wybranej przez gracza; każdy Atrybut zaczyna z jedną kropką | `attributePoints`; priorytet dla każdej grupy, bez powtórzeń | s. 138 |
| 13, 9 i 5 punktów na Talenty, Umiejętności i Wiedzę, w kolejności wybranej przez gracza | `abilityPoints` | s. 138 |
| Na tym etapie żadna Zdolność nie ma więcej niż 3 kropki | `abilityMax` | s. 86, 138; wolne punkty mogą ją potem podnieść |
| 7 punktów na Pozycje | `backgroundPoints`; 14 nazw ze s. 139 albo własna | s. 138 |
| 5 punktów na Sfery i jedna kropka więcej w Sferze Tradycji | `spherePoints`, `affinityDots`; dziewięć Tradycji ma swoją Sferę (`traditions`), Opustoszali i magowie spoza listy wybierają dowolną | s. 87, 138 |
| 15 wolnych punktów: Atrybut 5, Zdolność 2, Pozycja 1, Sfera 7, Arete 4, Siła Woli 1, 1 punkt za 4 Kwintesencji | `freebies` | s. 139 |
| Arete zaczyna od 1, Siła Woli od 5, Kwintesencja od poziomu Avatara | `mageValues` | s. 87, 138 |
| Żadna Sfera nie przewyższa Arete | kreator nie zakończy pracy, dopóki nie dokupisz Arete albo nie obniżysz Sfery | s. 87 |
| Żadna Sfera nie zaczyna powyżej 3 | `sphereMax`, także z wolnymi punktami | s. 87 |
| Podręcznik odradza zaczynanie z Arete powyżej 3 | uwaga w ostatnim kroku, nie limit (`areteAdvised`) | s. 87 |
| Cztery Esencje | podpowiedzi (`essences`); nie zależy od nich żadna reguła | s. 86, 138 |
| Jeden rekwizyt na każdą Sferę | pola tekstowe w kroku *Sfery* | s. 87 |

Podręcznik nie mówi, co się dzieje z niewydanymi wolnymi punktami. Karta nie ma na nie miejsca, więc kreator o tym uprzedza i pozwala skończyć.

## Mroczny Graal: sprawdzone z podręcznikiem

Numery stron to strony PDF-a wydania rozszerzonego (numery drukowane zgadzają się z numerami w PDF-ie). Drugim źródłem jest jednostronicowa karta postaci gry. Angielskie nazwy to standardowe terminy spoza podręcznika (podręcznik jest po polsku).

| Reguła lub fakt | W Erpegowniku | Podręcznik |
|---|---|---|
| Test to pula z jednej Kości Testu (k6) i tylu Kości Archetypu, ile ma postać; decyduje najwyższa kość | `rollGraal`, `readGraal` | s. 6 |
| Jedynka to Zagłada, a każda jedynka wyrzucona w teście anuluje najwyższą kość | `dooms`, `cancelled` | s. 6; przykład 6, 3, 5, 1 jest testem w `graal.test.ts` |
| Wyniki: 1 Zagłada, 2-4 Komplikacja, 5 Mniejszy sukces, 6 Większy sukces | `graalOutcome` | karta; s. 6 (nazwy; s. 6 pisze „Wielki sukces”, s. 9 i karta „Większy sukces”, Erpegownik używa drugiego) |
| Kości Graala to dowolna liczba dodatkowych k6 dodanych do puli; jedynka na nich anuluje jak każda inna | `graal` w żądaniu | s. 7; przykład (1, 4, 5, 5 i Graal 1, 3 daje Komplikację 4) jest testem |
| Zagłada na Kości Graala, gdy w teście nie ma Większego sukcesu (6), podnosi Wiatr Spaczenia o 1 | `windRises` | s. 7 (zob. pierwsze założenie niżej) |
| Wiatr Spaczenia zaczyna od 1; rośnie o 1, gdy postać umiera, na Kości Graala wypada Zagłada albo postaci zawiodą w misji, a maleje o 1-3, gdy ukończą misję lub pokonają istotnego wroga | kropki `wind` (`base` 1, 1-6), zmieniane ręcznie | s. 8 |
| Przy Wietrze 6 wyrzucenie 1 lub 2 liczy się jako Zagłada | opcja *windSix* turlacza; na karcie włącza się, gdy kropki `wind` są na 6 | s. 8 (odczytane z obrazu strony: numery tabeli to rysunki, których nie ma w warstwie tekstu) |
| Skaza rośnie razem z Wiatrem i nie maleje, gdy Wiatr słabnie; ma poziomy do 6 | `flaw_level` (1-6) i tekst na każdy poziom | s. 8 |
| Rany odbierają kości Archetypu (lekka rana jedną kość wybranego Archetypu) | kości obecnie, `<archetyp>_now`: liczone jako kości przydzielone, dopóki nie wpiszesz mniejszej liczby | s. 9 |
| Tworzenie: sześć k6 rozdzielonych między Archetypy, bazowo nie więcej niż trzy w jednym | pola Archetypów (0-10, żeby dało się zdobyć kości) i *Razem przydzielonych kości* (`dice_total`), zwykła suma obok nich; to licznik, nie limit, bo kości dochodzą później (s. 17) | s. 14 |
| Pięć Archetypów: Rycerz, Łowca, Łotrzyk, Kapłan, Czarownik | sekcja *Archetypy* | s. 15; karta |
| Skutki Wiatru według jego wartości: 1 nic ponad zwykłą ponurość; 2-3 moce Graala rosną, Skaza bohaterów o 1 wyżej; 4-5 noc przejmuje władzę nad dniem, Skaza o 1 wyżej, brakuje wody i jedzenia, wrogowie dostają dodatkową kość; 6 roślinność usycha, strumienie wysychają, 1 lub 2 to Zagłada, Skaza na najwyższy poziom (6), wrogowie dostają dodatkową kość | linia nad okienkiem każdego poziomu Wiatru (`wind_levels.effect.1` do `6`, własnymi krótkimi słowami Erpegownika, nie podręcznika); liczy się tylko Zagłada przy 6 (wyżej); Skazę i dodatkową kość wrogów stosuje stół | s. 8 (tabela, odczytana z obrazu strony) |
| Rozwój (zasada opcjonalna wydania polskiego): Zagłada w teście zaznacza jedno pole doświadczenia, trzy pola dają jedną kość do dowolnego Archetypu | nie zbudowane | s. 17 |
| Ekwipunek początkowy: jeden przedmiot za każdą kość przydzieloną Archetypowi, z list tego Archetypu | krok kreatora *Ekwipunek*, tylko na karcie podstawowej; trafia do wolnego tekstu ekwipunku | s. 18 |
| Oparcie się Wiatrom (zasada opcjonalna wydania polskiego): zamiast wzrostu Skazy postać rzuca tyloma k6, ile wynosi nowy poziom Wiatru, i za każdą jedynkę nieskompensowaną szóstką dostaje lekką ranę | nie zbudowane | s. 25 |
| Poziomy każdej z sześciu Skaz (Bestia, Nieumarły, Demon, Istota z głębin, Widmo, Anioł Zemsty) | okienka tekstowe `flaw_levels`, wpisywane przez gracza | s. 16, 19-24 |

Założenia i to, czego nie ma na tych stronach:

- Reguła Wiatru ze s. 7 mówi, że Wiatr rośnie, gdy na Kości Graala wypadnie Zagłada, a „w całym teście nie ma Wielkiego sukcesu (6) do zignorowania”. Moje odczytanie: żadna kość całego testu nie pokazuje szóstki. Przykład z podręcznika pasuje (nie ma szóstki, Wiatr rośnie); przypadek szóstki na kości, która sama jest anulowana, nie jest opisany.
- To, że test, w którym wszystkie kości zostały anulowane, daje 1 (Zagładę), to sposób grania przy stole; na s. 6-9 nie jest wydrukowane.
- Limity turlacza (0-10 kości w każdej z dwóch części, 30 łącznie) są limitami Erpegownika, nie podręcznika.
- Poziomy Wiatru i Skazy mają po okienku tekstowym i nie mają własnych reguł. Skutki ze s. 8 są wydrukowane nad okienkami Wiatru; podręcznik nie mówi, czy skutek niższego poziomu trwa, gdy Wiatr jest wyższy (dla Skazy trwa, s. 19), więc karta pokazuje linię każdego poziomu osobno i stosuje tylko Zagładę przy 6.
- Tekstów poziomów sześciu Skaz (s. 19-24) nie ma na karcie: to proza podręcznika, której się nie kopiuje; gracz sam wpisuje w okienka, co Skaza robi.

### Mroczny Graal: kreator postaci

Blok `creation` każdej karty w `templates/graal/`, rachunki w `packages/engine/src/graalcreation.ts`. Kroki: *Bohater*, *Archetypy*, *Skaza*, *Ekwipunek*.

| Reguła lub fakt | W Erpegowniku | Podręcznik |
|---|---|---|
| Sześć k6 rozdzielonych między Archetypy, najwyżej trzy w jednym; Archetyp może zostać bez kości | `dice`, `perArchetype`; trzeba rozdać wszystkie sześć | s. 14 |
| Skazę się wybiera albo losuje k6; zaczyna od poziomu 1 | `taints` w kolejności ze strony (podręcznik ich nie numeruje), przycisk losowania albo własna Skaza wpisana ręcznie | s. 16 |
| Gra bez Skazy | wybór *Bez Skazy*, oznaczony jako zasada opcjonalna | s. 25 |
| Jeden przedmiot za każdą kość Archetypu, z listy tego Archetypu | `archetypes[].items`; każdy przedmiot raz | s. 18 |

Karty fanowskie używają tych samych liczb ze swoimi Archetypami. Nie mają własnych list ekwipunku, więc kreator pomija tam krok *Ekwipunek*. To, że sześć kości i limit trzech obowiązują też na nich, to **założenie**: karty nie drukują zasad tworzenia postaci.

### Fanowskie karty do Mrocznego Graala

Na ekranie nowej karty po *Mrocznym Graalu* są jeszcze sześć kart: uniwersalna, piracka i cztery tematyczne (Harry Potter, Gwiezdne wojny, Pokémon, Ilvermorny). To **fanowskie karty hobbystów**, którzy wrzucili je na serwer Discord Imaginarium, tłumaczący tę grę na polski; traktujemy je jak fanowskie tłumaczenia, nikt tu nie rości sobie praw do marek, których używają, a karty są po to, żeby grupa mogła zagrać prywatnie w danym uniwersum. Erpegownik bierze tylko nazwy pól, nazwy Archetypów i układ, bez grafik, logo i herbów. Nazwy Archetypów są takie, jak wydrukowane na kartach; nazwy angielskie to standardowe terminy.

| Co jest na wydrukowanej karcie | W Erpegowniku | W podręczniku |
|---|---|---|
| Pięć Archetypów z polem na kości i rombem lub polem na kości „obecnie” | te same dwa pola przy każdym Archetypie i 🎲 przy drugim (rzut jak na s. 6-7); *Razem przydzielonych kości* je liczy | s. 6, 9, 14 |
| Brak Wiatru Spaczenia i Skazy (piracka, Pokémon, Ilvermorny) | nie ma takich pól; rzut z takiej karty nigdy nie mówi, że Wiatr rośnie, a reguła Wiatru 6 nie działa (gracz powiedział, że przy jego stole gra się bez niego) | nie dotyczy |
| Skaza 1-6 z linią na każdy poziom (uniwersalna, Harry Potter, Gwiezdne wojny) | te same pola `flaw` co na karcie standardowej | s. 8, 16, 19-24 |
| **Karma**: dziewięć kółek i skala 1-6 (Harry Potter, Gwiezdne wojny); trzy pola (Ilvermorny) | pola do zaznaczania (`dots`), bez żadnej reguły | **nie ma w podręczniku** (przeszukano cały tekst); co robi, mówi stół |
| **Diabelskie szczęście** (trzy znaczniki), **statek** (nazwa, Kadłub, Załoga, Żagle, Działa, trzy linie, Ładownia), dziennik pokładowy (piracka) | pola jak na wydruku, bez reguł | nie ma w podręczniku |
| **Stany** ze skutkami dla Archetypów (Ilvermorny: Zmęczony, Ranny ×2, Przeklęty ×2, Zauroczony, Złość, Zazdrosny, Przestraszony, Oszołomiony, Nieprzytomny) | jedno kółko (dwa przy Rannym i Przeklętym, jak na karcie) przy każdym, po lewej od nazwy jak na karcie, skutek zapisany obok; nic się nie liczy | nie ma w podręczniku; reguła autora karty |
| **Doświadczenie**: cztery pola (piracka, Ilvermorny) | cztery pola | zasada opcjonalna rozwoju (s. 17) liczy trzy pola do jednej kości; te karty mają cztery |
| Sześć miejsc na Pokémony z typem (Pokémon), plecak i Pokédex | tabela z wierszem na Pokémona, bez limitu: Pokémon (25% szerokości), Typ (25%) i Opis (50%, tekst, który rośnie i można go rozciągnąć w dół), którego na wydrukowanej karcie nie ma; dwa pola tekstowe | nie ma w podręczniku |
| Pięć pustych nazw Archetypów i licznik z tytułem i sześcioma poziomami (uniwersalna) | pole nazwy przy każdym Archetypie (nazwa jest nazwą rzutu w dzienniku) i licznik z tytułem, poziomem 1-6 i tekstem na każdy poziom, niepowiązany z rzutami | nie dotyczy |

Nazwy Stanów i liczby przy nich są takie, jak wydrukowane na karcie (to reguły autora karty, nie podręcznika); jeśli liczby nie dało się odczytać na pewno, warto sprawdzić z oryginałem.

## Tajemnice Pętli i Tajemnice Powodzi: sprawdzone z podręcznikami

Dwa polskie podręczniki (*Tajemnice Pętli*, *Tajemnice Powodzi*; silnik Year Zero). **Numery drukowane to numer strony PDF minus jeden w obu księgach** (strona 78 w PDF-ie ma numer drukowany 77); poniżej są numery drukowane, więc zgadzają się z książką leżącą na stole. P = podręcznik Pętli, W = podręcznik Powodzi. Angielskie nazwy (Tales from the Loop, Things from the Flood, Typy, Stany, Przedmioty Typów) to standardowe terminy albo własne tłumaczenie: podręczniki są po polsku. Listy Przedmiotów i umiejętności kluczowych Typów to same nazwy i liczby; nic z prozy podręcznika nie zostało skopiowane.

| Reguła lub fakt | W Erpegowniku | Podręcznik |
|---|---|---|
| Pula to Cecha (1-5) plus Umiejętność (0-5) w kościach k6, plus kości premiowe; bez Umiejętności rzuca się samą Cechą. Każda 6 to sukces, a zwykle wystarcza jeden | `rollYearZero` (`yearzero.ts`), pasek rzutu na karcie | P s. 80; W s. 84 |
| Wyjątkowy Przedmiot dodaje dwie kości (pozostałe Przedmioty Powodzi 1-3, o czym decyduje Mistrz Gry: pasek rzutu ma do tego stepper premii) | chip *Wyjątkowy Przedmiot +2* i stepper premii | P s. 81; W s. 75 |
| Każdy Stan odbiera jedną kość (cztery: Zdenerwowanie, Przerażenie, Zmęczenie, Zranienie), nigdy poniżej jednej kości; piąty, Wycieńczenie, oznacza porażkę każdego rzutu | pola Stanów na karcie *Stan*; pula jest pomniejszona o zaznaczone; przy zaznaczonym *Wycieńczeniu* karta nie rzuca | P s. 76; W s. 78 |
| Forsowanie: raz, zaraz po porażce (a po sukcesie, by dokupić Efekty): zaznaczasz Stan i przerzucasz wszystkie kości, na których nie ma 6; nieudane forsowanie nadal zostawia Szczęście i Dumę | `pushYearZero`; pasek pyta, który Stan zaznaczyć (albo mówi, że postać jest Wycieńczona, gdy wszystkie cztery są zaznaczone) | P s. 83; W s. 86-87 |
| Szczęście (tylko w Pętli): po nieudanym rzucie jeden Punkt Szczęścia przerzuca kości bez 6, bez zaznaczania Stanu; jeden punkt na rzut, także przed forsowaniem lub po nim | `luckYearZero`; tylko na karcie z polem `luck` (sprawdza to serwer) | P s. 81, 83 |
| Szczęście na początku to 15 minus wiek, wraca na początku każdej sesji i na stałe maleje z każdym rokiem życia | formuła `luck` = `15 - age`, `luck_now` idzie za nią, dopóki nie wpiszesz mniejszej liczby | P s. 72, 81 |
| Duma (Pętla) raz na Tajemnicę, Wstyd (Powódź) raz na Tajemnicę i każda Blizna raz w życiu: automatyczny sukces, przed rzutem lub po nim, także po sukcesie, na dodatkowy Efekt | `boostYearZero`; zaznacza `pride_used`, `shame_used` i kropkę *użyta* przy Bliźnie | P s. 74, 81; W s. 76, 85 |
| Tworzenie: Typ, wiek (Pętla 10-15, Powódź 14-19), punkty Cech (Pętla tyle, ile lat, Powódź 14; od 1 do 5 na każdą), 10 punktów na umiejętności (trzy kluczowe Typu najwyżej 3, pozostałe najwyżej 1), Wyjątkowy Przedmiot, Problem, Motywacja, Duma lub Wstyd, Relacje, Oparcie, imię, opis | blok `creation` szablonu, `creation.ts`, kreator (`CreationWizard.tsx`) | P s. 61, 72; W s. 61, 74 |
| Typy: dziesięć w Pętli (s. 62-71: osiem z oryginału i dwa stworzone dla polskiego wydania), dwanaście w Powodzi (s. 62-73), każdy z trzema umiejętnościami kluczowymi i Przedmiotami do wyboru | `creation.types[]` w `loop.json` i `flood.json`, etykiety `creation.type.<id>` i `creation.item.<id>` | P s. 62-71; W s. 62-73 |
| Blizny: każde Wycieńczenie zostawia Bliznę; od drugiej rzuca się kością, a Nastolatka odpada z gry, gdy wynik jest niższy niż liczba Blizn | tabela Blizn na karcie Powodzi (tekst i znacznik *użyta*); **rzut na śmierć nie jest zrobiony** | W s. 78 |

Celowo niezrobione: dodatkowe sukcesy, których wymagają niektórzy BN-i (P s. 83, W s. 86; sukcesy liczy Mistrz Gry), Komplikacje i kupowane Efekty (karta pokazuje liczbę sukcesów, resztę rozstrzyga stół), Oparcie i Relacje jako coś więcej niż tekst, Doświadczenie i koniec Tajemnicy (rozdział o doświadczeniu), Punkty zaczepienia i Spięcia Powodzi jako coś więcej niż tekst (nie przeczytano dla nich żadnych reguł) oraz wariant Krainy Tajemnic. Pokoje kości z ekipą nie rzucają Year Zero.

## Vaesen: sprawdzone z podręcznikiem

Polski podręcznik (*Vaesen. Mityczne istoty*, Year Zero Engine). **Numery stron to numery drukowane, czyli strona PDF minus jeden** (tak jak w księgach Pętli i Powodzi). Angielskie nazwy (Physique, Precision, Logic, Empathy, Agility, Close Combat, Force, Medicine, Ranged Combat, Stealth, Investigation, Learning, Vigilance, Inspiration, Manipulation, Insight, Stany Exhausted, Battered, Wounded, Angry, Frightened, Hopeless i Broken, Resources, Keepsake, Advantages, Gifts and Flaws, Facilities, Contacts, Staff) to standardowe terminy: podręcznik jest polski. Tylko nazwy i liczby; żaden tekst podręcznika nie jest skopiowany. Strony odczytano z PDF-a przy robieniu karty; przed poleganiem na którejkolwiek sprawdź ją w książce.

| Zasada lub fakt | W Erpegowniku | Podręcznik |
|---|---|---|
| Cztery Atrybuty (Krzepa, Precyzja, Logika, Empatia) i dwanaście umiejętności, po trzy pod każdym; pula to Atrybut plus umiejętność w kościach sześciościennych, plus kości premii; każda szóstka to sukces | sekcja `abilities` w `templates/vaesen/character.json` (`pool: attribute` / `ability`, `defaultAttribute` przy każdej umiejętności), `rollYearZero` | s. 20-21, 39 |
| Stany są dwóch **rodzajów**: fizyczne (Wyczerpany, Poobijany, Ranny) dla Krzepy i Precyzji, psychiczne (Wściekły, Przerażony, Beznadziejny) dla Logiki i Empatii; każdy zaznaczony Stan rodzaju rzucanego Atrybutu zabiera jedną kość | klucz `conditions` w szablonie (`kinds`), pasek rzutów liczy Stany rodzaju rzucanego Atrybutu | s. 24, 40 |
| Postać z kompletem trzech Stanów jednego rodzaju, która dostaje kolejny, jest w tym rodzaju *Złamana* i nie rzuca jego Atrybutami | jedno dodatkowe pole na rodzaj (`exhausted` rodzaju); po zaznaczeniu karta nie rzuca | s. 24, 40 |
| Forsowanie: raz, zaraz po rzucie, zaznacz Stan **rodzaju Atrybutu** i rzuć jeszcze raz każdą kość, która nie jest szóstką; w tej grze nie ma Szczęścia, Dumy ani Wstydu | pasek rzutów pyta o pole rodzaju rzuconego Atrybutu (serwer pamięta id Atrybutu rzutu) | s. 39 |
| Zasobność i Pamiątka jako jedna liczba i jeden tekst | `resources` (1-8, rzut tyloma kośćmi, bez forsowania, s. 22 i 73) i `keepsake` | s. 22 |
| Relacje, Motywacja, Trauma i Mroczny sekret to tekst | pola tekstowe na karcie *Postać* | s. 17-19 |
| Przewaga: raz na sesję +2 kości do testu umiejętności, którą wspiera, zgłoszona przed rzutem albo przy forsowaniu; znika po Tajemnicy, a nowa nie może wspierać tej samej umiejętności | tabela `advantages` (treść, umiejętność, *Wykorzystana*); pasek rzutów proponuje niewykorzystane Przewagi wybranej umiejętności (albo bez umiejętności), dodaje 2 kości i zaznacza wiersz jako wykorzystany | s. 42-43, 25 |
| Dary i Skazy pochodzą z obrażeń krytycznych: Skaza to ujemny modyfikator do umiejętności (albo testu Strachu), który uruchamia MG, Dar to dodatkowe kości do umiejętności raz na sesję; każdy jest fizyczny albo psychiczny | tabele `gifts` i `flaws` (nazwa, rodzaj, umiejętność, modyfikator, *Trwały*, opis); pasek rzutów ma przełącznik dla każdego z wybranej umiejętności | s. 66-67 |
| Rzut na regenerację po Tajemnicy: fizyczny kośćmi Krzepy + Koordynacji, psychiczny Logiki + Empatii; każdy sukces usuwa jedną Skazę albo utrwala jeden Dar, według wyboru gracza; niewybrane Skazy zostają na stałe, niewybrane Dary znikają; ulepszenia siedziby mogą pozwolić forsować albo dać więcej kości; Stany się nie liczą | przycisk *Rzut na regenerację…* pod Skazami (klucz szablonu `regeneration`, `settleRegeneration`): rzut trafia do dziennika, bez forsowania, można dodać kości; wyborów nie więcej niż sukcesów | s. 88 |
| Wydawanie doświadczenia: 5 PD podnosi umiejętność o stopień (najwyżej 5) albo kupuje talent, talentów dowolnie wiele | przyciski *+ Umiejętność* i *+ Talent* pod `xp` od 5 PD (`advancement.spend`, `spendAdvancement`); wpis w dzienniku rzutów | s. 25 |
| Walka: w rundzie jedna akcja wolna i jedna szybka; atak wręcz na Walkę wręcz (bez broni na Siłę), dystansowy na Walkę dystansową; unik na Gibkość i parowanie na Walkę wręcz z bronią albo Siłę bez broni, oba jako reakcje; każdy sukces obrońcy usuwa jeden sukces atakującego | kolumna *Umiejętność* w `weapons`; *Akcja w walce* na pasku rzutów (atak bronią, unik, parowanie z bronią albo bez); okno *Akcje w walce…* wymienia typowe akcje wolne i szybkie z ich umiejętnościami (same nazwy) | s. 58-61 |
| Punkty rozwoju Siedziby drużyny i jej ulepszenia (Wyposażenie, Odkrycia, Kontakty, Personel) | `templates/vaesen/headquarters.json`: cztery tabele i liczba punktów | s. 86-95 |
| Tabela *Modyfikatory z Zasobności*: kości do handlu wymiennego i Kapitał według poziomu | pola obliczane `living_mod` i `capital` (poziomy 1-8) oraz `capital_spent` na to, co wydano w Tajemnicy; pasek rzutów ma chip *Handel*, który dodaje `living_mod` do testu Manipulacji | s. 73 |
| Dostępność przedmiotów i broni (1-5) liczy się tylko przy zakupie | nie ma jej na karcie (wersja 3 szablonu usunęła kolumny); rynsztunek ma zamiast niej kolumnę *Efekt* | s. 73 |
| Standard życia według Zasobności: 1 bez środków do życia, 2 bieda, 3 skromne życie, 4 stabilność finansowa, 5 dobrobyt, 6 zamożność, 7 bogactwo, 8 nieprzyzwoite bogactwo | pole obliczane `living_standard` (`format: name`); kostka przy `living_mod` ustawia Empatię + Manipulację + modyfikator jako stronę gracza w teście przeciwstawnym | s. 73 |
| Pancerz: lekki 2 punkty i −1 do Gibkości, średni 4 i −2, ciężki 6 i −3 | dymek pola *Typ* | s. 73-74 |
| Punkty doświadczenia postaci: po każdej sesji MG zadaje osiem pytań (udział w sesji, co daje zawsze co najmniej 1 PD; konfrontacja z vaesen; rozpoznanie nieznanego vaesen; wpływ Mrocznego sekretu; ryzyko dla ochrony innych; nauczenie się czegoś nowego; rozbudowa czegoś w siedzibie; coś niezwykłego), 1 PD za każde „tak”; 5 PD podnosi umiejętność o stopień (najwyżej 5) albo kupuje talent | pole `xp` i przycisk *Pytania po Tajemnicy…* (blok `advancement` w `character.json`): okno z pytaniami, *Zaakceptuj* dopisuje 1 PD na „tak”; odpowiedzi nie są zapisywane; wydawanie: wyżej | s. 25 |
| Punkty rozwoju siedziby: po Tajemnicy drużyna odpowiada wspólnie na siedem pytań (scena w siedzibie, nowy rodzaj vaesen, magiczne miejsce, działanie czarów, księgi lub ważne przedmioty przywiezione do siedziby, ważne kontakty, wyjątkowo trudna i heroiczna Tajemnica), 1 punkt za każde „tak” | pole `points` i ten sam przycisk na karcie siedziby (blok `advancement` w `headquarters.json`) | s. 87 |
| Osłona i pancerz rzucane zwykłymi kośćmi (punkty pancerza, wartość osłony; tabela osłon: meble 3, drewniane drzwi 4, pagórek 5, ściana budynku 6) | `armor_points` i `cover` z przyciskiem rzutu (zwykłe kości, bez forsowania) | s. 74 |

Niezrobione: rzuty Siedziby (jedyny w podręczniku to **tajny** rzut MG na zagrożenie dla Ulepszenia, s. 86, a aplikacja nie ma rzutu widocznego tylko dla MG: użyj kości drużynowych albo wolnych), czasy leczenia (s. 71-72), kupowanie ekwipunku za Kapitał według dostępności (liczby są na karcie, zakup należy do gracza) i rzut pancerzem przeciw trafieniu jako jedna akcja (kości są). Siedziba to osobna karta, którą kampania współdzieli: patrz [characters.md](characters.md).

### Vaesen: kreator postaci (zrobione)

| Zasada lub fakt | W Erpegowniku | Podręcznik |
|---|---|---|
| Kroki tworzenia postaci: archetyp, wiek, imię i nazwisko, Cechy, umiejętności i Zasobność, talent, Motywacja, Trauma, Mroczny sekret, Relacje | kreator: *Archetyp*, *Wiek i Cechy*, *Umiejętności i Zasobność*, *Historia* (imię, talent, cztery teksty) | s. 18 |
| Grupy wiekowe i ich punkty: Młoda (17-25) 15 na Cechy i 10 na umiejętności; Dojrzała (26-50) 14 i 12; Stara (powyżej 50) 13 i 14 | `creation.ages` w `templates/vaesen/character.json`; punkty trzeba wydać co do jednego | s. 18 |
| Cecha ma przy tworzeniu najmniej 2 i najwyżej 4; najlepsza Cecha archetypu może mieć 5 | `attributeMin` 2, `attributeMax` 4, `bestAttributeMax` 5; karta trzyma Cechę między 2 a 5 | s. 20 |
| Umiejętność ma przy tworzeniu najwyżej 2; najlepsza umiejętność archetypu może mieć 3 | `skillMax` 2, `bestSkillMax` 3 | s. 21 |
| Jeden talent z trzech archetypu | wybór w ostatnim kroku; trafia jako wiersz tabeli *Talenty*, z opisem | s. 21, 26-35 |
| Zasobność: archetyp daje przedział; grę zaczyna się od najniższej wartości, a każdy punkt umiejętności podnosi ją o jeden, do najwyższej, tylko przed rozpoczęciem gry | licznik w kroku umiejętności; punkt w Zasobności to punkt mniej na umiejętności | s. 21, s. 22 |
| Dziesięć archetypów i co każdy daje (najlepsza Cecha, najlepsza umiejętność, talenty, Zasobność) | `creation.archetypes`, po jednej stronie na archetyp (tabela niżej) | s. 26-35 |
| Zasobność rzuca się w fazie przygotowań: tyle kości, ile wynosi wartość, każdy sukces kupuje rynsztunek | kostka przy polu **Zasobność** na karcie: tyle kości k6, **bez forsowania, Szczęścia i Dumy** (`plain` w żądaniu rzutu) | s. 73 (podnoszenie Zasobności przed grą: s. 22) |

| Archetyp | Strona | Najlepsza Cecha | Najlepsza umiejętność | Talenty | Zasobność |
|---|---|---|---|---|---|
| Ksiądz | 26 | Empatia | Przenikliwość | Spowiednik, Odpuszczenie grzechów, Błogosławienie | 4-6 |
| Myśliwa | 27 | Koordynacja | Walka dystansowa | Sokole Oko, Tropicielka, Zielarstwo | 2-4 |
| Oficer | 28 | Koordynacja | Walka dystansowa | Dżentelmen, Zmysł taktyczny, Hart bojowy | 3-7 |
| Pani doktór | 29 | Logika | Medycyna | Medycyna ratunkowa, Weteranka, Eskulap nad eskulapy | 4-6 |
| Pisarka | 30 | Empatia | Inspirowanie | Pismo automatyczne, Fach żurnalistki, Magia słów | 2-5 |
| Powsinoga | 31 | Krzepa | Manipulacja | Obieżyświat, Jak cień, Podejrzliwość | 1-3 |
| Prywatny detektyw | 32 | Logika | Śledztwo | To elementarne!, Bystry umysł, Koncentracja | 2-5 |
| Sługa | 33 | Krzepa | Siła | Lojalność, Kamienna pięść, Tężyzna | 2-4 |
| Uczona | 34 | Logika | Uczoność | Mól książkowy, Erudycja, Szkiełko i oko | 4-6 |
| Wiedźma | 35 | Koordynacja | Podstępność | Iluzjonizm, Medium, Tchnienie strachu | 1-4 |

Nazwy, strony i liczby odczytano z obrazów stron podręcznika (polskie nazwy są z książki, angielskie to standardowe terminy). Propozycje Motywacji, Traumy, Mrocznego sekretu, Relacji i Rynsztunku wydrukowane pod każdym archetypem to proza i **nie są kopiowane**: kreator pyta o teksty, a propozycje są w książce (strona archetypu). Niezrobione: rynsztunek archetypu i rzut na Pamiątkę. **Podpowiedzi w kreatorze:** nazwa Atrybutu, umiejętności, Zasobności i grupy wiekowej ma dymek `?` z tym, do czego służy (s. 18-22), a każdy talent wybranego archetypu pokazuje swój efekt pod nazwą, własnymi słowami według s. 50-53 (talenty ogólne s. 54); proza podręcznika nie jest kopiowana.

**Modyfikatory (s. 73-74, działają w pasku rzutów).** Podręcznik daje przedmiotowi i broni *modyfikator*: tyle dodatkowych kości do testu, w którym ich użyjesz (s. 74). Pasek rzutów ma listę *Rynsztunek lub broń*, zbudowaną z wierszy tabel *Rynsztunek* i *Broń*, które mają modyfikator większy od 0; wybranie pozycji dodaje te kości do puli i zapisuje jej nazwę w logu. Noszony pancerz ma karę, która odbiera kości w testach Gibkości (s. 73): liczba z pola `armor_penalty` jest odejmowana od puli, ale tylko gdy rzucana Cecha to Gibkość (pasek pokazuje *pancerz −n*). Pula nigdy nie jest mniejsza niż jedna kość. Tabela tego, co daje Zasobność (s. 73), jest na karcie jako `living_mod` i `capital`; chip *Handel* w pasku rzutów (widoczny przy Manipulacji) dodaje do puli modyfikator ze standardu życia, ujemny odbiera kości, a log o tym mówi. **Nie zrobione:** kupowanie rynsztunku według dostępności.


## OBSCURE: sprawdzone z podręcznikiem

Polski podręcznik (*OBSCURE*, horror found footage), czytany z tekstu po OCR. **Numery stron 6-9 mogą być przesunięte o jeden** (OCR wymieszał kolumny, a stopka stoi między zasadą o Punktach Energii a zasadą o Przewadze); resztę odczytano ze stopek. Angielskie nazwy (Energy Points, Fear Points, Effort Test, Observer, Advantage) to własne tłumaczenie.

| Zasada lub fakt | W Erpegowniku | Podręcznik |
|---|---|---|
| **Test Wysiłku** to 2k6 przeciwko Stopniowi Trudności (ST) ustalonemu przez Obserwatora; wynik musi być **wyższy** od ST | `readObscure` / `rollObscure` w `packages/engine/src/obscure.ts`. „Wyższy” to słowo podręcznika; wynik równy ST to **remis**: nic się nie dzieje i nic nie kosztuje. Źródłem jest odręczny dopisek autorów pod nagłówkiem *Atakowanie przeciwnika* na stronie o walce (stylizowana strona ma go jako odręczny przypis, którego OCR nie złapał): gdy wynik jest równy PE przeciwnika, oboje chybiacie. Ta sama strona mówi, że niższy wynik kosztuje brakujące oczka w PE; w walce Stopniem Trudności są PE przeciwnika. Numeru strony nie widać na obrazie od Radzu, więc go nie podaję | s. 6-7; strona o walce |
| Tabele ekwipunku: rzuć k6 na lewą i k6 na prawą kolumnę każdej z trzech tabel (Urządzenia i sprzęt, Broń i narzędzia, Żywność), czyli sześć elementów przy 3 × 2 | `obscureEquipmentRoll` (`creation.ts`) z miejscem `roll` każdego przedmiotu w szablonie (test sprawdza, że wszystkie 36 wyników każdej tabeli daje przedmiot); kreator ma przycisk dla każdej tabeli | s. 16 (obraz strony dostarczył Radzu) |
| Zapasy: każde urządzenie elektroniczne ma k6 × 30 minut baterii (aparat z wyświetlaczem i Polaroid mają zamiast tego 2k6 zdjęć); każda broń palna ma k6 nabojów; ręczne flary to k3; paczka papierosów ma k6; zapasowe baterie to k6 × 30 minut | kolumny `supply`, `rollSupply`, `obscureSupplyDice`; kreator rzuca je dla wybranego przedmiotu, z karty rzucasz przyciskiem kości. Podręcznik nie mówi, ile strzałów ma pistolet sygnałowy, więc nie ma kości (liczbę wpisujesz). Jedzenie i napoje leczą k3 PE plus wypisany modyfikator. Tylko jedna postać w grupie może mieć psa (przerzuć) | s. 16 |
| **Punkty Energii** (PE) wydaje się przed testem, po jednej k6 (Kość Energii) za punkt; dodaje się tylko **najwyższą** Kość Energii | stepper w pasku rzutów; karta sama odejmuje wydane PE (jedyne miejsce, w którym karta zmienia się sama, bo to rzut wydaje PE) | s. 6 |
| Pasujący ekwipunek daje **+1** do wyniku | pasek rzutów wylicza ekwipunek z karty z domyślnym +1 i własnym modyfikatorem tam, gdzie podaje go podręcznik | s. 6 |
| Gdy test w niebezpiecznej sytuacji się nie uda, postać traci PE (zwykle tyle, ile brakuje, decyduje Obserwator) | log pokazuje przycisk *Odejmij N PE*, który naciska gracz; nic nie odejmuje się samo | s. 6 |
| **Punkty Lęku** (PL): każdy PL to k6 (Kość Lęku) w każdym teście; do wyniku dodaje się **najniższą**; **1** na dowolnej Kości Lęku to **panika** | `fear` w żądaniu, `panic` w wyniku; rzut idzie na czat ze słowem PANIKA | s. 7 |
| **Fobia** może dać 2 PL zamiast 1 | podpowiedź w kreatorze; niczego nie liczy | s. 7 |
| **Przewaga**: trzecia zwykła k6 w teście, najniższa kość odpada | przycisk *Przewaga* w pasku rzutów | s. 8-9 |
| **Flashbacki**: k3 na start, liczba na sesję | kreator rzuca k3; karta ma trzy pola | s. 12, 15 |
| Tworzenie: **6 + k6** PE, to też maksimum; Fobia i osobista agenda; **6 elementów** ekwipunku, scenariusz może dać gotową listę | kreator (`creation` z `kind: "obscure"`, `obscureProblems`, `obscureValues`); najwyżej 6 elementów, żeby lista ze scenariusza działała | s. 14-15 |
| Propozycje ekwipunku (urządzenia, broń i narzędzia, jedzenie i picie z modyfikatorami, np. piersiówka -2) | listy w `creation.equipment`; **wzięte z tekstu po OCR, więc sprawdź nazwy i liczby ze s. 16** | s. 16 |
| **Śmierć postaci**: odwróć kartę; rzuć k6: **1-3 zły duch, 4-6 pomocny**; trzy akcje, każda raz, w dowolnym momencie do końca gry; podręcznik podaje po trzy akcje dla każdego rodzaju | sekcja *Umarłeś* (`when: dead`): `ghostFor`, etykiety `ghost.<rodzaj>.1-3` (własnymi słowami) i sześć pól; akcje drugiego rodzaju też widać, wyszarzone | s. 21 |

Co aplikacja dodaje do podręcznika (własne rozwiązanie projektu):

- Rewers karty **nie istnieje, dopóki postać żyje**: nie ma zakładki ani niczego do obejrzenia, a wersja do druku go pomija. To obietnica tylko na poziomie ekranu: teksty są w plikach etykiet, które pobiera przeglądarka, więc nie chroni przed kimś, kto je otworzy.
- Rzut po śmierci to **zwykłe `1d6` o nazwie „Rzut po śmierci”**, więc czat i log rzutów kampanii pokazują tylko `Suma: 2`, nigdy rodzaju ducha. Sama karta mówi to graczowi.
- Oba rodzaje są na karcie z **przełącznikiem aktywnej wersji**; trzy pola można odhaczać tylko w aktywnej; odhaczenia drugiego rodzaju zostają. Przełącznik pozwala też graczowi nadpisać rzut, tak jak prosił.
- **Powrót do żywej karty** (*Cofnij śmierć*) zapomina ducha i jego odhaczenia; kolejna śmierć to nowy rzut. Śmierć i powrót pytają o potwierdzenie.

Nie zbudowane: gotowe postaci (s. 18-19), **rzut na ekwipunek** ze s. 16, którego OCR nie oddał (kreator każe wybrać lub wpisać; prześlij obraz strony, a dopiszę), Tabela Paniki (s. 26), rozwój umiejętności specjalnych (s. 22), odzyskiwanie PE przez odpoczynek i punkty wyposażenia kampanii jako krok kreatora.

## Kepler: czytany z materiałów autora

Kepler to system autorski (nazwa jest robocza, więc może się zmienić). Nie ma podręcznika: źródłem są **tekst o tworzeniu postaci** (Markdown) i **wydrukowana karta postaci** (PDF, dwie strony), więc **nie ma numerów stron**, a poniższe zasady są takie, jak napisał autor. Polskie nazwy są autora; angielskie (Presence, Armed Combat, Willpower, archetypy, cechy) to własne tłumaczenie.

| Zasada lub fakt | W Erpegowniku | Źródło |
|---|---|---|
| Pięć umiejętności podstawowych zaczyna od poziomu 3, cztery bojowe i dziesięć zaawansowanych od 2; każda ma sześć kółek (0-6) | pola `dots` z `base` w `templates/kepler/character.json`; poziom równy wydrukowanemu nie jest zapisywany | karta |
| Sześć miejsc na umiejętności dodatkowe; liczba wydrukowana przy miejscu (3, 3, 2, 2, 1, 1) to poziom wpisanej tam umiejętności. Karta wymienia: Biotechnika, Broń Ciężka, Cybernetyka, Ekonomia, Fałszerstwo, Fizyka, Jeździectwo, Łucznictwo, Nawigacja, Pilotaż, Pilotaż Kosmos, Pojazdy Ciężkie, Pojazdy Morskie, Prawo | pola `extra1_name`/`extra1` … `extra6_name`/`extra6`; lista to `creation.extraSkills` | karta (s. 2) i tekst o tworzeniu postaci |
| Inicjatywa to Spostrzegawczość + Sprawność; Próg Bólu to 3 plus modyfikatory | `initiative` (obliczane), `pain_threshold` (`3 + pain_mod`, można nadpisać); `pain_mod` wpisuje kreator z cech | karta |
| Maksymalna Żywotność to Wytrzymałość, maksymalna Siła Woli to Wola; bieżącą Żywotność traci się w grze, a Siłę Woli się wydaje (na przerzuty i kupowanie sukcesów) | `vitality_max` (`endurance + vitality_mod`), `willpower_max` (`will`) oraz `vitality`, `willpower`, które równają się maksimum, dopóki nie wpiszesz wartości; oba maksima można nadpisać | **decyzja projektu** |
| Każda zaznaczona kropka na karcie jest na stałe i nie da się jej cofnąć, można tylko dokupić kolejne; puste umiejętności celowo mają wydrukowane różne liczby kropek | `grow` na każdym polu `dots` z umiejętnościami: kropki wydrukowane i zapisane są nieruchome (kropkę dodaną w tej wizycie można jeszcze cofnąć), nie ma strzałki resetu, a kłódka nad umiejętnościami (zamknięta przy każdym otwarciu karty) blokuje każdą zmianę, dopóki jej nie otworzysz | **decyzja projektu** |
| W kreatorze umiejętność dodatkowa kosztuje jeden punkt, niezależnie od liczby kropek wydrukowanych przy miejscu | `extraCost: 1` | **decyzja projektu** |
| Każda postać zaczyna z trzema cechami | `traitsAtStart: 3` | **decyzja projektu** |
| Doświadczenie: poziomy 1-4 kosztują po 100, piąty 200, szósty 300; czwarta cecha 200, piąta 400, szósta 600 | podpowiedź pola `xp_unspent`; nic nie jest wydawane automatycznie | karta (s. 2) |
| Tworzenie w trzech krokach: archetyp, cechy, punkty wolne | kreator (`KeplerWizard.tsx`, `creation.ts` `kepler*`), z ekwipunkiem jako ostatnim krokiem | tekst o tworzeniu postaci |
| Sześć archetypów (Cwaniak, Medyk, Technik, Pilot, Silnoręki, Żołnierz); każdy podnosi cztery wymienione umiejętności o poziom i ma ekwipunek startowy. Cwaniak bierze ekwipunek dowolnego innego archetypu | `creation.archetypes`; etykiety `creation.archetype.<id>` (`.desc`, `.kit`) | tekst o tworzeniu postaci |
| Umiejętność archetypu, której nie ma na karcie, wpisuje się w wolne miejsce wybrane przez gracza | wybór miejsca przy każdej takiej umiejętności; dwie nie mogą zająć jednego miejsca | tekst o tworzeniu postaci |
| Cztery punkty wolne na dowolne umiejętności; żadna nie przekracza poziomu 4 przy tworzeniu | `keplerProblems` (`points`, `level`); liczy się też podniesienie od archetypu | tekst o tworzeniu postaci |
| Każda postać zaczyna z 1000 kredytów, skafandrem, nożem, jednym TraumaPackiem i lekkim pistoletem albo strzelbą; broń palna to kiepski druk 3D: bez Siły Woli w testach tą bronią | krok *Ekwipunek*, wiersze tabeli broni, notatka w kolumnie *Info* | tekst o tworzeniu postaci |
| 35 cech; te oznaczone „zamiast cechy X” wykluczają się (Autorytet, Empatia, Spryt; Chirurg, Chemik; Cyngiel, Kowboj; Ego, Szaman, Zen; Gladiator, Fechtmistrz, Nożownik; Komandos, Snajper, Szturmowiec; trzy Koprocesory; Twardziel, Pancerz Wewnętrzny) | `creation.traits` z `group`; kreator pozwala na jedną z grupy; działanie jest w etykietach `creation.trait.<id>.desc`, **skrócone, własnymi słowami** | tekst o tworzeniu postaci |
| Cecha Twardziel podnosi Próg Bólu i Żywotność o jeden, Wielki podnosi Żywotność o dwa | `pain` i `vitality` przy cesze: kreator wpisuje `pain_mod` i `vitality_mod`, karta je dodaje | tekst o tworzeniu postaci |
| Test standardowy to rzut sześcioma k10; kość równa poziomowi umiejętności lub niższa to sukces, jedynka liczy się jak dwa sukcesy | rzut `kepler` (`kepler.ts`): `dice` domyślnie 6 (1-10), celem jest poziom umiejętności; ściana „0” to wartość 10 i nigdy nie jest sukcesem | karta (s. 2, *Skrót Mechaniczny*) |
| Zwykłe kostki: 1 liczy się podwójnie. Silne: 1 i 2 liczą się podwójnie. Słabe: kość nie może dać dwóch sukcesów | `dieKind` `normal`, `strong`, `weak` (przyciski na pasku rzutów) | karta (s. 2) |
| Można przerzucić pojedynczą kość, o ile nie wypadło na niej 0 | kość w logu jest przyciskiem; jeden przerzut w teście; serwer trzyma rzut i go sprawdza | karta (s. 2) |
| Każdy punkt Siły Woli kupuje jeden sukces, najwyżej dwa w teście, nigdy obrażeń | przycisk *Kup sukces*: karta skreśla punkt Siły Woli; najwyżej dwa, sprawdza serwer | karta (s. 2) |
| Szybki atak to jedna kość mniej (i jedna kość obrażeń mniej w walce wręcz), pełny atak to sześć | gracz ustawia liczbę kości na pasku rzutów; reszta zasad ataku nie jest automatyczna | karta (s. 2) |

**Moje odczytania, nie słowa autora** (każde to linia w `kepler.ts` i w dokumentacji paska rzutów):

- **Kość liczy się podwójnie tylko wtedy, gdy jest sukcesem.** Karta mówi, że 1 liczy się jak dwa sukcesy, a na silnej kości 1 i 2; interpretacja: dwójka przy umiejętności poziomu 1 nie jest sukcesem, więc nie liczy się podwójnie. Jedynka przy poziomie 0 też nie jest sukcesem.
- **Jeden przerzut w teście.** Karta mówi, że można przerzucić pojedynczą kość; prawo do tego dają cechy „Przerzut do ...”. W teście dozwolony jest jeden przerzut, a karta nie sprawdza, czy cecha go daje: gracz to wie.
- **Ściana „0” kości k10 to 10.** Zasada mówi, że kości, na której wypadło 0, nie można przerzucić; 0 to porażka, jak 10.
- **Kupowanie sukcesu jest po rzucie.** Karta mówi, że Siła Woli kupuje sukces w teście; można to zrobić po zobaczeniu kości. Serwer pilnuje dwóch najwyżej; punkt Siły Woli skreśla gracz, a karta robi to z przycisku.

**Niezbudowane.** Rzut na obrażenia (autor nie mówi, jak liczy się kości obrażeń), pełny atak, szybki atak, unik, kontra, rozbrajanie i reszta zasad ataku jako takich (liczbę kości ustawia gracz), wpływ cech na rzut (przerzuty, dwa sukcesy kupowane punktem Siły Woli dla Autorytetu lub Arsenału Wewnętrznego, brak Siły Woli z bronią palną z wyposażenia), rzut na Inicjatywę, wydawanie doświadczenia.

## Delta Green: sprawdzone ze starterem

Źródłem jest polski starter **Delta Green: Dostęp ograniczony** (52 strony; strona drukowana to strona PDF minus jeden, niżej są drukowane) i oficjalna polska **Karta Agenta** (formularz DD 315). Pełnego podręcznika (*Podręcznik Agenta*) nie było. Angielskie nazwy to standardowe terminy Delta Green, z pamięci: polskie książki ich nie mają.

| Zasada albo fakt | W Erpegowniku | Źródło |
|---|---|---|
| Sześć cech: S, KON, ZR, INT, MOC, CHA, zwykle 3–18; test cechy rzuca się pod cechą ×5; cecha poniżej 9 albo powyżej 12 dostaje adnotację | pola liczbowe z `times: 5` (iloczyn widać obok, a 🎲 rzuca pod nim), pole tekstowe `<id>_note` przy każdej cesze | s. 11 |
| PW = średnia z S i KON zaokrąglona w górę, PSW = MOC, PP = MOC × 5, Punkt Załamania = PP − MOC (przykład: S 12, KON 13, MOC 14 → 13 PW, 14 PSW, 70 PP, PZ 56) | `hp_max`, `wp_max`, `san` (wartość startowa), `bp` (`pow * 4`); bieżące PW i PSW idą za maksimum, dopóki nie wpiszesz liczby | s. 16 |
| Gdy PP spadną do Punktu Załamania, Agent nabawia się zaburzenia, a nowy PZ to aktualne PP − MOC | `bp` gracz wpisuje sam; dymek mówi jak | s. 11, 37 |
| Najwyższe PP to 99 minus Zjawiska Nadnaturalne; terapia przywraca PP do MOC × 5 | `san_max` = `99 - sk_unnatural` | s. 38 |
| Każda Więź zaczyna z wartością CHA; ich liczba zależy od zawodu | tabela `bonds` (nazwa i wartość), wypełniana ręcznie | s. 12, 17 |
| Po trzy okienka przy Przemocy i Bezsilności; krzyżyk przy utracie PP bez niepoczytalności, wymazanie przy niepoczytalności; trzy krzyżyki = adaptacja (Przemoc: −1K6 CHA i tyle samo z każdej Więzi; Bezsilność: −1K6 MOC) | pola `violence_1..3`, `helpless_1..3`; słowo „adaptacja” za okienkami wyróżnia się, gdy wszystkie trzy są zaznaczone; nic nie zmienia się samo | s. 12, 38 |
| 42 umiejętności z wartościami podstawowymi, jak na karcie; Sztuka, Rzemiosło, Wojskowość, Pilotowanie i Nauka mają dziedzinę do wpisania; języki obce i inne umiejętności się dopisuje | pola `skill` z `base`; `named` na tych pięciu; tabela `extra_skills` | karta (s. 13) |
| Test: 1K100, wynik równy wartości albo niższy to sukces; sukces z tą samą cyfrą na obu kościach albo 01 to krytyczny sukces; porażka z tą samą cyfrą na obu kościach albo 00 to krytyczna porażka | `percentileRules: "dg"`, `deltaGreenLevel` w `dice.ts` | s. 33 |
| OP może dać modyfikator −20% albo +20%, w wyjątkowych sytuacjach −40% albo +40% | przyciski modyfikatora na pasku rzutów (po rzucie wraca do 0); wartość z modyfikatorem jest trzymana między 0 a 99 | s. 33 |
| Test Szczęścia to zwykły rzut z szansą 50% | nie ma go na karcie (nie jest wydrukowany); robi to rzut wolnymi kośćmi | s. 33 |
| Zaznacz okienko umiejętności, gdy jej test skończy się porażką; po sesji dodaj 1K4 do każdej zaznaczonej i zmaż zaznaczenia. Zjawiska Nadnaturalne nie mają okienka | `mark` na każdej umiejętności poza `sk_unnatural`; log rzutów proponuje zaznaczenie po porażce; panel rozwoju rzuca 1K4 dla każdej (najwyżej do 99) i czyści zaznaczenia | karta (s. 13) |
| Siła zmienia obrażenia Walki Bez Broni i Broni Białej: −2 przy S 3–4, −1 przy 5–8, +1 przy 13–16, +2 przy 17–18; obrażenia mogą spaść do zera, ale nie niżej | `damage_bonus` = `damage_mod(str)` (moduł reguł `dg`); `MO` w obrażeniach broni jest nim zastępowane. **„Nie niżej niż zero” nie jest pilnowane** przez rzut kośćmi: mówi o tym dymek | s. 35 |
| Walka Bez Broni zadaje 1K4−1 | stały wiersz tabeli broni, `1K4 − 1 + MO` | s. 35 |
| Tabela broni: % umiejętności, zasięg podstawowy, obrażenia, przebicie pancerza, % śmiertelności, promień rażenia, amunicja | tabela `weapons`; rzut na atak i obrażenia | karta (s. 14) |

**Kreator postaci** (2026-12-09, s. 16–19; liczby w bloku `creation` pliku `templates/deltagreen/agent.json`, rachunki w `packages/engine/src/deltagreen.ts`):

| Reguła lub fakt | W Erpegowniku | Strona |
|---|---|---|
| Statystyki pochodzą z jednego z trzech zestawów, każda wartość dla jednej statystyki: 13 13 12 12 11 11, 15 14 12 11 10 10, 17 14 13 10 10 8 | `arrays`; krok *Statystyki* podsuwa tylko wartości jeszcze wolne | 16 |
| Sześć profesji, każda z umiejętnościami i wartościami, niektóre z wyborem jednej z dwóch umiejętności albo specjalizacją do wpisania, oraz z listą, z której wybiera się jeszcze kilka: Antropolog albo Historyk (4 Więzi, wybór 2), Informatyk albo Inżynier (3 Więzi, wybór 4), Agent Federalny (3 Więzi, wybór 1), Lekarz (3 Więzi, wybór 2), Naukowiec (4 Więzi, wybór 3), Żołnierz Sił Specjalnych (2 Więzi, bez wyboru) | `professions` (`skills`, `options`, `choose`, `bonds`); wartość z profesji zastępuje bazową | 17–18 |
| Drugi Język Obcy, druga Nauka albo Rzemiosło, albo umiejętność bez wiersza na karcie trafia do dodatkowych umiejętności | wiersze `extra_skills` z rodzajem (`kinds`, `languageKind`) w kolumnie przedrostka | karta (s. 13) |
| Osiem premii +20% do dowolnych umiejętności, żadna powyżej 80%; nadwyżkę dodaje się do innej umiejętności | `bonus` (`count` 8, `points` 20, `cap` 80); **interpretacja**: kliknięcie dodaje do 20 i nigdy ponad 80, reszta zostaje w puli 160 punktów do rozdania gdzie indziej; w tym kroku można dodać nową umiejętność (język) i ją podnieść; Zjawiska Nadnaturalne nie są tu wykluczone, bo strona ich nie wyklucza | 18 |
| Każda Więź zaczyna od CHA; motywacje się zapisuje | tabela `bonds` dostaje wpisane nazwy i CHA jako wartość | 17 |
| Weteran bierze jedną traumę z przeszłości z tabeli: brutalna przemoc (Okultyzm +10%, −5 PP, −3 CHA i każda Więź −3, przystosowanie do Przemocy), niewola albo uwięzienie (Okultyzm +10%, −5 PP, −3 MOC bez obniżania PP, przystosowanie do Bezsilności), ciężkie przeżycie (Okultyzm +10%, −5 PP, +10% do czterech umiejętności poza Zjawiskami Nadnaturalnymi, jedna Więź znika), rzeczy, o których człowiek nie powinien wiedzieć (Okultyzm +20%, PP mniejsze o MOC, Zjawiska Nadnaturalne +10%, nowy Punkt Załamania, zaburzenie) | `traumas`; Więzi dostają CHA po traumie; wszystkie trzy okienka danego toru są zaznaczone (adaptacja); zaburzenie dostaje linię w `disorders`, której szczegóły ustala OP. **Interpretacja** (strona tego nie mówi): PP liczone z MOC sprzed traumy, Punkt Załamania to końcowe PP minus końcowa MOC; +10% z ciężkiego przeżycia nie jest ograniczane do 80% | 19 |

Kreator zapisuje tylko pola; sama karta się nie zmienia. Strony w jego tekstach to strony drukowane. Nie zbudowane w nim: cecha wyróżniająca jest proponowana, ale nie wymagana, a wiek i pracodawca to wolny tekst.

**Nie zbudowane.** Rzut na Śmiertelność (rzut procentowy pod % śmiertelności; przy porażce obrażenia to suma obu kości liczonych jak K10, s. 35), zasady utraty PP i chronienia ich Siłą Woli kosztem Więzi (s. 36–38), utrata przytomności i test KON przy 2 PW lub mniej (s. 35). Forsowanie rzutu i wydawanie Szczęścia to zasady Zewu Cthulhu i na tej karcie są wyłączone.

## Iron Angels: sprawdzone z podręcznikiem

Iron Angels to wydana polska gra fabularna (z darmowym starterem). Źródłem jest polski podręcznik *Iron Angels: Gra Fabularna* (PDF, styczeń 2026, 77 stron; numery stron PDF są równe drukowanym). Wykorzystano też opublikowane karty postaci i pojazdu (lipiec 2026, z nich jest układ pól) oraz opublikowane zestawienia archetypów, specjalizacji i ról (sierpień 2025 i bez daty). **Gdy podręcznik i zestawienie się różnią, wygrywa podręcznik** (zasada domowa). Polskie nazwy są z podręcznika, angielskie to standardowe terminy. Opisy w etykietach to krótkie streszczenia własnymi słowami.

| Zasada lub fakt | W Erpegowniku | Strona |
|---|---|---|
| Cztery Cechy (Siła, Zręczność, Inteligencja, Empatia), po trzy Umiejętności, do tego jedna Umiejętność Profesjonalna z roli | `templates/ironangels/character.json`, sekcje `attr_*`; Umiejętność Profesjonalna to miejsce przy każdej Cesze (`<str/dex/int/emp>_prof_name` + `_prof`) | 17, 36 |
| Test to pula k6: Cecha + Umiejętność + modyfikatory. Kość daje sukcesy według wyniku: 1-5 żadnego, 6-7 jeden, 8-9 dwa, 10-11 trzy, 12 cztery | `ironangels.ts` (`iaSuccesses`, `rollIronAngels`), rodzaj rzutu `ironangels` w `dice.ts` | 36 |
| Kości Potęgi: test Umiejętności Siły albo Zręczności dostaje Kość Potęgi tej Cechy (k8 albo k10, rzut monetą przy tworzeniu: orzeł k8, reszka k10) | `power_str`, `power_dex`; `iaPool` | 26, 36 |
| Kość Pancerza: w Auronie-7 test Umiejętności z ikoną hełmu (Walka, Wytrzymałość, Impakt, Sprawność, Celność, Percepcja) dostaje k10; Overheat zmienia ją na k12 | przełączniki *W Auronie* (domyślnie włączony) i *Overheat* na pasku rzutów; `armorSkills` | 32-33 |
| Celność i Percepcja dostają Kość Pancerza tylko przy aktywnym HoloComie hełmu (zakłócenia, zdjęty hełm albo brak SkyLinka go wyłączają) | przełącznik *HoloCom* (domyślnie włączony); `holoComSkills` | 32 |
| Cortex: Kość Pancerza także do Oceny sytuacji i Technologii | `upg_cortex`, `cortexSkills` | 34 |
| Rzut na Charyzmę dostaje tyle k6, ile wynosi Poziom Rozpoznawalności (PR) | `recognitionSkills` | 26 |
| Dwa sukcesy lub więcej to Wyczyn: dodatkowy efekt | słowo *Wyczyn* pod rzutem | 37 |
| Forsowanie to jeszcze jeden rzut całą pulą; kosztuje jedno obrażenie fizyczne (Umiejętności Siły i Zręczności) albo psychiczne (Inteligencji i Empatii). Talenty Człowiek-demolka, Brawura, Bystrzacha i Psycholog pozwalają forsować drugi raz | przycisk forsowania w logu zaznacza obrażenie na karcie. Forsowanie **nie ma limitu i nie jest sprawdzane z talentami** (zasada domowa): każde kolejne forsowanie tego samego rzutu ma w logu numer (*Forsowanie nr 2*), więc MG widzi, ile ich było | 37, 44 |
| Obrażenia ataku: pierwszy sukces zadaje Obrażenia Bazowe broni, każdy kolejny to Trafienie Krytyczne, które dodaje Obrażenia Bazowe jeszcze raz, najwyżej trzy | broń wybrana na pasku wysyła swoje Obrażenia Bazowe; log pokazuje *Obrażenia: 8 (Bazowe 2, 3 Trafienia Krytyczne)* albo pudło (`iaAttackDamage`) | 44 |
| Punkty Determinacji (opcjonalne): dwa na sesję; punkt to jeden automatyczny sukces albo przewaga fabularna | `determination` (na start 2, najwyżej 10); przełącznik *Determinacja (n)* dodaje sukces do następnego rzutu i zdejmuje punkt | 28 |
| Doświadczenie: 1 PD za każde *tak* na dziesięć pytań po sesji; poziom Umiejętności kosztuje 5 (po jednym poziomie), nowa Umiejętność 5, Talent 5; wydaje się po ośmiu godzinach odpoczynku albo między sesjami | `xp`, `xp_spent`, `xp_left`; koszty są w podpowiedzi pola | 40 |
| Kontrakty sponsorskie: najwyżej PR × 2 | `contracts_max`, tabela `contracts` (sponsor, warunki) | 26 |
| Rzut Obrony: Punkty Pancerza jako k6 plus k10 (k12 z Overheat); każdy sukces niweluje jedno obrażenie; bez forsowania | przycisk *Rzut Obrony* | 44 |
| Odporność Fizyczna = średnia Siły i Zręczności w górę + PR + 2; Odporność Psychiczna = średnia Inteligencji i Empatii w górę; talenty Twardziel i Niezłomny dodają po jednym, najwyżej trzy razy | `phys_res`, `ment_res` (wzory), `phys_res_bonus`, `ment_res_bonus` | 27 |
| Obrażenia równe Odporności: Przeciążenie (fizyczne) i Załamanie (psychiczne) | ostrzeżenie na pasku rzutów | 45 |
| Rany Krytyczne i Urazy Psychiczne: dojście do Odporności to Próg Krytyczny 0 (Wstrząs fizyczny, Panika); każde kolejne obrażenie to następna Rana albo Uraz. Tabela: 0, 1-2, 3, 4, 5, 6 z czasem do śmierci i konsekwencjami | `phys_crit`, `ment_crit`: Próg liczony jako **liczba obrażeń ponad Odporność** (zob. odczytania); forsowanie ponad Odporność podnosi Próg zamiast zaznaczać kratkę; pasek rzutów pokazuje wiersz tabeli (`iaCriticalRow`) | 45-47 |
| Talent Farciarz: przy Ranie Krytycznej albo Urazie rzuca się 3k6 i najniższy wynik jest Progiem | przycisk *Farciarz (3k6)*, gdy Próg jest pokazany: rzut `dice` z `unit: 'lowest'` | 38 |
| Ścieżka tworzenia w 19 krokach: PR 1-6; dowolny wiek; najwyżej 10 lat służby; imię; Archetyp i jedna Skaza (wylosowana albo wybrana); Specjalizacja i jeden z jej trzech Talentów; Rola i jej Umiejętność Profesjonalna; Punkt Zwrotny; Relacje (Kumpel, Rywal, Wróg, Autorytet); Cel osobisty; moneta na Kości Potęgi; 14 punktów na Cechy (2-4, Cecha Główna Specjalizacji do 5); 13 punktów na Umiejętności i Umiejętność Profesjonalną (trzy Specjalizacji do 4, pozostałe do 2, Profesjonalna co najmniej 2); Odporność; Trigger Hiperdopaminy; wygląd; dane osobowe; uzbrojenie; nazwa SQUADu | kreator `IronAngelsWizard.tsx` (dziewięć kroków w kolejności podręcznika), `creation.ts` `ia*` | 20, 26-27 |
| Umiejętność Profesjonalna roli ma co najmniej 2 z 13 punktów (s. 24: startowo 2) | `professionalMin` 2, `professionalMax` 4 (pozostałe Umiejętności spoza Specjalizacji mają limit 2, więc 4, limit Specjalizacji, to odczytanie) | 24, 27 |
| Trzy role z podręcznika (Anioł Śmierci, Łowca Zdrady, Gladiator) są dla rang 1-2; własną rolę ustala się z MG | `roles[].maxPr` 2: kreator pokazuje je do PR 2; *Własna rola* zawsze | 24-25 |
| Stopnie według PR: podporucznik, porucznik, kapitan, major, pułkownik, generał | `creation.rank.<1-6>`, wpisywane do `rank` | 29 |
| Auron-7: 7 Punktów Pancerza, 3 Punkty Energii, 10 slotów GearPort; tyle Ulepszeń, ile PR: StormCharge, NanoCarbon (+1 Punkt Pancerza), PowerPack (+1 Energii, do trzech razy), CyberWizard, Cortex, Cargo (+3 GearPort) | `armor_max`, `energy_max`, `gearport_max` (wzory), `upg_*` | 26, 32-34 |
| Broń i jej GearPort (granat zajmuje pół slotu; pistolet służbowy Shadow nosi się poza GearPort); uzbrojenie wybiera się dowolnie przed każdą misją | `creation.weapons`, `creation.gear` (dron OWL tylko dla Technika Bojowego); kreator pilnuje GearPort | 27, 48-53 |
| **Pojazdy** (s. 54–59; karta pojazdów z lipca 2026 daje pola: klasa/nazwa, kratki uszkodzeń, SQUAD, załoga, Kadłub, pancerz, Poziom SI x/y, PowerCore, masa, długość, prędkość max., konfiguracja uzbrojenia z nazwą, obr. baz., mod., zasięgiem, cechami) | `templates/ironangels/vehicle.json` (szablon `ironangels-vehicle`, blok `ironangelsVehicle`); jeden pojazd na kartę, rodzaj (ironwing, transporter, inny) do wyboru; kolumny *Szt.* i *Pkt* (punkty Kadłuba) to dodatkowe kolumny aplikacji, na papierze ich nie ma | 54–59 |
| Poziom SI x/y: x to kości k6 testów wykonywanych przez pojazd samodzielnie (Autonomiczny), y to bonusowe kości pilota w Asyście; Manualny to sam pilot | `ai_auto`, `ai_assist`; przycisk *Test SI* rzuca x k6 plus modyfikator broni; pasek podpowiada pilotowi, co dodać na jego karcie | 55, 59 |
| Pancerz: liczba k6 w teście obrony pojazdu (ostrzał, wybuch, kolizja) | przycisk *Obrona pojazdu*: pancerz jako k6, bez Kości Pancerza, bez forsowania | 55 |
| Obrażenia równe Kadłubowi wyłączają pojazd z użytku | `hull_dmg` (kratki do Kadłuba, najwyżej 20); ostrzeżenie na pasku | 55 |
| Pojazd autonomiczny działa na własnej karcie inicjatywy z 3 Punktami Akcji | podpowiedź na pasku rzutów | 55 |
| Naprawy: test Technologii, potem test Sprawności, każdy z 1 sukcesem (Technik Bojowy) albo 2 (pozostali), przywraca 1 punkt Kadłuba; trwa tyle godzin, ile punktów Kadłuba; nieudaną naprawę można powtórzyć z +3. Pełna naprawa odbywa się w dokach | przyciski *Naprawa (1 pkt)* (zdejmuje jedną kratkę `hull_dmg`) i *Dok* (czyści wszystkie kratki i `ai_loss`) | 56 |
| Latanie i katastrofa: rozbicie zadaje każdemu w środku k3 + 1 za każdą strefę wysokości; sukcesy Sprawności je zmniejszają; ocaleni dostają 3 obrażenia psychiczne | `altitude` (strefy); przycisk *Katastrofa* rzuca k3 + strefy jako obrażenia | 58 |
| Pociski zużywają się przy strzale | przycisk *Zużyj 1 szt.* zmniejsza *Szt.* wybranej broni | 58-59 |
| Taranowanie: Obrażenia Bazowe = połowa Kadłuba w górę | `ram_damage` | 55 |
| Forsowanie testu SI (tylko tryb Autonomiczny; dowolnie wiele razy, numerowane) przerzuca pulę i nie zadaje obrażeń; rzuca się dodatkową k6: 1 halucynacje, 2 błąd krytyczny (trwała utrata poziomu SI, −1/−1, do naprawy), 3 glitch, 4–6 w porządku | `strain` `ai` w `ironangels.ts` (`complication`, `iaComplication`); przycisk forsowania w logu; wynik 2 dodaje jeden do `ai_loss` na karcie, a `ai_auto_now` / `ai_assist_now` to cyfry pomniejszone o niego | 56 |
| Ostrzał z pojazdu: Autonomiczny testuje x plus modyfikator broni; Asysta testuje Celność operatora plus y plus modyfikator broni, **bez Kości Pancerza nawet przy aktywnym HoloComie**; Eksplozję pocisku liczy się raz | podpowiedź na pasku | 59 |
| Konfiguracja uzbrojenia: dowolna broń, której łączny koszt nie przekracza punktów Kadłuba; VORTEX i ANATHEMA 3, DRAGON i HELLSTORM 2, każdy pocisk 1; pociski ograniczone do zamontowanych sztuk. Przykład: Goliat (Kadłub 15) z ANATHEMĄ, DRAGONEM, 4 NILFHEIM i 6 RED REDEMPTION | `creation.vehicleWeapons` (`cost`, `rocket`, `fits`), `iavPoints`, `iavProblems`; pasek sumuje kolumnę *Pkt* i ostrzega powyżej Kadłuba | 58 |
| Tabela pojazdów (załoga, Kadłub, pancerz, SI, PowerCore, masa, długość, prędkość) i tabela uzbrojenia pojazdów (obrażenia, mod., zasięg, zgodne pojazdy, cechy) | `creation.models`, `creation.vehicleWeapons` | 58, 59 |
| SQUAD zaczyna z jednym ironwingiem Reaper i jednym Scorpionem albo Goliatem | ★ w kreatorze | 54 |

**Odczytania i zasady domowe** (każde to wartość w szablonie albo krótki kawałek kodu):

1. **Umiejętność Profesjonalna przy tworzeniu** ma co najmniej 2 (s. 27); kreator pozwala do 4.
2. **Role:** trzy role z podręcznika są dla PR 1-2; własna rola zatwierdzona przez MG jest zawsze możliwa.
3. **Forsowanie** nie ma limitu i nie jest sprawdzane z talentami; log je numeruje, decyzja należy do MG.
4. **HoloCom:** osobny przełącznik; bez niego Celność i Percepcja tracą Kość Pancerza (s. 32). Strzał z broni pojazdu w Asyście nigdy jej nie dostaje (s. 59).
5. **Błąd krytyczny (s. 56)** mówi o „trwałej utracie jednego Poziomu SI (−1/−1)” i o „−1 do kolejnych testów w trybie Autonomicznym i Asysty do naprawy”. Odczytane jako jeden skutek: `ai_loss` zabiera po jednej kości z obu cyfr i nic więcej.
6. **Kilka takich samych działek** na pojeździe jest dozwolone w limicie punktów Kadłuba (dwóch członków załogi może strzelać osobno).
7. **Próg Krytyczny** jest liczony jako liczba obrażeń ponad Odporność (0 przy Odporności, potem 1, 2, …); drugie możliwe odczytanie to rzut k6 przy każdej Ranie. Otwarte do decyzji MG.

**Różnice zestawień i podręcznika** (użyta jest wersja z podręcznika): Skaza Mesjasza *Syndrom bohatera* (zestawienia: *Syndrom ocalałego*); Showtime! *raz na sesję* jest tylko w podręczniku; *Urodzony z giwerą* obejmuje w podręczniku broń energetyczną.

**Jeszcze nie zrobione:** stabilizacja i Rzut Ostatniej Szansy jako prowadzony rzut (s. 46–47; to zwykłe testy Medycyny i Wytrzymałości), leczenie w czasie, ruch pojazdu autonomicznego w strefach.

## Fallout 2D20: sprawdzone z podręcznikiem

Źródłem jest polski podręcznik główny gry fabularnej Fallout (wydanie 2 poprawione; numery stron są drukowane, strona PDF jest o dwa wyższa) oraz wydana czterostronicowa karta postaci, człowieka i robota, z której pochodzi układ pól. Polskie nazwy są z podręcznika, angielskie to standardowe terminy z pamięci. Podpowiedzi w etykietach to krótkie streszczenia własnymi słowami projektu.

| Zasada albo fakt | W Erpegowniku | Strona |
|---|---|---|
| Test: 2k20 przeciw sumie atrybutu i umiejętności (próg sukcesu); każda kość równa progowi lub niższa to sukces; test jest zdany, gdy sukcesów jest co najmniej tyle, ile wynosi trudność (0-5); nadwyżka to Punkty Akcji | `rollFallout` w `fallout.ts`, rodzaj żądania `fallout`; pasek rzutów pokazuje próg | 13-14 |
| Do trzech dodatkowych k20 za Punkty Akcji | kontrolka *Kości k20* (2-5) | 15-16 |
| Specjalizacja: kość równa poziomowi umiejętności lub niższa to krytyczny sukces, czyli dwa sukcesy; bez specjalizacji tylko 1 | `<umiejętność>_spec`; `focus` w żądaniu | 14 |
| Wynik 20 to komplikacja; okoliczności mogą poszerzyć zakres | kontrolka *Komplikacja* (20, 19-20, ...) | 14 |
| Punkty Szczęścia = Szczęście; jeden punkt przerzuca jedną k20 albo od jednej do trzech Kości Walki; daną kość przerzuca się raz | kliknij kości w logu, potem *Przerzuć za Szczęście*: serwer rzuca je ponownie, a punkt schodzi z karty. *Przerzuć za darmo* służy przerzutom z profitów | 20-21 |
| Szczęście zamiast atrybutu za punkt (*Czysty fart*) | przełącznik *Szczęście zamiast atrybutu* | 20 |
| Kości Walki: 1 i 2 dają swoją wartość, 3 i 4 nic, 5 i 6 jeden oraz Efekt | `falloutDie`; log liczy obrażenia i Efekty | 29 |
| Większe obrażenia: atak wręcz i rzucany +1 Kość Walki za Punkt Akcji, najwyżej trzy; strzelecki +1 za dodatkowy strzał, do szybkostrzelności | kontrolka przy przycisku obrażeń, z limitem wybranej broni | 29 |
| Dodatkowe Kości Walki wręcz z Siły (7-8: 1, 9-10: 2, od 11: 3), tylko bijatyka i broń biała | `melee_dice` (formuła), pasek dolicza je sam | 49 |
| Lokalizacja trafienia na k20: głowa 1-2, korpus 3-8, ręce 9-11 i 12-14, nogi 15-17 i 18-20; robot ma własne nazwy dla tych samych liczb | przełącznik *Lokalizacja*; `locations: human` albo `robot` | 28, 56 |
| Obrona 1, a od Zwinności 9 równa 2; Inicjatywa = Percepcja + Zwinność; Punkty Zdrowia = Wytrzymałość + Szczęście i jeden za każdy poziom powyżej pierwszego | `defence`, `initiative`, `hp_max` | 48-49 |
| Obrażenia radiacyjne obniżają maksimum Punktów Zdrowia do czasu wyleczenia | `rad`; `hp_now` zaczyna od maksimum bez obrażeń radiacyjnych | 31 |
| Udźwig 150 + 10 × Siła funtów (robot 150); powyżej testy Siły i Zwinności są trudniejsze o 1, a Inicjatywa niższa o 1, i o kolejny 1 za każde 50 funtów; przy dwukrotności udźwigu Inicjatywa wynosi 0 | `carry_max`, `load` (broń i ekwipunek), `overload`; pasek dolicza stopnie do trudności | 48, 56 |
| Doświadczenie do następnego poziomu | `xp_next` | 50 |
| Odporności osobno dla każdej lokalizacji; ubranie i pancerz nie sumują się, liczy się wyższa wartość | kreator wpisuje wyższą wartość każdego rodzaju | 124-132, 146 |
| Tworzenie: pochodzenie; 5 punktów na atrybuty, które zaczynają od 5 (obniżenie do 4 zwraca punkt, najwyżej 10), albo gotowy pakiet 6-6-6-6-6-5-5, 8-7-6-6-5-4-4, 9-8-5-5-5-4-4; trzy specjalizacje na poziomie 2; 9 + Inteligencja punktów, żadna umiejętność powyżej 3; jeden profit; ekwipunek | `FalloutWizard.tsx`, `falloutcreation.ts`, blok `creation` | 51-81 |
| Pochodzenia: Ghul, Mieszkaniec krypty, Ghul z krypty (za zgodą MG), Nowicjusz Bractwa Stali, Ocalały (dwa atuty albo jeden i drugi profit), Supermutant; na karcie robota Pan Złota Rączka | `creation.origins`, `creation.traits` | 52-58 |
| Profity i ich wymagania; kreator proponuje tylko dostępne na 1. poziomie | `creation.perks` (74 dla człowieka) | 60-74 |
| Zestawy startowe, wybory w nich i ilości w Kościach Walki | `creation.kits`; jeden przycisk losuje wszystkie ilości | 76-79 |
| Ekwipunek za każdą specjalizację i tabela 20 cacuszek | `creation.specGear`, `creation.trinkets` | 80 |
| Broń: obrażenia, efekty, cechy, dystans i ciężar | `creation.items` | 95-120 |

**Interpretacje i zasady domowe:**

1. **Przeciążenie** wynosi 1 od pierwszego funta ponad udźwig i rośnie z każdymi pełnymi 50 funtami (50 funtów ponad to już 2). Przy dwukrotności udźwigu podręcznik każe automatycznie nie zdać testów Siły i Zwinności; pasek nie blokuje rzutu.
2. **Ciężar modyfikacji robota** (sensory −5, podgrzewacz −10) czytamy jako zmianę udźwigu. Narzędzia wbudowane w ramiona robota nic nie ważą, a każde ramię z bronią zaczyna z 20 strzałami.
3. **Supermutant** zaczyna od 7 w Sile i Wytrzymałości i może je obniżyć jak każdy; obie dochodzą do 12.
4. **Trzecie ramię** pielęgniarza i superniani może być dowolnym akcesorium z zestawów.
5. **Rzeczy lżejsze niż funt** nie liczą się do ciężaru.
6. **Kreator tworzy postać 1. poziomu.** Start na wyższym poziomie (s. 81) robi się ręcznie na karcie.
7. **Towar handlarza i losowe jedzenie** (tabele ze s. 200-207) losuje się przy stole; karta dostaje wiersz, który o tym mówi.
8. **Profity nie dodają się same do rzutów.** Te, które zmieniają stałą liczbę (Punkty Zdrowia, udźwig, odporności), wlicza kreator; szerszy zakres komplikacji albo darmowy przerzut ustawiasz na pasku.

**Czego nie ma:** wydawania doświadczenia krok po kroku, kar za rany, głodu i zmęczenia, pancerza wspomaganego, osad.

## Jak sprawdzono kości

Zanim napisano kod kości, przeprowadzono audyt bota kostkowego grupy (`ganz-graf-dice-roller`). Bierze on liczby z modułu `random` Pythona (Mersenne Twister zasiany przez system operacyjny), nigdy nie zasiewa go ręcznie, a każdą kość robi przez `randint`, który odrzuca losowania faworyzujące małe wyniki zamiast składać je modulo. Puszczono go na milionie rzutów na test: k2 do k1000, sumy dwóch kości, pary kolejnych rzutów, kości eksplodujące, tabela dzikiej magii bez powtórzeń. Każdy test chi-kwadrat przeszedł (27 z 27), a dwanaście świeżych startów dało dwanaście różnych ciągów. Limity liczby kości i rerolli też trzymają. Jedna rzecz nie jest idealna i nie została skopiowana: Mersenne Twister nie jest generatorem kryptograficznym.

Erpegownik używa tej samej metody na mocniejszym źródle: `crypto.getRandomValues` (generator systemu operacyjnego, w przeglądarce i na serwerze), z odrzucaniem losowań ([packages/engine/src/dice.ts](../../packages/engine/src/dice.ts)). Testy ([dice.test.ts](../../packages/engine/test/dice.test.ts)) sprawdzają na prawdziwym generatorze: samo odrzucanie na źródle z zapowiedzianymi wartościami; równomierność k2…k1000; niezależność kolejnych rzutów; rozkład rzutu procentowego oraz szanse 75% i 25%, jakie daje kość premiowa lub karna przy wartości 50; dwumianowy kształt puli i średnią ponownych rzutów specjalizacji. Test kontrolny pokazuje, że ta sama kontrola wykrywa generator składający bajt modulo. Ponieważ testy używają prawdziwej losowości, próg to p > 10⁻⁶ (fałszywy alarm raz na milion przebiegów); odchylenie rzędu ułamka procenta jest daleko poniżej. To kontrola statystyczna, nie certyfikat.
