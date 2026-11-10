# Chronomancer: model danych

SQLite (`node:sqlite`), migracje jako kolejne wpisy w `MIGRATIONS` (`apps/server/src/db.ts`), nigdy edycja starego wpisu. Daty są zapisywane tak, jak je wpisał użytkownik (`YYYY-MM-DD` i `HH:MM`, czas lokalny), bez stref czasowych. Dla ekipy w jednym kraju to wystarcza; ankiety terminów z etapu 2 przyjmą to samo założenie.

Zasada nadrzędna: **uczestnik to konto albo wpis ręczny**. Dzięki temu da się zapisać sesję z kimś, kto nie ma konta, a później podpiąć konto bez przebudowy.

## Tabele etapu 1

- `users`, `sessions` (logowania), `tokens`, `identities`: konta, logowanie, aktywacja, reset hasła, Google. Jak w Charmancerze.
- `systems`: `id`, `name`, `created_by` (NULL = system wspólny, inaczej prywatny dla autora, który może go przemianować i usunąć).
- `campaigns`: `id`, `owner_id`, `name`, `system_id`, `description`, `status` (`active`, `paused`, `finished`), `visibility`, `created_at`.
- `campaign_members`: `campaign_id`, `user_id` (NULL dla wpisu ręcznego), `name` (dla wpisu ręcznego), `role` (`player`, `gm`). Właściciel ma zawsze własny wiersz.
- `sessions_log`: sesja. `id`, `owner_id`, `campaign_id` (NULL = sesja jednorazowa), `system_id` (gdy kampania ma system, wygrywa jej system i jest z nim zsynchronizowany), `date`, `time`, `duration_min`, `status` (`planned`, `played`, `cancelled`), `title`, `description`, `visibility` (`private`, `link`, `friends`, `public`), `capacity` (NULL = bez limitu), `created_at`.
- `session_participants`: `session_id`, `user_id` / `name` (jak wyżej), `role` (`player`, `gm`). Właściciel ma zawsze własny wiersz; statystyki liczą sesje, w których użytkownik ma taki wiersz.
- `busy_slots`: `id`, `user_id`, `date`, `from_time`, `to_time` (NULL = cały dzień). Bez opisu, żeby nie trzymać niczego ponad to, co potrzebne.

## Dokładane w kolejnych etapach (bez przebudowy)

- Etap 2: `invites` (link do kampanii), `polls`, `poll_options`, `poll_votes` (`user_id` albo `guest_name` + `guest_token_hash`), `announcements`, `notifications` (z polem `channel`).
- Etap 3: `session_signups` (miejsca, lista rezerwowa).
- Etap 4: `friendships`, pole `profiles.searchable`.

## Usuwanie konta

Konto użytkownika jest usuwane, a wszystko, co należy tylko do niego (kampanie i sesje bez innych kont, zajęte terminy, logowania), znika. Wiersze uczestnictwa w cudzych kampaniach i sesjach zostają jako anonimowe: `user_id` przechodzi w NULL, a `name` w „usunięty użytkownik". Kampania, której właścicielem był usuwany użytkownik i która ma innych członków z kontami, przechodzi na pierwszego z nich (etap 2). W etapie 1 uczestnicy są wpisami ręcznymi, więc usunięcie konta usuwa wszystko, co użytkownik wpisał.

## Statystyki

Liczone na żądanie zapytaniami SQL po `session_participants` użytkownika dla sesji ze statusem `played` w wybranym roku. Nic nie jest zapisywane osobno, więc poprawka danych poprawia też statystyki.
