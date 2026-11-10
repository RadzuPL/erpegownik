import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { useAuth } from './auth';
import { useI18n } from './i18n';
import { navigate, useLocation } from './router';
import { getTheme, nextTheme, setTheme, type ThemeMode } from './theme';

const REPO = 'https://github.com/RadzuPL/chronomancer';

const icons: Record<ThemeMode, ReactNode> = {
  // half-filled circle: follows the system
  auto: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" stroke="none" />
    </>
  ),
  light: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" />
    </>
  ),
  dark: <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5z" />,
};

/** Dark, light or the system's: only the icon, a click moves to the next one (no menu). */
export function ThemeButton() {
  const { t } = useI18n();
  const [mode, setMode] = useState<ThemeMode>(getTheme);
  const label = t('theme.switch', { mode: t(`theme.${mode}`) });
  return (
    <button
      type="button"
      className="hdr-btn hdr-icon"
      data-theme-mode={mode}
      title={label}
      aria-label={label}
      onClick={() => {
        const next = nextTheme(mode);
        setTheme(next);
        setMode(next);
      }}
    >
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {icons[mode]}
      </svg>
    </button>
  );
}

/** The display name in a frame; a click opens: change the name, change the password, log out. */
export function UserMenu() {
  const { t } = useI18n();
  const { user, logout } = useAuth();
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  // closes on a click elsewhere, on Escape and when the page changes
  useEffect(() => setOpen(false), [loc]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  // a menu opened from the keyboard starts on its first item
  useEffect(() => {
    if (open) wrap.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [open]);

  if (!user) return null;
  const name = user.displayName || user.email;
  const go = (to: string) => {
    setOpen(false);
    navigate(to);
  };
  const arrows = (e: ReactKeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = [...(wrap.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    items[(at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
    e.preventDefault();
  };

  return (
    <div className="usermenu" ref={wrap}>
      <button
        type="button"
        ref={trigger}
        className="hdr-btn hdr-user"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${t('menu.label')}: ${name}`}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="hdr-user-name">{name}</span>
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div className="menu" role="menu" onKeyDown={arrows}>
          <button type="button" role="menuitem" className="menu-item" onClick={() => go('/account')}>
            {t('menu.rename')}
          </button>
          <button type="button" role="menuitem" className="menu-item" onClick={() => go('/systems')}>
            {t('menu.systems')}
          </button>
          <button type="button" role="menuitem" className="menu-item" onClick={() => go('/account?focus=password')}>
            {t('menu.password')}
          </button>
          <div className="menu-sep" role="separator" />
          <button
            type="button"
            role="menuitem"
            className="menu-item"
            onClick={() => {
              setOpen(false);
              void logout().then(() => navigate('/login'));
            }}
          >
            {t('nav.logout')}
          </button>
        </div>
      )}
    </div>
  );
}

/** Chronomancer 0.7.11 · by Radzu: the name goes to the repository, the number to the releases, the author to his page. */
export function SiteFooter({ version }: { version: string }) {
  const { t } = useI18n();
  const shown = version.replace(/^v/, '');
  const ext = { target: '_blank', rel: 'noopener noreferrer' } as const;
  return (
    <footer className="foot muted">
      <a href={REPO} {...ext}>
        Chronomancer
      </a>
      {shown && (
        <>
          {' '}
          <a href={`${REPO}/releases`} {...ext}>
            {shown}
          </a>
        </>
      )}
      {' · '}
      {t('foot.by')}{' '}
      <a href="https://radzu.net/" {...ext}>
        Radzu
      </a>
    </footer>
  );
}
