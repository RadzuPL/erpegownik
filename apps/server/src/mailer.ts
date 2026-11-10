import type { SmtpConfig } from './config';
import type { Locale } from './db';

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

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function compose(to: string, subject: string, intro: string, link: string, outro: string): MailMessage {
  return {
    to,
    subject,
    text: `${intro}\n\n${link}\n\n${outro}\n`,
    html: `<p>${esc(intro)}</p><p><a href="${esc(link)}">${esc(link)}</a></p><p>${esc(outro)}</p>`,
  };
}

export function activationMail(locale: Locale, to: string, link: string): MailMessage {
  return locale === 'en'
    ? compose(
        to,
        'Chronomancer – confirm your e-mail address',
        'Open this link to activate your Chronomancer account (valid for 24 hours):',
        link,
        'If you did not create an account, just ignore this message.',
      )
    : compose(
        to,
        'Chronomancer – potwierdź adres e-mail',
        'Otwórz ten link, aby aktywować konto w Chronomancerze (ważny 24 godziny):',
        link,
        'Jeśli to nie Ty zakładałeś konto, zignoruj tę wiadomość.',
      );
}

export function resetMail(locale: Locale, to: string, link: string): MailMessage {
  return locale === 'en'
    ? compose(
        to,
        'Chronomancer – password reset',
        'Open this link to set a new password (valid for 1 hour):',
        link,
        'If you did not ask for a reset, just ignore this message. Your password stays unchanged.',
      )
    : compose(
        to,
        'Chronomancer – reset hasła',
        'Otwórz ten link, aby ustawić nowe hasło (ważny 1 godzinę):',
        link,
        'Jeśli nie prosiłeś o reset, zignoruj tę wiadomość. Twoje hasło pozostaje bez zmian.',
      );
}
