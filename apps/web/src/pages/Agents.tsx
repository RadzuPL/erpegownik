import { useState } from 'react';
import { api, ApiError } from '../api';
import { useI18n } from '../i18n';
import { CopyField } from '../social';
import { AccountTabs } from '../subnav';
import { DangerButton, useFetch } from '../ui';

interface TokenItem {
  id: string;
  name: string;
  prefix: string;
  scope: 'read' | 'write';
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  expired: boolean;
}

interface AgentsData {
  tokens: TokenItem[];
  events: Array<{ at: string; token: string; tool: string; summary: string }>;
  imports: Array<{ id: string; token: string; createdAt: string; sessions: number }>;
  max: number;
}

/** The person's AI agents: the address to connect to, the tokens they sign in with, what they did, and the imports that can be taken back. */
export function Agents() {
  const { t, err, date } = useI18n();
  const data = useFetch<AgentsData>('/api/agents');
  const [name, setName] = useState('');
  const [scope, setScope] = useState<'read' | 'write'>('write');
  const [days, setDays] = useState<string>('90');
  const [fresh, setFresh] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const address = `${window.location.origin}/mcp`;

  async function create() {
    setError(null);
    setNote(null);
    try {
      const r = await api<{ token: string }>('POST', '/api/agents/tokens', { name, scope, days: days === '' ? null : Number(days) });
      setFresh(r.token);
      setName('');
      data.reload();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  async function revoke(id: string) {
    setError(null);
    setNote(null);
    try {
      await api('DELETE', `/api/agents/tokens/${id}`);
      setFresh(null);
      data.reload();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  async function undo(id: string) {
    setError(null);
    try {
      const r = await api<{ removed: number }>('DELETE', `/api/agents/imports/${id}`);
      setNote(t('agents.undone', { n: r.removed }));
      data.reload();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  const json = JSON.stringify({ mcpServers: { erpegownik: { url: address, headers: { Authorization: `Bearer ${fresh ?? 'erp_WSTAW_TOKEN'}` } } } }, null, 2);

  return (
    <div className="page narrow agents-page">
      <AccountTabs />
      <div className="page-head">
        <h1>{t('agents.title')}</h1>
      </div>
      <p className="muted">{t('agents.intro')}</p>
      {error && <p className="msg error" role="alert">{error}</p>}
      {note && <p className="msg" role="status">{note}</p>}

      <section className="stack">
        <h2>{t('agents.addressTitle')}</h2>
        <CopyField value={address} label={t('agents.addressTitle')} />
        <p className="muted small">{t('agents.addressHint')}</p>
      </section>

      <section className="stack">
        <h2>{t('agents.newTitle')}</h2>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <label className="form-field">
            <span>{t('agents.name')}</span>
            <input type="text" name="tokenName" maxLength={40} required value={name} placeholder={t('agents.namePlaceholder')} onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="form-grid">
            <label className="form-field">
              <span>{t('agents.scope')}</span>
              <select name="tokenScope" value={scope} onChange={(e) => setScope(e.target.value as 'read' | 'write')}>
                <option value="write">{t('agents.scopeWrite')}</option>
                <option value="read">{t('agents.scopeRead')}</option>
              </select>
            </label>
            <label className="form-field">
              <span>{t('agents.valid')}</span>
              <select name="tokenDays" value={days} onChange={(e) => setDays(e.target.value)}>
                <option value="30">{t('agents.days30')}</option>
                <option value="90">{t('agents.days90')}</option>
                <option value="365">{t('agents.days365')}</option>
                <option value="">{t('agents.daysNever')}</option>
              </select>
            </label>
          </div>
          <div className="btn-row">
            <button type="submit" className="btn primary" disabled={name.trim() === '' || (data.data?.tokens.length ?? 0) >= (data.data?.max ?? 10)}>
              {t('agents.create')}
            </button>
          </div>
        </form>
        {fresh && (
          <div className="stack" role="status">
            <p className="msg">{t('agents.created')}</p>
            <CopyField value={fresh} label={t('agents.tokenLabel')} />
          </div>
        )}
      </section>

      <section className="stack">
        <h2>{t('agents.tokens')}</h2>
        {data.data && data.data.tokens.length === 0 && <p className="muted">{t('agents.noTokens')}</p>}
        <ul className="member-list">
          {data.data?.tokens.map((tok) => (
            <li key={tok.id}>
              <span className="member-name">
                <strong>{tok.name}</strong> <code>{tok.prefix}…</code>
              </span>
              <span className="muted small">
                {tok.scope === 'write' ? t('agents.readWrite') : t('agents.readOnly')} ·{' '}
                {tok.expired ? t('agents.expired') : tok.expiresAt ? t('agents.expires', { date: date(tok.expiresAt) }) : t('agents.noExpiry')} ·{' '}
                {tok.lastUsedAt ? t('agents.lastUsed', { date: date(tok.lastUsedAt) }) : t('agents.neverUsed')}
              </span>
              <DangerButton label={t('agents.revoke')} onConfirm={() => revoke(tok.id)} />
            </li>
          ))}
        </ul>
      </section>

      <section className="stack">
        <h2>{t('agents.howTitle')}</h2>
        <p className="muted small">{t('agents.howClaude')}</p>
        <p className="muted small">{t('agents.howLocal')}</p>
        <pre className="pre" aria-label="JSON">{json}</pre>
        <p className="muted small">{t('agents.howChatgpt')}</p>
      </section>

      <section className="stack">
        <h2>{t('agents.importsTitle')}</h2>
        <p className="muted small">{t('agents.importsHint')}</p>
        <ul className="member-list">
          {data.data?.imports.map((b) => (
            <li key={b.id}>
              <span className="member-name">{t('agents.importRow', { n: b.sessions, date: date(b.createdAt), token: b.token })}</span>
              <DangerButton label={t('agents.undo')} onConfirm={() => undo(b.id)} />
            </li>
          ))}
        </ul>
      </section>

      <section className="stack">
        <h2>{t('agents.eventsTitle')}</h2>
        {data.data && data.data.events.length === 0 && <p className="muted">{t('agents.noEvents')}</p>}
        <ul className="member-list">
          {data.data?.events.map((e, i) => (
            <li key={i}>
              <span className="member-name">{e.summary}</span>
              <span className="muted small">
                {date(e.at)} · {e.token}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
