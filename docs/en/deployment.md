# Deployment

🇵🇱 [Wersja polska](../pl/deployment.md)

Chronomancer is one container with one folder of data (a SQLite database). The image is built automatically by GitHub Actions and published to GitHub Container Registry:

https://github.com/RadzuPL/chronomancer/pkgs/container/chronomancer

The image is public (the repository is private for now), so Unraid pulls it without any login.

## Unraid

The steps use the Unraid **Docker** tab and a ready template, [unraid/chronomancer.xml](../../unraid/chronomancer.xml).

### 1. Create the template file

Open the Unraid terminal, paste the whole block below and press Enter. It creates the file `/boot/config/plugins/dockerMan/templates-user/my-chronomancer.xml` (the same content as [unraid/chronomancer.xml](../../unraid/chronomancer.xml)). **Only for the first installation**: if a container made from this template already exists, the command overwrites its template and every value saved in it; to add new variables to an existing one use *Adding variables to an existing container* below.

```bash
mkdir -p /boot/config/plugins/dockerMan/templates-user && cat > /boot/config/plugins/dockerMan/templates-user/my-chronomancer.xml <<'EOF'
<?xml version="1.0"?>
<Container version="2">
  <Name>chronomancer</Name>
  <Repository>ghcr.io/radzupl/chronomancer:latest</Repository>
  <Registry>https://github.com/RadzuPL/chronomancer/pkgs/container/chronomancer</Registry>
  <Network>bridge</Network>
  <MyIP/>
  <Shell>sh</Shell>
  <Privileged>false</Privileged>
  <Support>https://github.com/RadzuPL/chronomancer/issues</Support>
  <Project>https://github.com/RadzuPL/chronomancer</Project>
  <Overview>Chronomancer – self-hosted tabletop RPG session log: a personal diary of sessions and campaigns, an internal calendar with busy times, and yearly statistics (sessions, hours, systems, campaigns). Accounts with e-mail confirmation, Google or Discord sign-in, PL/EN switch. / Self-hostowany dziennik sesji RPG: osobisty terminarz sesji i kampanii, wewnętrzny kalendarz z zajętymi terminami oraz statystyki roczne (sesje, godziny, systemy, kampanie). Konta z potwierdzeniem e-mail lub logowaniem przez Google albo Discorda, przełącznik PL/EN.</Overview>
  <Category>Tools:</Category>
  <WebUI>http://[IP]:[PORT:3000]/</WebUI>
  <TemplateURL>https://raw.githubusercontent.com/RadzuPL/chronomancer/main/unraid/chronomancer.xml</TemplateURL>
  <Icon>https://raw.githubusercontent.com/RadzuPL/chronomancer/main/unraid/icon.svg</Icon>
  <ExtraParams/>
  <PostArgs/>
  <CPUset/>
  <DateInstalled/>
  <DonateText/>
  <DonateLink/>
  <Requires/>
  <Config Name="WebUI Port" Target="3000" Default="3000" Mode="tcp" Description="Port of the web interface." Type="Port" Display="always" Required="true" Mask="false">3000</Config>
  <Config Name="Data" Target="/data" Default="/mnt/nvme/appdata/chronomancer" Mode="rw" Description="SQLite database. Use a direct pool path (not /mnt/user)." Type="Path" Display="always" Required="true" Mask="false">/mnt/nvme/appdata/chronomancer</Config>
  <Config Name="Public URL" Target="BASE_URL" Default="https://chronomancer.example.com" Mode="" Description="Address users open in the browser, WITHOUT a trailing slash. Used in e-mail links and for the cookie Secure flag (https)." Type="Variable" Display="always" Required="true" Mask="false">https://chronomancer.example.com</Config>
  <Config Name="Admin e-mail" Target="ADMIN_EMAIL" Default="" Mode="" Description="Account that is created (or promoted to administrator) at start." Type="Variable" Display="always" Required="true" Mask="false"/>
  <Config Name="Admin password" Target="ADMIN_PASSWORD" Default="" Mode="" Description="Password for a NEW admin account (at least 10 characters). An existing account's password is never overwritten. Can be removed from the template after the first start." Type="Variable" Display="always" Required="true" Mask="true"/>
  <Config Name="Open registration" Target="REGISTRATION_ENABLED" Default="true" Mode="" Description="true = anyone can create an account (it still has to be activated by e-mail link or by an admin). false = only admins' accounts." Type="Variable" Display="always" Required="false" Mask="false">true</Config>
  <Config Name="Behind a reverse proxy" Target="TRUST_PROXY" Default="true" Mode="" Description="true = read the visitor IP from CF-Connecting-IP / X-Forwarded-For (needed behind Cloudflare, a tunnel or a proxy, otherwise all visitors share one rate limit). Set false only if the container is reachable directly." Type="Variable" Display="always" Required="false" Mask="false">true</Config>
  <Config Name="SMTP host" Target="SMTP_HOST" Default="" Mode="" Description="Leave empty to switch e-mail off: accounts are then activated by an admin from the Users page." Type="Variable" Display="advanced" Required="false" Mask="false"/>
  <Config Name="SMTP port" Target="SMTP_PORT" Default="587" Mode="" Description="587 (STARTTLS) or 465 (TLS)." Type="Variable" Display="advanced" Required="false" Mask="false">587</Config>
  <Config Name="SMTP TLS from start" Target="SMTP_SECURE" Default="" Mode="" Description="true for port 465. Empty = automatic (true only for 465)." Type="Variable" Display="advanced" Required="false" Mask="false"/>
  <Config Name="SMTP user" Target="SMTP_USER" Default="" Mode="" Description="" Type="Variable" Display="advanced" Required="false" Mask="false"/>
  <Config Name="SMTP password" Target="SMTP_PASS" Default="" Mode="" Description="" Type="Variable" Display="advanced" Required="false" Mask="true"/>
  <Config Name="SMTP sender" Target="SMTP_FROM" Default="" Mode="" Description='Sender shown in e-mails, e.g. Chronomancer &lt;no-reply@example.com&gt;. Empty = SMTP user.' Type="Variable" Display="advanced" Required="false" Mask="false"/>
  <Config Name="Google client ID" Target="GOOGLE_CLIENT_ID" Default="" Mode="" Description="Optional. Client ID of the Google OAuth client (it ends with .apps.googleusercontent.com). Together with the secret it adds the Sign in with Google button. Setup: docs/en/deployment.md, section Sign in with Google." Type="Variable" Display="always" Required="false" Mask="false"/>
  <Config Name="Google client secret" Target="GOOGLE_CLIENT_SECRET" Default="" Mode="" Description="Optional. Client secret of the same Google OAuth client. Both fields must be filled in, otherwise the button stays off." Type="Variable" Display="always" Required="false" Mask="true"/>
  <Config Name="Discord client ID" Target="DISCORD_CLIENT_ID" Default="" Mode="" Description="Optional. Application ID of the Discord application (Developer Portal, OAuth2, Client ID). Together with the secret it adds the Sign in with Discord button. Setup: docs/en/deployment.md, section Sign in with Discord." Type="Variable" Display="always" Required="false" Mask="false"/>
  <Config Name="Discord client secret" Target="DISCORD_CLIENT_SECRET" Default="" Mode="" Description="Optional. Client secret of the same Discord application. Both fields must be filled in, otherwise the button stays off." Type="Variable" Display="always" Required="false" Mask="true"/>
  <Config Name="Session length (days)" Target="SESSION_DAYS" Default="30" Mode="" Description="How long a login stays valid." Type="Variable" Display="advanced" Required="false" Mask="false">30</Config>
  <Config Name="User ID (PUID)" Target="PUID" Default="99" Mode="" Description="Owner of the files in /data (99 = nobody on Unraid)." Type="Variable" Display="advanced" Required="false" Mask="false">99</Config>
  <Config Name="Group ID (PGID)" Target="PGID" Default="100" Mode="" Description="Group of the files in /data (100 = users on Unraid)." Type="Variable" Display="advanced" Required="false" Mask="false">100</Config>
</Container>
EOF
```

### 2. Create the container

1. Open the **Docker** tab and click **Add Container**.
2. In the **Template** drop-down choose **my-chronomancer** (section *User templates*).
3. Fill in the fields that are always visible:
   - **WebUI Port**: `3000` (change it if the port is taken).
   - **Data**: `/mnt/nvme/appdata/chronomancer`. Use a direct pool path; do not put the database under `/mnt/user` (FUSE and SQLite do not get along).
   - **Public URL**: the address people will open, with `https://` and **without** a trailing slash, for example `https://chronomancer.example.com`.
   - **Admin e-mail** and **Admin password** (at least 10 characters).
   - **Open registration**: `true` or `false`.
   - **Behind a reverse proxy**: leave `true` when the app is reached through Cloudflare, a tunnel or any proxy.
4. Click **Show more settings...** to reach SMTP and the other advanced fields (see *E-mail* below). You can leave them empty.
5. Click **Apply**. Wait for the image to download and the container to start.

### 3. First start

Click the container icon → **WebUI**, or open the **Public URL**. Log in with the admin e-mail and password. The log (container icon → **Logs**) should contain a line like:

```
[chronomancer] v0.1.0 listening on 0.0.0.0:3000 (https://chronomancer.example.com), mail off (accounts are activated by an admin), registration open, Google sign-in off, Discord sign-in off
```

The admin password is only read when the account does not exist yet. After the first start you can open the container's settings (**Edit**) and empty the **Admin password** field.

### 4. Updates

Every push to the repository is a release: it publishes a new `latest` image together with a numbered one (`:X.Y.Z`, see [releases](releases.md)), and the version is shown in the footer of the app. In the **Docker** tab click **Check for Updates**, then **apply update** next to Chronomancer. The data folder is kept, the database is migrated automatically on start.

## Any other Docker host

```bash
docker run -d --name chronomancer --restart unless-stopped -p 3000:3000 -v /mnt/nvme/appdata/chronomancer:/data -e BASE_URL=https://chronomancer.example.com -e ADMIN_EMAIL=you@example.com -e ADMIN_PASSWORD='change-me-please-123' -e TRUST_PROXY=true ghcr.io/radzupl/chronomancer:latest
```

## Behind Cloudflare (tunnel and subdomain)

The way Chronomancer is meant to be published: the container is reached only through a Cloudflare Tunnel, under its own subdomain, with no port opened on the router. The names below are those of Cloudflare's English dashboard as of writing; Cloudflare renames things from time to time, so look for the closest one. Cloudflare's own description: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/

If a tunnel to your Unraid server already runs (for another app), you need only steps 3 and 4.

1. Open https://one.dash.cloudflare.com/ (Zero Trust) → **Networks** → **Tunnels** → **Create a tunnel** → **Cloudflared**, name it (for example `unraid`) and **Save tunnel**.
2. Choose **Docker** as the environment. Cloudflare shows a command ending in `--token <long text>`. The text is the secret of the tunnel: put it only into the `cloudflared` container (on Unraid, from Community Applications, the variable usually named `TUNNEL_TOKEN`), never into a file in this repository or a chat. Start the container; the tunnel's status in the dashboard changes to **Healthy**.
3. In the tunnel, open **Public Hostname** (a tab; in the newest dashboard it may be called *Published application routes*) → **Add a public hostname** and fill in:
   - **Subdomain**: `chronomancer`
   - **Domain**: choose your domain from the list (it has to be on Cloudflare)
   - **Type**: `HTTP`
   - **URL**: `<address of the Unraid server>:3000`, for example `192.168.1.10:3000`. If `cloudflared` and Chronomancer share one Docker network, the container name works too: `chronomancer:3000`.
   - **Save hostname**. Cloudflare makes the DNS record (a CNAME to the tunnel) itself.
4. Put the same address into **Public URL** of the container (`BASE_URL`): `https://chronomancer.<your domain>`, with `https://` and without a trailing slash. Cookies get the `Secure` flag from it, e-mail links and the Google redirect address use it. Apply, and open that address.

Other points:

- Keep `TRUST_PROXY=true`. The app then reads the visitor's address from `CF-Connecting-IP` and applies its rate limits per visitor instead of per proxy. Never enable it when the container is reachable directly from the internet, because the header could then be forged.
- Registration is a public endpoint: use your usual Cloudflare WAF and bot rules in front of it. The app itself limits registrations, logins and password resets per address and per account.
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
| `SMTP_FROM` | `Chronomancer <no-reply@example.com>` |

Test it by registering a second account: the activation mail (valid 24 hours) must arrive. If it does not, the reason is in the container log (`[mail] sending failed: ...`). The mail code is the same as in Charmancer, where it was checked against a real server (Gmail, see below); in Chronomancer it has not been run against a real SMTP server yet.

### Sending through a Gmail account

Checked on 2026-11-03 in Charmancer, whose mail code Chronomancer shares, against a real Gmail account: the password-recovery mail arrived. Not yet repeated with Chronomancer itself.

Google does not accept the normal password of an account for SMTP. You need an **app password**: a 16-character password that Google makes for one application, which can be taken away at any time without touching the real password. Google's own description: https://support.google.com/accounts/answer/185833

1. Sign in to the Google account that will send the mail and make sure **2-Step Verification** is on: https://myaccount.google.com/security → section **How you sign in to Google** → **2-Step Verification**. Without it Google does not offer app passwords at all.
2. Open the app passwords page: https://myaccount.google.com/apppasswords
3. In the field for the name type `Chronomancer` and press **Create**.
4. Google shows the password once, as four groups of four letters. Copy it now (it cannot be shown again) and remove the spaces: that is the value of `SMTP_PASS`.

Then put the settings in the container:

| Variable | Unraid field | Value |
|---|---|---|
| `SMTP_HOST` | **SMTP host** | `smtp.gmail.com` |
| `SMTP_PORT` | **SMTP port** | `465` |
| `SMTP_SECURE` | **SMTP TLS from start** | `true` |
| `SMTP_USER` | **SMTP user** | the whole address, e.g. `you@gmail.com` |
| `SMTP_PASS` | **SMTP password** | the app password from step 4, without spaces |
| `SMTP_FROM` | **SMTP sender** | `Chronomancer <you@gmail.com>` |

Port `465` with `SMTP_SECURE=true` encrypts the connection from the first byte. Port `587` with `SMTP_SECURE` left empty also works: the connection is then upgraded to TLS, which Gmail offers.

On Unraid: **Docker** tab → click the Chronomancer icon → **Edit** → **Show more settings...** → fill in the fields above → **Apply**.

On any other Docker host, this is the full command of the quick start with the six variables added (replace `you@gmail.com` and the password):

```bash
docker run -d --name chronomancer --restart unless-stopped -p 3000:3000 -v /mnt/nvme/appdata/chronomancer:/data -e BASE_URL=https://chronomancer.example.com -e ADMIN_EMAIL=you@example.com -e ADMIN_PASSWORD='change-me-please-123' -e TRUST_PROXY=true -e SMTP_HOST=smtp.gmail.com -e SMTP_PORT=465 -e SMTP_SECURE=true -e SMTP_USER=you@gmail.com -e SMTP_PASS=abcdefghijklmnop -e SMTP_FROM='Chronomancer <you@gmail.com>' ghcr.io/radzupl/chronomancer:latest
```

Test as above: register a second account and wait for the activation mail. Gmail sends as the account itself (it replaces another sender address unless that address is a verified alias of the account), so keep `SMTP_FROM` the same as `SMTP_USER`.

If it does not work, read the container log:

- `534-5.7.9 Application-specific password required`: the normal password was used, not the app password.
- `535-5.7.8 Username and Password not accepted`: a typo, a space left in the password, or `SMTP_USER` is not the account the app password was made for.
- The app passwords page says the setting is not available: 2-Step Verification is off, or it is set up with security keys only, or the account is in Google's Advanced Protection programme, or (a company Google Workspace account) the administrator has switched app passwords off.

To stop Chronomancer sending mail, delete its entry on https://myaccount.google.com/apppasswords. The app password is a secret like any other: keep it only in the container settings, not in the repository.

## Sign in with Google

> **Status:** the Google sign-in code is shared with Charmancer, where it was checked on 2026-11-03 against a real Google account. In Chronomancer the maintainer confirmed on 2026-11-13 that signing in works on the real server. The case of an unconfirmed account (registered with a password, never confirmed) has only run against a fake Google, in tests.

With a Google OAuth client set up, the login and sign-up pages get a **Sign in with Google** button. Whoever uses it needs no password and no confirmation e-mail: Google has already confirmed the address. Passwords keep working next to it.

How the accounts are matched:

- The key is Google's own id of the person, not the e-mail address (an address can change hands, the id cannot). Chronomancer stores that id and the address; it asks Google for nothing else than the person's name, address and a verified-address flag (the scopes `openid`, `email`, `profile`) and keeps no Google token.
- An address that already has an account in Chronomancer: the first Google sign-in with the same address **is linked to that account**, but only when Google says it has verified the address. The password, if there is one, keeps working.
- An address that registered with a password and never confirmed it (the account is *Inactive*) becomes active, and the password typed at sign-up is **deleted**: nobody proved that address was theirs, and whoever typed it must not keep a way in. Google has just proved it for the person signing in.
- An address with no account gets a new, active one, unless `REGISTRATION_ENABLED` is `false` (then the login page says registration is closed).
- An account that is already linked to one Google account is not handed to another one that has taken over the same address later; the login page says so. An administrator can delete the account to start over.
- A blocked account stays blocked.
- An account made through Google has no password. **I forgot my password** on the login page (needs SMTP) or **Password reset link** on the Users page gives it one; the Google button keeps working.

It needs a public address that Google accepts as a redirect: `https://` and a domain name (Google refuses a raw IP address and plain `http://`, except for `localhost`). `BASE_URL` has to be that address; Chronomancer builds the redirect address from it.

### Setting it up in Google

Once, about ten minutes, with any Google account (it owns the project; it is not the one the players sign in with). Google's pages and buttons are in the language of that account; the names below are the English ones. The steps follow Google's help pages: https://support.google.com/cloud/answer/15544987 (the app), https://support.google.com/cloud/answer/15549257 (the client) and https://support.google.com/cloud/answer/15549945 (the audience). Google changes this console from time to time; if a name differs, look for the one that is closest.

1. Open https://console.cloud.google.com/ and sign in. At the top, in the project selector, choose **New project**, name it `Chronomancer` and press **Create**. Then select it in the selector. No paid service is used.
2. Open https://console.cloud.google.com/auth/overview (menu: **Google Auth Platform**) and press **Get started**:
   - **App Information**: **App name** `Chronomancer`, **User support email** your address. **Next**.
   - **Audience**: **External**. **Next**.
   - **Contact Information**: your address. **Next**.
   - **Finish**: tick the agreement with the user data policy, press **Continue**, then **Create**.
3. Open https://console.cloud.google.com/auth/clients (menu: **Google Auth Platform**, **Clients**) and press **Create client**:
   - **Application type**: **Web application**.
   - **Name**: `Chronomancer`.
   - **Authorized JavaScript origins**: leave empty (the whole exchange happens on the server).
   - **Authorized redirect URIs**: **Add URI** and enter your `BASE_URL` followed by `/api/auth/google/callback`, for example `https://chronomancer.example.com/api/auth/google/callback`. It has to match to the last character: `https`, no slash at the end, the path as written. Google says a change here may take from a few minutes to a few hours to start working.
   - Press **Create**.
4. A window shows **Client ID** (ends with `.apps.googleusercontent.com`) and **Client secret**. Copy both now: Google shows the secret only at creation. (If you lose it, open the client on the **Clients** page and make a new secret there.)
5. Open https://console.cloud.google.com/auth/audience (menu: **Audience**). **Publishing status** says **Testing**. Press **Publish app** and confirm, so that it says **In production**. In *Testing* Google lets in only the people listed under **Test users**, up to 100. Chronomancer asks only for the three basic sign-in scopes (`openid`, `email`, `profile`). Google's help treats them as an exception to the Testing limits, and none of them is a sensitive or restricted scope, which is what Google's verification is for. What you may notice: Google shows the app's name on the consent screen only after verification. That is cosmetic.
6. **Data Access** needs no changes.

Then give the two values to Chronomancer.

On Unraid: **Docker** tab → click the Chronomancer icon → **Edit** → fill in **Google client ID** and **Google client secret** (both are among the fields visible at once) → **Apply**.

On any other Docker host, this is the full command of the quick start with the two variables added (replace the values):

```bash
docker run -d --name chronomancer --restart unless-stopped -p 3000:3000 -v /mnt/nvme/appdata/chronomancer:/data -e BASE_URL=https://chronomancer.example.com -e ADMIN_EMAIL=you@example.com -e ADMIN_PASSWORD='change-me-please-123' -e TRUST_PROXY=true -e GOOGLE_CLIENT_ID=123456789-abcdef.apps.googleusercontent.com -e GOOGLE_CLIENT_SECRET='GOCSPX-your-secret' -e DISCORD_CLIENT_ID=123456789012345678 -e DISCORD_CLIENT_SECRET='your-discord-secret' ghcr.io/radzupl/chronomancer:latest
```

Both variables are needed. With only one of them the container logs a warning and the button stays off.

Check it: the log (container icon → **Logs**) now says `Google sign-in on` in the start line. Open the login page in a private window: the button **Sign in with Google** is under the form. Press it, choose an account, and you land on the start page.

If it does not work:

| What you see | Reason |
|---|---|
| Google's own error page with `redirect_uri_mismatch` | The address in step 3 is not the one Chronomancer sends: compare it with `BASE_URL` + `/api/auth/google/callback` character by character (Google's error page usually lists the request details, among them the `redirect_uri` it received). Or the change has not reached Google yet: wait. |
| Google says the app is blocked, or that access is only for test users | The audience is still *Testing* (step 5), and the account is not among the test users. |
| Back on the login page with *Signing in with Google failed*, and in the log `[google] sign-in failed: invalid_client` | The client ID or the secret in the container is wrong (a space, a letter, the secret of another client). |
| The same, with `invalid_grant` or `redirect_uri_mismatch` in the log | The address is different from the registered one (as above), or the page was reloaded after the sign-in had already finished. |
| *The Google sign-in expired or was interrupted* | The sign-in took more than ten minutes, the container was restarted in the middle, or the cookie was blocked (a browser that refuses cookies cannot sign in at all). Try again. |
| *Google has not verified this e-mail address* | The Google account has an address that Google itself has not confirmed (rare). Use a different account. |
| *This account is already connected to a different Google account* | See the rules above. |

The log never contains the secret, the authorization code or a token; a failed sign-in logs only a short reason.

A player who no longer wants to use it can remove Chronomancer from https://myaccount.google.com/connections. To stop accepting Google altogether, empty the two fields (or remove the variables) and restart the container: the button disappears; accounts made through Google stay and can get a password as described above.

## Sign in with Discord

> **Status:** the Discord sign-in was confirmed by the maintainer on the real server on 2026-11-15 (a sign-in through a real Discord account). The names of the pages and buttons in the Developer Portal below are from memory of how it looked; Discord changes it from time to time, so go by the names on screen.

With a Discord application set up, the login and sign-up pages get a **Sign in with Discord** button next to the Google one (each shows only when it is configured). Whoever uses it needs no password and no confirmation e-mail: Discord has already confirmed the address.

How the accounts are matched is the same as for Google (see above):

- The key is Discord's own numeric id of the person, not the e-mail address. Chronomancer stores that id and the address; it asks Discord only for the scopes `identify` and `email`, uses them once to read the profile, and keeps no Discord token (it also asks Discord to revoke the token right away).
- An address that already has an account in Chronomancer is **linked** on the first Discord sign-in, but only when Discord says the address is verified. An address that was never confirmed (the account is *Inactive*) becomes active and its password is deleted. A blocked account stays blocked. An account linked to one Discord account is not handed to another.
- An address with no account gets a new, active one, unless `REGISTRATION_ENABLED` is `false`.
- A Discord account without a verified e-mail address cannot sign in (the login page says so).
- An account made through Discord has no password; **I forgot my password** (needs SMTP) or **Password reset link** on the Users page gives it one.

It needs a public `https://` address as `BASE_URL`; Chronomancer builds the redirect address from it.

### Setting it up in Discord

Once, about five minutes, with any Discord account (it owns the application; it is not the one the players sign in with).

1. Open https://discord.com/developers/applications and press **New Application**. Name it `Chronomancer`, accept the terms and press **Create**.
2. In the left menu open **OAuth2**. Under **Client information** copy the **Client ID**. Press **Reset Secret** (or **Copy**, if the secret is shown) and copy the **Client Secret** now: Discord shows it only once.
3. In the same **OAuth2** page, under **Redirects**, press **Add Redirect** and enter your `BASE_URL` followed by `/api/auth/discord/callback`, for example `https://chronomancer.example.com/api/auth/discord/callback`. It has to match to the last character. Press **Save Changes**.
4. Nothing else is needed: no bot, no *Installation* settings, no *Public Bot*. Chronomancer builds the authorisation address itself, with the scopes `identify email`.

Then give the two values to Chronomancer.

On Unraid: **Docker** tab → click the Chronomancer icon → **Edit** → fill in **Discord client ID** and **Discord client secret** → **Apply**.

On any other Docker host, add `-e DISCORD_CLIENT_ID=...` and `-e DISCORD_CLIENT_SECRET='...'` to the command of the quick start (the full command with both providers is in the Google section above).

Both variables are needed. With only one of them the container logs a warning and the button stays off.

Check it: the log now says `Discord sign-in on` in the start line. Open the login page in a private window: the button **Sign in with Discord** is under the form. Press it, press **Authorise** on Discord's page, and you land on the start page.

If it does not work:

| What you see | Reason |
|---|---|
| Discord's page says *Invalid OAuth2 redirect_uri* | The address in step 3 is not the one Chronomancer sends: compare it with `BASE_URL` + `/api/auth/discord/callback` character by character. |
| Back on the login page with *Signing in with Discord failed*, and in the log `[discord] sign-in failed: invalid_client (HTTP 401)` | The client ID or the secret in the container is wrong. Typical mistakes: the **Token** from the **Bot** page pasted instead of the **Client Secret** from **OAuth2**, a space copied with it, a secret that was reset and not copied again. This error comes from Discord's answer to the container, so neither the tunnel nor Cloudflare is involved. |
| The same, with `invalid_grant` in the log | The page was reloaded after the sign-in had already finished, or the redirect address differs from the registered one. |
| *The Discord sign-in expired or was interrupted* | It took more than ten minutes, the container was restarted in the middle, or the cookie was blocked. Try again. |
| *Discord has not verified this e-mail address* | Confirm the address in Discord's own settings first. |
| *This account is already connected to a different Discord account* | See the rules above. |

The log never contains the secret, the authorisation code or a token; a failed sign-in logs only a short reason. A player who no longer wants it can remove Chronomancer under **Settings → Authorized Apps** in Discord. To stop accepting Discord, empty the two fields and restart the container.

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
mkdir -p /mnt/user/backups/chronomancer && cp /mnt/nvme/appdata/chronomancer/chronomancer.sqlite* /mnt/user/backups/chronomancer/
```

To restore, stop the container, put the files back into the data folder and start it again.

## Security notes

- Passwords are stored as scrypt hashes; activation, reset and session tokens are stored only as SHA-256 hashes.
- The session cookie is `HttpOnly`, `SameSite=Lax` and `Secure` when `BASE_URL` is `https://`. State-changing requests must be JSON, and requests coming from another site (foreign `Origin` header) are rejected.
- Limits: registration 10/hour per address and 3/hour per e-mail, login 40 per 15 minutes per address and 10 per 15 minutes per account, password reset requests 10/hour per address and 3/hour per e-mail. They live in memory and reset when the container restarts.
- Someone else's sessions, campaigns and busy times always answer "not found", also for administrators.
- Sign-up and "forgot password" answer identically whether or not the address exists.
- Sign in with Google: the state of each sign-in is kept in the memory of the container and in a cookie that only the return address receives, so a sign-in that someone else started cannot be finished in your browser. The answer from Google is accepted only when Chronomancer fetched it itself from Google's token endpoint, with the secret and a one-time PKCE verifier, and its issuer, audience, expiry and nonce are checked. The limits: 30 presses of the button and 30 returns per 15 minutes per address, 10 new accounts per hour per address (like the other limits, in memory).
- The sign-in with Google is the one request that changes something and is not JSON: it is the page Google sends the browser back to. The cookie above (`SameSite=Lax`) and the state in it are what protect it.
