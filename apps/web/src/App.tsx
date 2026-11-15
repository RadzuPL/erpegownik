import { useEffect, type ReactNode } from 'react';
import { AuthProvider, useAuth } from './auth';
import { SiteFooter, ThemeButton, UserMenu } from './chrome';
import { I18nProvider, LangSwitch, useI18n } from './i18n';
import { useCssHeight } from './measure';
import { Account } from './pages/Account';
import { AdminSettings } from './pages/AdminSettings';
import { AdminUsers } from './pages/AdminUsers';
import { Activate, Forgot, Login, Register, Reset } from './pages/auth';
import { Calendar } from './pages/Calendar';
import { CampaignPage } from './pages/CampaignPage';
import { Campaigns } from './pages/Campaigns';
import { Home } from './pages/Home';
import { Join } from './pages/Join';
import { Notifications } from './pages/Notifications';
import { OpenList } from './pages/OpenList';
import { OpenSession } from './pages/OpenSession';
import { PollNew } from './pages/PollNew';
import { PollPage } from './pages/PollPage';
import { Polls } from './pages/Polls';
import { SessionForm } from './pages/SessionForm';
import { Sessions } from './pages/Sessions';
import { Stats } from './pages/Stats';
import { Systems } from './pages/Systems';
import { NotificationBell } from './social';
import { Link, match, navigate, pathOf, useLocation } from './router';
import { safeBack } from './ui';

const NEXT_KEY = 'chronomancer.next';

const PUBLIC_PAGES: Record<string, () => ReactNode> = {
  '/login': () => <Login />,
  '/register': () => <Register />,
  '/activate': () => <Activate />,
  '/forgot': () => <Forgot />,
  '/reset': () => <Reset />,
};

export function App() {
  return (
    <I18nProvider>
      <AuthProvider>
        <Shell />
      </AuthProvider>
    </I18nProvider>
  );
}

function Shell() {
  const { t } = useI18n();
  const { ready, user, config } = useAuth();
  const location = useLocation();
  const path = pathOf(location);
  const topRef = useCssHeight('--top-h');

  const poll = match('/p/:token', path);
  const isPublic = path in PUBLIC_PAGES;
  const open = match('/s/:token', path);
  const isOpen = isPublic || poll !== null || open !== null;
  const isGuestOnly = path === '/login' || path === '/register';

  useEffect(() => {
    if (!ready) return;
    if (!user && !isOpen) {
      // remember where they were going (an invitation link, a poll): after signing in they land there
      try {
        window.sessionStorage.setItem(NEXT_KEY, location);
      } catch {
        /* then they land on the start page */
      }
      navigate('/login', true);
    } else if (user && (isGuestOnly || path === '/')) {
      let next: string | null = null;
      try {
        next = window.sessionStorage.getItem(NEXT_KEY);
        window.sessionStorage.removeItem(NEXT_KEY);
      } catch {
        /* nothing remembered */
      }
      const to = safeBack(next, '/');
      if (to !== '/' && to !== '/login') navigate(to, true);
      else if (isGuestOnly) navigate('/', true);
    }
  }, [ready, user, isOpen, isGuestOnly, path, location]);

  if (!ready) return <div className="center muted">{t('common.loading')}</div>;

  let page: ReactNode = null;
  if (isPublic) {
    page = !user || !isGuestOnly ? PUBLIC_PAGES[path]!() : null;
  } else if (poll) {
    page = <PollPage key={poll['token']} token={poll['token']!} />;
  } else if (open) {
    page = <OpenSession key={open['token']} token={open['token']!} />;
  } else if (user) {
    const join = match('/join/:token', path);
    const session = match('/sessions/:id', path);
    const campaign = match('/campaigns/:id', path);
    if (path === '/') page = <Home />;
    else if (path === '/sessions') page = <Sessions />;
    else if (path === '/sessions/new') page = <SessionForm key="new" />;
    else if (session) page = <SessionForm key={session['id']} id={session['id']!} />;
    else if (path === '/campaigns') page = <Campaigns />;
    else if (path === '/campaigns/new') page = <CampaignPage key="new" />;
    else if (campaign) page = <CampaignPage key={campaign['id']} id={campaign['id']!} />;
    else if (join) page = <Join key={join['token']} token={join['token']!} />;
    else if (path === '/open') page = <OpenList />;
    else if (path === '/polls') page = <Polls />;
    else if (path === '/polls/new') page = <PollNew />;
    else if (path === '/notifications') page = <Notifications />;
    else if (path === '/calendar') page = <Calendar />;
    else if (path === '/stats') page = <Stats />;
    else if (path === '/systems') page = <Systems />;
    else if (path === '/account') page = <Account />;
    else if (path === '/admin/users' && user.role === 'admin') page = <AdminUsers />;
    else if (path === '/admin/settings' && user.role === 'admin') page = <AdminSettings />;
    else page = <div className="center muted">{t('common.notFound')}</div>;
  }

  return (
    <div className="app">
      <header className="top" ref={topRef}>
        <Link to="/" className="brand">
          Chronomancer
        </Link>
        {user && (
          <nav className="nav">
            <Link to="/" className={path === '/' ? 'on' : ''}>
              {t('nav.home')}
            </Link>
            <Link to="/sessions" className={path.startsWith('/sessions') ? 'on' : ''}>
              {t('nav.sessions')}
            </Link>
            <Link to="/campaigns" className={path.startsWith('/campaigns') ? 'on' : ''}>
              {t('nav.campaigns')}
            </Link>
            <Link to="/open" className={path === '/open' ? 'on' : ''}>
              {t('nav.open')}
            </Link>
            <Link to="/polls" className={path.startsWith('/polls') ? 'on' : ''}>
              {t('nav.polls')}
            </Link>
            <Link to="/calendar" className={path === '/calendar' ? 'on' : ''}>
              {t('nav.calendar')}
            </Link>
            <Link to="/stats" className={path === '/stats' ? 'on' : ''}>
              {t('nav.stats')}
            </Link>
            <NotificationBell active={path === '/notifications'} />
            {user.role === 'admin' && (
              <>
                <Link to="/admin/users" className={path === '/admin/users' ? 'on' : ''}>
                  {t('nav.admin')}
                </Link>
                <Link to="/admin/settings" className={path === '/admin/settings' ? 'on' : ''}>
                  {t('nav.settings')}
                </Link>
              </>
            )}
          </nav>
        )}
        <div className="spacer" />
        <div className="hdr-ctl">
          <ThemeButton />
          <LangSwitch />
          <UserMenu />
        </div>
      </header>
      <main className="main">{page}</main>
      <SiteFooter version={config.version} />
    </div>
  );
}
