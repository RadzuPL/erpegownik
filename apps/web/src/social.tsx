import { useEffect, useState, type ReactNode } from 'react';
import { api, ApiError, type Announcement, type Invite, type Member, type PollSummary } from './api';
import { fmtDate } from './dates';
import { useI18n } from './i18n';
import { Link } from './router';
import { DangerButton, Hint, useFetch } from './ui';

/** A read-only field with the text to copy, and a button that copies it. */
export function CopyField(props: { value: string; label: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  async function copy(input: HTMLInputElement | null) {
    try {
      await navigator.clipboard.writeText(props.value);
    } catch {
      input?.select();
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }
  let field: HTMLInputElement | null = null;
  return (
    <div className="btn-row inline copy-field">
      <input type="text" readOnly aria-label={props.label} value={props.value} ref={(el) => (field = el)} onFocus={(e) => e.currentTarget.select()} />
      <button type="button" className="btn sm" onClick={() => void copy(field)}>
        {copied ? t('common.copied') : t('common.copy')}
      </button>
    </div>
  );
}

export function personName(name: string, t: (k: 'people.unnamed') => string): string {
  return name === '' ? t('people.unnamed') : name;
}

/** The accounts of a campaign or a session. The organiser can remove a member of a campaign. */
export function MembersList(props: { members: Member[]; onRemove?: (m: Member) => void | Promise<void> }) {
  const { t } = useI18n();
  if (props.members.length === 0) return null;
  return (
    <ul className="member-list">
      {props.members.map((m) => (
        <li key={m.id}>
          <span className="member-name">{m.owner && m.name === '' ? t('people.organiser') : personName(m.name, t)}</span>
          {m.owner && <span className="badge gm">{t('people.owner')}</span>}
          {!m.owner && <span className={`badge ${m.role}`}>{t(`role.${m.role}` as 'role.gm')}</span>}
          {props.onRemove && !m.owner && <DangerButton label={t('campaign.removeMember')} onConfirm={() => props.onRemove!(m)} />}
        </li>
      ))}
    </ul>
  );
}

/** The invitation link of a campaign (its organiser): make it, renew it, turn it off. */
export function InvitePanel(props: { campaignId: string; invite: Invite | null; onChange(): void }) {
  const { t, err, lang } = useI18n();
  const [error, setError] = useState<string | null>(null);
  const [fresh, setFresh] = useState<Invite | null>(null);
  const invite = fresh ?? props.invite;

  async function make() {
    setError(null);
    try {
      const r = await api<{ invite: Invite }>('POST', `/api/campaigns/${props.campaignId}/invite`);
      setFresh(r.invite);
      props.onChange();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }
  async function off() {
    setError(null);
    try {
      await api('DELETE', `/api/campaigns/${props.campaignId}/invite`);
      setFresh(null);
      props.onChange();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  return (
    <section className="panel-box" aria-labelledby="h-invite">
      <h2 id="h-invite">
        {t('invite.title')}
        <Hint text={t('invite.hint')} />
      </h2>
      {invite ? (
        <>
          <CopyField label={t('invite.label')} value={`${window.location.origin}/join/${invite.token}`} />
          <p className="muted small">{t('invite.valid', { date: fmtDate(invite.expiresAt.slice(0, 10), lang) })}</p>
          <div className="btn-row inline">
            <button type="button" className="btn sm" onClick={() => void make()}>
              {t('invite.renew')}
            </button>
            <button type="button" className="btn sm" onClick={() => void off()}>
              {t('invite.disable')}
            </button>
          </div>
        </>
      ) : (
        <div className="btn-row inline">
          <button type="button" className="btn primary sm" onClick={() => void make()}>
            {t('invite.create')}
          </button>
        </div>
      )}
      {error && <p className="msg error" role="alert">{error}</p>}
    </section>
  );
}

/**
 * Announcements on a campaign or a session. The organiser and a game master write (`post` is given to them); the author corrects a typo,
 * and a person deletes their own, the organiser any.
 */
export function Announcements(props: { items: Announcement[]; post?: string; onChange(items: Announcement[]): void; onDeleted(): void }) {
  const { t, err, date } = useI18n();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  async function post() {
    setError(null);
    try {
      const r = await api<{ announcements: Announcement[] }>('POST', props.post!, { text });
      props.onChange(r.announcements);
      setText('');
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }
  async function save(id: string) {
    setError(null);
    try {
      const r = await api<{ announcements: Announcement[] }>('PUT', `/api/announcements/${id}`, { text: draft });
      props.onChange(r.announcements);
      setEditing(null);
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }
  async function remove(id: string) {
    try {
      await api('DELETE', `/api/announcements/${id}`);
      props.onDeleted();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  return (
    <section className="panel-box stack" aria-labelledby={`h-ann-${props.post ?? 'ro'}`}>
      <h2 id={`h-ann-${props.post ?? 'ro'}`}>
        {t('announce.title')}
        <Hint text={t('announce.hint')} />
      </h2>
      {props.post && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void post();
          }}
        >
          <textarea name="announcement" rows={3} maxLength={1000} placeholder={t('announce.placeholder')} aria-label={t('announce.title')} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="btn-row inline">
            <button type="submit" className="btn primary sm" disabled={text.trim() === ''}>
              {t('announce.post')}
            </button>
          </div>
        </form>
      )}
      {error && <p className="msg error" role="alert">{error}</p>}
      {props.items.length === 0 && <p className="muted">{t('announce.empty')}</p>}
      <ul className="announce-list">
        {props.items.map((a) => (
          <li key={a.id} data-announcement={a.id}>
            {editing === a.id ? (
              <div className="stack">
                <textarea name="announcement-edit" rows={3} maxLength={1000} aria-label={t('announce.title')} value={draft} onChange={(e) => setDraft(e.target.value)} />
                <div className="btn-row inline">
                  <button type="button" className="btn primary sm" disabled={draft.trim() === '' || draft === a.text} onClick={() => void save(a.id)}>
                    {t('common.save')}
                  </button>
                  <button type="button" className="btn ghost sm" onClick={() => setEditing(null)}>
                    {t('common.cancel')}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p className="announce-text">{a.text}</p>
                <div className="announce-foot">
                  <span className="muted small">
                    {t('announce.by', { name: a.author || t('people.owner'), date: date(a.createdAt) })}
                    {a.editedAt && ` · ${t('announce.edited', { date: date(a.editedAt) })}`}
                  </span>
                  {(a.canEdit || a.canDelete) && (
                    <span className="announce-actions">
                      {a.canEdit && (
                        <button
                          type="button"
                          className="btn sm"
                          onClick={() => {
                            setEditing(a.id);
                            setDraft(a.text);
                          }}
                        >
                          {t('common.edit')}
                        </button>
                      )}
                      {a.canDelete && <DangerButton label={t('common.delete')} onConfirm={() => remove(a.id)} small />}
                    </span>
                  )}
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The polls of one campaign, with a way to start one (the organiser). */
export function CampaignPolls(props: { campaignId: string; canCreate: boolean }): ReactNode {
  const { t } = useI18n();
  const polls = useFetch<{ polls: PollSummary[] }>('/api/polls');
  const mine = (polls.data?.polls ?? []).filter((p) => p.campaignId === props.campaignId);
  return (
    <section className="panel-box" aria-labelledby="h-camp-polls">
      <div className="page-head tight">
        <h2 id="h-camp-polls">{t('campaign.polls')}</h2>
        {props.canCreate && (
          <Link to={`/polls/new?campaign=${props.campaignId}`} className="btn sm primary">
            {t('campaign.newPoll')}
          </Link>
        )}
      </div>
      {polls.data && mine.length === 0 && <p className="muted">{t('campaign.noPolls')}</p>}
      <ul className="session-list">
        {mine.map((p) => (
          <li key={p.id} className="session-row">
            <Link to={`/p/${p.token}`} className="session-main">
              <strong>{p.title}</strong>
              <span className="session-sub small">
                <span>{t(p.status === 'open' ? 'polls.open' : 'polls.closed')}</span>
                <span className="sep" aria-hidden="true">·</span>
                <span>{t('polls.votes', { n: p.votes })}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The bell in the menu: a number of unread notifications, asked for again every minute and whenever the list is read. */
export function NotificationBell(props: { active: boolean }) {
  const { t } = useI18n();
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    const load = () => {
      api<{ unread: number }>('GET', '/api/notifications/count').then(
        (r) => live && setN(r.unread),
        () => undefined,
      );
    };
    load();
    const timer = window.setInterval(load, 60_000);
    window.addEventListener('erpegownik:notifications', load);
    return () => {
      live = false;
      window.clearInterval(timer);
      window.removeEventListener('erpegownik:notifications', load);
    };
  }, []);
  return (
    <Link to="/notifications" className={`hdr-btn hdr-icon bell${props.active ? ' on' : ''}${n > 0 ? ' has-new' : ''}`} title={t('nav.notifications')}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
        <path d="M12 3a6 6 0 0 0-6 6v3.5L4.5 16v1h15v-1L18 12.5V9a6 6 0 0 0-6-6zm-2 15a2 2 0 0 0 4 0z" fill="currentColor" />
      </svg>
      <span className="sr-only">{n > 0 ? t('nav.notificationsNew', { n }) : t('nav.notifications')}</span>
      {n > 0 && (
        <span className="bell-n" aria-hidden="true">
          {n > 99 ? '99+' : n}
        </span>
      )}
    </Link>
  );
}
