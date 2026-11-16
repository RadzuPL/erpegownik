import type { SmtpConfig } from './config';
import type { Locale } from './db';

/** Every message has both parts: the HTML one is what people see, the plain text one is for programs that show no HTML. */
export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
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
    await t.sendMail({ from: this.cfg.from, to: msg.to, subject: msg.subject, text: msg.text, html: msg.html });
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

// The look of the app (docs: the family's muted yellow). Mail programs ignore most CSS, so everything is a table with inline
// styles, and the colours are plain hex: a dark bar with the name, a white card, a muted yellow button. No pictures and nothing
// loaded from anywhere: nothing here can tell anybody that the message was opened.
const C = { page: '#f3f1ea', bar: '#0d1114', barText: '#e7e3d8', accent: '#a68d3c', ink: '#1b1604', card: '#ffffff', text: '#1d2226', muted: '#5f6b73', line: '#dcd8cc' };
const SERIF = "Georgia, 'Times New Roman', serif";
const SANS = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

function html(c: Copy, to: string, link: string): string {
  const email = `<strong>${esc(to)}</strong>`;
  // a function, not a string: a `$&` in an address must not be read as a pattern of `replace`
  const intro = esc(c.intro).replace('{email}', () => email);
  const lines = c.ignore.map((l) => `<p style="margin:0 0 6px;font:14px/1.5 ${SANS};color:${C.muted};">${esc(l)}</p>`).join('');
  return `<!doctype html>
<html lang="${c.lang}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(c.subject)}</title></head>
<body style="margin:0;padding:0;background:${C.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;font-size:1px;line-height:1px;">${esc(c.preview)}${'&nbsp;&zwnj;'.repeat(60)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page};"><tr><td align="center" style="padding:24px 12px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
    <tr><td style="background:${C.bar};border-bottom:3px solid ${C.accent};border-radius:10px 10px 0 0;padding:18px 28px;font:bold 22px ${SERIF};color:${C.barText};letter-spacing:0.3px;">Erpegownik</td></tr>
    <tr><td style="background:${C.card};border:1px solid ${C.line};border-top:0;border-radius:0 0 10px 10px;padding:28px;">
      <h1 style="margin:0 0 14px;font:bold 22px/1.3 ${SERIF};color:${C.text};">${esc(c.heading)}</h1>
      <p style="margin:0 0 22px;font:16px/1.55 ${SANS};color:${C.text};">${intro}</p>
      <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 10px;"><tr><td align="center" bgcolor="${C.accent}" style="background:${C.accent};border-radius:6px;"><a href="${esc(link)}" style="display:inline-block;padding:13px 26px;font:bold 16px ${SANS};color:${C.ink};text-decoration:none;border-radius:6px;">${esc(c.button)}</a></td></tr></table>
      <p style="margin:0 0 22px;font:14px/1.5 ${SANS};color:${C.muted};">${esc(c.validity)}</p>
      ${lines}
      <hr style="border:0;border-top:1px solid ${C.line};margin:22px 0 14px;">
      <p style="margin:0 0 4px;font:13px/1.5 ${SANS};color:${C.muted};">${esc(c.fallback)}</p>
      <p style="margin:0;font:13px/1.5 ${SANS};word-break:break-all;"><a href="${esc(link)}" style="color:#6f5609;">${esc(link)}</a></p>
    </td></tr>
    <tr><td style="padding:16px 8px 0;text-align:center;font:12px/1.5 ${SANS};color:${C.muted};">${esc(c.why)}<br>Erpegownik · by Radzu</td></tr>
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
  return { to, subject: c.subject, text: text(c, to, link), html: html(c, to, link) };
}

export function activationMail(locale: Locale, to: string, link: string): MailMessage {
  return compose(
    to,
    locale === 'en'
      ? {
          lang: 'en',
          subject: 'Erpegownik – confirm your e-mail address',
          preview: 'Confirm your address to activate your account. The link is valid for 24 hours.',
          heading: 'Confirm your e-mail address',
          intro: 'An account was created in Erpegownik with the address {email}. Confirm it to activate the account.',
          button: 'Activate the account',
          validity: 'The link is valid for 24 hours.',
          ignore: ['If you did not create an account, just ignore this message.'],
          fallback: 'If the button does not work, copy this address into your browser:',
          why: 'You are getting this because this address was used to sign up.',
        }
      : {
          lang: 'pl',
          subject: 'Erpegownik – potwierdź adres e-mail',
          preview: 'Potwierdź adres, aby aktywować konto. Link jest ważny 24 godziny.',
          heading: 'Potwierdź adres e-mail',
          intro: 'W Erpegowniku założono konto na adres {email}. Potwierdź go, aby aktywować konto.',
          button: 'Aktywuj konto',
          validity: 'Link jest ważny 24 godziny.',
          ignore: ['Jeśli to nie Ty zakładałeś konto, zignoruj tę wiadomość.'],
          fallback: 'Jeśli przycisk nie działa, skopiuj ten adres do przeglądarki:',
          why: 'Dostajesz tę wiadomość, bo ten adres użyto przy zakładaniu konta.',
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
          subject: 'Erpegownik – password reset',
          preview: 'Set a new password for your account. The link is valid for 1 hour.',
          heading: 'Set a new password',
          intro: 'We received a request to change the password of the account {email}.',
          button: 'Set a new password',
          validity: 'The link is valid for 1 hour and works once.',
          ignore: ['If you did not ask for a reset, just ignore this message.', 'Your password stays unchanged.'],
          fallback: 'If the button does not work, copy this address into your browser:',
          why: 'You are getting this because a password reset was asked for this address.',
        }
      : {
          lang: 'pl',
          subject: 'Erpegownik – reset hasła',
          preview: 'Ustaw nowe hasło do konta. Link jest ważny 1 godzinę.',
          heading: 'Ustaw nowe hasło',
          intro: 'Dostaliśmy prośbę o zmianę hasła do konta {email}.',
          button: 'Ustaw nowe hasło',
          validity: 'Link jest ważny 1 godzinę i działa jeden raz.',
          ignore: ['Jeśli nie prosiłeś o reset, zignoruj tę wiadomość.', 'Twoje hasło pozostaje bez zmian.'],
          fallback: 'Jeśli przycisk nie działa, skopiuj ten adres do przeglądarki:',
          why: 'Dostajesz tę wiadomość, bo o reset hasła poproszono dla tego adresu.',
        },
    link,
  );
}
