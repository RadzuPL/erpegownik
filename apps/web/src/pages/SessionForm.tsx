import { useEffect, useRef, useState } from 'react';
import { api, ApiError, type Announcement, type CampaignItem, type Person, type PersonRole, type SessionItem, type SessionStatus, type SignupInfo } from '../api';
import { hoursToMinutes, minutesToHours, today } from '../dates';
import { useI18n, type TKey } from '../i18n';
import { navigate, useQuery } from '../router';
import { InviteFriends } from '../invitations';
import { SessionCards } from '../session-cards';
import { SharedCardPanel } from '../shared-card';
import { AddToCalendar, SignupPanel } from '../signups';
import { Announcements } from '../social';
import { PageTabs, tabFromQuery } from '../tabs';
import { RollLogPanel } from '../roll-log';
import { SaveBar, useUnsaved } from '../unsaved';
import { DangerButton, Hint, PeopleEditor, safeBack, SystemSelect, useFetch } from '../ui';
import { SessionView } from './SessionView';

interface Form {
  campaignId: string;
  systemId: string;
  date: string;
  time: string;
  hours: string;
  status: SessionStatus;
  title: string;
  myRole: PersonRole;
  people: Person[];
  capacity: string;
  signupCapacity: string;
  description: string;
}

const SESSION_TABS = ['details', 'people', 'signups', 'rolls', 'announcements'] as const;
type SessionTab = (typeof SESSION_TABS)[number];

/** Add a session (`id` empty) or change one. `?date=`, `?campaign=` and `?back=` come from the places that link here. */
export function SessionForm({ id }: { id?: string }) {
  const { t, err } = useI18n();
  const q = useQuery();
  const back = safeBack(q.get('back'), '/sessions');
  const campaigns = useFetch<{ campaigns: CampaignItem[] }>('/api/campaigns');
  const existing = useFetch<{ session: SessionItem; announcements: Announcement[]; canAnnounce: boolean; signup: SignupInfo | null; mySignup: { status: 'confirmed' | 'waiting' } | null }>(id ? `/api/sessions/${id}` : null);
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  // what the form holds against what was saved: leaving with a difference asks first, and the save button follows the person down the page
  const unsaved = useUnsaved(form);
  // a saved session has its sections on tabs (one at a time, no long page to scroll); `?tab=` opens one, for the links of the notifications
  const [tab, setTab] = useState<SessionTab>(() => tabFromQuery(q.get('tab'), SESSION_TABS, 'details'));

  // the form is filled from what the server has, but never over changes that were not saved (a reload of the announcements must not eat them)
  const dirtyNow = useRef(false);
  dirtyNow.current = unsaved.dirty;

  // a new session starts from the query; a changed one from what the server has
  useEffect(() => {
    if (id) {
      const s = existing.data?.session;
      if (s && !dirtyNow.current) {
        unsaved.rebase();
        setForm({
          campaignId: s.campaignId ?? '',
          systemId: s.systemId ?? '',
          date: s.date,
          time: s.time ?? '',
          hours: minutesToHours(s.durationMin),
          status: s.status,
          title: s.title,
          myRole: s.myRole,
          people: s.people,
          capacity: s.capacity === null ? '' : String(s.capacity),
          signupCapacity: s.signupCapacity === null ? '' : String(s.signupCapacity),
          description: s.description,
        });
      }
    } else if (campaigns.data) {
      const c = campaigns.data.campaigns.find((x) => x.id === q.get('campaign') && x.mine);
      const date = q.get('date') ?? today();
      setForm({
        campaignId: c?.id ?? '',
        systemId: '',
        date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today(),
        time: '',
        hours: '',
        status: date < today() ? 'played' : 'planned',
        title: '',
        myRole: c?.myRole ?? 'player',
        people: c?.people ?? [],
        capacity: '',
        signupCapacity: '',
        description: '',
      });
    }
    // run once per loaded record, not on every keystroke or every change of its sign-ups
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, existing.data?.session, campaigns.data === null]);

  if (!form) return <div className="center muted">{existing.error ?? t('common.loading')}</div>;
  if (existing.data && !existing.data.session.mine) return (
      <SessionView
        session={existing.data.session}
        announcements={existing.data.announcements}
        canAnnounce={existing.data.canAnnounce}
        onAnnouncements={(items) => existing.data && existing.setData({ ...existing.data, announcements: items })}
        onReload={existing.reload}
        mySignup={existing.data.mySignup}
        back={back}
        onChanged={() => navigate(back)}
      />
    );

  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch });
  const ownCampaigns = (campaigns.data?.campaigns ?? []).filter((c) => c.mine);
  const campaign = ownCampaigns.find((c) => c.id === form.campaignId);

  function pickCampaign(cid: string) {
    const c = ownCampaigns.find((x) => x.id === cid);
    // picking a campaign fills in what it already knows, once; the fields stay editable
    set(c ? { campaignId: cid, myRole: c.myRole, people: form!.people.length > 0 ? form!.people : c.people } : { campaignId: '' });
  }

  const limit = (v: string): number | null | 'bad' => {
    if (v.trim() === '') return null;
    const n = Number(v);
    return Number.isInteger(n) ? n : 'bad';
  };

  async function save() {
    if (!form) return;
    setError(null);
    const durationMin = hoursToMinutes(form.hours);
    if (Number.isNaN(durationMin)) return setError(err('invalid_duration'));
    const capacity = limit(form.capacity);
    const signupCapacity = limit(form.signupCapacity);
    if (capacity === 'bad' || signupCapacity === 'bad') return setError(err('invalid_capacity'));
    if (capacity !== null && signupCapacity !== null && signupCapacity > capacity) return setError(err('signup_over_capacity'));
    const body = {
      campaignId: form.campaignId || null,
      systemId: form.systemId || null,
      date: form.date,
      time: form.time || null,
      durationMin,
      status: form.status,
      title: form.title,
      myRole: form.myRole,
      people: form.people.filter((p) => p.name.trim() !== ''),
      capacity,
      signupCapacity,
      description: form.description,
    };
    setSaving(true);
    try {
      // as on the page of a campaign: saving a session that exists keeps the page open (the numbers of players are settled by the save);
      // a new one opens its own page, where the people and the sign-ups can be added
      if (id) {
        await api('PUT', `/api/sessions/${id}`, body);
        unsaved.markClean();
        setJustSaved(true);
        existing.reload();
      } else {
        const r = await api<{ session: { id: string } }>('POST', '/api/sessions', body);
        unsaved.markClean();
        navigate(`/sessions/${r.session.id}?back=${encodeURIComponent(back)}`, true);
      }
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    try {
      await api('DELETE', `/api/sessions/${id}`);
      unsaved.markClean();
      navigate(back);
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  const saved = id ? existing.data : null;
  const tabs: Array<{ id: SessionTab; label: string }> = [
    { id: 'details', label: t('sessionTabs.details') },
    { id: 'people', label: t('sessionTabs.people') },
    ...(saved?.signup ? [{ id: 'signups' as const, label: t('sessionTabs.signups') }] : []),
    ...(saved?.session.campaignId ? [{ id: 'rolls' as const, label: t('sessionTabs.rolls') }] : []),
    { id: 'announcements', label: t('sessionTabs.announcements') },
  ];
  const on: SessionTab = saved && tabs.some((x) => x.id === tab) ? tab : 'details';
  // the people typed in by hand are a field of the form; on a saved session they sit with the other participants
  const typedPeople = (
    <div className="form-field">
      <span>
        {t('session.people')}
        <Hint text={t('session.peopleHint')} />
      </span>
      <PeopleEditor value={form.people} onChange={(people) => set({ people })} />
    </div>
  );

  return (
    <div className="page narrow">
      <div className="page-head">
        <h1>{id ? t('session.titleEdit') : t('session.titleNew')}</h1>
      </div>
      {saved && <PageTabs label={t('sessionTabs.label')} tabs={tabs} active={on} onChange={setTab} />}
      {on === 'details' && (
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <section className="panel-box stack" aria-labelledby="h-sess-general">
          <h2 id="h-sess-general">{t('session.panelGeneral')}</h2>
          <label className="form-field">
            <span>{t('session.campaign')}</span>
            <select name="campaign" value={form.campaignId} onChange={(e) => pickCampaign(e.target.value)}>
              <option value="">{t('sessions.oneShot')}</option>
              {ownCampaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          {campaign?.systemName ? (
            <div className="form-field">
              <span>
                {t('session.systemFixed')}
                <Hint text={t('session.systemFixedHint')} />
              </span>
              <p className="fixed-value">{campaign.systemName}</p>
            </div>
          ) : (
            <div className="form-field">
              <span>{t('session.system')}</span>
              <SystemSelect value={form.systemId} onChange={(sid) => set({ systemId: sid })} emptyLabel={t('session.systemNone')} />
            </div>
          )}

          <label className="form-field">
            <span>
              {t('session.title')} <span className="muted small">({t('common.optional')})</span>
            </span>
            <input type="text" name="title" maxLength={120} value={form.title} placeholder={t('session.titlePlaceholder')} onChange={(e) => set({ title: e.target.value })} />
          </label>
        </section>

        <section className="panel-box stack" aria-labelledby="h-sess-when">
          <h2 id="h-sess-when">{t('session.panelWhen')}</h2>
          <div className="form-grid">
            <label className="form-field">
              <span>{t('session.date')}</span>
              <input type="date" name="date" required value={form.date} min="1990-01-01" max="2100-12-31" onChange={(e) => set({ date: e.target.value })} />
            </label>
            <label className="form-field">
              <span>
                {t('session.time')} <span className="muted small">({t('common.optional')})</span>
              </span>
              <input type="time" name="time" step={300} value={form.time} onChange={(e) => set({ time: e.target.value })} />
            </label>
            <label className="form-field">
              <span>
                {t('session.duration')}
                <Hint text={t('session.durationHint')} />
              </span>
              <input type="text" inputMode="decimal" name="hours" value={form.hours} placeholder="4" onChange={(e) => set({ hours: e.target.value })} />
            </label>
          </div>
          <div className="form-grid">
            <label className="form-field">
              <span>{t('session.status')}</span>
              <select name="status" value={form.status} onChange={(e) => set({ status: e.target.value as SessionStatus })}>
                {(['planned', 'played', 'cancelled'] as const).map((s) => (
                  <option key={s} value={s}>
                    {t(`status.${s}` as TKey)}
                  </option>
                ))}
              </select>
            </label>
            <label className="form-field">
              <span>{t('session.myRole')}</span>
              <select name="myRole" value={form.myRole} onChange={(e) => set({ myRole: e.target.value as PersonRole })}>
                <option value="player">{t('role.player')}</option>
                <option value="gm">{t('role.gm')}</option>
              </select>
            </label>
          </div>
        </section>

        <section className="panel-box stack" aria-labelledby="h-sess-limits">
          <h2 id="h-sess-limits">
            {t('session.panelLimits')}
            <Hint text={t('session.capacityHint')} />
          </h2>
          <div className="form-grid">
            <label className="form-field">
              <span>
                {t('session.capacity')} <span className="muted small">({t('common.optional')})</span>
              </span>
              <input type="number" name="capacity" min={1} max={200} value={form.capacity} onChange={(e) => set({ capacity: e.target.value })} />
            </label>
            <label className="form-field">
              <span>
                {t('session.signupCapacity')} <span className="muted small">({t('common.optional')})</span>
              </span>
              <input type="number" name="signupCapacity" min={1} max={200} value={form.signupCapacity} onChange={(e) => set({ signupCapacity: e.target.value })} />
            </label>
          </div>
        </section>

        {!saved && <section className="panel-box stack">{typedPeople}</section>}

        <section className="panel-box stack" aria-labelledby="h-sess-desc">
          <h2 id="h-sess-desc">
            {t('session.description')} <span className="muted small">({t('common.optional')})</span>
          </h2>
          <textarea name="description" rows={4} maxLength={4000} aria-label={t('session.description')} value={form.description} onChange={(e) => set({ description: e.target.value })} />
        </section>
      </form>
      )}
      {id && saved && on === 'details' && <AddToCalendar s={saved.session} />}
      {id && saved && on === 'details' && (
        <section className="panel-box danger-zone" aria-labelledby="h-sess-delete">
          <h2 id="h-sess-delete">{t('session.delete')}</h2>
          <div className="btn-row">
            <DangerButton label={t('session.delete')} onConfirm={remove} />
          </div>
        </section>
      )}
      {id && saved && on === 'people' && (
        <section className="panel-box" aria-labelledby="h-sess-typed">
          <h2 id="h-sess-typed">
            {t('session.people')}
            <Hint text={t('session.peopleHintSaved')} />
          </h2>
          <PeopleEditor value={form.people} onChange={(people) => set({ people })} />
        </section>
      )}
      {id && saved && on === 'people' && <SessionCards sessionId={id} />}
      {id && saved?.session.campaignId && on === 'people' && <SharedCardPanel campaignId={saved.session.campaignId} />}
      {id && saved?.signup && on === 'people' && saved.session.status === 'planned' && <InviteFriends kind="session" id={id} />}
      {id && saved?.signup && on === 'signups' && (
        <SignupPanel
          sessionId={id}
          planned={saved.session.status === 'planned'}
          info={saved.signup}
          onChange={(signup) => existing.setData({ ...existing.data!, signup })}
        />
      )}
      {id && existing.data && on === 'rolls' && <RollLogPanel sessionId={id} />}
      {id && existing.data && on === 'announcements' && (
        <Announcements
          items={existing.data.announcements}
          post={`/api/sessions/${id}/announcements`}
          onChange={(items) => existing.setData({ ...existing.data!, announcements: items })}
          onDeleted={existing.reload}
        />
      )}
      {(on === 'details' || on === 'people' || unsaved.dirty) && (
        <SaveBar dirty={unsaved.dirty} saving={saving} saveLabel={t('session.save')} onSave={() => void save()} onCancel={() => navigate(back)} error={error} saved={justSaved} />
      )}
    </div>
  );
}
