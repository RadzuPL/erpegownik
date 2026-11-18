import { useI18n } from './i18n';
import { Link, useLocation } from './router';

export interface Tab {
  to: string;
  label: string;
}

/** The tabs of a settings area ("Account settings", "Administrator settings"): what belongs together, one click apart. */
export function SubNav(props: { title: string; tabs: Tab[] }) {
  const path = useLocation().split('?')[0]!;
  return (
    <nav className="subnav" aria-label={props.title}>
      <span className="subnav-title">{props.title}</span>
      {props.tabs.map((tab) => (
        <Link key={tab.to} to={tab.to} className={path === tab.to ? 'on' : ''} current={path === tab.to}>
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

/** Everything that belongs to the signed-in account. */
export function AccountTabs() {
  const { t } = useI18n();
  return (
    <SubNav
      title={t('menu.account')}
      tabs={[
        { to: '/account', label: t('account.title') },
        { to: '/friends', label: t('friends.title') },
        { to: '/systems', label: t('systems.title') },
        { to: '/agents', label: t('agents.title') },
      ]}
    />
  );
}

/** The administrator's pages. */
export function AdminTabs() {
  const { t } = useI18n();
  return (
    <SubNav
      title={t('menu.admin')}
      tabs={[
        { to: '/admin/users', label: t('admin.title') },
        { to: '/admin/cards', label: t('adminCards.title') },
        { to: '/admin/news', label: t('adminNews.title') },
        { to: '/admin/settings', label: t('adminSettings.title') },
      ]}
    />
  );
}
