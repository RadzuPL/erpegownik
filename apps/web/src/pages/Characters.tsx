import { useEffect, useRef, useState } from 'react';
import { api, ApiError, type CharacterSummary } from '../api';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { Link } from '../router';

export function Characters() {
  const { t, err, lang, date } = useI18n();
  const { catalog: systems } = useAuth();
  const [list, setList] = useState<CharacterSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [recipient, setRecipient] = useState('');
  const [sentOk, setSentOk] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);
  const [withNotes, setWithNotes] = useState(false);
  const [imported, setImported] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  /** Reads a file made by "Export" and sends it to the server, which makes a new card of it. */
  async function importFile(file: File) {
    setError(null);
    setImported(null);
    if (file.size > 16_000_000) {
      setError(err('too_large'));
      return;
    }
    let data: unknown;
    try {
      data = JSON.parse(await file.text());
    } catch {
      setError(err('invalid_import'));
      return;
    }
    try {
      const r = await api<{ character: CharacterSummary; notes: number }>('POST', '/api/characters/import', data);
      setList((l) => [r.character, ...(l ?? [])]);
      const name = r.character.name || t('cards.unnamed');
      setImported(r.notes > 0 ? t('cards.importedNotes', { name, n: String(r.notes) }) : t('cards.imported', { name }));
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  async function send(id: string) {
    setError(null);
    try {
      await api('POST', `/api/characters/${id}/send`, { email: recipient });
      setSentOk(id);
      setRecipient('');
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  useEffect(() => {
    api<{ characters: CharacterSummary[] }>('GET', '/api/characters').then(
      (r) => setList(r.characters),
      (e) => setError(err(e instanceof ApiError ? e.code : 'default')),
    );
  }, []);

  const systemLabel = (templateId: string): string => {
    for (const s of systems) {
      const v = s.variants.find((x) => x.templateId === templateId);
      if (v) return `${s.name[lang] ?? s.id} · ${v.name[lang] ?? v.id}`;
    }
    return templateId;
  };

  async function remove(id: string) {
    try {
      await api('DELETE', `/api/characters/${id}`);
      setList((l) => (l ? l.filter((c) => c.id !== id) : l));
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    } finally {
      setConfirming(null);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>{t('cards.title')}</h1>
        <div className="btn-row">
          <input
            ref={fileInput}
            type="file"
            name="import-file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void importFile(file);
            }}
          />
          <button type="button" className="btn" onClick={() => fileInput.current?.click()}>
            {t('cards.import')}
          </button>
          <Link to="/cards/new" className="btn primary">
            + {t('cards.new')}
          </Link>
        </div>
      </div>
      {error && <p className="msg error" role="alert">{error}</p>}
      {imported && <p className="msg ok" role="status">{imported}</p>}
      {list === null && !error && <p className="muted">{t('common.loading')}</p>}
      {list && list.length === 0 && <p className="empty">{t('cards.empty')}</p>}
      <ul className="cards">
        {list?.map((c) => (
          <li key={c.id} className="card-item">
            <Link to={`/c/${c.id}`} className={`card-main${c.avatarVersion ? ' has-avatar' : ''}`}>
              {c.avatarVersion && <img className="card-avatar" src={`/api/characters/${encodeURIComponent(c.id)}/avatar?v=${encodeURIComponent(c.avatarVersion)}`} alt="" />}
              <strong>{c.name || t('cards.unnamed')}</strong>
              <span className="muted">{systemLabel(c.templateId)}</span>
              <span className="muted small">
                {t('cards.updated')}: {date(c.updatedAt)}
                {c.receivedFrom && ` · ${t('cards.receivedFrom', { who: c.receivedFrom })}`}
              </span>
            </Link>
            <div className="card-actions">
              {confirming === c.id ? (
                <>
                  <button type="button" className="btn danger" onClick={() => void remove(c.id)}>
                    {t('common.confirm')}
                  </button>
                  <button type="button" className="btn ghost" onClick={() => setConfirming(null)}>
                    {t('common.cancel')}
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="btn ghost" onClick={() => { setExporting(exporting === c.id ? null : c.id); setSending(null); setError(null); }}>
                    {t('cards.export')}
                  </button>
                  <button type="button" className="btn ghost" onClick={() => { setSending(sending === c.id ? null : c.id); setExporting(null); setSentOk(null); setError(null); }}>
                    {t('cards.send')}
                  </button>
                  <button type="button" className="btn ghost" onClick={() => setConfirming(c.id)}>
                    {t('common.delete')}
                  </button>
                </>
              )}
            </div>
            {exporting === c.id && (
              <div className="send-copy">
                <strong>{t('cards.exportTitle', { name: c.name || t('cards.unnamed') })}</strong>
                <a className="btn primary sm" download href={`/api/characters/${encodeURIComponent(c.id)}/export${withNotes ? '?notes=1' : ''}`}>
                  {t('cards.exportGo')}
                </a>
                <a className="btn sm" target="_blank" rel="noopener" href={`/c/${encodeURIComponent(c.id)}/print?auto=1${withNotes ? '&notes=1' : ''}`}>
                  {t('cards.exportPdf')}
                </a>
                <label className="check-inline">
                  <input type="checkbox" name="export-notes" checked={withNotes} onChange={(e) => setWithNotes(e.target.checked)} />
                  {t('cards.exportNotes')}
                </label>
                <span className="muted small block">{t('cards.exportHint')}</span>
              </div>
            )}
            {sending === c.id && (
              <form
                className="send-copy"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send(c.id);
                }}
              >
                <strong>{t('cards.sendTitle', { name: c.name || t('cards.unnamed') })}</strong>
                <input type="email" name="send-email" value={recipient} placeholder={t('cards.sendEmail')} aria-label={t('cards.sendEmail')} onChange={(e) => setRecipient(e.target.value)} />
                <button type="submit" className="btn primary sm" disabled={recipient.trim() === ''}>
                  {t('cards.sendGo')}
                </button>
                <span className="muted small block">{t('cards.sendHint')}</span>
                {sentOk === c.id && <span className="ok" role="status">{t('cards.sent')}</span>}
              </form>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
