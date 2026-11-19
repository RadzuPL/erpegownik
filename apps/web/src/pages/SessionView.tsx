import { useState } from 'react';
import type { Announcement, SessionItem } from '../api';
import { fmtDate, fmtDuration } from '../dates';
import { useI18n } from '../i18n';
import { SessionCards } from '../session-cards';
import { AddToCalendar, MySignup } from '../signups';
import { Announcements, MembersList } from '../social';
import { Link, useQuery } from '../router';
import { PageTabs, tabFromQuery } from '../tabs';
import { RollLogPanel } from '../roll-log';
import { AbsentBadge, RoleBadge, sessionName, StatusBadge } from '../ui';

const VIEW_TABS = ['details', 'people', 'rolls', 'announcements'] as const;
type ViewTab = (typeof VIEW_TABS)[number];

/** A session of somebody else's campaign: everything the organiser has put in, read only, on tabs (`?tab=` opens one). */
export function SessionView(props: {
  session: SessionItem;
  announcements: Announcement[];
  /** The viewer is a game master of the session (or of its campaign) and may write announcements. */
  canAnnounce: boolean;
  onAnnouncements(items: Announcement[]): void;
  onReload(): void;
  mySignup: { status: 'confirmed' | 'waiting' } | null;
  back: string;
  onChanged(): void;
}) {
  const { t, lang } = useI18n();
  const q = useQuery();
  const [tab, setTab] = useState<ViewTab>(() => tabFromQuery(q.get('tab'), VIEW_TABS, 'details'));
  const s = props.session;
  return (
    <div className="page narrow">
      <div className="page-head">
        <h1>{sessionName(s, t('sessions.oneShot'))}</h1>
        <span className="session-badges">
          <RoleBadge role={s.myRole} />
          {s.absent && <AbsentBadge />}
          <StatusBadge status={s.status} />
        </span>
      </div>
      <p className="msg warn">{t('sessionView.hint')}</p>
      <PageTabs
        label={t('sessionTabs.label')}
        tabs={[
          { id: 'details', label: t('sessionTabs.details') },
          { id: 'people', label: t('sessionTabs.people') },
          ...(s.campaignId ? [{ id: 'rolls' as const, label: t('sessionTabs.rolls') }] : []),
          { id: 'announcements', label: t('sessionTabs.announcements'), badge: props.announcements.length },
        ]}
        active={tab}
        onChange={setTab}
      />
      {tab === 'details' && (
        <>
      <dl className="facts-list">
        <dt>{t('session.date')}</dt>
        <dd>
          {fmtDate(s.date, lang)}
          {s.time ? ` · ${s.time}` : ''}
        </dd>
        {s.durationMin !== null && (
          <>
            <dt>{t('session.duration')}</dt>
            <dd>{fmtDuration(s.durationMin)}</dd>
          </>
        )}
        {s.campaignName && (
          <>
            <dt>{t('session.campaign')}</dt>
            <dd>{s.campaignId ? <Link to={`/campaigns/${s.campaignId}`}>{s.campaignName}</Link> : s.campaignName}</dd>
          </>
        )}
        {s.systemName && (
          <>
            <dt>{t('session.system')}</dt>
            <dd>{s.systemName}</dd>
          </>
        )}
        {s.capacity !== null && (
          <>
            <dt>{t('session.capacity')}</dt>
            <dd>{s.capacity}</dd>
          </>
        )}
      </dl>
      {s.description && <p className="pre">{s.description}</p>}
      {props.mySignup && <MySignup sessionId={s.id} status={props.mySignup.status} onGone={props.onChanged} />}
      <AddToCalendar s={s} />
        </>
      )}
      {tab === 'people' && (
        <>
      {(s.members.length > 0 || s.people.length > 0) && (
        <section className="panel-box" aria-labelledby="h-sv-people">
          <h2 id="h-sv-people">{t('sessionView.people')}</h2>
          <MembersList members={s.members} />
          {s.people.length > 0 && (
            <ul className="member-list">
              {s.people.map((p, i) => (
                <li key={i}>
                  <span className="member-name">{p.name}</span>
                  <span className={`badge ${p.role}`}>{t(`role.${p.role}` as 'role.gm')}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <SessionCards sessionId={s.id} />
        </>
      )}
      {tab === 'rolls' && s.campaignId && <RollLogPanel sessionId={s.id} />}
      {tab === 'announcements' && (
        <Announcements
          items={props.announcements}
          post={props.canAnnounce ? `/api/sessions/${s.id}/announcements` : undefined}
          onChange={props.onAnnouncements}
          onDeleted={props.onReload}
        />
      )}
      <div className="btn-row">
        <Link to={props.back} className="btn ghost">
          {t('sessionView.back')}
        </Link>
      </div>
    </div>
  );
}
