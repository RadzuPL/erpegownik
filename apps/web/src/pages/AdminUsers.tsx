import { useEffect, useMemo, useState } from 'react';
import { api, ApiError, type AdminUser } from '../api';
import { useAuth } from '../auth';
import { useI18n, type TKey } from '../i18n';
import { AdminTabs } from '../subnav';

type Filter = 'all' | AdminUser['status'];

/** 16 characters from an alphabet of 32 (no look-alikes), drawn from the browser's CSPRNG: 256 is a multiple of 32, so no bias. */
function generatePassword(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => alphabet[b % 32]).join('');
}

export function AdminUsers() {
  const { t, err, date, lang } = useI18n();
  const { user: me, config } = useAuth();
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ email: '', password: '', admin: false, discord: false });
  const [added, setAdded] = useState<string | null>(null);

  useEffect(() => {
    api<{ users: AdminUser[] }>('GET', '/api/admin/users').then(
      (r) => setUsers(r.users),
      (e) => setError(err(e instanceof ApiError ? e.code : 'default')),
    );
  }, []);

  const pending = users?.filter((u) => u.status === 'pending').length ?? 0;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (users ?? []).filter((u) => (filter === 'all' || u.status === filter) && (!q || u.email.includes(q)));
  }, [users, filter, query]);

  async function act(id: string, action: string, body?: unknown) {
    setBusy(id);
    setError(null);
    try {
      const r = await api<{ user?: AdminUser }>('POST', `/api/admin/users/${id}/${action}`, body ?? {});
      if (r?.user) setUsers((list) => list?.map((u) => (u.id === id ? r.user! : u)) ?? list);
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    } finally {
      setBusy(null);
    }
  }

  async function create() {
    setBusy('new');
    setError(null);
    setAdded(null);
    try {
      const r = await api<{ user: AdminUser }>('POST', '/api/admin/users', {
        email: form.email,
        password: form.password,
        role: form.admin ? 'admin' : 'user',
        discordAllowed: form.discord,
        locale: lang,
      });
      setUsers((list) => [r.user, ...(list ?? [])]);
      setAdded(r.user.email);
      setForm({ email: '', password: '', admin: false, discord: false });
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    } finally {
      setBusy(null);
    }
  }

  async function resetLink(id: string) {
    setBusy(id);
    setError(null);
    try {
      const r = await api<{ url: string }>('POST', `/api/admin/users/${id}/reset-link`, {});
      setLinks((l) => ({ ...l, [id]: r.url }));
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    } finally {
      setBusy(null);
    }
  }

  async function remove(id: string) {
    setBusy(id);
    try {
      await api('DELETE', `/api/admin/users/${id}`);
      setUsers((list) => list?.filter((u) => u.id !== id) ?? list);
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    } finally {
      setBusy(null);
      setConfirming(null);
    }
  }

  async function copy(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      setTimeout(() => setCopied((c) => (c === id ? null : c)), 1500);
    } catch {
      /* clipboard unavailable: the link stays selectable in the field */
    }
  }

  return (
    <div className="page wide">
      <AdminTabs />
      <div className="page-head">
        <h1>{t('admin.title')}</h1>
        {pending > 0 && <span className="badge pending">{t('admin.pendingCount', { n: pending })}</span>}
      </div>
      {!config.mailEnabled && <p className="msg warn">{t('admin.noMail')}</p>}
      <div className="toolbar">
        <button type="button" className="btn primary" aria-expanded={adding} onClick={() => setAdding((v) => !v)}>
          {t('admin.add')}
        </button>
        <input
          type="search"
          name="search"
          placeholder={t('admin.search')}
          aria-label={t('admin.search')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="seg" role="group">
          {(['all', 'pending', 'active', 'blocked'] as const).map((f) => (
            <button key={f} type="button" className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
              {f === 'all' ? t('admin.all') : t(`admin.status.${f}` as TKey)}
            </button>
          ))}
        </div>
      </div>
      {adding && (
        <form
          className="add-user card-box"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <p className="muted small">{t('admin.addHint')}</p>
          <div className="add-user-row">
            <label>
              <span>{t('admin.addEmail')}</span>
              <input type="email" name="new-email" required autoComplete="off" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </label>
            <label>
              <span>{t('admin.addPassword')}</span>
              <span className="copy-row">
                <input type="text" name="new-password" required minLength={10} maxLength={200} autoComplete="off" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                <button type="button" className="btn sm" onClick={() => setForm({ ...form, password: generatePassword() })}>
                  {t('admin.addGenerate')}
                </button>
              </span>
            </label>
          </div>
          <div className="add-user-row">
            <label className="chk">
              <input type="checkbox" name="new-admin" checked={form.admin} onChange={(e) => setForm({ ...form, admin: e.target.checked })} />
              <span>{t('admin.addAdmin')}</span>
            </label>
            {config.diceBotEnabled && (
              <label className="chk">
                <input type="checkbox" name="new-discord" checked={form.discord || form.admin} disabled={form.admin} onChange={(e) => setForm({ ...form, discord: e.target.checked })} />
                <span>{t('admin.addDiscord')}</span>
              </label>
            )}
            <button type="submit" className="btn primary" disabled={busy === 'new'}>
              {t('admin.addCreate')}
            </button>
          </div>
        </form>
      )}
      {added && <p className="msg ok" role="status">{t('admin.added', { email: added })}</p>}
      {error && <p className="msg error" role="alert">{error}</p>}
      {users === null && !error && <p className="muted">{t('common.loading')}</p>}
      {users && shown.length === 0 && <p className="empty">{t('admin.empty')}</p>}
      {shown.length > 0 && (
        <div className="table-wrap">
          <table className="users">
            <thead>
              <tr>
                <th>{t('admin.email')}</th>
                <th>{t('admin.status')}</th>
                <th>{t('admin.role')}</th>
                <th>{t('admin.created')}</th>
                <th>{t('admin.lastLogin')}</th>
                <th className="num">{t('admin.sessions')}</th>
                <th className="num">{t('admin.campaigns')}</th>
                <th className="num">{t('admin.cards')}</th>
                {config.diceBotEnabled && <th>{t('admin.discord')}</th>}
                <th>{t('admin.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((u) => {
                const self = u.id === me?.id;
                const disabled = busy === u.id;
                return (
                  <tr key={u.id} data-email={u.email}>
                    <td>
                      {u.email} {self && <span className="muted">{t('admin.you')}</span>}
                    </td>
                    <td>
                      <span className={`badge ${u.status}`}>{t(`admin.status.${u.status}` as TKey)}</span>
                    </td>
                    <td>{t(`admin.role.${u.role}` as TKey)}</td>
                    <td className="small">{date(u.created_at)}</td>
                    <td className="small">{u.last_login_at ? date(u.last_login_at) : t('admin.never')}</td>
                    <td className="num">{u.sessions}</td>
                    <td className="num">{u.campaigns}</td>
                    <td className="num">{u.characters}</td>
                    {config.diceBotEnabled && (
                      <td className="small" data-discord>
                        {u.role === 'admin' ? t('admin.discordAlways') : u.discord_allowed ? t('admin.discordYes') : t('admin.discordNo')}
                      </td>
                    )}
                    <td>
                      <div className="row-actions">
                        {u.status === 'pending' && (
                          <button type="button" className="btn primary sm" disabled={disabled} onClick={() => void act(u.id, 'activate')}>
                            {t('admin.activate')}
                          </button>
                        )}
                        {u.status === 'pending' && config.mailEnabled && (
                          <button type="button" className="btn sm" disabled={disabled} onClick={() => void act(u.id, 'resend-activation')}>
                            {t('admin.resendActivation')}
                          </button>
                        )}
                        {u.status === 'blocked' && (
                          <button type="button" className="btn sm" disabled={disabled} onClick={() => void act(u.id, 'unblock')}>
                            {t('admin.unblock')}
                          </button>
                        )}
                        {!self && u.status !== 'blocked' && (
                          <button type="button" className="btn sm" disabled={disabled} onClick={() => void act(u.id, 'block')}>
                            {t('admin.block')}
                          </button>
                        )}
                        {!self && (
                          <button
                            type="button"
                            className="btn sm"
                            disabled={disabled}
                            onClick={() => void act(u.id, 'role', { role: u.role === 'admin' ? 'user' : 'admin' })}
                          >
                            {u.role === 'admin' ? t('admin.removeAdmin') : t('admin.makeAdmin')}
                          </button>
                        )}
                        {config.diceBotEnabled && u.role !== 'admin' && (
                          <button
                            type="button"
                            className="btn sm"
                            disabled={disabled}
                            onClick={() => void act(u.id, 'discord', { allowed: !u.discord_allowed })}
                          >
                            {u.discord_allowed ? t('admin.discordRevoke') : t('admin.discordAllow')}
                          </button>
                        )}
                        {u.status !== 'blocked' && (
                          <button type="button" className="btn sm" disabled={disabled} onClick={() => void resetLink(u.id)}>
                            {t('admin.resetLink')}
                          </button>
                        )}
                        {!self &&
                          (confirming === u.id ? (
                            <>
                              <button type="button" className="btn danger sm" disabled={disabled} onClick={() => void remove(u.id)}>
                                {t('common.confirm')}
                              </button>
                              <button type="button" className="btn ghost sm" onClick={() => setConfirming(null)}>
                                {t('common.cancel')}
                              </button>
                            </>
                          ) : (
                            <button type="button" className="btn ghost sm" onClick={() => setConfirming(u.id)}>
                              {t('common.delete')}
                            </button>
                          ))}
                      </div>
                      {links[u.id] && (
                        <div className="reset-link">
                          <small>{t('admin.resetLinkHint')}</small>
                          <div className="copy-row">
                            <input readOnly value={links[u.id]} aria-label={t('admin.resetLink')} onFocus={(e) => e.target.select()} />
                            <button type="button" className="btn sm" onClick={() => void copy(u.id, links[u.id]!)}>
                              {copied === u.id ? t('common.copied') : t('common.copy')}
                            </button>
                          </div>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
