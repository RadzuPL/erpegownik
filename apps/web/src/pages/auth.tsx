import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { LegalNote } from './Legal';
import { peekNext, rememberNext } from '../next';
import { Link, useQuery } from '../router';

/** The box on the left; on the right the name with the tagline under it. The name comes in two colours, the stylesheet shows the one that reads on the theme. */
function Hero() {
  const { t } = useI18n();
  return (
    <div className="hero">
      <picture>
        {/* on a phone the simplified box: the whole one with its dice leaves too little room for the name */}
        <source media="(max-width: 440px)" srcSet="/logo-icon.png" />
        <img className="mark" src="/logo-small.webp" alt="" width="121" height="58" />
      </picture>
      <div className="col">
        <img className="word logo-light" src="/wordmark.svg" alt="Erpegownik" width="258" height="23" />
        <img className="word logo-ink" src="/wordmark-ink.svg" alt="Erpegownik" width="258" height="23" />
        <p>{t('auth.tagline')}</p>
      </div>
    </div>
  );
}

function Panel(props: { title: string; children: ReactNode }) {
  return (
    <section className="panel auth">
      <Hero />
      <h1>{props.title}</h1>
      {props.children}
    </section>
  );
}

function FormField(props: {
  label: string;
  type?: string;
  value: string;
  onChange(v: string): void;
  autoComplete?: string;
  hint?: string;
  name: string;
}) {
  return (
    <label className="form-field">
      <span>{props.label}</span>
      <input
        name={props.name}
        type={props.type ?? 'text'}
        value={props.value}
        autoComplete={props.autoComplete}
        onChange={(e) => props.onChange(e.target.value)}
        required
      />
      {props.hint && <small className="muted">{props.hint}</small>}
    </label>
  );
}

const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : 'default');

/** "Sign in with Google / Discord": ordinary links, the whole exchange with the provider happens on the server. */
function OAuthButtons(props: { google: boolean; discord: boolean; googleLabel: string; discordLabel: string; hint?: string }) {
  const { t, lang } = useI18n();
  if (!props.google && !props.discord) return null;
  return (
    <div className="oauth">
      <div className="auth-or" role="separator">
        <span>{t('auth.or')}</span>
      </div>
      {props.google && (
        <a className="btn google" href={`/api/auth/google/start?lang=${lang}`}>
          {props.googleLabel}
        </a>
      )}
      {props.discord && (
        <a className="btn discord" href={`/api/auth/discord/start?lang=${lang}`}>
          {props.discordLabel}
        </a>
      )}
      {props.hint && <p className="muted small">{props.hint}</p>}
    </div>
  );
}

/** The form with the sign-in buttons and the links under it: the start page puts it in its own box, next to the description of the app. */
export function LoginForm() {
  const { t, err, lang } = useI18n();
  const { config, refresh } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // Coming back from Google with a refusal: /login?error=<code>
  const returned = useQuery().get('error');
  const [error, setError] = useState<string | null>(returned ? err(returned) : null);
  const [notActive, setNotActive] = useState(false);
  const [resent, setResent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotActive(false);
    setResent(false);
    try {
      await api('POST', '/api/auth/login', { email, password });
      // once the user is known the shell moves on: to the page they were sent from, else to the start page
      await refresh();
    } catch (ex) {
      if (ex instanceof ApiError && ex.code === 'not_active') setNotActive(true);
      else setError(err(codeOf(ex)));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    try {
      await api('POST', '/api/auth/resend-activation', { email, locale: lang, next: peekNext() });
      setResent(true);
    } catch (ex) {
      setError(err(codeOf(ex)));
    }
  }

  return (
    <>
      <form onSubmit={submit} className="form">
        <FormField label={t('auth.email')} name="email" type="email" value={email} onChange={setEmail} autoComplete="username" />
        <FormField
          label={t('auth.password')}
          name="password"
          type="password"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
        />
        {error && <p className="msg error" role="alert">{error}</p>}
        {notActive && (
          <div className="msg warn" role="alert">
            <p>{config.mailEnabled ? t('auth.notActiveMail') : t('auth.notActiveAdmin')}</p>
            {config.mailEnabled && !resent && (
              <button type="button" className="btn" onClick={() => void resend()}>
                {t('auth.resend')}
              </button>
            )}
            {resent && <p>{t('auth.resent')}</p>}
          </div>
        )}
        <button type="submit" className="btn primary" disabled={busy}>
          {t('auth.login')}
        </button>
      </form>
      <OAuthButtons google={config.googleEnabled} discord={config.discordEnabled} googleLabel={t('auth.googleLogin')} discordLabel={t('auth.discordLogin')} />
      <p className="links">
        <Link to="/forgot">{t('auth.forgotLink')}</Link>
        {config.registrationEnabled && (
          <span>
            {t('auth.noAccount')} <Link to="/register">{t('auth.register')}</Link>
          </span>
        )}
      </p>
      <LegalNote />
    </>
  );
}

export function Register() {
  const { t, err, lang } = useI18n();
  const { config } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<null | { mailEnabled: boolean }>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== repeat) {
      setError(t('auth.passwordsDiffer'));
      return;
    }
    setBusy(true);
    try {
      const r = await api<{ mailEnabled: boolean }>('POST', '/api/auth/register', { email, password, locale: lang, next: peekNext() });
      setDone({ mailEnabled: r.mailEnabled });
    } catch (ex) {
      setError(err(codeOf(ex)));
    } finally {
      setBusy(false);
    }
  }

  if (!config.registrationEnabled) {
    return (
      <Panel title={t('auth.registerTitle')}>
        <p className="msg warn">{t('auth.registrationClosed')}</p>
        <p className="links">
          <Link to="/login">{t('auth.goLogin')}</Link>
        </p>
      </Panel>
    );
  }

  if (done) {
    return (
      <Panel title={t('auth.registerTitle')}>
        <p className="msg ok" role="status">
          {done.mailEnabled ? t('auth.registeredMail') : t('auth.registeredAdmin')}
        </p>
        <p className="links">
          <Link to="/login">{t('auth.goLogin')}</Link>
        </p>
      </Panel>
    );
  }

  return (
    <Panel title={t('auth.registerTitle')}>
      <form onSubmit={submit} className="form">
        <FormField label={t('auth.email')} name="email" type="email" value={email} onChange={setEmail} autoComplete="username" />
        <FormField
          label={t('auth.password')}
          name="password"
          type="password"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          hint={t('auth.passwordHint')}
        />
        <FormField
          label={t('auth.passwordRepeat')}
          name="password2"
          type="password"
          value={repeat}
          onChange={setRepeat}
          autoComplete="new-password"
        />
        {error && <p className="msg error" role="alert">{error}</p>}
        <button type="submit" className="btn primary" disabled={busy}>
          {t('auth.register')}
        </button>
      </form>
      <OAuthButtons google={config.googleEnabled} discord={config.discordEnabled} googleLabel={t('auth.googleRegister')} discordLabel={t('auth.discordRegister')} hint={t('auth.oauthRegisterHint')} />
      <p className="links">
        <span>
          {t('auth.haveAccount')} <Link to="/login">{t('auth.login')}</Link>
        </span>
      </p>
      <LegalNote />
    </Panel>
  );
}

export function Activate() {
  const { t } = useI18n();
  const q = useQuery();
  const token = q.get('token');
  const next = q.get('next');
  const [state, setState] = useState<'working' | 'ok' | 'failed'>('working');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    rememberNext(next);
    if (!token) {
      setState('failed');
      return;
    }
    api('POST', '/api/auth/activate', { token }).then(
      () => setState('ok'),
      () => setState('failed'),
    );
  }, [token, next]);

  return (
    <Panel title={t('auth.registerTitle')}>
      {state === 'working' && <p className="muted">{t('auth.activating')}</p>}
      {state === 'ok' && <p className="msg ok" role="status">{t(next ? 'auth.activatedNext' : 'auth.activated')}</p>}
      {state === 'failed' && <p className="msg error" role="alert">{t('auth.activateFailed')}</p>}
      {state !== 'working' && (
        <p className={state === 'ok' ? 'btn-row inline' : 'links'}>
          <Link to="/login" className={state === 'ok' ? 'btn primary' : undefined}>
            {t('auth.goLogin')}
          </Link>
        </p>
      )}
    </Panel>
  );
}

export function Forgot() {
  const { t, err, lang } = useI18n();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<null | { mailEnabled: boolean }>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ mailEnabled: boolean }>('POST', '/api/auth/forgot', { email, locale: lang });
      setSent({ mailEnabled: r.mailEnabled });
    } catch (ex) {
      setError(err(codeOf(ex)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title={t('auth.forgotTitle')}>
      {sent ? (
        <p className="msg ok" role="status">
          {sent.mailEnabled ? t('auth.forgotSentMail') : t('auth.forgotNoMail')}
        </p>
      ) : (
        <form onSubmit={submit} className="form">
          <p className="muted">{t('auth.forgotIntro')}</p>
          <FormField label={t('auth.email')} name="email" type="email" value={email} onChange={setEmail} autoComplete="username" />
          {error && <p className="msg error" role="alert">{error}</p>}
          <button type="submit" className="btn primary" disabled={busy}>
            {t('auth.sendLink')}
          </button>
        </form>
      )}
      <p className="links">
        <Link to="/login">{t('auth.goLogin')}</Link>
      </p>
    </Panel>
  );
}

export function Reset() {
  const { t, err } = useI18n();
  const token = useQuery().get('token') ?? '';
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== repeat) {
      setError(t('auth.passwordsDiffer'));
      return;
    }
    setBusy(true);
    try {
      await api('POST', '/api/auth/reset', { token, password });
      setDone(true);
    } catch (ex) {
      setError(err(codeOf(ex)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title={t('auth.resetTitle')}>
      {done ? (
        <p className="msg ok" role="status">{t('auth.resetDone')}</p>
      ) : (
        <form onSubmit={submit} className="form">
          <FormField
            label={t('auth.passwordNew')}
            name="password"
            type="password"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            hint={t('auth.passwordHint')}
          />
          <FormField
            label={t('auth.passwordRepeat')}
            name="password2"
            type="password"
            value={repeat}
            onChange={setRepeat}
            autoComplete="new-password"
          />
          {error && <p className="msg error" role="alert">{error}</p>}
          <button type="submit" className="btn primary" disabled={busy}>
            {t('auth.resetSubmit')}
          </button>
        </form>
      )}
      <p className="links">
        <Link to="/login">{t('auth.goLogin')}</Link>
      </p>
    </Panel>
  );
}
