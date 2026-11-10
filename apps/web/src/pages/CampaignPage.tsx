import { useEffect, useState } from 'react';
import { api, ApiError, type CampaignItem, type CampaignStatus, type Person, type PersonRole, type SessionItem } from '../api';
import { useI18n, type TKey } from '../i18n';
import { Link, navigate } from '../router';
import { DangerButton, PeopleEditor, SessionRow, SystemSelect, useCurrentPath, useFetch } from '../ui';

interface Form {
  name: string;
  systemId: string;
  status: CampaignStatus;
  myRole: PersonRole;
  people: Person[];
  description: string;
}

const EMPTY: Form = { name: '', systemId: '', status: 'active', myRole: 'player', people: [], description: '' };

/** A new campaign (`id` empty) or one that exists: its data and its sessions. */
export function CampaignPage({ id }: { id?: string }) {
  const { t, err } = useI18n();
  const here = useCurrentPath();
  const detail = useFetch<{ campaign: CampaignItem; sessions: SessionItem[] }>(id ? `/api/campaigns/${id}` : null);
  const [form, setForm] = useState<Form | null>(id ? null : EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const c = detail.data?.campaign;
    if (c) setForm({ name: c.name, systemId: c.systemId ?? '', status: c.status, myRole: c.myRole, people: c.people, description: c.description });
  }, [detail.data]);

  if (!form) return <div className="center muted">{detail.error ?? t('common.loading')}</div>;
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
        setSaved(true);
        detail.reload();
      } else {
        const r = await api<{ campaign: CampaignItem }>('POST', '/api/campaigns', body);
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

  return (
    <div className="page narrow">
      <div className="page-head">
        <h1>{id ? form.name || t('campaigns.title') : t('campaign.titleNew')}</h1>
      </div>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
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
        <div className="form-field">
          <span>{t('campaign.people')}</span>
          <PeopleEditor value={form.people} onChange={(people) => set({ people })} hint={t('campaign.peopleHint')} />
        </div>
        <label className="form-field">
          <span>{t('campaign.description')}</span>
          <textarea name="description" rows={4} maxLength={2000} value={form.description} onChange={(e) => set({ description: e.target.value })} />
        </label>
        {error && <p className="msg error" role="alert">{error}</p>}
        <div className="btn-row">
          <button type="submit" className="btn primary" disabled={saving}>
            {t('campaign.save')}
          </button>
          {saved && <span className="muted" role="status">{t('common.saved')}</span>}
        </div>
      </form>

      {id && (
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

          <section className="panel-box danger-zone" aria-labelledby="h-camp-delete">
            <h2 id="h-camp-delete">{t('campaign.delete')}</h2>
            <p className="muted small">{t('campaign.deleteHint')}</p>
            <div className="btn-row">
              <DangerButton label={t('campaign.deleteKeep')} onConfirm={() => remove(false)} />
              <DangerButton label={t('campaign.deleteAll')} onConfirm={() => remove(true)} />
            </div>
          </section>
        </>
      )}
    </div>
  );
}
