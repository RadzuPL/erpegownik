import type { SmtpConfig } from './config';
import type { Locale } from './db';
import { MAIL_LOGO_CID, MAIL_LOGO_PNG } from './mail-logo';

/** Every message has both parts: the HTML one is what people see, the plain text one is for programs that show no HTML. */
export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Pictures that travel inside the message (the logo), named in the HTML as `cid:<cid>`. Never a remote address. */
  images: MailImage[];
}

export interface MailImage {
  cid: string;
  filename: string;
  contentType: string;
  content: Buffer;
}

export interface Mailer {
  /** False when no SMTP is configured: nothing is sent and the admin has to activate accounts. */
  readonly enabled: boolean;
  send(msg: MailMessage): Promise<void>;
}

export class ConsoleMailer implements Mailer {
  readonly enabled = false;
  async send(msg: MailMessage): Promise<void> {
    // The body holds a single-use link, so it only goes to the log outside production (development convenience).
    const body = process.env.NODE_ENV === 'production' ? '' : `\n${msg.text}`;
    console.log(`[mail disabled] to=${msg.to} subject="${msg.subject}"${body}`);
  }
}

/** SMTP through nodemailer, loaded on demand so the server also runs without it when SMTP is off. */
export class SmtpMailer implements Mailer {
  readonly enabled = true;
  private transport: { sendMail(m: Record<string, unknown>): Promise<unknown> } | null = null;

  constructor(private readonly cfg: SmtpConfig) {}

  private async getTransport() {
    if (this.transport) return this.transport;
    const moduleName = 'nodemailer';
    const mod = (await import(moduleName)) as { default?: any; createTransport?: any };
    const nodemailer = mod.default ?? mod;
    this.transport = nodemailer.createTransport({
      host: this.cfg.host,
      port: this.cfg.port,
      secure: this.cfg.secure,
      auth: this.cfg.user ? { user: this.cfg.user, pass: this.cfg.pass } : undefined,
    });
    return this.transport!;
  }

  async send(msg: MailMessage): Promise<void> {
    const t = await this.getTransport();
    await t.sendMail({
      from: this.cfg.from,
      to: msg.to,
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
      attachments: msg.images.map((i) => ({ filename: i.filename, content: i.content, cid: i.cid, contentType: i.contentType, contentDisposition: 'inline' })),
    });
  }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** What one message says, in one language. `{email}` in `intro` is replaced by the address, in bold in the HTML part. */
interface Copy {
  lang: Locale;
  subject: string;
  /** The line a mail list shows next to the subject. Not visible in the message itself. */
  preview: string;
  heading: string;
  intro: string;
  button: string;
  /** How long the link works. */
  validity: string;
  ignore: string[];
  /** Above the link that is spelled out for programs that do not show the button. */
  fallback: string;
  why: string;
}

// The look of the app in its light theme: the dark bar with the logo and the yellow line, a white card, the yellow button. Mail
// programs ignore most CSS, so everything is a table with inline styles and the colours are plain hex. The only picture is the
// logo and it travels inside the message (`cid:`): nothing is loaded from anywhere, so nothing can tell anybody it was opened.
const C = { page: '#f3f1ea', bar: '#0d1114', accent: '#a68d3c', button: '#8a6d12', buttonText: '#ffffff', card: '#ffffff', text: '#161b1f', muted: '#44515a', line: '#d3cebf', link: '#6f5609' };
const SERIF = "Georgia, 'Times New Roman', serif";
const SANS = "'Segoe UI', -apple-system, Roboto, Helvetica, Arial, sans-serif";

function html(c: Copy, to: string, link: string): string {
  // The address is a link of its own, styled like the text around it: otherwise Gmail makes it a blue underlined one by itself.
  const email = `<a href="mailto:${esc(to)}" style="color:${C.text};font-weight:bold;text-decoration:none;">${esc(to)}</a>`;
  // a function, not a string: a `$&` in an address must not be read as a pattern of `replace`
  const intro = esc(c.intro).replace('{email}', () => email);
  const lines = c.ignore.map((l) => `<p style="margin:0 0 8px;font:15px/1.55 ${SANS};color:${C.muted};">${esc(l)}</p>`).join('');
  return `<!doctype html>
<html lang="${c.lang}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(c.subject)}</title></head>
<body style="margin:0;padding:0;background:${C.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;font-size:1px;line-height:1px;">${esc(c.preview)}${'&nbsp;&zwnj;'.repeat(60)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page};"><tr><td align="center" style="padding:24px 12px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
    <tr><td bgcolor="${C.bar}" style="background:${C.bar};border-bottom:3px solid ${C.accent};border-radius:10px 10px 0 0;padding:16px 28px;"><img src="cid:${MAIL_LOGO_CID}" width="310" height="47" alt="Erpegownik" style="display:block;border:0;width:310px;max-width:100%;height:auto;font:bold 22px ${SERIF};color:#e7e3d8;"></td></tr>
    <tr><td style="background:${C.card};border:1px solid ${C.line};border-top:0;border-radius:0 0 10px 10px;padding:30px 28px 28px;">
      <h1 style="margin:0 0 14px;font:bold 24px/1.3 ${SERIF};color:${C.text};">${esc(c.heading)}</h1>
      <p style="margin:0 0 24px;font:16px/1.6 ${SANS};color:${C.text};">${intro}</p>
      <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 12px;"><tr><td align="center" bgcolor="${C.button}" style="background:${C.button};border-radius:6px;"><a href="${esc(link)}" style="display:inline-block;padding:14px 28px;font:bold 16px ${SANS};color:${C.buttonText};text-decoration:none;border-radius:6px;">${esc(c.button)}</a></td></tr></table>
      <p style="margin:0 0 24px;font:15px/1.55 ${SANS};color:${C.muted};">${esc(c.validity)}</p>
      ${lines}
      <hr style="border:0;border-top:1px solid ${C.line};margin:24px 0 16px;">
      <p style="margin:0 0 4px;font:14px/1.55 ${SANS};color:${C.muted};">${esc(c.fallback)}</p>
      <p style="margin:0;font:14px/1.55 ${SANS};word-break:break-all;"><a href="${esc(link)}" style="color:${C.link};">${esc(link)}</a></p>
    </td></tr>
    <tr><td style="padding:18px 8px 0;text-align:center;font:13px/1.55 ${SANS};color:${C.muted};">${esc(c.why)}<br>Erpegownik · by Radzu</td></tr>
  </table>
</td></tr></table>
</body>
</html>
`;
}

/** The plain text part: the same words, with the link on a line of its own so that every program makes it clickable. */
function text(c: Copy, to: string, link: string): string {
  return [
    'Erpegownik',
    '',
    c.heading,
    '',
    c.intro.replace('{email}', () => to),
    '',
    `→ ${link}`,
    c.validity,
    '',
    ...c.ignore,
    '',
    c.why,
    'Erpegownik · by Radzu',
    '',
  ].join('\n');
}

function compose(to: string, c: Copy, link: string): MailMessage {
  const images: MailImage[] = [{ cid: MAIL_LOGO_CID, filename: 'erpegownik.png', contentType: 'image/png', content: MAIL_LOGO_PNG }];
  return { to, subject: c.subject, text: text(c, to, link), html: html(c, to, link), images };
}

export function activationMail(locale: Locale, to: string, link: string): MailMessage {
  return compose(
    to,
    locale === 'en'
      ? {
          lang: 'en',
          subject: 'Confirm your email address for Erpegownik',
          preview: 'Click the link to activate your account. It is valid for 24 hours.',
          heading: 'Welcome to Erpegownik!',
          intro: 'Thanks for signing up. To activate the account {email}, please confirm your email address.',
          button: 'Confirm email address',
          validity: 'This link is valid for 24 hours.',
          ignore: ["If you didn't sign up, you can safely ignore this email. The account won't be activated."],
          fallback: "If the button doesn't work, copy and paste this link into your browser:",
          why: 'You are receiving this email because this address was used to sign up for Erpegownik.',
        }
      : {
          lang: 'pl',
          subject: 'Potwierdź swój adres e-mail w Erpegowniku',
          preview: 'Kliknij w link, aby aktywować konto. Link jest ważny przez 24 godziny.',
          heading: 'Witaj w Erpegowniku!',
          intro: 'Dziękujemy za rejestrację. Aby aktywować konto {email}, potwierdź swój adres e-mail.',
          button: 'Potwierdź adres e-mail',
          validity: 'Link jest ważny przez 24 godziny.',
          ignore: ['Jeśli ta rejestracja to pomyłka, po prostu zignoruj tę wiadomość. Konto nie zostanie aktywowane.'],
          fallback: 'Jeśli przycisk nie działa, skopiuj poniższy link i wklej go w pasku adresu przeglądarki:',
          why: 'Otrzymujesz tę wiadomość, ponieważ ten adres e-mail został użyty do rejestracji w Erpegowniku.',
        },
    link,
  );
}

export function resetMail(locale: Locale, to: string, link: string): MailMessage {
  return compose(
    to,
    locale === 'en'
      ? {
          lang: 'en',
          subject: 'Reset your Erpegownik password',
          preview: 'Click the link to choose a new password. It is valid for 1 hour.',
          heading: 'Reset your password',
          intro: 'We received a request to reset the password for {email}. Click the button below to choose a new one.',
          button: 'Set a new password',
          validity: 'This link is valid for 1 hour and can be used only once.',
          ignore: ["If you didn't ask for this, you can safely ignore this email. Your password won't change."],
          fallback: "If the button doesn't work, copy and paste this link into your browser:",
          why: 'You are receiving this email because a password reset was requested for the account linked to this address.',
        }
      : {
          lang: 'pl',
          subject: 'Reset hasła w Erpegowniku',
          preview: 'Kliknij w link, aby ustawić nowe hasło. Link jest ważny przez 1 godzinę.',
          heading: 'Resetowanie hasła',
          intro: 'Otrzymaliśmy prośbę o zresetowanie hasła do konta {email}. Kliknij przycisk poniżej, aby ustawić nowe hasło.',
          button: 'Ustaw nowe hasło',
          validity: 'Link jest ważny przez 1 godzinę i można go użyć tylko raz.',
          ignore: ['Jeśli nie zamierzasz zmieniać hasła, zignoruj tę wiadomość. Twoje hasło pozostanie bez zmian.'],
          fallback: 'Jeśli przycisk nie działa, skopiuj poniższy link i wklej go w pasku adresu przeglądarki:',
          why: 'Otrzymujesz tę wiadomość, ponieważ ktoś poprosił o reset hasła do konta powiązanego z tym adresem e-mail.',
        },
    link,
  );
}
