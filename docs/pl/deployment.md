# Wdrożenie

🇬🇧 [English version](../en/deployment.md)

Erpegownik to jeden kontener i jeden folder z danymi (baza SQLite). Obraz buduje automatycznie GitHub Actions i publikuje w GitHub Container Registry:

https://github.com/RadzuPL/erpegownik/pkgs/container/erpegownik

Obraz jest publiczny (repozytorium na razie jest prywatne), więc Unraid pobiera go bez logowania.

## Unraid

Kroki korzystają z zakładki **Docker** i gotowego szablonu [unraid/erpegownik.xml](../../unraid/erpegownik.xml).

### 1. Utwórz plik szablonu

Otwórz terminal Unraida, wklej cały poniższy blok i naciśnij Enter. Polecenie tworzy plik `/boot/config/plugins/dockerMan/templates-user/my-erpegownik.xml` (o treści takiej samej jak [unraid/erpegownik.xml](../../unraid/erpegownik.xml)). **Tylko przy pierwszej instalacji**: jeśli kontener z tego szablonu już istnieje, polecenie nadpisze jego szablon i wszystkie zapisane w nim wartości; nowe zmienne do istniejącego kontenera dopisz według *Dopisywanie zmiennych do istniejącego kontenera* poniżej.

```bash
mkdir -p /boot/config/plugins/dockerMan/templates-user && cat > /boot/config/plugins/dockerMan/templates-user/my-erpegownik.xml <<'EOF'
<?xml version="1.0"?>
<Container version="2">
  <Name>erpegownik</Name>
  <Repository>ghcr.io/radzupl/erpegownik:latest</Repository>
  <Registry>https://github.com/RadzuPL/erpegownik/pkgs/container/erpegownik</Registry>
  <Network>bridge</Network>
  <MyIP/>
  <Shell>sh</Shell>
  <Privileged>false</Privileged>
  <Support>https://github.com/RadzuPL/erpegownik/issues</Support>
  <Project>https://github.com/RadzuPL/erpegownik</Project>
  <Overview>Erpegownik – self-hosted toolkit for tabletop RPG groups: a diary of sessions and campaigns, an internal calendar with busy times, date polls, open sign-ups, yearly statistics, and character sheets (Call of Cthulhu 7th ed., Mage: The Ascension) with a dice roller that can post rolls to Discord. Accounts with e-mail confirmation, Google or Discord sign-in, PL/EN switch. / Self-hostowany zestaw narzędzi dla grup RPG: dziennik sesji i kampanii, wewnętrzny kalendarz z zajętymi terminami, ankiety terminów, otwarte zapisy, statystyki roczne oraz karty postaci (Zew Cthulhu 7. edycja, Mag: Wstąpienie) z rzutami kośćmi, które potrafią trafiać na Discorda. Konta z potwierdzeniem e-mail lub logowaniem przez Google albo Discorda, przełącznik PL/EN.</Overview>
  <Category>Tools:</Category>
  <WebUI>http://[IP]:[PORT:3000]/</WebUI>
  <TemplateURL>https://raw.githubusercontent.com/RadzuPL/erpegownik/main/unraid/erpegownik.xml</TemplateURL>
  <Icon>https://raw.githubusercontent.com/RadzuPL/erpegownik/main/unraid/icon.svg</Icon>
  <ExtraParams/>
  <PostArgs/>
  <CPUset/>
  <DateInstalled/>
  <DonateText/>
  <DonateLink/>
  <Requires/>
  <Config Name="WebUI Port" Target="3000" Default="3000" Mode="tcp" Description="Port of the web interface." Type="Port" Display="always" Required="true" Mask="false">3000</Config>
  <Config Name="Data" Target="/data" Default="/mnt/nvme/appdata/erpegownik" Mode="rw" Description="SQLite database. Use a direct pool path (not /mnt/user)." Type="Path" Display="always" Required="true" Mask="false">/mnt/nvme/appdata/erpegownik</Config>
  <Config Name="Public URL" Target="BASE_URL" Default="https://erpegownik.example.com" Mode="" Description="Address users open in the browser, WITHOUT a trailing slash. Used in e-mail links and for the cookie Secure flag (https)." Type="Variable" Display="always" Required="true" Mask="false">https://erpegownik.example.com</Config>
  <Config Name="Admin e-mail" Target="ADMIN_EMAIL" Default="" Mode="" Description="Account that is created (or promoted to administrator) at start." Type="Variable" Display="always" Required="true" Mask="false"/>
  <Config Name="Admin password" Target="ADMIN_PASSWORD" Default="" Mode="" Description="Password for a NEW admin account (at least 10 characters). An existing account's password is never overwritten. Can be removed from the template after the first start." Type="Variable" Display="always" Required="true" Mask="true"/>
  <Config Name="Open registration" Target="REGISTRATION_ENABLED" Default="true" Mode="" Description="true = anyone can create an account (it still has to be activated by e-mail link or by an admin). false = only admins' accounts." Type="Variable" Display="always" Required="false" Mask="false">true</Config>
  <Config Name="Behind a reverse proxy" Target="TRUST_PROXY" Default="true" Mode="" Description="true = read the visitor IP from CF-Connecting-IP / X-Forwarded-For (needed behind Cloudflare, a tunnel or a proxy, otherwise all visitors share one rate limit). Set false only if the container is reachable directly." Type="Variable" Display="always" Required="false" Mask="false">true</Config>
  <Config Name="SMTP host" Target="SMTP_HOST" Default="" Mode="" Description="Leave empty to switch e-mail off: accounts are then activated by an admin from the Users page." Type="Variable" Display="advanced" Required="false" Mask="false"/>
  <Config Name="SMTP port" Target="SMTP_PORT" Default="587" Mode="" Description="587 (STARTTLS) or 465 (TLS)." Type="Variable" Display="advanced" Required="false" Mask="false">587</Config>
  <Config Name="SMTP TLS from start" Target="SMTP_SECURE" Default="" Mode="" Description="true for port 465. Empty = automatic (true only for 465)." Type="Variable" Display="advanced" Required="false" Mask="false"/>
  <Config Name="SMTP user" Target="SMTP_USER" Default="" Mode="" Description="" Type="Variable" Display="advanced" Required="false" Mask="false"/>
  <Config Name="SMTP password" Target="SMTP_PASS" Default="" Mode="" Description="" Type="Variable" Display="advanced" Required="false" Mask="true"/>
  <Config Name="SMTP sender" Target="SMTP_FROM" Default="" Mode="" Description='Sender shown in e-mails, e.g. Erpegownik &lt;no-reply@example.com&gt;. Empty = SMTP user.' Type="Variable" Display="advanced" Required="false" Mask="false"/>
  <Config Name="Google client ID" Target="GOOGLE_CLIENT_ID" Default="" Mode="" Description="Optional. Client ID of the Google OAuth client (it ends with .apps.googleusercontent.com). Together with the secret it adds the Sign in with Google button. Setup: docs/en/deployment.md, section Sign in with Google." Type="Variable" Display="always" Required="false" Mask="false"/>
  <Config Name="Google client secret" Target="GOOGLE_CLIENT_SECRET" Default="" Mode="" Description="Optional. Client secret of the same Google OAuth client. Both fields must be filled in, otherwise the button stays off." Type="Variable" Display="always" Required="false" Mask="true"/>
  <Config Name="Discord client ID" Target="DISCORD_CLIENT_ID" Default="" Mode="" Description="Optional. Application ID of the Discord application (Developer Portal, OAuth2, Client ID). Together with the secret it adds the Sign in with Discord button. Setup: docs/en/deployment.md, section Sign in with Discord." Type="Variable" Display="always" Required="false" Mask="false"/>
  <Config Name="Discord client secret" Target="DISCORD_CLIENT_SECRET" Default="" Mode="" Description="Optional. Client secret of the same Discord application. Both fields must be filled in, otherwise the button stays off." Type="Variable" Display="always" Required="false" Mask="true"/>
  <Config Name="Discord bot token" Target="DISCORD_BOT_TOKEN" Default="" Mode="" Description="Optional. Token of the bot of the same Discord application (Developer Portal, Bot, Reset Token): it posts the rolls of a character sheet to a Discord channel. NOT the OAuth2 client secret. Without it the rolls stay in the browser. Setup: docs/en/deployment.md, section Dice bot on Discord." Type="Variable" Display="always" Required="false" Mask="true"/>
  <Config Name="Operator name" Target="OPERATOR_NAME" Default="" Mode="" Description="Optional. Who runs this instance (a name or a company): shown on the privacy policy and the terms pages as the data controller." Type="Variable" Display="advanced" Required="false" Mask="false"></Config>
  <Config Name="Contact e-mail" Target="CONTACT_EMAIL" Default="" Mode="" Description="Optional. Address for questions about personal data and the service: shown on the privacy policy and the terms pages." Type="Variable" Display="advanced" Required="false" Mask="false"></Config>
  <Config Name="Update check" Target="UPDATE_CHECK" Default="true" Mode="" Description="The Settings page of an administrator asks GitHub (anonymously, from this server) whether a newer release exists. Nothing is downloaded or installed. Set to false to switch it off." Type="Variable" Display="advanced" Required="false" Mask="false">true</Config>
  <Config Name="Session length (days)" Target="SESSION_DAYS" Default="30" Mode="" Description="How long a login stays valid." Type="Variable" Display="advanced" Required="false" Mask="false">30</Config>
  <Config Name="User ID (PUID)" Target="PUID" Default="99" Mode="" Description="Owner of the files in /data (99 = nobody on Unraid)." Type="Variable" Display="advanced" Required="false" Mask="false">99</Config>
  <Config Name="Group ID (PGID)" Target="PGID" Default="100" Mode="" Description="Group of the files in /data (100 = users on Unraid)." Type="Variable" Display="advanced" Required="false" Mask="false">100</Config>
</Container>
EOF
```

### 2. Utwórz kontener

1. Wejdź w zakładkę **Docker** i kliknij **Add Container**.
2. Z listy **Template** wybierz **my-erpegownik** (sekcja *User templates*).
3. Wypełnij pola widoczne od razu:
   - **WebUI Port**: `3000` (zmień, jeśli port jest zajęty).
   - **Data**: `/mnt/nvme/appdata/erpegownik`. Podaj bezpośrednią ścieżkę puli; nie trzymaj bazy pod `/mnt/user` (FUSE i SQLite się nie lubią).
   - **Public URL**: adres, pod którym ludzie będą wchodzić, z `https://` i **bez** ukośnika na końcu, np. `https://erpegownik.example.com`.
   - **Admin e-mail** i **Admin password** (min. 10 znaków).
   - **Open registration**: `true` albo `false`.
   - **Behind a reverse proxy**: zostaw `true`, gdy aplikacja stoi za Cloudflare, tunelem lub innym proxy.
4. Kliknij **Show more settings...**, żeby dojść do SMTP i pozostałych pól zaawansowanych (patrz *Poczta* niżej). Możesz je zostawić puste.
5. Kliknij **Apply**. Poczekaj, aż obraz się pobierze i kontener wystartuje.

### 3. Pierwszy start

Kliknij ikonę kontenera → **WebUI** albo otwórz **Public URL**. Zaloguj się e-mailem i hasłem admina. W logu (ikona kontenera → **Logs**) powinna być linia w stylu:

```
[erpegownik] v0.1.0 listening on 0.0.0.0:3000 (https://erpegownik.example.com), mail off (accounts are activated by an admin), registration open, Google sign-in off, Discord sign-in off
```

Hasło admina jest czytane tylko wtedy, gdy konta jeszcze nie ma. Po pierwszym starcie możesz wejść w ustawienia kontenera (**Edit**) i wyczyścić pole **Admin password**.

### 4. Aktualizacje

Każdy push do repozytorium to release: publikuje nowy obraz `latest` razem z numerowanym (`:X.Y.Z`, zobacz [wersje i release](releases.md)), a wersja widnieje w stopce aplikacji. W zakładce **Docker** kliknij **Check for Updates**, potem **apply update** przy Erpegowniku. Folder z danymi zostaje, a baza migruje się sama przy starcie.

## Inny host z Dockerem

```bash
docker run -d --name erpegownik --restart unless-stopped -p 3000:3000 -v /mnt/nvme/appdata/erpegownik:/data -e BASE_URL=https://erpegownik.example.com -e ADMIN_EMAIL=you@example.com -e ADMIN_PASSWORD='change-me-please-123' -e TRUST_PROXY=true ghcr.io/radzupl/erpegownik:latest
```

## Za Cloudflare (tunel i subdomena)

Tak Erpegownik jest przewidziany do publikacji: kontener jest dostępny wyłącznie przez Cloudflare Tunnel, pod własną subdomeną, bez otwierania portu na routerze. Nazwy poniżej pochodzą z angielskiego panelu Cloudflare z chwili pisania; Cloudflare co jakiś czas je zmienia, więc szukaj najbliższej. Opis Cloudflare: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/

Jeśli tunel do Twojego serwera Unraid już działa (dla innej aplikacji), potrzebujesz tylko kroków 3 i 4.

1. Otwórz https://one.dash.cloudflare.com/ (Zero Trust) → **Networks** → **Tunnels** → **Create a tunnel** → **Cloudflared**, nadaj nazwę (np. `unraid`) i **Save tunnel**.
2. Jako środowisko wybierz **Docker**. Cloudflare pokaże polecenie zakończone `--token <długi tekst>`. Ten tekst to sekret tunelu: wpisz go wyłącznie do kontenera `cloudflared` (na Unraidzie z Community Applications, zmienna zwykle nazywa się `TUNNEL_TOKEN`), nigdy do pliku w tym repozytorium ani do czatu. Uruchom kontener; status tunelu w panelu zmieni się na **Healthy**.
3. W tunelu otwórz **Public Hostname** (zakładka; w najnowszym panelu może nazywać się *Published application routes*) → **Add a public hostname** i wypełnij:
   - **Subdomain**: `erpegownik`
   - **Domain**: wybierz swoją domenę z listy (musi być w Cloudflare)
   - **Type**: `HTTP`
   - **URL**: `<adres serwera Unraid>:3000`, np. `192.168.1.10:3000`. Jeśli `cloudflared` i Erpegownik są w jednej sieci Dockera, zadziała też nazwa kontenera: `erpegownik:3000`.
   - **Save hostname**. Rekord DNS (CNAME do tunelu) Cloudflare tworzy sam.
4. Ten sam adres wpisz w **Public URL** kontenera (`BASE_URL`): `https://erpegownik.<Twoja domena>`, z `https://` i bez ukośnika na końcu. Z niego ciasteczka dostają flagę `Secure`, a linki w mailach i adres powrotu Google go używają. Zatwierdź (**Apply**) i otwórz ten adres.

Pozostałe uwagi:

- Zostaw `TRUST_PROXY=true`. Aplikacja czyta wtedy adres odwiedzającego z `CF-Connecting-IP` i liczy limity na odwiedzającego, a nie na proxy. Nie włączaj tego, gdy kontener jest dostępny wprost z internetu, bo nagłówek dałoby się podrobić.
- Rejestracja to publiczny endpoint: postaw przed nim swoje zwykłe reguły WAF i botów Cloudflare. Sama aplikacja limituje rejestracje, logowania i resety haseł na adres i na konto.
- **Kości z ekipą** (`/teamdice`) trzymają jedno długie połączenie na osobę (Server-Sent Events, `GET /api/teamdice/stream`). Aplikacja wysyła `Cache-Control: no-store`, `X-Accel-Buffering: no` i linię podtrzymującą co 20 sekund; proxy nie może buforować odpowiedzi ani zrywać bezczynnych połączeń wcześniej niż po tym czasie (nginx: `proxy_buffering off`, `proxy_read_timeout 1h` dla tej ścieżki). Nie sprawdzone jeszcze przez prawdziwy tunel Cloudflare ani proxy Unraida: jeśli historia odświeża się dopiero po przeładowaniu strony, tu trzeba szukać.
- Przy tunelu kontener nie potrzebuje portu opublikowanego na zewnątrz; do `3000` dociera tylko `cloudflared`. Inny reverse proxy działa tak samo: skieruj go na `http://<adres kontenera>:3000` i zostaw `BASE_URL` oraz `TRUST_PROXY` jak wyżej.
- Tej drogi nie sprawdzono z piaskownicy, w której powstała aplikacja (nie ma tam Cloudflare): pierwszy prawdziwy test należy do Ciebie, a informacje o różnicach są mile widziane.

## Poczta

Bez SMTP aplikacja działa, ale nie wyśle maila: nowe konta zostają *Nieaktywne*, dopóki admin nie kliknie **Aktywuj** na stronie **Użytkownicy**, a zapomniane hasła załatwia się przyciskiem **Link do resetu hasła** na tej samej stronie (admin przekazuje link użytkownikowi).

Z SMTP (pola **advanced** w szablonie albo zmienne `-e`):

| Zmienna | Przykład |
|---|---|
| `SMTP_HOST` | `smtp.example.com` |
| `SMTP_PORT` | `587` (STARTTLS) lub `465` (TLS) |
| `SMTP_SECURE` | puste (automatycznie) albo `true` dla 465 |
| `SMTP_USER`, `SMTP_PASS` | dane skrzynki |
| `SMTP_FROM` | `Erpegownik <no-reply@example.com>` |

Sprawdź to rejestrując drugie konto: mail aktywacyjny (ważny 24 godziny) musi dojść. Jeśli nie dojdzie, przyczyna jest w logu kontenera (`[mail] sending failed: ...`). Kod poczty sprawdzono na prawdziwym serwerze (Gmail, zobacz niżej) w dawnym Charmancerze, który miał ten sam kod, a opiekun dostał 2026-11-16 mail z resetem hasła z Erpegownika przez własny SMTP.

Wiadomości (aktywacja konta i reset hasła) mają wygląd aplikacji: ciemny pasek z logo i żółtą linią, biała karta z nagłówkiem, przycisk w przygaszonej żółci, pod nim wypisany link dla programów, które nie pokazują przycisku, oraz część tekstowa dla programów bez HTML. Jedyny obrazek to logo i jedzie ono w środku wiadomości (jako załącznik wbudowany), więc nic nie jest skądkolwiek ładowane i nic nie zdradza, że wiadomość otwarto. Wiersz, który lista poczty pokazuje obok tematu, to krótkie zdanie, a nie początek układu.

### Wysyłanie przez konto Gmail

Sprawdzone 2026-11-03 w dawnym Charmancerze, po którym Erpegownik odziedziczył kod poczty, na prawdziwym koncie Gmail: mail do odzyskania hasła dotarł. Powtórzone w samym Erpegowniku 2026-11-16: mail z resetem hasła dotarł.

Google nie przyjmuje zwykłego hasła konta do SMTP. Potrzebujesz **hasła aplikacji**: 16-znakowego hasła, które Google tworzy dla jednej aplikacji i które można w każdej chwili odebrać, nie ruszając prawdziwego hasła. Opis od Google: https://support.google.com/accounts/answer/185833

1. Zaloguj się na konto Google, z którego ma iść poczta, i sprawdź, czy włączone jest **Weryfikacja dwuetapowa** (*2-Step Verification*): https://myaccount.google.com/security → sekcja **Jak logujesz się w Google** (*How you sign in to Google*) → **Weryfikacja dwuetapowa**. Bez niej Google w ogóle nie oferuje haseł aplikacji.
2. Otwórz stronę haseł aplikacji: https://myaccount.google.com/apppasswords
3. W polu na nazwę wpisz `Erpegownik` i naciśnij **Utwórz** (*Create*).
4. Google pokaże hasło tylko raz, jako cztery grupy po cztery litery. Skopiuj je od razu (potem nie da się go już zobaczyć) i usuń spacje: to jest wartość `SMTP_PASS`.

Potem wpisz ustawienia w kontenerze:

| Zmienna | Pole w Unraidzie | Wartość |
|---|---|---|
| `SMTP_HOST` | **SMTP host** | `smtp.gmail.com` |
| `SMTP_PORT` | **SMTP port** | `465` |
| `SMTP_SECURE` | **SMTP TLS from start** | `true` |
| `SMTP_USER` | **SMTP user** | cały adres, np. `ty@gmail.com` |
| `SMTP_PASS` | **SMTP password** | hasło aplikacji z kroku 4, bez spacji |
| `SMTP_FROM` | **SMTP sender** | `Erpegownik <ty@gmail.com>` |

Port `465` z `SMTP_SECURE=true` szyfruje połączenie od pierwszego bajtu. Port `587` z pustym `SMTP_SECURE` też działa: połączenie jest wtedy podnoszone do TLS, co Gmail oferuje.

Na Unraidzie: zakładka **Docker** → kliknij ikonę Erpegownika → **Edit** → **Show more settings...** → wypełnij pola z tabeli → **Apply**.

Na innym hoście z Dockerem: pełne polecenie z szybkiego startu z dodanymi sześcioma zmiennymi (podmień `ty@gmail.com` i hasło):

```bash
docker run -d --name erpegownik --restart unless-stopped -p 3000:3000 -v /mnt/nvme/appdata/erpegownik:/data -e BASE_URL=https://erpegownik.example.com -e ADMIN_EMAIL=you@example.com -e ADMIN_PASSWORD='change-me-please-123' -e TRUST_PROXY=true -e SMTP_HOST=smtp.gmail.com -e SMTP_PORT=465 -e SMTP_SECURE=true -e SMTP_USER=ty@gmail.com -e SMTP_PASS=abcdefghijklmnop -e SMTP_FROM='Erpegownik <ty@gmail.com>' ghcr.io/radzupl/erpegownik:latest
```

Sprawdź to jak wyżej: zarejestruj drugie konto i poczekaj na mail aktywacyjny. Gmail wysyła jako samo konto (zamienia inny adres nadawcy, chyba że jest on zweryfikowanym aliasem konta), więc `SMTP_FROM` ustaw na ten sam adres co `SMTP_USER`.

Jeśli nie działa, zajrzyj do logu kontenera:

- `534-5.7.9 Application-specific password required`: użyto zwykłego hasła zamiast hasła aplikacji.
- `535-5.7.8 Username and Password not accepted`: literówka, spacja zostawiona w haśle albo `SMTP_USER` to nie to konto, dla którego powstało hasło aplikacji.
- Strona haseł aplikacji pisze, że ustawienie jest niedostępne: weryfikacja dwuetapowa jest wyłączona, albo skonfigurowana tylko z kluczami bezpieczeństwa, albo konto jest w programie zaawansowanej ochrony Google (*Advanced Protection*), albo (firmowe konto Google Workspace) administrator wyłączył hasła aplikacji.

Żeby Erpegownik przestał wysyłać pocztę, usuń jego wpis na https://myaccount.google.com/apppasswords. Hasło aplikacji jest sekretem jak każdy inny: trzymaj je tylko w ustawieniach kontenera, nie w repozytorium.

## Logowanie przez Google

Gdy skonfigurujesz klienta OAuth w Google, strony logowania i rejestracji dostają przycisk **Zaloguj się przez Google**. Kto go użyje, nie potrzebuje hasła ani maila potwierdzającego: adres potwierdziło już Google. Hasła działają obok.

> **Stan:** kod logowania przez Google sprawdzono 2026-11-03 na prawdziwym koncie Google w dawnym Charmancerze (który miał ten sam kod), a opiekun potwierdził 2026-11-13, że logowanie działa na prawdziwym serwerze dawnego Chronomancera. Przypadek niepotwierdzonego konta (zarejestrowanego z hasłem, nigdy niepotwierdzonego) działał tylko na fałszywym Google, w testach.

**Obrazek konta.** Te same dwa logowania mogą nadać kontu obrazek: pole `picture` od Google (adres przepisujemy tak, by prosić o kwadrat 256 px) oraz, dla Discorda, hash avatara z `/users/@me` (adres na CDN Discorda, WebP, a dla animowanego PNG). Serwer pobiera go **jeden raz**, tylko z `*.googleusercontent.com` albo `cdn.discordapp.com`, przez https, bez podążania za przekierowaniem, najwyżej 300 KB i tylko gdy pierwsze bajty są PNG, JPEG lub WebP (`picture-import.ts`); żaden token nie jest zachowywany. Dzieje się to, gdy konto **zakłada** to logowanie, oraz gdy osoba naciśnie **Weź z Google** / **Weź z Discorda** w **Ustawienia konta** → **Konto** → **Obrazek konta** (to jeszcze jedno przejście przez dostawcę, na adresach przekierowania, które już zarejestrowałeś: nic nowego do ustawienia). Nieudane pobranie nigdy nie zatrzymuje logowania; konto powstaje bez obrazka i przyciski można nacisnąć później. Sprawdzone tylko na atrapach (odpowiedzi Google i Discorda oraz pobieranie są przetestowane); **nie próbowane z prawdziwym Google ani Discordem**: pierwsze prawdziwe logowanie jest pierwszym prawdziwym testem, zwłaszcza czy Google naprawdę wysyła `picture` i czy CDN Discorda odpowiada serwerowi bez nagłówków przeglądarki.

Jak dobierane są konta:

- Kluczem jest własny identyfikator osoby nadany przez Google, nie adres e-mail (adres może przejść na kogoś innego, identyfikator nie). Erpegownik zapisuje ten identyfikator i adres; od Google prosi tylko o imię, adres i znacznik „adres zweryfikowany” (zakresy `openid`, `email`, `profile`) i nie przechowuje żadnego tokenu Google.
- Adres, który ma już konto w Erpegowniku: pierwsze logowanie przez Google z tym samym adresem **łączy się z tym kontem**, ale tylko gdy Google mówi, że adres zweryfikowało. Hasło, jeśli jest, nadal działa.
- Adres zarejestrowany z hasłem, którego nikt nie potwierdził (konto jest *Nieaktywne*), staje się aktywny, a hasło wpisane przy rejestracji jest **usuwane**: nikt nie dowiódł, że ten adres jest jego, a kto go wpisał, nie może zachować wejścia. Google właśnie dowiodło tego za osobę, która się loguje.
- Adres bez konta dostaje nowe, aktywne konto, chyba że `REGISTRATION_ENABLED` jest `false` (wtedy strona logowania mówi, że rejestracja jest zamknięta).
- Konto połączone już z jednym kontem Google nie zostanie oddane drugiemu, które później przejęło ten sam adres; strona logowania to mówi. Administrator może usunąć konto, żeby zacząć od nowa.
- Konto zablokowane zostaje zablokowane.
- Konto założone przez Google nie ma hasła. Hasło da mu **Nie pamiętasz hasła?** na stronie logowania (wymaga SMTP) albo **Link do zmiany hasła** na stronie Użytkownicy; przycisk Google dalej działa.

Potrzebny jest publiczny adres, który Google przyjmie jako adres powrotu: `https://` i nazwa domeny (Google odrzuca gołe IP i zwykłe `http://`, poza `localhost`). `BASE_URL` musi być tym adresem; Erpegownik buduje z niego adres powrotu.

### Ustawienie po stronie Google

Jednorazowo, około dziesięciu minut, z dowolnego konta Google (to konto jest właścicielem projektu; nie musi być tym, którym logują się gracze). Strony i przyciski Google są w języku tego konta; poniżej nazwy angielskie, a w polskim interfejsie szukaj najbliższej. Kroki opierają się na stronach pomocy Google: https://support.google.com/cloud/answer/15544987 (aplikacja), https://support.google.com/cloud/answer/15549257 (klient) i https://support.google.com/cloud/answer/15549945 (odbiorcy). Google co jakiś czas zmienia tę konsolę.

1. Otwórz https://console.cloud.google.com/ i zaloguj się. U góry, w selektorze projektu, wybierz **New project**, nazwij go `Erpegownik` i naciśnij **Create**. Potem wybierz go w selektorze. Żadna płatna usługa nie jest używana.
2. Otwórz https://console.cloud.google.com/auth/overview (menu: **Google Auth Platform**) i naciśnij **Get started**:
   - **App Information**: **App name** `Erpegownik`, **User support email** Twój adres. **Next**.
   - **Audience**: **External**. **Next**.
   - **Contact Information**: Twój adres. **Next**.
   - **Finish**: zaznacz zgodę na politykę danych użytkownika, naciśnij **Continue**, potem **Create**.
3. Otwórz https://console.cloud.google.com/auth/clients (menu: **Google Auth Platform**, **Clients**) i naciśnij **Create client**:
   - **Application type**: **Web application**.
   - **Name**: `Erpegownik`.
   - **Authorized JavaScript origins**: zostaw puste (cała wymiana dzieje się na serwerze).
   - **Authorized redirect URIs**: **Add URI** i wpisz swój `BASE_URL` z dopiskiem `/api/auth/google/callback`, na przykład `https://erpegownik.example.com/api/auth/google/callback`. Musi się zgadzać do ostatniego znaku: `https`, bez ukośnika na końcu, ścieżka tak jak podana. Google pisze, że zmiana może zacząć działać po kilku minutach, a nawet po kilku godzinach.
   - Naciśnij **Create**.
4. Okno pokaże **Client ID** (kończy się na `.apps.googleusercontent.com`) i **Client secret**. Skopiuj oba teraz: Google pokazuje sekret tylko przy tworzeniu. (Jeśli go zgubisz, otwórz klienta na stronie **Clients** i utwórz tam nowy sekret.)
5. Otwórz https://console.cloud.google.com/auth/audience (menu: **Audience**). **Publishing status** mówi **Testing**. Naciśnij **Publish app** i potwierdź, żeby było **In production**. W trybie *Testing* Google wpuszcza tylko osoby z listy **Test users**, najwyżej 100. Erpegownik prosi tylko o trzy podstawowe zakresy logowania (`openid`, `email`, `profile`). Pomoc Google traktuje je jako wyjątek od ograniczeń trybu Testing i żaden z nich nie jest zakresem wrażliwym ani ograniczonym, a do takich służy weryfikacja Google. Co możesz zauważyć: Google pokazuje nazwę aplikacji na ekranie zgody dopiero po weryfikacji. To kosmetyka.
6. **Data Access** nie wymaga zmian.

Potem przekaż te dwie wartości Erpegownikowi.

Na Unraidzie: zakładka **Docker** → kliknij ikonę Erpegownika → **Edit** → wypełnij **Google client ID** i **Google client secret** (oba są wśród pól widocznych od razu) → **Apply**.

Na innym hoście z Dockerem to pełna komenda z szybkiego startu z dwiema zmiennymi więcej (podstaw swoje wartości):

```bash
docker run -d --name erpegownik --restart unless-stopped -p 3000:3000 -v /mnt/nvme/appdata/erpegownik:/data -e BASE_URL=https://erpegownik.example.com -e ADMIN_EMAIL=you@example.com -e ADMIN_PASSWORD='change-me-please-123' -e TRUST_PROXY=true -e GOOGLE_CLIENT_ID=123456789-abcdef.apps.googleusercontent.com -e GOOGLE_CLIENT_SECRET='GOCSPX-twoj-sekret' -e DISCORD_CLIENT_ID=123456789012345678 -e DISCORD_CLIENT_SECRET='twoj-sekret-discorda' ghcr.io/radzupl/erpegownik:latest
```

Potrzebne są obie zmienne. Przy samej jednej kontener zapisuje w logu ostrzeżenie, a przycisk zostaje wyłączony.

Sprawdzenie: w logu (ikona kontenera → **Logs**) linia startowa zawiera teraz `Google sign-in on`. Otwórz stronę logowania w oknie prywatnym: pod formularzem jest przycisk **Zaloguj się przez Google**. Naciśnij go, wybierz konto i wylądujesz na stronie startowej.

Jeśli nie działa:

| Co widzisz | Powód |
|---|---|
| Własna strona błędu Google z `redirect_uri_mismatch` | Adres z kroku 3 nie jest tym, który wysyła Erpegownik: porównaj go znak po znaku z `BASE_URL` + `/api/auth/google/callback` (strona błędu Google zwykle wypisuje szczegóły żądania, a wśród nich otrzymany `redirect_uri`). Albo zmiana jeszcze nie dotarła do Google: poczekaj. |
| Google mówi, że aplikacja jest zablokowana albo że dostęp mają tylko testerzy | Odbiorcy są wciąż w trybie *Testing* (krok 5), a konto nie jest na liście testerów. |
| Powrót na stronę logowania z komunikatem *Nie udało się zalogować przez Google* i w logu `[google] sign-in failed: invalid_client` | Client ID albo sekret w kontenerze jest zły (spacja, literówka, sekret innego klienta). |
| To samo, a w logu `invalid_grant` lub `redirect_uri_mismatch` | Adres różni się od zarejestrowanego (jak wyżej) albo stronę odświeżono po tym, jak logowanie już się skończyło. |
| *Logowanie przez Google wygasło albo zostało przerwane* | Logowanie trwało dłużej niż dziesięć minut, kontener zrestartowano w środku albo ciasteczko zablokowano (przeglądarka, która odrzuca ciasteczka, w ogóle się nie zaloguje). Spróbuj jeszcze raz. |
| *Google nie potwierdziło tego adresu e-mail* | Konto Google ma adres, którego samo Google nie potwierdziło (rzadkie). Użyj innego konta. |
| *To konto jest już połączone z innym kontem Google* | Zobacz zasady wyżej. |

W logu nigdy nie ma sekretu, kodu autoryzacji ani tokenu; nieudane logowanie zapisuje tylko krótki powód.

Gracz, który nie chce już z tego korzystać, może usunąć Erpegownika na https://myaccount.google.com/connections. Żeby w ogóle przestać przyjmować Google, opróżnij te dwa pola (albo usuń zmienne) i zrestartuj kontener: przycisk znika, konta założone przez Google zostają i mogą dostać hasło, jak opisano wyżej.

## Logowanie przez Discorda

> **Stan:** logowanie przez Discorda potwierdził opiekun na prawdziwym serwerze 2026-11-15 (logowanie prawdziwym kontem Discorda). Nazwy stron i przycisków w Developer Portal poniżej są z pamięci, jak to wyglądało; Discord zmienia to co jakiś czas, więc kieruj się nazwami na ekranie.

Gdy skonfigurujesz aplikację w Discordzie, strony logowania i rejestracji dostają przycisk **Zaloguj się przez Discorda** obok przycisku Google (każdy pokazuje się tylko wtedy, gdy jest skonfigurowany). Kto go użyje, nie potrzebuje hasła ani maila potwierdzającego: adres potwierdził już Discord.

Łączenie kont działa tak samo jak przy Google (zobacz wyżej):

- Kluczem jest własny, numeryczny identyfikator osoby nadany przez Discord, nie adres e-mail. Erpegownik zapisuje ten identyfikator i adres; od Discorda prosi tylko o zakresy `identify` i `email`, używa ich raz do odczytania profilu i nie przechowuje żadnego tokenu Discorda (od razu prosi też Discord o jego unieważnienie).
- Adres, który ma już konto w Erpegowniku, **łączy się** przy pierwszym logowaniu przez Discorda, ale tylko gdy Discord mówi, że adres jest zweryfikowany. Adres, którego nikt nie potwierdził (konto *Nieaktywne*), staje się aktywny, a jego hasło jest usuwane. Konto zablokowane zostaje zablokowane. Konto połączone z jednym kontem Discorda nie zostanie oddane drugiemu.
- Adres bez konta dostaje nowe, aktywne konto, chyba że `REGISTRATION_ENABLED` ma wartość `false`.
- Konto Discorda bez zweryfikowanego adresu e-mail nie może się zalogować (strona logowania to mówi).
- Konto założone przez Discorda nie ma hasła; da mu je **Nie pamiętasz hasła?** (wymaga SMTP) albo **Link do zmiany hasła** na stronie Użytkownicy.

Potrzebny jest publiczny adres `https://` jako `BASE_URL`; Erpegownik buduje z niego adres powrotu.

### Ustawienie po stronie Discorda

Jednorazowo, około pięciu minut, z dowolnego konta Discorda (to konto jest właścicielem aplikacji; nie musi być tym, którym logują się gracze).

1. Otwórz https://discord.com/developers/applications i naciśnij **New Application**. Nazwij ją `Erpegownik`, zaakceptuj warunki i naciśnij **Create**.
2. W menu po lewej otwórz **OAuth2**. W części **Client information** skopiuj **Client ID**. Naciśnij **Reset Secret** (albo **Copy**, jeśli sekret jest widoczny) i skopiuj **Client Secret** od razu: Discord pokazuje go tylko raz.
3. Na tej samej stronie **OAuth2**, w części **Redirects**, naciśnij **Add Redirect** i wpisz swój `BASE_URL` z dopiskiem `/api/auth/discord/callback`, na przykład `https://erpegownik.example.com/api/auth/discord/callback`. Musi się zgadzać do ostatniego znaku. Naciśnij **Save Changes**.
4. Do samego logowania nic więcej nie trzeba: bez ustawień *Installation*, bez *Public Bot*. Adres autoryzacji Erpegownik buduje sam, z zakresami `identify email`. (Bot do rzutów z tej samej aplikacji ustawia się w następnej sekcji.)

Potem przekaż te dwie wartości Erpegownikowi.

Na Unraidzie: zakładka **Docker** → kliknij ikonę Erpegownika → **Edit** → uzupełnij **Discord client ID** i **Discord client secret** → **Apply**.

Na innym hoście z Dockerem dopisz `-e DISCORD_CLIENT_ID=...` i `-e DISCORD_CLIENT_SECRET='...'` do polecenia z szybkiego startu (pełne polecenie z obydwoma dostawcami jest w sekcji o Google wyżej).

Potrzebne są obie zmienne. Przy jednej kontener loguje ostrzeżenie, a przycisk zostaje wyłączony.

Sprawdź to: log pokazuje teraz `Discord sign-in on` w linii startowej. Otwórz stronę logowania w oknie prywatnym: przycisk **Zaloguj się przez Discorda** jest pod formularzem. Naciśnij go, na stronie Discorda naciśnij **Authorise** i trafisz na stronę startową.

Jeśli nie działa:

| Co widzisz | Przyczyna |
|---|---|
| Strona Discorda mówi *Invalid OAuth2 redirect_uri* | Adres z kroku 3 nie jest tym, który wysyła Erpegownik: porównaj go ze znaku na znak z `BASE_URL` + `/api/auth/discord/callback`. |
| Powrót na stronę logowania z komunikatem o nieudanym logowaniu przez Discorda, a w logu `[discord] sign-in failed: invalid_client (HTTP 401)` | Zły Client ID albo sekret w kontenerze. Typowe pomyłki: **Token** z zakładki **Bot** wklejony zamiast **Client Secret** z **OAuth2**, spacja skopiowana razem z nim, zresetowany sekret, którego nie skopiowano ponownie. Ten błąd to odpowiedź Discorda dla kontenera, więc tunel ani Cloudflare nie mają z nim nic wspólnego. |
| To samo, z `invalid_grant` w logu | Strona została przeładowana po zakończonym już logowaniu albo adres powrotu różni się od zarejestrowanego. |
| *Logowanie przez Discorda wygasło lub zostało przerwane* | Trwało dłużej niż dziesięć minut, kontener restartował się w trakcie albo ciasteczko było zablokowane. Spróbuj ponownie. |
| *Discord nie zweryfikował tego adresu e-mail* | Najpierw potwierdź adres w ustawieniach samego Discorda. |
| *To konto jest już połączone z innym kontem Discorda* | Zobacz zasady wyżej. |

W logu nigdy nie ma sekretu, kodu autoryzacji ani tokenu; nieudane logowanie zapisuje tylko krótki powód. Kto już nie chce, usunie Erpegownika w Discordzie w **Settings → Authorized Apps**. Żeby przestać przyjmować Discorda, opróżnij oba pola i zrestartuj kontener.

## Bot do rzutów na Discordzie

Erpegownik ma bota do rzutów. Tylko wysyła wiadomości (rzut zrobiony na karcie postaci trafia na kanał), więc nie potrzebuje połączenia z gateway ani żadnych uprawnień poza pisaniem na tym kanale. Bez tokena wszystko działa dalej: rzuty robi przeglądarka i nikt inny ich nie widzi.

Bot mieszka w **tej samej aplikacji Discorda** co *Logowanie przez Discorda* (zobacz wyżej): jedna aplikacja, jedna nazwa, jedno Client ID. Logowanie korzysta z jej części **OAuth2** (`DISCORD_CLIENT_ID` + `DISCORD_CLIENT_SECRET`), bot do rzutów z części **Bot** (`DISCORD_BOT_TOKEN`). To trzy różne wartości; najczęstsza pomyłka to wklejenie tokena bota tam, gdzie ma być Client Secret (w logu jest wtedy `invalid_client (HTTP 401)`).

1. Otwórz https://discord.com/developers/applications i wybierz aplikację (albo **New Application** i nadaj nazwę; to nazwa, pod którą bot pisze na kanale i która widnieje na ekranie zgody przy logowaniu).
2. W lewym menu wejdź w **Bot**, naciśnij **Reset Token**, potem **Copy**. Token wklej wyłącznie w następnym kroku. Gdyby kiedykolwiek wyciekł, naciśnij **Reset Token** jeszcze raz, co unieważnia stary.
3. Wpisz token w pole **Discord bot token** kontenera (`DISCORD_BOT_TOKEN`) i zrestartuj kontener. W logu pojawi się `dice bot: <nazwa>`. `DISCORD_CLIENT_ID` to to samo, co przy logowaniu; dzięki niemu strona **Ustawienia** pokazuje link dodający bota do serwera, nawet gdy token jeszcze nie działa. Dla istniejącego kontenera na Unraidzie: zakładka **Docker** → kliknij kontener → **Edit** → **+ Add another Path, Port, Variable, Label or Device** → *Config Type* **Variable**, *Name* `Discord bot token`, *Key* `DISCORD_BOT_TOKEN`, *Value* token → **Apply**.
4. W **Ustawieniach administratora** → **Ustawienia** widać kafelki ze stanem bota, procesorem i pamięcią kontenera oraz link **Dodaj bota do serwera**. Naciśnij link, wybierz serwer w Discordzie i potwierdź. Bot prosi o *View Channel*, *Send Messages*, *Embed Links*, *Attach Files* i *Manage Webhooks*, nic więcej (*Attach Files* służy do obrazka postaci, który idzie z rzutem jako miniatura; *Manage Webhooks* pozwala, żeby rzut pojawił się pod imieniem i obrazkiem gracza; bot dodany linkiem bez któregoś z nich działa dalej, tylko bez obrazków albo z imieniem nad tytułem; zobacz punkty niżej). Bot, który **już jest na serwerze**, nie dostanie nowego uprawnienia sam: naciśnij link jeszcze raz i potwierdź dla tego samego serwera (Discord dopisze uprawnienie do roli bota) albo nadaj roli bota *Manage Webhooks* w **Ustawienia serwera** → **Role**. Które z tych dwóch Discord przyjmie bez wyrzucania bota najpierw, wiem z pamięci i nie sprawdziłam. Potem każdy gracz **raz łączy swoje konto z Discordem** (**Konto** → **Discord** → **Połącz z Discordem**; ten sam przycisk pojawia się w ustawieniach karty, gdy jest potrzebny). Następnie otwórz kartę postaci, wejdź w jej ostatnią zakładkę **Ustawienia**, wybierz **Przez bota Discorda**, naciśnij **Odśwież listę** i wybierz **Serwer** i **Kanał**. Wybór zapisuje się przy karcie (każda ma własny), a **Wyślij wiadomość testową** sprawdza, czy bot może tam pisać.

Nazwy przycisków w portalu Discorda są z jego angielskiego interfejsu.

Co warto wiedzieć:

- Wynik rzutu na Discordzie robi serwer, ze źródła losowości systemu operacyjnego (ten sam kod i metoda co w przeglądarce, jak to sprawdzono: [rules.md](rules.md#jak-sprawdzono-kości)), więc przeglądarka nie może wysłać wymyślonego wyniku.
- Discord pozwala tylko na kilka wiadomości na sekundę na kanale. Wiadomości czekają w kolejce osobnej dla każdego kanału i dochodzą po kolei; limit jest przeczekiwany i próba ponawiana. Jeśli kanał jest zajęty dłużej niż kilka sekund, rzut pokazuje „czeka w kolejce Discorda”, a wiadomość i tak wychodzi.
- Rzut, którego bot nie zdołał wysłać (brak dostępu do kanału, nieprawidłowy token), nadal pokazuje się na karcie, z przyczyną.
- Pchnięcie rzutu i wydanie Szczęścia serwer sprawdza z nieudanym rzutem, który sam wykonał, więc przeglądarka nie może wysłać zmyślonego wyniku. Serwer pamięta taki rzut przez dwie godziny (i do restartu).
- Bot nigdy nikogo nie wywołuje (ping), jakkolwiek postać się nazywa. Każdy użytkownik może zrobić 30 rzutów na minutę.
- **Każdy widzi tylko to, co jest dla niego otwarte.** Listy zawierają serwery, na których jest bot *i* osoba jest członkiem, oraz kanały tekstowe, w których osoba może pisać (role i uprawnienia kanału są liczone tak jak robi to Discord) *i* bot może wysyłać wiadomości (*View Channel*, *Send Messages*, *Embed Links*). Kartę można skierować wyłącznie na taki kanał. Kanał zamknięty dla gracza nie jest więc graczowi proponowany, choć bot go widzi.
- **Połączenie konta zachowuje tylko numer konta Discorda.** Przycisk prosi Discorda wyłącznie o zakres `identify` (kim jesteś), zapamiętuje numer, a token od razu wyrzuca, tak jak logowanie. W bazie nie ma więc tokenu do wykradzenia. Wraca na ten sam adres co logowanie, więc w Developer Portal nie trzeba niczego dodawać. Potrzebuje `DISCORD_CLIENT_ID` i `DISCORD_CLIENT_SECRET` (ustawień logowania); bez nich ustawienia karty o tym mówią. **Odłącz Discorda** na stronie konta usuwa numer; konto, które loguje się wyłącznie Discordem, musi najpierw ustawić hasło.
- **Przy każdym rzucie sprawdza się to ponownie.** Bot pyta Discorda (własnym tokenem, o jednego członka, co nie wymaga uprzywilejowanego uprawnienia), czy osoba nadal może pisać na tym kanale; odpowiedź jest pamiętana pół minuty. Gracz, któremu odebrano rolę, zachowuje rzut, który pokazuje się na karcie jak zwykle, ale wiadomość nie jest wysyłana (*Nie masz już dostępu do tego kanału…*). Kanał zostaje ustawiony na karcie, więc gdy dostęp wróci, wysyłanie znów działa. Osoba wyciszona (timeout) na tym serwerze też nie wyśle wiadomości.
- **Każda wiadomość jest podpisana.** Linia nad tytułem to imię, pod którym osoba występuje na tym serwerze (pseudonim, a w razie braku nazwa na Discordzie), razem z jej obrazkiem, więc dwie karty tej samej postaci z tym samym obrazkiem da się rozróżnić. Imię pochodzi z Discorda, nigdy z przeglądarki. Tytułem zostaje postać z karty.
- **Rzut wygląda, jakby wysłał go gracz.** Tam, gdzie bot ma na kanale *Manage Webhooks*, tworzy jeden webhook (o nazwie *Erpegownik*, widoczny w **Edytuj kanał** → **Integracje** → **Webhooki**), zapamiętuje go w bazie (tabela `discord_webhooks`, jeden wiersz na kanał) i pisze przez niego imieniem gracza z tego serwera i jego obrazkiem; wiadomość ma etykietę *APP*, którą Discord dokłada do wszystkiego, co wysyła webhook lub bot, więc to wygląd, a nie podszywanie się: imię i obrazek pochodzą z zapytania o członka, nigdy z przeglądarki. Webhook, który bot zrobił wcześniej, jest znajdowany ponownie po restarcie albo po utracie bazy. Jeśli ktoś usunie webhook, bot zrobi nowy przy następnym rzucie. Tam, gdzie nie może go zrobić, albo Discord odrzuci nazwę (nazwa webhooka nie może zawierać *clyde* ani *discord* i ma najwyżej 80 znaków) lub wiadomość, bot pisze sam, z imieniem osoby nad tytułem, dokładnie jak dotąd; kanał, na którym bot nie zdołał zdobyć webhooka, nie jest pytany ponownie przez 30 sekund, więc świeżo nadane uprawnienie działa przy następnym rzucie. **Gdy rzut nie przychodzi jako gracz**, karta mówi o tym pod rzutem (*Poszło od bota, nie pod Twoim imieniem: …*) i po **Wyślij wiadomość testową**, razem z tym, co odpowiedział sam Discord (np. `listing webhooks: HTTP 403, Discord 50013: Missing Permissions` znaczy, że bot nie ma *Manage Webhooks* na tym kanale: sprawdź uprawnienia samego kanału, **Edytuj kanał** → **Uprawnienia**, czy nie ma nadpisania, które je zabiera). Ten sam powód jest raz na kanał w logu kontenera: linia zaczynająca się od `[erpegownik] dice bot: a roll in channel`. Rzut, na który odpowiedź Discorda nie przyszła, **nie** jest wysyłany drugi raz. Adres webhooka jest sekretem jak token: żyje tylko w bazie i nigdy w logu, odpowiedzi ani eksporcie danych.
- Token żyje tylko w środowisku kontenera. Nigdy nie trafia do bazy ani do logu.
- Obrazek postaci osoba kadruje w przeglądarce (przeciągnięcie i powiększenie pod okrągłą maską), a przeglądarka zmniejsza go do 256 × 256 pikseli (JPEG, zwykle 20–40 KB) i trzyma w bazie, w osobnej tabeli. Pobrać go może tylko właściciel karty, administrator i uczestnicy kampanii, w której karta jest; przyjmowane są tylko PNG, JPEG i WebP, nigdy SVG, najwyżej 300 KB; znika razem z kartą. Gdy karta rzuca przez bota, obrazek dołączany jest do każdej wiadomości jako miniatura.
- Sprawdzone dotąd tylko na fałszywym API Discorda (żądania i obsługa błędów są przetestowane, także tworzenie i użycie webhooków). Bot dawnego Charmancera był już na prawdziwych serwerach, więc pierwszy prawdziwy rzut przez Erpegownika to pierwszy prawdziwy test tego kodu.

## Przeniesienie instalacji na nazwę obrazu Erpegownik

Do 2026-11-16 obraz nazywał się `ghcr.io/radzupl/chronomancer`. Wydania trafiają teraz do `ghcr.io/radzupl/erpegownik`, a stara nazwa nie dostaje nowych wersji. Działający kontener przełącza się tak, a w katalogu danych nic się nie zmienia (plik bazy zachowuje nazwę):

1. Pierwsze uruchomienie workflow *Test, build and release* po zmianie nazwy tworzy pakiet. Raz ustaw go jako publiczny: https://github.com/users/RadzuPL/packages/container/erpegownik/settings → **Danger Zone** → **Change visibility** → **Public**.
2. W Unraidzie otwórz zakładkę **Docker** → kontener → **Edit**, w razie potrzeby przełącz na **Advanced View** i ustaw **Repository** na `ghcr.io/radzupl/erpegownik:latest`. Jeśli zmieniasz też nazwę kontenera, zmień **Name** i, w tunelu Cloudflare, adres usługi, gdy używa nazwy kontenera (`erpegownik:3000`). Ścieżkę **Data** zostaw bez zmian. **Apply**.

## Przenosiny z Charmancera

Dla własnej przeprowadzki opiekuna; innych użytkowników nie było. Nazwy kontenera, domeny, repozytorium i obrazu **nie** zmieniają się przy złączeniu (zmieni się je później, osobno).

1. W starym Charmancerze, dla każdej karty wartej zachowania: **Moje karty** → **Eksport** (zaznacz **Dołącz notatki z sesji**, jeśli ich chcesz). Każdy daje plik `*.charmancer.json`.
2. W Erpegowniku: **Moje karty** → **Importuj z pliku**, po jednym pliku. Pliki zapisane przez Charmancera (`charmancer-card`) są czytane; każdy import tworzy **nową** kartę.
3. Aplikacja Discorda Charmancera staje się aplikacją Erpegownika: zmień jej nazwę w Developer Portal, jeśli chcesz, potem ustaw w kontenerze `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` (OAuth2 → Client Secret, **nie** token bota) i `DISCORD_BOT_TOKEN`, a adres przekierowania z kroku 3 *Logowania przez Discorda* dodaj w **OAuth2** → **Redirects**. Bot zostaje na serwerach, na których już jest.
4. Zatrzymaj stary kontener Charmancera, gdy karty są już przeniesione. Jego bazy Erpegownik nie czyta, celowo.

## Zadania admina (strona Użytkownicy)

| Przycisk | Skutek |
|---|---|
| **Dodaj użytkownika** | Otwiera formularz (e-mail, hasło, administrator). Konto jest od razu aktywne i nie potrzebuje maila; hasło przekaż użytkownikowi. **Wygeneruj** robi 16-znakowe hasło. |
| **Aktywuj** | Potwierdza konto bez linku z maila. |
| **Wyślij link aktywacyjny** | Wysyła świeży link (tylko przy włączonym SMTP). |
| **Zablokuj** / **Odblokuj** | Zablokowany użytkownik jest od razu wylogowany i nie wejdzie. |
| **Nadaj admina** / **Odbierz admina** | Zmiana roli. Nie zmienisz własnego konta, a ostatniego aktywnego admina nie da się usunąć. |
| **Link do resetu hasła** | Tworzy godzinny link, który przekazujesz użytkownikowi. |
| **Usuń** (potem **Na pewno?**) | Kasuje konto i wszystko, co do niego należy. |

## Kopia zapasowa i przywracanie

Cały stan jest w folderze danych (`chronomancer.sqlite` oraz pliki `-wal` i `-shm`, gdy kontener działa). Dla spójnej kopii zatrzymaj najpierw kontener, potem skopiuj trzy pliki:

```bash
mkdir -p /mnt/user/backups/erpegownik && cp /mnt/nvme/appdata/erpegownik/chronomancer.sqlite* /mnt/user/backups/erpegownik/
```

Przywracanie: zatrzymaj kontener, włóż pliki z powrotem do folderu danych i uruchom go ponownie.

## Uwagi o bezpieczeństwie

- Hasła są zapisane jako skróty scrypt; tokeny aktywacji, resetu i sesji tylko jako skróty SHA-256.
- Ciasteczko sesji ma `HttpOnly`, `SameSite=Lax` i `Secure`, gdy `BASE_URL` zaczyna się od `https://`. Żądania zmieniające dane muszą być w formacie JSON, a żądania z innej strony (obcy nagłówek `Origin`) są odrzucane.
- Limity: rejestracja 10/godz. na adres i 3/godz. na e-mail, logowanie 40 na 15 minut na adres i 10 na 15 minut na konto, prośby o reset hasła 10/godz. na adres i 3/godz. na e-mail. Trzymane są w pamięci i znikają po restarcie kontenera.
- Cudze sesje, kampanie i zajęte terminy zawsze odpowiadają „nie znaleziono", także administratorowi.
- Rejestracja i „zapomniałem hasła" odpowiadają tak samo, niezależnie od tego, czy adres istnieje.
- Logowanie przez Google: stan każdego logowania jest w pamięci kontenera i w ciasteczku, które dostaje tylko adres powrotu, więc logowania, które zaczął ktoś inny, nie da się dokończyć w Twojej przeglądarce. Odpowiedź od Google jest przyjmowana tylko wtedy, gdy Erpegownik sam ją pobrał z punktu tokenów Google, z sekretem i jednorazowym weryfikatorem PKCE, a jej wystawca, odbiorca, ważność i nonce są sprawdzane. Limity: 30 naciśnięć przycisku i 30 powrotów na 15 minut na adres, 10 nowych kont na godzinę na adres (jak inne limity, w pamięci).
- Logowanie przez Google to jedyne żądanie, które coś zmienia i nie jest JSON-em: to strona, na którą Google odsyła przeglądarkę. Chroni je wspomniane ciasteczko (`SameSite=Lax`) i zapisany w nim stan.
