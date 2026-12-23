import { useEffect, type ReactNode } from 'react';
import { AuthProvider, useAuth } from './auth';
import { NavMenu, SiteFooter, ThemeButton, UserMenu } from './chrome';
import { CookieBanner } from './cookies';
import { I18nProvider, LangSwitch, useI18n } from './i18n';
import { useCssHeight } from './measure';
import { Account } from './pages/Account';
import { Agents } from './pages/Agents';
import { AdminCards } from './pages/AdminCards';
import { AdminNews } from './pages/AdminNews';
import { AdminSettings } from './pages/AdminSettings';
import { AdminUsers } from './pages/AdminUsers';
import { Activate, Forgot, Register, Reset } from './pages/auth';
import { Calendar } from './pages/Calendar';
import { CampaignPage } from './pages/CampaignPage';
import { Campaigns } from './pages/Campaigns';
import { Characters } from './pages/Characters';
import { Home } from './pages/Home';
import { FriendLink } from './pages/FriendLink';
import { Join } from './pages/Join';
import { Landing } from './pages/Landing';
import { NewCharacter } from './pages/NewCharacter';
import { Legal } from './pages/Legal';
import { News } from './pages/News';
import { Notifications } from './pages/Notifications';
import { OpenList } from './pages/OpenList';
import { OpenSession } from './pages/OpenSession';
import { PollNew } from './pages/PollNew';
import { PollPage } from './pages/PollPage';
import { Polls } from './pages/Polls';
import { SessionForm } from './pages/SessionForm';
import { Sessions } from './pages/Sessions';
import { Stats } from './pages/Stats';
import { Friends } from './pages/Friends';
import { Systems } from './pages/Systems';
import { NotificationBell } from './social';
import { rememberNext, takeNext } from './next';
import { Link, match, navigate, pathOf, useLocation } from './router';
import { TeamDice } from './pages/TeamDice';
import { PrintCard } from './sheet/print';
import { Sheet } from './sheet/Sheet';
import { Tour } from './tour';
import { safeBack } from './ui';

const PUBLIC_PAGES: Record<string, () => ReactNode> = {
  // the start page of a visitor (on '/') and the address that the links to protected pages send a visitor to
  '/login': () => <Landing />,
  '/register': () => <Register />,
  '/activate': () => <Activate />,
  '/forgot': () => <Forgot />,
  '/reset': () => <Reset />,
  // open to everybody: no account is needed to roll with friends
  '/teamdice': () => <TeamDice />,
  // the news are for everybody
  '/news': () => <News />,
  // the privacy policy and the terms are public: a visitor must be able to read them before signing up
  '/privacy': () => <Legal doc="privacy" />,
  '/terms': () => <Legal doc="terms" />,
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
  // "/teamdice/" (with the slash) is the same page as "/teamdice"
  const path = pathOf(location).replace(/(.)\/+$/, '$1');
  const topRef = useCssHeight('--top-h');

  const poll = match('/p/:token', path);
  // an invitation says who invites and to what before it asks for an account
  const join = match('/join/:token', path);
  const isPublic = path in PUBLIC_PAGES;
  const open = match('/s/:token', path);
  // a read-only view of a sheet (a snapshot or a live one): anybody with the link, signed in or not
  const shared = match('/v/:token', path);
  // the list of open sessions is for visitors too; signing up on it is not
  // a visitor on the start page sees the description of the app and the sign-in box; a member sees their own start page there
  const landing = !user && path === '/';
  const isOpen = isPublic || poll !== null || open !== null || shared !== null || join !== null || path === '/open' || landing;
  const isGuestOnly = path === '/login' || path === '/register';

  useEffect(() => {
    if (!ready) return;
    if (!user && !isOpen) {
      // remember where they were going (an invitation link, a poll): after signing in they land there
      rememberNext(location);
      navigate('/login', true);
    } else if (user && (isGuestOnly || path === '/')) {
      const next = takeNext();
      const to = safeBack(next, '/');
      if (to !== '/' && to !== '/login') navigate(to, true);
      else if (isGuestOnly) navigate('/', true);
    }
  }, [ready, user, isOpen, isGuestOnly, path, location]);

  if (!ready) return <div className="center muted">{t('common.loading')}</div>;

  let page: ReactNode = null;
  if (shared) {
    page = <Sheet key={shared['token']} token={shared['token']!} />;
  } else if (isPublic) {
    page = !user || !isGuestOnly ? PUBLIC_PAGES[path]!() : null;
  } else if (poll) {
    page = <PollPage key={poll['token']} token={poll['token']!} />;
  } else if (open) {
    page = <OpenSession key={open['token']} token={open['token']!} />;
  } else if (join) {
    page = <Join key={`${join['token']}${user ? '' : ':guest'}`} token={join['token']!} />;
  } else if (path === '/open') {
    page = <OpenList />;
  } else if (landing) {
    page = <Landing />;
  } else if (user) {
    const friendLink = match('/f/:token', path);
    const session = match('/sessions/:id', path);
    const campaign = match('/campaigns/:id', path);
    const sheet = match('/c/:id', path);
    if (path === '/') page = <Home />;
    else if (path === '/sessions') page = <Sessions />;
    else if (path === '/sessions/new') page = <SessionForm key="new" />;
    else if (session) page = <SessionForm key={session['id']} id={session['id']!} />;
    else if (path === '/campaigns') page = <Campaigns />;
    else if (path === '/campaigns/new') page = <CampaignPage key="new" />;
    else if (campaign) page = <CampaignPage key={campaign['id']} id={campaign['id']!} />;
    else if (friendLink) page = <FriendLink key={friendLink['token']} token={friendLink['token']!} />;
    else if (path === '/cards') page = <Characters />;
    else if (path === '/cards/new') page = <NewCharacter />;
    else if (sheet) page = <Sheet key={sheet['id']} id={sheet['id']!} />;
    else if (path === '/polls') page = <Polls />;
    else if (path === '/polls/new') page = <PollNew />;
    else if (path === '/notifications') page = <Notifications />;
    else if (path === '/calendar') page = <Calendar />;
    else if (path === '/stats') page = <Stats />;
    else if (path === '/systems') page = <Systems />;
    else if (path === '/friends') page = <Friends />;
    else if (path === '/agents') page = <Agents />;
    else if (path === '/account') page = <Account />;
    else if (path === '/admin' && user.role === 'admin') page = <AdminUsers />;
    else if (path === '/admin/users' && user.role === 'admin') page = <AdminUsers />;
    else if (path === '/admin/cards' && user.role === 'admin') page = <AdminCards />;
    else if (path === '/admin/news' && user.role === 'admin') page = <AdminNews />;
    else if (path === '/admin/settings' && user.role === 'admin') page = <AdminSettings />;
    else page = <div className="center muted">{t('common.notFound')}</div>;
  }

  // The print version has no menu and no footer: only the sheet
  const printing = user ? match('/c/:id/print', path) : null;
  if (printing) return <PrintCard key={printing['id']} id={printing['id']!} />;

  return (
    <div className="app">
      <header className="top" ref={topRef}>
        <Link to="/" className="brand" aria-label="Erpegownik">
          <img className="brand-box" src="/logo-small.webp" alt="" width="96" height="46" />
          <img className="brand-word" src="/wordmark.svg" alt="" width="190" height="17" />
          <img className="brand-icon" src="/logo-icon.png" alt="" width="40" height="40" />
        </Link>
        <nav className={user ? 'nav' : 'guest-nav'}>
          {user && (
            <>
            <Link to="/" className={path === '/' ? 'on' : ''}>
              {t('nav.home')}
            </Link>
            <NavMenu
              label={t('nav.sessions')}
              tour="sessions"
              active={path.startsWith('/sessions') || path.startsWith('/campaigns') || path === '/open' || path === '/cards' || path === '/cards/new' || path.startsWith('/c/')}
              items={[
                { to: '/sessions', label: t('nav.mySessions') },
                { to: '/campaigns', label: t('nav.myCampaigns') },
                { to: '/cards', label: t('nav.cards') },
                { to: '/open', label: t('nav.open') },
              ]}
            />
            <NavMenu
              label={t('nav.planner')}
              tour="planner"
              active={path.startsWith('/polls') || path === '/calendar'}
              items={[
                { to: '/polls', label: t('nav.polls') },
                { to: '/calendar', label: t('nav.calendar') },
              ]}
            />
            </>
          )}
          <Link to="/teamdice" className={path === '/teamdice' ? 'on' : ''} tour="teamdice">
            {t('nav.teamdice')}
          </Link>
          {!user && (
            // the two pages a visitor may use sit side by side; a member has the second one in the Sessions menu
            <Link to="/open" className={path === '/open' ? 'on' : ''}>
              {t('auth.openSessions')}
            </Link>
          )}
          {user && (
            <>
              <Link to="/stats" className={path === '/stats' ? 'on' : ''}>
                {t('nav.stats')}
              </Link>
            </>
          )}
        </nav>
        <div className="spacer" />
        <div className="hdr-ctl">
          <ThemeButton />
          <LangSwitch />
          {user && <NotificationBell active={path === '/notifications'} />}
          <UserMenu />
        </div>
      </header>
      <main className={`main${match('/c/:id', path) || shared ? ' main-sheet' : ''}`}>{page}</main>
      <SiteFooter version={config.version} />
      <CookieBanner />
      {user && <Tour />}
    </div>
  );
}
