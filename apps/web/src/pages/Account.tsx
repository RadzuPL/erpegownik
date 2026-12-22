import { useEffect, useRef, useState } from 'react';
import { api, ApiError, type DiscordStatus, type User } from '../api';
import { useAuth } from '../auth';
import { checkImageFile, PictureDialog } from '../crop';
import { Avatar, accountAvatarUrl } from '../people';
import { DangerButton, Hint } from '../ui';
import { useI18n } from '../i18n';
import { Link, useQuery } from '../router';
import { AccountTabs } from '../subnav';
import { restartTour } from '../tour';

/** The account: the name other people see instead of the e-mail address, and the password. */
export function Account() {
  const { t, err } = useI18n();
  const { user, refresh } = useAuth();
  const [name, setName] = useState(user?.displayName ?? '');
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setState('saving');
    setError(null);
    try {
      await api<{ user: User }>('PATCH', '/api/auth/me', { displayName: name });
      await refresh();
      setState('saved');
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
      setState('idle');
    }
  }

  return (
    <div className="page narrow">
      <AccountTabs />
      <div className="page-head">
        <h1>{t('account.title')}</h1>
      </div>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="form-field">
          <span>
            {t('account.name')}
            <Hint text={t('account.nameHint')} />
          </span>
          <input type="text" name="displayName" maxLength={40} value={name} placeholder={t('account.namePlaceholder')} onChange={(e) => { setName(e.target.value); setState('idle'); }} />
        </label>
        <p className="muted small">
          {t('account.email')}: {user?.email}
        </p>
        {error && <p className="msg error" role="alert">{error}</p>}
        <div className="btn-row">
          <button type="submit" className="btn primary" disabled={state === 'saving'}>
            {t('account.save')}
          </button>
          {state === 'saved' && <span className="muted" role="status">{t('account.saved')}</span>}
        </div>
      </form>
      <AvatarSection />
      <PasswordForm />
      <DiscordSection />
      <TourSection />
      <section className="stack" id="export">
        <h2>{t('account.exportTitle')}<Hint text={t('account.exportHint')} /></h2>
        <div className="btn-row">
          <a className="btn" href="/api/account/export" download>
            {t('account.exportButton')}
          </a>
        </div>
      </section>
      <DeleteAccount />
    </div>
  );
}

/** The tutorial, turned on again (it starts at once on the start page) or off. */
function TourSection() {
  const { t } = useI18n();
  const { user, setTour } = useAuth();
  const on = (user?.ui.tour.length ?? 0) > 0;
  return (
    <section className="stack" id="tour">
      <h2>{t('tour.title')}<Hint text={t('account.tourHint')} /></h2>
      <p role="status">{on ? t('account.tourOn') : t('account.tourOff')}</p>
      <div className="btn-row">
        <button type="button" className="btn" name="tour-restart" onClick={() => restartTour(setTour)}>
          {t('account.tourRestart')}
        </button>
        {on && (
          <button type="button" className="btn" name="tour-off" onClick={() => setTour([])}>
            {t('account.tourTurnOff')}
          </button>
        )}
      </div>
    </section>
  );
}

/**
 * The picture of the account: uploaded and cropped here, or taken from the provider the person signs in with (a round trip to Google or
 * Discord that comes back to this page with the result in the address). Without one, the initials are shown wherever the person is listed.
 */
function AvatarSection() {
  const { t, err } = useI18n();
  const { user, config, refresh } = useAuth();
  const q = useQuery();
  const returnedError = q.get('avatar_error');
  const [error, setError] = useState<string | null>(returnedError ? err(returnedError) : null);
  const [notice, setNotice] = useState<string | null>(q.get('avatar') === 'ok' ? t('account.avatarSaved') : null);
  const [open, setOpen] = useState<{ file: File | null } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  // the result of a round trip is read once; the address is cleaned so that a reload does not repeat it
  useEffect(() => {
    if (q.get('avatar') || q.get('avatar_error')) window.history.replaceState(null, '', '/account');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!user) return null;
  const src = accountAvatarUrl(user.id, user.avatarVersion);
  const shown = user.displayName || user.email.split('@')[0] || '';

  function choose(file: File | undefined) {
    if (input.current) input.current.value = '';
    if (!file) return;
    setError(null);
    setNotice(null);
    const bad = checkImageFile(file);
    if (bad) return setError(t(bad === 'tooBig' ? 'avatar.tooBig' : 'avatar.notImage'));
    setOpen({ file });
  }

  async function upload(data: string) {
    try {
      await api('PUT', '/api/account/avatar', { data });
      await refresh();
      setNotice(t('account.avatarSaved'));
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    } finally {
      setOpen(null);
    }
  }

  async function remove() {
    setError(null);
    try {
      await api('DELETE', '/api/account/avatar');
      await refresh();
      setNotice(t('account.avatarRemoved'));
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  return (
    <section className="stack account-avatar" id="avatar">
      <h2>{t('account.avatarTitle')}<Hint text={t('account.avatarHint')} /></h2>
      <div className="account-avatar-row">
        <Avatar name={shown} src={src} size="lg" />
        <div className="btn-row inline">
          <button type="button" className="btn sm" name="avatar-upload" onClick={() => {
            setError(null);
            setNotice(null);
            setOpen({ file: null });
          }}>
            {src ? t('account.avatarChange') : t('account.avatarUpload')}
          </button>
          {config.googleEnabled && (
            <a className="btn sm" href="/api/account/google/avatar" data-avatar-from="google">
              {t('account.avatarGoogle')}
            </a>
          )}
          {config.discordEnabled && (
            <a className="btn sm" href="/api/account/discord/avatar" data-avatar-from="discord">
              {t('account.avatarDiscord')}
            </a>
          )}
          {src && <DangerButton label={t('account.avatarRemove')} onConfirm={remove} small />}
        </div>
      </div>
      <input ref={input} type="file" name="account-avatar" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => choose(e.target.files?.[0])} />
      {open && <PictureDialog initial={open.file} title={t('crop.title.account')} onDone={upload} onCancel={() => setOpen(null)} />}
      {error && <p className="msg error" role="alert">{error}</p>}
      {notice && !error && <p className="msg ok" role="status">{notice}</p>}
    </section>
  );
}

/**
 * Connecting the account to Discord. The server keeps only the number of the Discord account (no token): with it the bot can
 * ask Discord which servers and channels this person may use, and who to sign a roll with.
 */
function DiscordSection() {
  const { t, err } = useI18n();
  const returned = useQuery().get('discord_error');
  const [status, setStatus] = useState<DiscordStatus | null>(null);
  const [error, setError] = useState<string | null>(returned ? err(returned) : null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    api<DiscordStatus>('GET', '/api/discord').then(
      (s) => alive && setStatus(s),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, []);

  async function disconnect() {
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/api/account/discord/unlink', {});
      setStatus((s) => (s ? { ...s, linked: false } : s));
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    } finally {
      setBusy(false);
    }
  }

  // Nothing to offer on a server that has neither the Discord login nor an account already connected
  if (!status || (!status.canLink && !status.linked)) return null;
  return (
    <section className="stack account-discord" id="discord">
      <h2>{t('account.discordTitle')}<Hint text={t('account.discordHint')} /></h2>
      <p role="status">{status.linked ? t('account.discordLinked') : t('account.discordNotLinked')}</p>
      {error && (
        <p className="msg error" role="alert">
          {error}
        </p>
      )}
      <div className="btn-row">
        {status.linked ? (
          <button type="button" className="btn" disabled={busy} onClick={() => void disconnect()}>
            {t('account.discordDisconnect')}
          </button>
        ) : status.canLink ? (
          <a className="btn discord" href="/api/account/discord/link">
            {t('account.discordConnect')}
          </a>
        ) : (
          <p className="muted small">{t('account.discordNoLogin')}</p>
        )}
      </div>
      {status.linked && <p className="muted small">{t('account.discordDisconnectHint')}</p>}
    </section>
  );
}

/** Changing the password needs the old one; an account that only signs in with Google has none to give. */
function PasswordForm() {
  const { t, err } = useI18n();
  const { user } = useAuth();
  const focus = useQuery().get('focus');
  const first = useRef<HTMLInputElement>(null);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState<string | null>(null);

  // "Change password" in the menu lands here with the cursor in the first box
  useEffect(() => {
    if (focus === 'password') {
      first.current?.focus();
      first.current?.scrollIntoView({ block: 'center' });
    }
  }, [focus]);

  async function save() {
    setState('saving');
    setError(null);
    try {
      await api('POST', '/api/auth/password', { currentPassword: current, password: next });
      setCurrent('');
      setNext('');
      setState('saved');
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
      setState('idle');
    }
  }

  if (user && !user.hasPassword) {
    return (
      <section className="stack account-password" id="password">
        <h2>{t('account.pwTitle')}</h2>
        <p className="muted small">{t('account.pwGoogle')}</p>
        <div className="btn-row">
          <Link to="/forgot" className="btn">
            {t('account.pwGoogleLink')}
          </Link>
        </div>
      </section>
    );
  }

  return (
    <form
      className="stack account-password"
      id="password"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h2>{t('account.pwTitle')}</h2>
      <label className="form-field">
        <span>{t('account.pwCurrent')}</span>
        <input ref={first} type="password" name="currentPassword" autoComplete="current-password" maxLength={200} value={current} onChange={(e) => { setCurrent(e.target.value); setState('idle'); }} />
      </label>
      <label className="form-field">
        <span>
          {t('account.pwNew')}
          <Hint text={t('account.pwHint')} />
        </span>
        <input type="password" name="newPassword" autoComplete="new-password" maxLength={200} value={next} onChange={(e) => { setNext(e.target.value); setState('idle'); }} />
      </label>
      {error && <p className="msg error" role="alert">{error}</p>}
      <div className="btn-row">
        <button type="submit" className="btn primary" disabled={state === 'saving' || !current || !next}>
          {t('account.pwSave')}
        </button>
        {state === 'saved' && <span className="muted" role="status">{t('account.pwSaved')}</span>}
      </div>
    </form>
  );
}

/** Deleting the account: the sessions and campaigns go with it. A password account confirms with the password, a Google-only one with its address. */
export function DeleteAccount() {
  const { t, err } = useI18n();
  const { user, refresh } = useAuth();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const withPassword = user?.hasPassword ?? true;

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/api/auth/delete-account', withPassword ? { password: confirm } : { confirmEmail: confirm });
      await refresh();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
      setBusy(false);
    }
  }

  return (
    <section className="stack danger-zone" id="delete">
      <h2>{t('account.deleteTitle')}</h2>
      <p className="muted small">{t('account.deleteHint')}</p>
      {!open ? (
        <div className="btn-row">
          <button type="button" className="btn danger" onClick={() => setOpen(true)}>
            {t('account.deleteButton')}
          </button>
        </div>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void remove();
          }}
        >
          <label className="form-field">
            <span>{withPassword ? t('account.deletePassword') : t('account.deleteEmail')}</span>
            <input
              type={withPassword ? 'password' : 'email'}
              name="deleteConfirm"
              autoComplete={withPassword ? 'current-password' : 'off'}
              maxLength={200}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </label>
          {error && <p className="msg error" role="alert">{error}</p>}
          <div className="btn-row">
            <button type="submit" className="btn danger" disabled={busy || confirm === ''}>
              {t('account.deleteButton')}
            </button>
            <button type="button" className="btn ghost" onClick={() => { setOpen(false); setConfirm(''); setError(null); }}>
              {t('common.cancel')}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
