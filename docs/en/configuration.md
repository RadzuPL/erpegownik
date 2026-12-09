# Quick start and configuration

🇵🇱 [Wersja polska](../pl/configuration.md)

## Quick start

Unraid (step by step): [deployment.md](deployment.md) · template: [unraid/erpegownik.xml](../../unraid/erpegownik.xml)

Any Docker host:

```bash
docker run -d --name erpegownik --restart unless-stopped -p 3000:3000 -v /mnt/cache/appdata/erpegownik:/data -e BASE_URL=https://erpegownik.example.com -e ADMIN_EMAIL=you@example.com -e ADMIN_PASSWORD='change-me-please-123' -e TRUST_PROXY=true ghcr.io/radzupl/erpegownik:latest
```

Open the address, log in with the admin account, done. Without `SMTP_*` variables e-mail is off and you activate new accounts yourself on the **Users** page (an account made with the Google button is active at once: Google has confirmed the address).

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `BASE_URL` | `http://localhost:3000` | Public address, no trailing slash. Used in e-mail links; `https://` turns on the cookie `Secure` flag. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | – | Admin account created (or promoted) at start. The password is used only when the account does not exist yet (min. 10 characters). |
| `REGISTRATION_ENABLED` | `true` | `false` closes public registration. |
| `TRUST_PROXY` | `false` (`true` in the Unraid template) | Take the visitor IP from `CF-Connecting-IP` / `X-Forwarded-For`. Needed behind Cloudflare or any proxy; otherwise all visitors share one rate limit. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | – | E-mail. Empty `SMTP_HOST` = e-mail off. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | – | Optional: the OAuth client of Google. Both together add the **Sign in with Google** button (one alone is ignored with a warning). Setup: [deployment.md](deployment.md#sign-in-with-google). |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | – | Optional: the OAuth2 settings of a Discord application. Both together add the **Sign in with Discord** button (one alone is ignored with a warning). Setup: [deployment.md](deployment.md#sign-in-with-discord). The same Discord application also holds the dice bot (next row); `DISCORD_CLIENT_ID` is then shared, and the Settings page uses it to show the link that adds the bot to a server. |
| `DISCORD_BOT_TOKEN` | – | Optional: the token of the **bot** of the same Discord application (not the OAuth2 client secret). With it the rolls of a character sheet can be posted to a Discord channel; empty = rolls stay in the browser. Setup: [deployment.md](deployment.md#dice-bot-on-discord). |
| `PORT`, `HOST` | `3000`, `0.0.0.0` | Listening address. |
| `WEB_DIR` | `/app/dist/web` in the image | The built web app. Not meant to be changed. |
| `TEMPLATES_DIR` | `/app/templates` in the image | Folder with the game systems and their sheets ([templates.md](templates.md)). Mount your own to add a system without rebuilding. |
| `APP_VERSION` | set by the build | Shown in the page footer and in `/api/health`. |
| `DATA_DIR` | `/data` in the image | Folder with the SQLite database. |
| `SESSION_DAYS` | `30` | Login lifetime. |
| `UPDATE_CHECK` | `true` | Whether the server may ask GitHub whether a newer release exists (the *Version* tile of the administrator's Settings page; a first check 30 seconds after the start, then every 6 hours, and the *Check now* button). One anonymous request to `https://api.github.com/repos/RadzuPL/erpegownik/releases/latest`; nothing is downloaded or installed, and GitHub sees only the address of the server. `false` switches it off; a build without a release number (`dev`) never asks. |
| `OPERATOR_NAME`, `CONTACT_EMAIL` | – | Optional: who runs this instance and the address for questions about personal data. Shown on the privacy policy (`/privacy`) and the terms (`/terms`); when empty, those pages say that the administrator has not given them yet. Set both before you open the instance to people you do not know. |
| `PRIVACY_PROXY`, `PRIVACY_MAIL` | `cloudflare`, `google` | The services named in the privacy policy (`/privacy`, section 4) as processors: the proxy the traffic goes through and the mail server. `cloudflare` and `google` give the full sentence about Cloudflare (tunnel and domain) and Google's SMTP, `none` leaves the entry out, and any other value is the name of the provider (at most 80 characters), put into a generic sentence, for example `PRIVACY_PROXY=nginx` or `PRIVACY_MAIL=Mailgun`. Sign-in with Google and Discord is always described, separately. |
| `PUID`, `PGID` | `99`, `100` | Owner of the files in `/data` (Unraid's nobody:users). The container starts as root only to apply this, then drops privileges. |
