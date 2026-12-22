import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { useAuth } from './auth';
import { reopenConsent } from './consent';
import { useI18n } from './i18n';
import { Avatar, accountAvatarUrl } from './people';
import { Link, navigate, useLocation } from './router';
import { getTheme, nextTheme, setTheme, type ThemeMode } from './theme';

const REPO = 'https://github.com/RadzuPL/erpegownik';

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

/**
 * What every dropdown of the top bar shares: it closes on a click elsewhere, on Escape and when the page changes, it starts on its
 * first item when it opens, and the arrow keys move between the items.
 */
function useDropdown() {
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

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
  useEffect(() => {
    if (open) wrap.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [open]);
  const arrows = (e: ReactKeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = [...(wrap.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    items[(at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
    e.preventDefault();
  };
  return { open, setOpen, wrap, trigger, arrows };
}

const chevron = (
  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m6 9 6 6 6-6" />
  </svg>
);

export interface NavItem {
  to: string;
  label: string;
}

/** A group of the main menu ("Sessions", "Planner"): a button that opens a list of links. It is lit while the page is one of its own. */
export function NavMenu(props: { label: string; items: NavItem[]; active: boolean; tour?: string }) {
  const { open, setOpen, wrap, trigger, arrows } = useDropdown();
  const path = useLocation().split('?')[0]!;
  return (
    <div className="navmenu" ref={wrap} data-tour={props.tour}>
      <button
        type="button"
        ref={trigger}
        className={`nav-btn${props.active ? ' on' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {props.label}
        {chevron}
      </button>
      {open && (
        <div className="menu left" role="menu" onKeyDown={arrows}>
          {props.items.map((i) => (
            <Link key={i.to} to={i.to} role="menuitem" className="menu-item" current={path === i.to} onNavigate={() => setOpen(false)}>
              {i.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** The display name in a frame; a click opens: the settings of the account, the settings of the administrator (administrators only), log out. */
export function UserMenu() {
  const { t } = useI18n();
  const { user, logout } = useAuth();
  const { open, setOpen, wrap, trigger, arrows } = useDropdown();
  const path = useLocation().split('?')[0]!;

  if (!user) return null;
  const name = user.displayName || user.email;

  return (
    <div className="usermenu" ref={wrap} data-tour="account">
      <button
        type="button"
        ref={trigger}
        className="hdr-btn hdr-user"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${t('menu.label')}: ${name}`}
        onClick={() => setOpen((o) => !o)}
      >
        <Avatar name={user.displayName || user.email.split('@')[0] || ''} src={accountAvatarUrl(user.id, user.avatarVersion)} size="sm" />
        <span className="hdr-user-name">{name}</span>
        {chevron}
      </button>
      {open && (
        <div className="menu" role="menu" onKeyDown={arrows}>
          <Link to="/account" role="menuitem" className="menu-item" current={path === '/account' || path === '/friends' || path === '/systems' || path === '/agents'} onNavigate={() => setOpen(false)}>
            {t('menu.account')}
          </Link>
          {user.role === 'admin' && (
            <Link to="/admin/users" role="menuitem" className="menu-item" current={path.startsWith('/admin')} onNavigate={() => setOpen(false)}>
              {t('menu.admin')}
            </Link>
          )}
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

/** Erpegownik 0.7.11 · by Radzu: the name goes to the repository, the number to the releases, the author to his page. */
export function SiteFooter({ version }: { version: string }) {
  const { t } = useI18n();
  const shown = version.replace(/^v/, '');
  const ext = { target: '_blank', rel: 'noopener noreferrer' } as const;
  return (
    <footer className="foot muted">
      <a href={REPO} {...ext}>
        Erpegownik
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
      <nav className="foot-legal" aria-label={t('foot.privacy')}>
        <Link to="/privacy">{t('foot.privacy')}</Link>
        {' · '}
        <Link to="/terms">{t('foot.terms')}</Link>
        {' · '}
        <button type="button" className="linklike" data-consent="open" onClick={reopenConsent}>
          {t('foot.cookies')}
        </button>
      </nav>
    </footer>
  );
}
