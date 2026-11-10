# Podsumowanie projektu: jak zacząć nową sesję

🇬🇧 [English version](../en/handover.md)

## Czym jest

Chronomancer to self-hostowany dziennik sesji RPG: użytkownik prowadzi swoje sesje i kampanie, wewnętrzny kalendarz z zajętymi terminami i dostaje statystyki roczne (sesje, godziny, systemy, kampanie, średnie). To rodzeństwo Charmancera (ten sam stos, wygląd i wdrożenie). Pomysł, etapy i model danych są w [concept.md](concept.md), [roadmap.md](roadmap.md) i [data-model.md](data-model.md).

## Gdzie co jest

| Co | Gdzie |
|---|---|
| Baza, migracje (tylko dopisywane) | `apps/server/src/db.ts` |
| Trasy: dziennik (systemy, kampanie, sesje) | `apps/server/src/routes/diary.ts` |
| Trasy: zajęte terminy, statystyki | `apps/server/src/routes/calendar.ts`, `stats.ts` |
| Konta, usuwanie konta, Google | `apps/server/src/routes/auth.ts`, `google.ts` |
| Sprawdzanie wejścia | `apps/server/src/validate.ts` |
| Strony i wspólne elementy UI | `apps/web/src/pages/`, `apps/web/src/ui.tsx` |
| Teksty (PL i EN, zgodność pilnuje TypeScript) | `apps/web/src/i18n.tsx` |
| Kolory (zmienne w zestawie ciemnym i jasnym) | `apps/web/src/styles.css` |

## Jak to działa, w skrócie

- Daty i godziny są trzymane tak, jak wpisano (`RRRR-MM-DD`, `GG:MM`), bez stref czasowych: sesja o 18:00 jest o 18:00 dla wszystkich.
- Uczestnik sesji lub kampanii to konto **albo** imię wpisane ręcznie (`user_id` puste); właściciel zawsze ma własny wiersz uczestnika. Na tym budują kolejne etapy.
- Statystyki liczą się na żądanie z odbytych sesji użytkownika; nic nie jest przechowywane.
- Cudze dane zawsze odpowiadają 404, nigdy 403. Wszystko, co zapisuje, przechodzi przez sprawdzanie właściciela w `diary.ts`.
- Usunięcie konta kasuje własne dane użytkownika, a we współdzielonych zamienia go na `deleted user`.
- **Każde konto ma własną listę systemów** (`systems.created_by`); wspólnej listy nie ma. Nowe konto zaczyna bez systemów i dodaje je przy tworzeniu kampanii lub sesji albo na `/systems`, gdzie też je przemianowuje i usuwa (`POST`/`PUT`/`DELETE /api/systems`); system w użyciu nie da się usunąć. Nazwy są unikalne w obrębie jednej listy, bez rozróżniania wielkości liter; dwie osoby mogą mieć „D&D 5e”. Migracja 4 usunęła listę startową: kto używał któregoś z jej systemów, dostał własną kopię. Klucz kanoniczny do powiązania systemu z szablonem Charmancera można dodać później jako kolumnę, która może być pusta, bez zmian w istniejących danych.
- **Sesja kampanii, która ma system, zawsze ma ten system.** System efektywny to `COALESCE(campaign.system_id, session.system_id)` (lista, filtry, statystyki); serwer wymusza go przy tworzeniu i zmianie, zmiana systemu kampanii kopiuje go do jej sesji, a migracja 3 naprawiła wiersze sprzed zmiany. Własny system wybiera tylko sesja jednorazowa albo sesja kampanii bez systemu, a formularz pokazuje system kampanii tylko do odczytu.
- Godziny wybiera się co 5 minut (`step=300` w każdym polu godziny); serwer nadal przyjmuje dowolne `HH:MM`.
- Sesja nazywa się wszędzie **„Kampania: Sesja”** (`sessionName` w `ui.tsx`: listy, komórki kalendarza); bez tytułu jest tylko kampania, jednorazówka ma tylko tytuł, a bez niego *Jednorazówka*. Linia pod nazwą to system, czas trwania i liczba osób.
- Akcent to przygaszony żółty: `--accent` i `--accent-text` w obu zestawach kolorów. Kolor wchodzi jako zmienna, nigdy jako hex w regule.
- Bez skryptów i stylów inline (CSP to `script-src 'self'`); motyw to `public/theme.js`.

## Co jest zrobione

Etap 1 z [roadmapy](roadmap.md): konta (e-mail, Google), dziennik, kalendarz z zajętymi terminami, statystyki, usuwanie konta, strony administratora, PL/EN, jasny i ciemny motyw, obraz, szablon Unraida, dokumentacja.

## Niesprawdzone z piaskownicy

Prawdziwy host Dockera, prawdziwy Unraid, prawdziwy serwer SMTP, prawdziwy Google i prawdziwy tunel Cloudflare są poza zasięgiem piaskownicy, w której powstaje kod. Kod poczty i Google jest wspólny z Charmancerem, gdzie oba sprawdzono 2026-11-03; w samym Chronomancerze działały tylko na atrapach. Te rzeczy testuje opiekun i zgłasza wyniki.

## Sprawdzanie zmiany

```
npm test
```

```
npm run typecheck -w @chronomancer/server
```

```
node scripts/build.mjs
```

Części webowej nie da się sprawdzić typami w piaskownicy bez typów Reacta: sprawdzają ją build i `bash scripts/e2e/run.sh` (obejrzyj zrzuty). Zobacz [testing.md](testing.md).

## Wydania

Każdy push do `main` to wydanie; łącz powiązane prace w jeden push. Szczegóły: [releases.md](releases.md).

## Dalej

Etap 2 z [roadmapy](roadmap.md): kampanie z grupą (zaproszenia linkiem, ankiety terminów z głosowaniem gości, zapowiedzi, powiadomienia w aplikacji).
