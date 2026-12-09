# Szybki start i konfiguracja

🇬🇧 [English version](../en/configuration.md)

## Szybki start

Unraid (krok po kroku): [deployment.md](deployment.md) · szablon: [unraid/erpegownik.xml](../../unraid/erpegownik.xml)

Dowolny host z Dockerem:

```bash
docker run -d --name erpegownik --restart unless-stopped -p 3000:3000 -v /mnt/cache/appdata/erpegownik:/data -e BASE_URL=https://erpegownik.example.com -e ADMIN_EMAIL=you@example.com -e ADMIN_PASSWORD='change-me-please-123' -e TRUST_PROXY=true ghcr.io/radzupl/erpegownik:latest
```

Otwórz adres, zaloguj się kontem admina i gotowe. Bez zmiennych `SMTP_*` poczta jest wyłączona, a nowe konta aktywujesz sam na stronie **Użytkownicy** (konto założone przyciskiem Google jest aktywne od razu: adres potwierdziło Google).

## Konfiguracja

| Zmienna | Domyślnie | Znaczenie |
|---|---|---|
| `BASE_URL` | `http://localhost:3000` | Publiczny adres, bez ukośnika na końcu. Trafia do linków w mailach; `https://` włącza flagę `Secure` ciasteczka. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | – | Konto admina tworzone (lub awansowane) przy starcie. Hasło jest używane tylko, gdy konta jeszcze nie ma (min. 10 znaków). |
| `REGISTRATION_ENABLED` | `true` | `false` zamyka publiczną rejestrację. |
| `TRUST_PROXY` | `false` (`true` w szablonie Unraid) | Adres IP gościa z `CF-Connecting-IP` / `X-Forwarded-For`. Potrzebne za Cloudflare lub innym proxy; inaczej wszyscy goście dzielą jeden limit zapytań. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | – | Poczta. Pusty `SMTP_HOST` = poczta wyłączona. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | – | Opcjonalnie: klient OAuth Google. Oba razem dodają przycisk **Zaloguj się przez Google** (sama jedna jest ignorowana z ostrzeżeniem). Ustawienie: [deployment.md](deployment.md#logowanie-przez-google). |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | – | Opcjonalnie: ustawienia OAuth2 aplikacji Discorda. Oba razem dodają przycisk **Zaloguj się przez Discorda** (sam jeden jest ignorowany z ostrzeżeniem). Ustawienie: [deployment.md](deployment.md#logowanie-przez-discorda). W tej samej aplikacji Discorda działa też bot do rzutów (następny wiersz); `DISCORD_CLIENT_ID` jest wtedy wspólne, a strona Ustawienia pokazuje na jego podstawie link dodający bota do serwera. |
| `DISCORD_BOT_TOKEN` | – | Opcjonalnie: token **bota** tej samej aplikacji Discorda (nie klucz tajny OAuth2). Z nim rzuty karty postaci mogą trafiać na kanał Discorda; puste = rzuty zostają w przeglądarce. Ustawienie: [deployment.md](deployment.md#bot-do-rzutów-na-discordzie). |
| `PORT`, `HOST` | `3000`, `0.0.0.0` | Adres nasłuchu. |
| `WEB_DIR` | `/app/dist/web` w obrazie | Zbudowana aplikacja webowa. Nie do zmiany. |
| `TEMPLATES_DIR` | `/app/templates` w obrazie | Folder z systemami gier i ich kartami ([templates.md](templates.md)). Podmontuj własny, żeby dodać system bez przebudowy obrazu. |
| `APP_VERSION` | ustawia build | Widoczna w stopce strony i w `/api/health`. |
| `DATA_DIR` | `/data` w obrazie | Folder z bazą SQLite. |
| `UPDATE_CHECK` | `true` | Czy serwer może zapytać GitHuba, czy jest nowsze wydanie (kafelek *Wersja* na stronie Ustawienia administratora; pierwsze sprawdzenie 30 sekund po starcie, potem co 6 godzin i przycisk *Sprawdź teraz*). Jedno anonimowe zapytanie do `https://api.github.com/repos/RadzuPL/erpegownik/releases/latest`; nic się nie pobiera ani nie instaluje, a GitHub widzi tylko adres serwera. `false` wyłącza sprawdzanie; wersja bez numeru wydania (`dev`) nigdy nie pyta. |
| `SESSION_DAYS` | `30` | Ważność logowania. |
| `OPERATOR_NAME`, `CONTACT_EMAIL` | – | Opcjonalnie: kto prowadzi tę instancję i adres do pytań o dane osobowe. Widać je w Polityce prywatności (`/privacy`) i w Regulaminie (`/terms`); puste = strony informują, że administrator jeszcze ich nie podał. Ustaw oba, zanim otworzysz instancję dla obcych ludzi. |
| `PRIVACY_PROXY`, `PRIVACY_MAIL` | `cloudflare`, `google` | Usługi wymienione w polityce prywatności (`/privacy`, sekcja 4) jako podmioty przetwarzające: proxy, przez które idzie ruch, i serwer poczty. `cloudflare` i `google` dają pełne zdanie o Cloudflare (tunel i domena) i SMTP Google, `none` pomija pozycję, a każda inna wartość to nazwa dostawcy (najwyżej 80 znaków) wstawiana do ogólnego zdania, np. `PRIVACY_PROXY=nginx` albo `PRIVACY_MAIL=Mailgun`. Logowanie przez Google i Discorda jest opisane zawsze, osobno. |
| `PUID`, `PGID` | `99`, `100` | Właściciel plików w `/data` (nobody:users z Unraida). Kontener startuje jako root tylko po to, by to ustawić, potem zrzuca uprawnienia. |
