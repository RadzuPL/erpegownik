# Eksport, import i druk karty

🇬🇧 [English version](../en/export.md)

Kartę można też wydrukować albo zapisać jako PDF (zobacz [PDF do druku](#pdf-do-druku)). Można ją zapisać do pliku i później wczytać z powrotem: jako kopię zapasową jednej postaci, żeby przenieść ją do innego Erpegownika albo komuś przekazać (do kopii w obrębie jednego serwera krócej jest użyć **Wyślij kopię**, zobacz [karty i kampanie](characters.md)).

## Jak

- **Eksport:** na stronie **Moje karty** naciśnij **Eksport** przy karcie. Zaznacz **Dołącz notatki z sesji**, jeśli notatki też mają trafić do pliku, i naciśnij **Pobierz plik**. Plik nazywa się od postaci (`Harvey Walters.erpegownik.json`; z nazwy znikają znaki diakrytyczne).
- **Import:** na stronie **Moje karty** naciśnij **Importuj z pliku** i wybierz taki plik. Na liście pojawi się **nowa** karta. Import nigdy nie zmienia ani nie zastępuje istniejącej karty, także tej, z której plik pochodzi, więc wczytanie pliku dwa razy daje dwie karty.

Eksportować może tylko właściciel karty (administrator i MG mogą kartę czytać, ale nie eksportować: notatki należą wyłącznie do właściciela).

## Co jest w pliku

| W pliku | Poza plikiem |
|---|---|
| Nazwa karty i jej rodzaj (system, wersja karty) | Dokąd idą rzuty (serwer i kanał Discorda): to sprawa serwera, więc zaimportowana karta rzuca w przeglądarce, dopóki nie wybierzesz kanału w jej zakładce **Ustawienia** |
| Wpisane wartości (tylko te: wartości pochodne liczą się od nowa) | Kto jest właścicielem, adres e-mail, id, kampanie, tagi |
| Reguły opcjonalne karty (wydawanie Szczęścia, ile kości premiowych i karnych, wybuchające dziesiątki) | Log rzutów (żyje w przeglądarce) |
| Obrazek postaci | |
| Notatki z sesji, tylko gdy zaznaczono **Dołącz notatki z sesji** (z datami) | |

Plik z notatkami wstawia je do nowej karty przy imporcie. Plik bez notatek daje kartę bez notatek.

## Co sprawdza import

Plik jest czytany tak surowo jak zapis. Jeśli cokolwiek jest nie tak, **nic** się nie importuje (nie ma pół karty):

| Komunikat | Przyczyna |
|---|---|
| To nie jest plik karty z Erpegownika. | To nie JSON albo plik innego rodzaju. |
| Ten plik zapisała nowsza wersja Erpegownika, której ta wersja nie rozumie. | Układ pliku (`formatVersion`) jest nowszy, niż zna ta aplikacja. Zaktualizuj aplikację. |
| Ten serwer nie ma karty (szablonu), z której pochodzi plik. | System nie jest tu zainstalowany. |
| Plik pochodzi z nowszej wersji karty, niż ta zainstalowana na serwerze. | Układ karty w pliku (`template.version`) jest nowszy od zainstalowanego; import mógłby po cichu zgubić pola. Zaktualizuj aplikację. |
| W pliku są wartości, które nie pasują do karty. | Wartość złego typu albo spoza zakresu. |
| To nie jest poprawny obrazek. / Obsługiwane są PNG, JPEG i WebP. | Obrazek w pliku jest uszkodzony albo innego typu (sprawdza się go jak wgrany: najwyżej 300 KB, nigdy SVG). |
| Tytuł może mieć najwyżej 100 znaków, a notatka 50 000. | Notatka jest za długa albo notatek jest więcej niż 300. |
| Osiągnięto limit kart. | Konto ma już 200 kart. |
| Plik jest za duży. | Ponad 16 MB. |

To, czego nie ma na liście powyżej (id, właściciel, ustawienia Discorda), jest ignorowane. Można zaimportować najwyżej 30 plików na minutę.

## Plik

Plik JSON. Starsza karta i starszy plik pozostają czytelne: numer układu `formatVersion` podnosi się tylko wtedy, gdy starszy czytnik źle by plik zrozumiał.

```json
{
  "format": "erpegownik-card",
  "formatVersion": 1,
  "exportedAt": "2026-11-03T10:00:00.000Z",
  "app": "0.7.5",
  "template": { "id": "coc7-modern", "version": 1 },
  "name": "Harvey Walters",
  "values": { "name": "Harvey Walters", "str": 50 },
  "rules": { "spendLuck": true, "maxDice": 1, "explodeTens": false },
  "picture": { "mime": "image/png", "data": "<base64>" },
  "notes": [
    { "title": "2026-11-09", "body": "…", "createdAt": "2026-11-09T19:00:00.000Z", "updatedAt": "2026-11-09T21:30:00.000Z" }
  ]
}
```

`picture` nie ma, gdy karta nie ma obrazka, a `notes`, gdy notatek nie eksportowano (od najnowszej). `name` i `app` są dla ludzi: nazwa nowej karty liczy się z `values`. Id pól w `values` to id z szablonu ([szablony](templates.md)).

## PDF do druku

Na stronie **Moje karty** naciśnij **Eksport** przy karcie, potem **PDF do druku** (otwarta karta ma link **Wydruk** na górze zakładki **Ustawienia**). Wersja do druku otwiera się w nowej karcie przeglądarki i samo otwiera się okno drukowania. Wybierz drukarkę **Zapisz jako PDF** (albo prawdziwą), papier **A4**, a **Nagłówki i stopki** zostaw wyłączone. Jeśli wcześniej zaznaczysz **Dołącz notatki z sesji**, notatki znajdą się na końcu wydruku.

Jaki jest wydruk:

- Każda sekcja każdej zakładki, jedna po drugiej, w dwóch kolumnach. Bez tła, bez kolorów, bez przycisków: tylko słowa, liczby i cienkie linie, więc drukuje się tanio i czytelnie.
- Sekcja nie jest rozdzierana między dwie kolumny ani dwie strony (chyba że jest wyższa niż cała kolumna). Długie listy (umiejętności, zdolności w kropkach) i szerokie tabele (broń) zajmują całą szerokość strony.
- To, co puste, zostaje pustym polem lub linią do dopisania ręcznie, a każda tabela ma dwa puste wiersze. Pola do zaznaczania z fazy rozwoju drukują się jako puste lub zaznaczone kwadraty.
- Obrazek, log rzutów i zakładka **Ustawienia** nie są drukowane. Język jest taki, na jaki przełączona jest aplikacja.
- Wydrukować może każdy, kto może otworzyć kartę (administrator albo MG też); notatki drukują się tylko właścicielowi.

Na przykładach z repozytorium karta Maga zajmuje jedną stronę, a Zewu Cthulhu dwie (druga to głównie teksty historii).

Dlaczego własny druk przeglądarki, a nie PDF robiony przez serwer: układ jest taki sam dla każdego systemu, który kiedyś dojdzie (powstaje z szablonu, tak jak karta), nie trzeba dodatkowej biblioteki, a polskie litery biorą się z czcionek systemu. Cena to jeden dodatkowy wybór w oknie drukowania. Gdyby kiedyś był potrzebny przycisk, który pobiera gotowy PDF bez okna, serwer potrzebowałby biblioteki do PDF i czcionki.

## Dla developerów

- `GET /api/characters/:id/export` (tylko właściciel; `?notes=1` dodaje notatki) odpowiada plikiem i `Content-Disposition: attachment`.
- `POST /api/characters/import` przyjmuje plik jako ciało JSON i odpowiada `201 { character, notes }` z nową kartą. Limit ciała to 16 MB (każde inne żądanie: 1 MB).
- Wersja do druku to trasa `/c/:id/print` (`?notes=1` dodaje notatki, `?auto=1` samo otwiera okno drukowania), rysowana przez `apps/web/src/sheet/print.tsx` z szablonu tym samym `CardEvaluator` co karta; jej style to reguły `.p-*` na końcu `styles.css` (kolumny CSS, `break-inside: avoid`, `@page` A4 z marginesem 8 mm). Zestaw przeglądarkowy: `scripts/e2e/print.cjs`.
- Układ jest opisany i sprawdzany w `packages/engine/src/cardfile.ts` (`makeCardFile`, `parseCardFile`); trasy są w `apps/server/src/routes/characters.ts`; testy: `apps/server/test/export.test.ts`, `packages/engine/test/cardfile.test.ts`.
