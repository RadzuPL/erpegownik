# Deployment

🇵🇱 [Wersja polska](../pl/deployment.md)

Erpegownik is one container with one folder of data (a SQLite database). The image is built automatically by GitHub Actions and published to GitHub Container Registry:

https://github.com/RadzuPL/erpegownik/pkgs/container/erpegownik

The image is public (the repository is private for now), so Unraid pulls it without any login.

## Unraid

The steps use the Unraid **Docker** tab and a ready template, [unraid/erpegownik.xml](../../unraid/erpegownik.xml).

### 1. Create the template file

Open the Unraid terminal, paste the whole block below and press Enter. It creates the file `/boot/config/plugins/dockerMan/templates-user/my-erpegownik.xml` (the same content as [unraid/erpegownik.xml](../../unraid/erpegownik.xml)). **Only for the first installation**: if a container made from this template already exists, the command overwrites its template and every value saved in it; to add new variables to an existing one use *Adding variables to an existing container* below.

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

### 2. Create the container

1. Open the **Docker** tab and click **Add Container**.
2. In the **Template** drop-down choose **my-erpegownik** (section *User templates*).
3. Fill in the fields that are always visible:
   - **WebUI Port**: `3000` (change it if the port is taken).
   - **Data**: `/mnt/nvme/appdata/erpegownik`. Use a direct pool path; do not put the database under `/mnt/user` (FUSE and SQLite do not get along).
   - **Public URL**: the address people will open, with `https://` and **without** a trailing slash, for example `https://erpegownik.example.com`.
   - **Admin e-mail** and **Admin password** (at least 10 characters).
   - **Open registration**: `true` or `false`.
   - **Behind a reverse proxy**: leave `true` when the app is reached through Cloudflare, a tunnel or any proxy.
4. Click **Show more settings...** to reach SMTP and the other advanced fields (see *E-mail* below). You can leave them empty.
5. Click **Apply**. Wait for the image to download and the container to start.

### 3. First start

Click the container icon → **WebUI**, or open the **Public URL**. Log in with the admin e-mail and password. The log (container icon → **Logs**) should contain a line like:

```
[erpegownik] v0.1.0 listening on 0.0.0.0:3000 (https://erpegownik.example.com), mail off (accounts are activated by an admin), registration open, Google sign-in off, Discord sign-in off
```

The admin password is only read when the account does not exist yet. After the first start you can open the container's settings (**Edit**) and empty the **Admin password** field.

### 4. Updates

Every push to the repository is a release: it publishes a new `latest` image together with a numbered one (`:X.Y.Z`, see [releases](releases.md)), and the version is shown in the footer of the app. In the **Docker** tab click **Check for Updates**, then **apply update** next to Erpegownik. The data folder is kept, the database is migrated automatically on start.

## Any other Docker host

```bash
docker run -d --name erpegownik --restart unless-stopped -p 3000:3000 -v /mnt/nvme/appdata/erpegownik:/data -e BASE_URL=https://erpegownik.example.com -e ADMIN_EMAIL=you@example.com -e ADMIN_PASSWORD='change-me-please-123' -e TRUST_PROXY=true ghcr.io/radzupl/erpegownik:latest
```

## Behind Cloudflare (tunnel and subdomain)

The way Erpegownik is meant to be published: the container is reached only through a Cloudflare Tunnel, under its own subdomain, with no port opened on the router. The names below are those of Cloudflare's English dashboard as of writing; Cloudflare renames things from time to time, so look for the closest one. Cloudflare's own description: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/

If a tunnel to your Unraid server already runs (for another app), you need only steps 3 and 4.

1. Open https://one.dash.cloudflare.com/ (Zero Trust) → **Networks** → **Tunnels** → **Create a tunnel** → **Cloudflared**, name it (for example `unraid`) and **Save tunnel**.
2. Choose **Docker** as the environment. Cloudflare shows a command ending in `--token <long text>`. The text is the secret of the tunnel: put it only into the `cloudflared` container (on Unraid, from Community Applications, the variable usually named `TUNNEL_TOKEN`), never into a file in this repository or a chat. Start the container; the tunnel's status in the dashboard changes to **Healthy**.
3. In the tunnel, open **Public Hostname** (a tab; in the newest dashboard it may be called *Published application routes*) → **Add a public hostname** and fill in:
   - **Subdomain**: `erpegownik`
   - **Domain**: choose your domain from the list (it has to be on Cloudflare)
   - **Type**: `HTTP`
   - **URL**: `<address of the Unraid server>:3000`, for example `192.168.1.10:3000`. If `cloudflared` and Erpegownik share one Docker network, the container name works too: `erpegownik:3000`.
   - **Save hostname**. Cloudflare makes the DNS record (a CNAME to the tunnel) itself.
4. Put the same address into **Public URL** of the container (`BASE_URL`): `https://erpegownik.<your domain>`, with `https://` and without a trailing slash. Cookies get the `Secure` flag from it, e-mail links and the Google redirect address use it. Apply, and open that address.

Other points:

- Keep `TRUST_PROXY=true`. The app then reads the visitor's address from `CF-Connecting-IP` and applies its rate limits per visitor instead of per proxy. Never enable it when the container is reachable directly from the internet, because the header could then be forged.
- Registration is a public endpoint: use your usual Cloudflare WAF and bot rules in front of it. The app itself limits registrations, logins and password resets per address and per account.
- **Team dice** (`/teamdice`) keeps one long-lived connection open per person (Server-Sent Events, `GET /api/teamdice/stream`). The app sends `Cache-Control: no-store`, `X-Accel-Buffering: no` and a keep-alive line every 20 seconds; a proxy must not buffer the response or cut idle connections sooner than that (nginx: `proxy_buffering off`, `proxy_read_timeout 1h` for that path). Not tried through a real Cloudflare tunnel or Unraid proxy yet: if the history only updates after a reload, this is the place to look.
- With a tunnel the container needs no published port to the outside; `3000` is reached only by `cloudflared`. Another reverse proxy works the same way: point it at `http://<container address>:3000` and keep `BASE_URL` and `TRUST_PROXY` as above.
- This route has not been tried from the sandbox where the app was written (no Cloudflare there): the first real run is yours, and reports of any difference are welcome.

## E-mail

Without SMTP the app works, but cannot send mail: new accounts stay *Inactive* until an admin presses **Activate** on the **Users** page, and forgotten passwords are handled with **Password reset link** on the same page (the admin gives the link to the user).

With SMTP (**advanced** fields of the template, or `-e` variables):

| Variable | Example |
|---|---|
| `SMTP_HOST` | `smtp.example.com` |
| `SMTP_PORT` | `587` (STARTTLS) or `465` (TLS) |
| `SMTP_SECURE` | empty (automatic) or `true` for 465 |
| `SMTP_USER`, `SMTP_PASS` | credentials of the mailbox |
| `SMTP_FROM` | `Erpegownik <no-reply@example.com>` |

Test it by registering a second account: the activation mail (valid 24 hours) must arrive. If it does not, the reason is in the container log (`[mail] sending failed: ...`). The mail code was checked against a real server (Gmail, see below) in the former Charmancer, which had the same code, and the maintainer received the password-reset mail from Erpegownik through his own SMTP on 2026-11-16.

The messages (account activation and password reset) are made in the look of the app: a dark bar with the logo and the yellow line, a white card with a heading, a button in the muted yellow, the link spelled out under it for programs that do not show the button, and a plain text part for programs that show no HTML at all. The only picture is the logo and it travels inside the message (as an inline attachment), so nothing is loaded from anywhere and nothing can tell anybody that a message was opened. The line a mail list shows next to the subject is a short sentence, not the start of the layout.

### Sending through a Gmail account

Checked on 2026-11-03 in the former Charmancer, whose mail code Erpegownik inherited, against a real Gmail account: the password-recovery mail arrived. Repeated with Erpegownik itself on 2026-11-16: the password-reset mail arrived.

Google does not accept the normal password of an account for SMTP. You need an **app password**: a 16-character password that Google makes for one application, which can be taken away at any time without touching the real password. Google's own description: https://support.google.com/accounts/answer/185833

1. Sign in to the Google account that will send the mail and make sure **2-Step Verification** is on: https://myaccount.google.com/security → section **How you sign in to Google** → **2-Step Verification**. Without it Google does not offer app passwords at all.
2. Open the app passwords page: https://myaccount.google.com/apppasswords
3. In the field for the name type `Erpegownik` and press **Create**.
4. Google shows the password once, as four groups of four letters. Copy it now (it cannot be shown again) and remove the spaces: that is the value of `SMTP_PASS`.

Then put the settings in the container:

| Variable | Unraid field | Value |
|---|---|---|
| `SMTP_HOST` | **SMTP host** | `smtp.gmail.com` |
| `SMTP_PORT` | **SMTP port** | `465` |
| `SMTP_SECURE` | **SMTP TLS from start** | `true` |
| `SMTP_USER` | **SMTP user** | the whole address, e.g. `you@gmail.com` |
| `SMTP_PASS` | **SMTP password** | the app password from step 4, without spaces |
| `SMTP_FROM` | **SMTP sender** | `Erpegownik <you@gmail.com>` |

Port `465` with `SMTP_SECURE=true` encrypts the connection from the first byte. Port `587` with `SMTP_SECURE` left empty also works: the connection is then upgraded to TLS, which Gmail offers.

On Unraid: **Docker** tab → click the Erpegownik icon → **Edit** → **Show more settings...** → fill in the fields above → **Apply**.

On any other Docker host, this is the full command of the quick start with the six variables added (replace `you@gmail.com` and the password):

```bash
docker run -d --name erpegownik --restart unless-stopped -p 3000:3000 -v /mnt/nvme/appdata/erpegownik:/data -e BASE_URL=https://erpegownik.example.com -e ADMIN_EMAIL=you@example.com -e ADMIN_PASSWORD='change-me-please-123' -e TRUST_PROXY=true -e SMTP_HOST=smtp.gmail.com -e SMTP_PORT=465 -e SMTP_SECURE=true -e SMTP_USER=you@gmail.com -e SMTP_PASS=abcdefghijklmnop -e SMTP_FROM='Erpegownik <you@gmail.com>' ghcr.io/radzupl/erpegownik:latest
```

Test as above: register a second account and wait for the activation mail. Gmail sends as the account itself (it replaces another sender address unless that address is a verified alias of the account), so keep `SMTP_FROM` the same as `SMTP_USER`.

If it does not work, read the container log:

- `534-5.7.9 Application-specific password required`: the normal password was used, not the app password.
- `535-5.7.8 Username and Password not accepted`: a typo, a space left in the password, or `SMTP_USER` is not the account the app password was made for.
- The app passwords page says the setting is not available: 2-Step Verification is off, or it is set up with security keys only, or the account is in Google's Advanced Protection programme, or (a company Google Workspace account) the administrator has switched app passwords off.

To stop Erpegownik sending mail, delete its entry on https://myaccount.google.com/apppasswords. The app password is a secret like any other: keep it only in the container settings, not in the repository.

## Sign in with Google

> **Status:** the Google sign-in code was checked on 2026-11-03 against a real Google account in the former Charmancer (which had the same code), and the maintainer confirmed on 2026-11-13 that signing in works on the real server of the former Chronomancer. The case of an unconfirmed account (registered with a password, never confirmed) has only run against a fake Google, in tests.

With a Google OAuth client set up, the login and sign-up pages get a **Sign in with Google** button. Whoever uses it needs no password and no confirmation e-mail: Google has already confirmed the address. Passwords keep working next to it.

**The picture of the account.** The same two sign-ins can give the account a picture: Google's `picture` claim (the address is rewritten to ask for a 256 px square) and, for Discord, the avatar hash of `/users/@me` (the address on Discord's CDN, a WebP, or a PNG for an animated one). It is fetched by the server **once**, from `*.googleusercontent.com` or `cdn.discordapp.com` only, over https, without following a redirect, at most 300 KB and only when the first bytes are a PNG, a JPEG or a WebP (`picture-import.ts`); no token is kept. It happens when the account is **made** by that sign-in, and when the person presses **Use my Google picture** / **Use my Discord picture** in **Account settings** → **Account** → **Picture of the account** (that is one more round trip to the provider and uses the redirect addresses you already registered: nothing new to set up). A failed fetch never stops a sign-in; the account is made without a picture and the buttons can be pressed later. Only checked against fakes (the answers of Google and Discord and the fetcher are tested); **not tried against a real Google or Discord**: the first real sign-in is the first real test, in particular that Google really sends `picture` and that Discord's CDN answers a server without a browser's headers.

How the accounts are matched:

- The key is Google's own id of the person, not the e-mail address (an address can change hands, the id cannot). Erpegownik stores that id and the address; it asks Google for nothing else than the person's name, address and a verified-address flag (the scopes `openid`, `email`, `profile`) and keeps no Google token.
- An address that already has an account in Erpegownik: the first Google sign-in with the same address **is linked to that account**, but only when Google says it has verified the address. The password, if there is one, keeps working.
- An address that registered with a password and never confirmed it (the account is *Inactive*) becomes active, and the password typed at sign-up is **deleted**: nobody proved that address was theirs, and whoever typed it must not keep a way in. Google has just proved it for the person signing in.
- An address with no account gets a new, active one, unless `REGISTRATION_ENABLED` is `false` (then the login page says registration is closed).
- An account that is already linked to one Google account is not handed to another one that has taken over the same address later; the login page says so. An administrator can delete the account to start over.
- A blocked account stays blocked.
- An account made through Google has no password. **I forgot my password** on the login page (needs SMTP) or **Password reset link** on the Users page gives it one; the Google button keeps working.

It needs a public address that Google accepts as a redirect: `https://` and a domain name (Google refuses a raw IP address and plain `http://`, except for `localhost`). `BASE_URL` has to be that address; Erpegownik builds the redirect address from it.

### Setting it up in Google

Once, about ten minutes, with any Google account (it owns the project; it is not the one the players sign in with). Google's pages and buttons are in the language of that account; the names below are the English ones. The steps follow Google's help pages: https://support.google.com/cloud/answer/15544987 (the app), https://support.google.com/cloud/answer/15549257 (the client) and https://support.google.com/cloud/answer/15549945 (the audience). Google changes this console from time to time; if a name differs, look for the one that is closest.

1. Open https://console.cloud.google.com/ and sign in. At the top, in the project selector, choose **New project**, name it `Erpegownik` and press **Create**. Then select it in the selector. No paid service is used.
2. Open https://console.cloud.google.com/auth/overview (menu: **Google Auth Platform**) and press **Get started**:
   - **App Information**: **App name** `Erpegownik`, **User support email** your address. **Next**.
   - **Audience**: **External**. **Next**.
   - **Contact Information**: your address. **Next**.
   - **Finish**: tick the agreement with the user data policy, press **Continue**, then **Create**.
3. Open https://console.cloud.google.com/auth/clients (menu: **Google Auth Platform**, **Clients**) and press **Create client**:
   - **Application type**: **Web application**.
   - **Name**: `Erpegownik`.
   - **Authorized JavaScript origins**: leave empty (the whole exchange happens on the server).
   - **Authorized redirect URIs**: **Add URI** and enter your `BASE_URL` followed by `/api/auth/google/callback`, for example `https://erpegownik.example.com/api/auth/google/callback`. It has to match to the last character: `https`, no slash at the end, the path as written. Google says a change here may take from a few minutes to a few hours to start working.
   - Press **Create**.
4. A window shows **Client ID** (ends with `.apps.googleusercontent.com`) and **Client secret**. Copy both now: Google shows the secret only at creation. (If you lose it, open the client on the **Clients** page and make a new secret there.)
5. Open https://console.cloud.google.com/auth/audience (menu: **Audience**). **Publishing status** says **Testing**. Press **Publish app** and confirm, so that it says **In production**. In *Testing* Google lets in only the people listed under **Test users**, up to 100. Erpegownik asks only for the three basic sign-in scopes (`openid`, `email`, `profile`). Google's help treats them as an exception to the Testing limits, and none of them is a sensitive or restricted scope, which is what Google's verification is for. What you may notice: Google shows the app's name on the consent screen only after verification. That is cosmetic.
6. **Data Access** needs no changes.

Then give the two values to Erpegownik.

On Unraid: **Docker** tab → click the Erpegownik icon → **Edit** → fill in **Google client ID** and **Google client secret** (both are among the fields visible at once) → **Apply**.

On any other Docker host, this is the full command of the quick start with the two variables added (replace the values):

```bash
docker run -d --name erpegownik --restart unless-stopped -p 3000:3000 -v /mnt/nvme/appdata/erpegownik:/data -e BASE_URL=https://erpegownik.example.com -e ADMIN_EMAIL=you@example.com -e ADMIN_PASSWORD='change-me-please-123' -e TRUST_PROXY=true -e GOOGLE_CLIENT_ID=123456789-abcdef.apps.googleusercontent.com -e GOOGLE_CLIENT_SECRET='GOCSPX-your-secret' -e DISCORD_CLIENT_ID=123456789012345678 -e DISCORD_CLIENT_SECRET='your-discord-secret' ghcr.io/radzupl/erpegownik:latest
```

Both variables are needed. With only one of them the container logs a warning and the button stays off.

Check it: the log (container icon → **Logs**) now says `Google sign-in on` in the start line. Open the login page in a private window: the button **Sign in with Google** is under the form. Press it, choose an account, and you land on the start page.

If it does not work:

| What you see | Reason |
|---|---|
| Google's own error page with `redirect_uri_mismatch` | The address in step 3 is not the one Erpegownik sends: compare it with `BASE_URL` + `/api/auth/google/callback` character by character (Google's error page usually lists the request details, among them the `redirect_uri` it received). Or the change has not reached Google yet: wait. |
| Google says the app is blocked, or that access is only for test users | The audience is still *Testing* (step 5), and the account is not among the test users. |
| Back on the login page with *Signing in with Google failed*, and in the log `[google] sign-in failed: invalid_client` | The client ID or the secret in the container is wrong (a space, a letter, the secret of another client). |
| The same, with `invalid_grant` or `redirect_uri_mismatch` in the log | The address is different from the registered one (as above), or the page was reloaded after the sign-in had already finished. |
| *The Google sign-in expired or was interrupted* | The sign-in took more than ten minutes, the container was restarted in the middle, or the cookie was blocked (a browser that refuses cookies cannot sign in at all). Try again. |
| *Google has not verified this e-mail address* | The Google account has an address that Google itself has not confirmed (rare). Use a different account. |
| *This account is already connected to a different Google account* | See the rules above. |

The log never contains the secret, the authorization code or a token; a failed sign-in logs only a short reason.

A player who no longer wants to use it can remove Erpegownik from https://myaccount.google.com/connections. To stop accepting Google altogether, empty the two fields (or remove the variables) and restart the container: the button disappears; accounts made through Google stay and can get a password as described above.

## Sign in with Discord

> **Status:** the Discord sign-in was confirmed by the maintainer on the real server on 2026-11-15 (a sign-in through a real Discord account). The names of the pages and buttons in the Developer Portal below are from memory of how it looked; Discord changes it from time to time, so go by the names on screen.

With a Discord application set up, the login and sign-up pages get a **Sign in with Discord** button next to the Google one (each shows only when it is configured). Whoever uses it needs no password and no confirmation e-mail: Discord has already confirmed the address.

How the accounts are matched is the same as for Google (see above):

- The key is Discord's own numeric id of the person, not the e-mail address. Erpegownik stores that id and the address; it asks Discord only for the scopes `identify` and `email`, uses them once to read the profile, and keeps no Discord token (it also asks Discord to revoke the token right away).
- An address that already has an account in Erpegownik is **linked** on the first Discord sign-in, but only when Discord says the address is verified. An address that was never confirmed (the account is *Inactive*) becomes active and its password is deleted. A blocked account stays blocked. An account linked to one Discord account is not handed to another.
- An address with no account gets a new, active one, unless `REGISTRATION_ENABLED` is `false`.
- A Discord account without a verified e-mail address cannot sign in (the login page says so).
- An account made through Discord has no password; **I forgot my password** (needs SMTP) or **Password reset link** on the Users page gives it one.

It needs a public `https://` address as `BASE_URL`; Erpegownik builds the redirect address from it.

### Setting it up in Discord

Once, about five minutes, with any Discord account (it owns the application; it is not the one the players sign in with).

1. Open https://discord.com/developers/applications and press **New Application**. Name it `Erpegownik`, accept the terms and press **Create**.
2. In the left menu open **OAuth2**. Under **Client information** copy the **Client ID**. Press **Reset Secret** (or **Copy**, if the secret is shown) and copy the **Client Secret** now: Discord shows it only once.
3. In the same **OAuth2** page, under **Redirects**, press **Add Redirect** and enter your `BASE_URL` followed by `/api/auth/discord/callback`, for example `https://erpegownik.example.com/api/auth/discord/callback`. It has to match to the last character. Press **Save Changes**.
4. Nothing else is needed for the sign-in itself: no *Installation* settings, no *Public Bot*. Erpegownik builds the authorisation address itself, with the scopes `identify email`. (The dice bot of the same application is set up in the next section.)

Then give the two values to Erpegownik.

On Unraid: **Docker** tab → click the Erpegownik icon → **Edit** → fill in **Discord client ID** and **Discord client secret** → **Apply**.

On any other Docker host, add `-e DISCORD_CLIENT_ID=...` and `-e DISCORD_CLIENT_SECRET='...'` to the command of the quick start (the full command with both providers is in the Google section above).

Both variables are needed. With only one of them the container logs a warning and the button stays off.

Check it: the log now says `Discord sign-in on` in the start line. Open the login page in a private window: the button **Sign in with Discord** is under the form. Press it, press **Authorise** on Discord's page, and you land on the start page.

If it does not work:

| What you see | Reason |
|---|---|
| Discord's page says *Invalid OAuth2 redirect_uri* | The address in step 3 is not the one Erpegownik sends: compare it with `BASE_URL` + `/api/auth/discord/callback` character by character. |
| Back on the login page with *Signing in with Discord failed*, and in the log `[discord] sign-in failed: invalid_client (HTTP 401)` | The client ID or the secret in the container is wrong. Typical mistakes: the **Token** from the **Bot** page pasted instead of the **Client Secret** from **OAuth2**, a space copied with it, a secret that was reset and not copied again. This error comes from Discord's answer to the container, so neither the tunnel nor Cloudflare is involved. |
| The same, with `invalid_grant` in the log | The page was reloaded after the sign-in had already finished, or the redirect address differs from the registered one. |
| *The Discord sign-in expired or was interrupted* | It took more than ten minutes, the container was restarted in the middle, or the cookie was blocked. Try again. |
| *Discord has not verified this e-mail address* | Confirm the address in Discord's own settings first. |
| *This account is already connected to a different Discord account* | See the rules above. |

The log never contains the secret, the authorisation code or a token; a failed sign-in logs only a short reason. A player who no longer wants it can remove Erpegownik under **Settings → Authorized Apps** in Discord. To stop accepting Discord, empty the two fields and restart the container.

## Dice bot on Discord

Erpegownik has a dice bot. It only sends messages (a roll made on a character sheet is posted in a channel), so it needs no gateway connection and no permissions beyond writing in that channel. Without a token everything still works: rolls are made in the browser and nobody else sees them.

It lives in **the same Discord application** as *Sign in with Discord* (see above): one application, one name, one Client ID. The login uses its **OAuth2** part (`DISCORD_CLIENT_ID` + `DISCORD_CLIENT_SECRET`), the dice bot its **Bot** part (`DISCORD_BOT_TOKEN`). They are three different values; the most common mistake is pasting the bot token where the Client Secret belongs (the log then says `invalid_client (HTTP 401)`).

1. Open https://discord.com/developers/applications and pick the application (or press **New Application** and give it a name; it is the name the bot shows in the channel and on the login consent screen).
2. In the left menu open **Bot**, press **Reset Token**, then **Copy**. Paste the token only into the next step. If it ever leaks, press **Reset Token** again, which invalidates the old one.
3. Put the token in the **Discord bot token** field of the container (`DISCORD_BOT_TOKEN`) and restart the container. The log then shows `dice bot: <name>`. `DISCORD_CLIENT_ID` is the one from the sign-in setup; with it the **Settings** page shows the link that adds the bot to a server even when the token does not work yet. For a container that already exists on Unraid: **Docker** tab → click the container → **Edit** → **+ Add another Path, Port, Variable, Label or Device** → *Config Type* **Variable**, *Name* `Discord bot token`, *Key* `DISCORD_BOT_TOKEN`, *Value* the token → **Apply**.
4. In **Administrator settings** → **Settings** you see tiles with the state of the bot, the CPU and the memory of the container, and the link **Add the bot to a server**. Press the link, pick the server in Discord and confirm. The bot asks for *View Channel*, *Send Messages*, *Embed Links*, *Attach Files* and *Manage Webhooks*, nothing else (*Attach Files* is for the picture of a character, which goes with a roll as its thumbnail; *Manage Webhooks* is what lets a roll appear under the player's own name and picture; a bot that was added with a link without either keeps working, only without the pictures or with the name above the title; see the bullets below). A bot that is **already on a server** does not get the new permission by itself: press the link again and confirm for the same server (Discord adds the permission to the bot's role), or give the bot's role *Manage Webhooks* under **Server Settings** → **Roles**. Which of the two Discord accepts without removing the bot first is from memory and has not been tried. Then every player **connects their account to Discord** once (**Account** → **Discord** → **Connect Discord**; the same button appears in the sheet's settings when it is needed). Then open a character sheet, go to its last tab **Settings**, choose **Through the Discord bot**, press **Refresh the list**, and choose the **Server** and the **Channel**. The choice is saved with the sheet (each sheet has its own), and **Send a test message** checks that the bot may write there.

The names of the buttons in Discord's portal are those of its English interface.

What to know:

- The result of a Discord roll is made by the server, from the operating system's random source (the same code and method as in the browser, see [rules.md](rules.md#how-the-dice-were-checked) for how it was checked), so a browser cannot post a result it made up.
- Discord allows only a few messages a second in a channel. Messages wait their turn in a queue per channel and arrive in order; the rate limit is waited out and tried again. If the channel stays busy for more than a few seconds, the roll says "waiting in Discord's queue" and the message still goes out.
- A roll that the bot could not post (no access to the channel, an invalid token) is still shown on the sheet, with the reason.
- Pushing a roll and spending Luck are checked by the server against the failed roll it made, so a browser cannot post a made-up result. The server remembers such a roll for two hours (and until it restarts).
- The bot never pings anyone, whatever a character is called. Each user can make 30 rolls a minute.
- **Each person sees only what is open to them.** The lists hold the servers where the bot is *and* the person is a member, and the text channels in which the person may write (roles and channel permissions are worked out as Discord does) *and* the bot may post (*View Channel*, *Send Messages*, *Embed Links*). A sheet can only be pointed at such a channel. So a channel that is closed to a player is not offered to that player, even though the bot sees it.
- **Connecting an account keeps only the number of the Discord account.** The button asks Discord for the scope `identify` only (who you are), keeps the number, and throws the token away at once, like the sign-in does. There is no token in the database to steal. It comes back to the same address as the sign-in, so there is nothing more to register in the Developer Portal. It needs `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET` (the sign-in settings); without them the sheet's settings say so. **Disconnect Discord** on the account page removes the number; an account that can sign in only with Discord has to set a password first.
- **It is checked again at every roll.** The bot asks Discord (with its own token, one single member, which needs no privileged intent) whether the person may still write in the channel; the answer is kept for half a minute. A player whose role was taken away keeps the roll, which is shown on the sheet as usual, but the message is not posted (*You no longer have access to that channel…*). The channel stays set on the sheet, so when the access comes back, posting works again. A person who is timed out in that server cannot post either.
- **Every message is signed.** The line above the title is the name the person goes by in that server (the nickname, else the Discord name) with their picture, so two sheets of the same character and the same picture can be told apart. The name comes from Discord, never from the browser. The sheet's character stays the title.
- **A roll appears as if the player had sent it.** Where the bot has *Manage Webhooks* in the channel, it makes one webhook there (named *Erpegownik*, visible under **Edit Channel** → **Integrations** → **Webhooks**), keeps it in the database (table `discord_webhooks`, one row per channel) and posts through it with the player's name in that server and their picture; the message carries the *APP* label that Discord puts on everything a webhook or a bot posts, so this is a look, not a way to impersonate anyone: the name and picture come from the member lookup, never from the browser. A webhook the bot made earlier is found again after a restart or after the database is lost. If someone deletes the webhook, the bot makes a new one at the next roll. Where it may not make one, or Discord refuses the name (a webhook name may not contain *clyde* or *discord*, and is at most 80 characters) or the message, the bot posts the message itself, with the person's name above the title, exactly as before; a channel where the bot could not get a webhook is not asked again for 30 seconds, so a permission just given works at the next roll. **When a roll does not come as the player**, the sheet says so under the roll (*Posted by the bot, not under your name: …*) and after **Send a test message**, with what Discord itself answered (for example `listing webhooks: HTTP 403, Discord 50013: Missing Permissions` means the bot lacks *Manage Webhooks* in that channel: look at the channel's own permissions, **Edit Channel** → **Permissions**, for an overwrite that denies it). The same reason is in the container's log once per channel: a line starting `[erpegownik] dice bot: a roll in channel`. A roll whose answer from Discord never came is **not** posted a second time. The webhook's address is a secret like the token: it lives only in the database, and never in a log, a response or the export of the data.
- The token lives only in the environment of the container. It is never written to the database or the log.
- The picture of a character is cropped by the person in the browser (drag and zoom under a round mask) and shrunk to 256 × 256 pixels (JPEG, usually 20–40 KB) and kept in the database, in a table of its own. Only the owner of the sheet, an administrator and the members of a campaign the sheet is in can fetch it; only PNG, JPEG and WebP are accepted, never SVG, at most 300 KB; it goes away with the sheet. When a sheet rolls through the bot, the picture is attached to each message as its thumbnail.
- Checked so far only against a fake Discord API (the requests and the error handling are tested; making and using webhooks included). The bot of the former Charmancer was already on real servers, so the first real roll through Erpegownik is the first real test of this code.

## Moving an installation to the Erpegownik image name

Until 2026-11-16 the image was called `ghcr.io/radzupl/chronomancer`. Releases now go to `ghcr.io/radzupl/erpegownik`, and the old name gets no new versions. A running container is switched like this, and nothing in the data folder changes (the database file keeps its name):

1. The first run of the *Test, build and release* workflow after the rename creates the package. Make it public once: https://github.com/users/RadzuPL/packages/container/erpegownik/settings → **Danger Zone** → **Change visibility** → **Public**.
2. In Unraid open the **Docker** tab → the container → **Edit**, switch to **Advanced View** if needed, and set **Repository** to `ghcr.io/radzupl/erpegownik:latest`. If you also rename the container, change **Name** and, in the Cloudflare tunnel, the service address when it uses the container name (`erpegownik:3000`). Keep the **Data** path as it is. **Apply**.

## Moving over from Charmancer

For the maintainer's own move; there were no other users. The names of the container, the domain, the repository and the image are **not** changed by the merge (they are changed later, on their own).

1. In the old Charmancer, for every sheet worth keeping: **My sheets** → **Export** (tick **Include session notes** if you want them). Each makes a `*.charmancer.json` file.
2. In Erpegownik: **My sheets** → **Import from file**, one file at a time. Files written by Charmancer (`charmancer-card`) are read; every import makes a **new** sheet.
3. The Discord application of Charmancer becomes the one of Erpegownik: rename it in the Developer Portal if you like, then set `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` (OAuth2 → Client Secret, **not** the bot token) and `DISCORD_BOT_TOKEN` in the container, and add the redirect address from *Sign in with Discord* step 3 under **OAuth2** → **Redirects**. The bot stays on the servers it is already on.
4. Stop the old Charmancer container when the sheets are across. Its database is not read by Erpegownik, on purpose.

## Admin tasks (Users page)

| Button | Effect |
|---|---|
| **Add user** | Opens a form (e-mail, password, administrator). The account is active at once and needs no e-mail; hand the password to the user. **Generate** makes a 16-character password. |
| **Activate** | Confirms the account without the e-mail link. |
| **Send activation link** | Mails a fresh link (only when SMTP is on). |
| **Block** / **Unblock** | A blocked user is logged out at once and cannot log in. |
| **Make admin** / **Remove admin** | Role change. You cannot change your own account, and the last active admin cannot be removed. |
| **Password reset link** | Creates a one-hour link that you hand to the user. |
| **Delete** (then **Sure?**) | Removes the account and everything that belongs to it. |

## Backup and restore

All state is in the data folder (`chronomancer.sqlite`, plus `-wal` and `-shm` files while the container runs). For a consistent copy stop the container first, then copy the three files:

```bash
mkdir -p /mnt/user/backups/erpegownik && cp /mnt/nvme/appdata/erpegownik/chronomancer.sqlite* /mnt/user/backups/erpegownik/
```

To restore, stop the container, put the files back into the data folder and start it again.

## Security notes

- Passwords are stored as scrypt hashes; activation, reset and session tokens are stored only as SHA-256 hashes.
- The session cookie is `HttpOnly`, `SameSite=Lax` and `Secure` when `BASE_URL` is `https://`. State-changing requests must be JSON, and requests coming from another site (foreign `Origin` header) are rejected.
- Limits: registration 10/hour per address and 3/hour per e-mail, login 40 per 15 minutes per address and 10 per 15 minutes per account, password reset requests 10/hour per address and 3/hour per e-mail. They live in memory and reset when the container restarts.
- Someone else's sessions, campaigns and busy times always answer "not found", also for administrators.
- Sign-up and "forgot password" answer identically whether or not the address exists.
- Sign in with Google: the state of each sign-in is kept in the memory of the container and in a cookie that only the return address receives, so a sign-in that someone else started cannot be finished in your browser. The answer from Google is accepted only when Erpegownik fetched it itself from Google's token endpoint, with the secret and a one-time PKCE verifier, and its issuer, audience, expiry and nonce are checked. The limits: 30 presses of the button and 30 returns per 15 minutes per address, 10 new accounts per hour per address (like the other limits, in memory).
- The sign-in with Google is the one request that changes something and is not JSON: it is the page Google sends the browser back to. The cookie above (`SameSite=Lax`) and the state in it are what protect it.
