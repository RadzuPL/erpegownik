import { useEffect, useRef, useState } from 'react';
import { api, ApiError, type Announcement, type CampaignItem, type Invite, type Member, type CampaignStatus, type Person, type PersonRole, type SessionItem } from '../api';
import { useI18n, type TKey } from '../i18n';
import { Link, navigate, useQuery } from '../router';
import { CampaignCards, MyCharacterPanel } from '../campaign-cards';
import { SharedCardPanel } from '../shared-card';
import { InviteFriends } from '../invitations';
import { Announcements, CampaignPolls, InvitePanel } from '../social';
import { TransferOffer } from '../transfer';
import { PageTabs, tabFromQuery } from '../tabs';
import { RollLogPanel } from '../roll-log';
import { SaveBar, useUnsaved } from '../unsaved';
import { DangerButton, Hint, PeopleEditor, SessionRow, SystemSelect, useCurrentPath, useFetch } from '../ui';

interface Form {
  name: string;
  systemId: string;
  status: CampaignStatus;
  myRole: PersonRole;
  people: Person[];
  description: string;
}

const EMPTY: Form = { name: '', systemId: '', status: 'active', myRole: 'player', people: [], description: '' };

const CAMPAIGN_TABS = ['details', 'people', 'sessions', 'rolls', 'announcements'] as const;
type CampaignTab = (typeof CAMPAIGN_TABS)[number];

/** A new campaign (`id` empty) or one that exists: its data and its sessions. */
export function CampaignPage({ id }: { id?: string }) {
  const { t, err } = useI18n();
  const here = useCurrentPath();
  const detail = useFetch<{ campaign: CampaignItem; sessions: SessionItem[]; announcements: Announcement[]; invite: Invite | null }>(id ? `/api/campaigns/${id}` : null);
  const [form, setForm] = useState<Form | null>(id ? null : EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const q = useQuery();
  // a saved campaign has its sections on tabs, like a session; `?tab=` opens one
  const [tab, setTab] = useState<CampaignTab>(() => tabFromQuery(q.get('tab'), CAMPAIGN_TABS, 'details'));
  const unsaved = useUnsaved(form);
  const dirtyNow = useRef(false);
  dirtyNow.current = unsaved.dirty;

  useEffect(() => {
    const c = detail.data?.campaign;
    // filled from the server, but never over changes that were not saved
    if (c && !dirtyNow.current) {
      unsaved.rebase();
      setForm({ name: c.name, systemId: c.systemId ?? '', status: c.status, myRole: c.myRole, people: c.people, description: c.description });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail.data?.campaign]);

  if (!form) return <div className="center muted">{detail.error ?? t('common.loading')}</div>;
  if (id && detail.data && !detail.data.campaign.mine) {
    return (
      <CampaignView
        campaign={detail.data.campaign}
        sessions={detail.data.sessions}
        announcements={detail.data.announcements}
        here={here}
        initialTab={tabFromQuery(q.get('tab'), CAMPAIGN_TABS, 'details')}
        onChanged={detail.reload}
        onAnnouncements={(items) => detail.data && detail.setData({ ...detail.data, announcements: items })}
      />
    );
  }
  const set = (patch: Partial<Form>) => {
    setForm({ ...form, ...patch });
    setSaved(false);
  };

  async function save() {
    if (!form) return;
    setError(null);
    setSaving(true);
    const body = { ...form, systemId: form.systemId || null, people: form.people.filter((p) => p.name.trim() !== '') };
    try {
      if (id) {
        await api('PUT', `/api/campaigns/${id}`, body);
        unsaved.markClean();
        setSaved(true);
        detail.reload();
      } else {
        const r = await api<{ campaign: CampaignItem }>('POST', '/api/campaigns', body);
        unsaved.markClean();
        navigate(`/campaigns/${r.campaign.id}`, true);
      }
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    } finally {
      setSaving(false);
    }
  }

  async function remove(withSessions: boolean) {
    try {
      await api('DELETE', `/api/campaigns/${id}${withSessions ? '?sessions=delete' : ''}`);
      navigate('/campaigns');
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  const sessions = detail.data?.sessions ?? [];
  const members = (detail.data?.campaign.members ?? []).filter((m) => !m.owner);

  async function removeMember(m: Member) {
    try {
      await api('DELETE', `/api/campaigns/${id}/members/${m.id}`);
      detail.reload();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  const tabs: Array<{ id: CampaignTab; label: string }> = [
    { id: 'details', label: t('campaignTabs.details') },
    { id: 'people', label: t('campaignTabs.people') },
    { id: 'sessions', label: t('campaignTabs.sessions') },
    { id: 'rolls', label: t('campaignTabs.rolls') },
    { id: 'announcements', label: t('campaignTabs.announcements') },
  ];
  const on: CampaignTab = id ? tab : 'details';
  const typedPeople = (
    <div className="form-field">
      <span>
        {t('campaign.people')}
        <Hint text={t('campaign.peopleHint')} />
      </span>
      <PeopleEditor value={form.people} onChange={(people) => set({ people })} />
    </div>
  );

  return (
    <div className="page narrow" data-tour={id ? 'own-campaign' : undefined}>
      <div className="page-head">
        <h1>{id ? form.name || t('campaigns.title') : t('campaign.titleNew')}</h1>
      </div>
      {id && <PageTabs label={t('campaignTabs.label')} tabs={tabs} active={on} onChange={setTab} />}
      {on === 'details' && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <section className="panel-box stack" aria-labelledby="h-camp-general">
            <h2 id="h-camp-general">{t('session.panelGeneral')}</h2>
            <label className="form-field">
              <span>{t('campaign.name')}</span>
              <input type="text" name="name" required maxLength={80} value={form.name} onChange={(e) => set({ name: e.target.value })} />
            </label>
            <div className="form-field">
              <span>{t('campaign.system')}</span>
              <SystemSelect value={form.systemId} onChange={(systemId) => set({ systemId })} emptyLabel={t('session.systemNone')} />
            </div>
            <div className="form-grid">
              <label className="form-field">
                <span>{t('campaign.status')}</span>
                <select name="status" value={form.status} onChange={(e) => set({ status: e.target.value as CampaignStatus })}>
                  {(['active', 'paused', 'finished'] as const).map((s) => (
                    <option key={s} value={s}>
                      {t(`cstatus.${s}` as TKey)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-field">
                <span>{t('campaign.myRole')}</span>
                <select name="myRole" value={form.myRole} onChange={(e) => set({ myRole: e.target.value as PersonRole })}>
                  <option value="player">{t('role.player')}</option>
                  <option value="gm">{t('role.gm')}</option>
                </select>
              </label>
            </div>
          </section>
          {!id && <section className="panel-box stack">{typedPeople}</section>}
          <section className="panel-box stack" aria-labelledby="h-camp-desc">
            <h2 id="h-camp-desc">{t('campaign.description')}</h2>
            <textarea name="description" rows={4} maxLength={2000} aria-label={t('campaign.description')} value={form.description} onChange={(e) => set({ description: e.target.value })} />
          </section>
        </form>
      )}

      {id && on === 'details' && (
        <section className="panel-box danger-zone" aria-labelledby="h-camp-delete">
          <h2 id="h-camp-delete">{t('campaign.delete')}</h2>
          <p className="muted small">{t('campaign.deleteHint')}</p>
          <div className="btn-row">
            <DangerButton label={t('campaign.deleteKeep')} onConfirm={() => remove(false)} />
            <DangerButton label={t('campaign.deleteAll')} onConfirm={() => remove(true)} />
          </div>
        </section>
      )}

      {id && on === 'people' && (
        <>
          <section className="panel-box" aria-labelledby="h-camp-typed">
            <h2 id="h-camp-typed">
              {t('campaign.people')}
              <Hint text={t('campaign.peopleHint')} />
            </h2>
            <PeopleEditor value={form.people} onChange={(people) => set({ people })} />
          </section>

          <CampaignCards
            campaignId={id}
            admin={detail.data ? { campaign: detail.data.campaign, members, onRemove: removeMember, onChanged: detail.reload } : undefined}
          />

          <SharedCardPanel campaignId={id} />

          <InviteFriends kind="campaign" id={id} />

          <InvitePanel campaignId={id} invite={detail.data?.invite ?? null} onChange={detail.reload} />
        </>
      )}

      {id && on === 'sessions' && (
        <>
          <section className="panel-box" aria-labelledby="h-camp-sessions">
            <div className="page-head tight">
              <h2 id="h-camp-sessions">{t('campaign.sessions')}</h2>
              <Link to={`/sessions/new?campaign=${id}&back=${encodeURIComponent(here)}`} className="btn sm primary">
                {t('campaign.addSession')}
              </Link>
            </div>
            {sessions.length === 0 && <p className="muted">{t('campaign.noSessions')}</p>}
            <ul className="session-list">
              {sessions.map((s) => (
                <SessionRow key={s.id} s={s} back={here} />
              ))}
            </ul>
          </section>

          <CampaignPolls campaignId={id} canCreate />
        </>
      )}

      {id && on === 'rolls' && <RollLogPanel campaignId={id} />}
      {id && on === 'announcements' && (
        <Announcements
          items={detail.data?.announcements ?? []}
          post={`/api/campaigns/${id}/announcements`}
          onChange={(items) => detail.data && detail.setData({ ...detail.data, announcements: items })}
          onDeleted={detail.reload}
        />
      )}

      {(on === 'details' || on === 'people' || unsaved.dirty) && (
        <SaveBar
          dirty={unsaved.dirty}
          saving={saving}
          saveLabel={t('campaign.save')}
          saved={saved}
          onSave={() => void save()}
          onCancel={() => navigate('/campaigns')}
          error={error}
        />
      )}
    </div>
  );
}

/** A campaign somebody else runs: what the organiser has put in, who plays, the dates; and a way out. */
function CampaignView(props: {
  campaign: CampaignItem;
  sessions: SessionItem[];
  announcements: Announcement[];
  here: string;
  initialTab: CampaignTab;
  onChanged(): void;
  onAnnouncements(items: Announcement[]): void;
}) {
  const { t, err } = useI18n();
  const [tab, setTab] = useState<CampaignTab>(props.initialTab);
  const c = props.campaign;
  const [error, setError] = useState<string | null>(null);
  const organiser = c.members.find((m) => m.owner);

  async function leave() {
    try {
      await api('POST', `/api/campaigns/${c.id}/leave`);
      navigate('/campaigns');
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  return (
    <div className="page narrow">
      <div className="page-head">
        <h1>{c.name}</h1>
        <span className="badge">{t(`cstatus.${c.status}` as TKey)}</span>
      </div>
      {c.offeredToMe && <TransferOffer campaign={c} onAnswered={props.onChanged} />}
      {c.canRun && <p className="muted">{t('campaign.readOnlyGmHint')}</p>}
      <PageTabs
        label={t('campaignTabs.label')}
        tabs={[
          { id: 'details', label: t('campaignTabs.details') },
          { id: 'people', label: t('campaignTabs.people') },
          { id: 'sessions', label: t('campaignTabs.sessions') },
          { id: 'rolls', label: t('campaignTabs.rolls') },
          { id: 'announcements', label: t('campaignTabs.announcements') },
        ]}
        active={tab}
        onChange={setTab}
      />
      {tab === 'details' && (
        <>
      <p className="muted">
        {[organiser ? t('campaign.organiser', { name: organiser.name || t('people.organiser') }) : null, c.systemName].filter(Boolean).join(' · ')}
      </p>
      {c.description && <p className="pre">{c.description}</p>}
      {c.myRole !== 'gm' && <MyCharacterPanel campaignId={c.id} />}
      <section className="panel-box danger-zone" aria-labelledby="h-cv-leave">
        <h2 id="h-cv-leave">{t('campaign.leave')}</h2>
        <p className="muted small">{t('campaign.leaveHint')}</p>
        {error && <p className="msg error" role="alert">{error}</p>}
        <div className="btn-row">
          <DangerButton label={t('campaign.leave')} onConfirm={leave} />
        </div>
      </section>
        </>
      )}
      {tab === 'people' && (
        <>
      <CampaignCards campaignId={c.id} />
      <SharedCardPanel campaignId={c.id} />
      {c.people.length > 0 && (
        <section className="panel-box" aria-labelledby="h-cv-people">
          <h2 id="h-cv-people">{t('campaign.people')}</h2>
          <ul className="member-list">
            {c.people.map((p, i) => (
              <li key={i}>
                <span className="member-name">{p.name}</span>
                <span className={`badge ${p.role}`}>{t(`role.${p.role}` as TKey)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
        </>
      )}
      {tab === 'rolls' && <RollLogPanel campaignId={c.id} />}
      {tab === 'announcements' && (
        <Announcements
          items={props.announcements}
          post={c.canRun ? `/api/campaigns/${c.id}/announcements` : undefined}
          onChange={props.onAnnouncements}
          onDeleted={props.onChanged}
        />
      )}
      {tab === 'sessions' && (
        <>
      <CampaignPolls campaignId={c.id} canCreate={false} />
      <section className="panel-box" aria-labelledby="h-cv-sessions">
        <h2 id="h-cv-sessions">{t('campaign.sessions')}</h2>
        {props.sessions.length === 0 && <p className="muted">{t('campaign.noSessions')}</p>}
        <ul className="session-list">
          {props.sessions.map((s) => (
            <SessionRow key={s.id} s={s} back={props.here} />
          ))}
        </ul>
      </section>
        </>
      )}
    </div>
  );
}
