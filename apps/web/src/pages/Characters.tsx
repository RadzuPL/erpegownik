import { useEffect, useRef, useState } from 'react';
import { api, ApiError, type CharacterSummary } from '../api';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { Link } from '../router';
import { SharePanel } from '../sheet/share';

interface Person {
  id: string;
  name: string;
}

export function Characters() {
  const { t, err, lang, date } = useI18n();
  const { catalog: systems } = useAuth();
  const [list, setList] = useState<CharacterSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [recipient, setRecipient] = useState('');
  const [pick, setPick] = useState<Person | null>(null);
  const [people, setPeople] = useState<{ friends: Person[]; campaigns: Person[] } | null>(null);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Person[] | null>(null);
  const [sentOk, setSentOk] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);
  const [sharing, setSharing] = useState<string | null>(null);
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

  /** Opens or closes the panel for sending a copy; the lists of people are read when it opens. */
  function toggleSend(id: string) {
    const open = sending !== id;
    setSending(open ? id : null);
    setExporting(null);
    setSharing(null);
    setSentOk(null);
    setError(null);
    setPick(null);
    setRecipient('');
    setQuery('');
    setFound(null);
    if (open && !people) {
      api<{ friends: Person[]; campaigns: Person[] }>('GET', '/api/characters/recipients').then(setPeople, (e) => setError(err(e instanceof ApiError ? e.code : 'default')));
    }
  }

  // somebody who agreed to be found, by a part of the name (three letters at least)
  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) {
      setFound(null);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      api<{ people: Person[] }>('GET', `/api/friends/search?q=${encodeURIComponent(q)}`).then(
        (r) => live && setFound(r.people),
        () => live && setFound([]),
      );
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query]);

  async function send(id: string) {
    setError(null);
    try {
      const r = await api<{ name: string }>('POST', `/api/characters/${id}/send`, pick ? { userId: pick.id } : { email: recipient });
      setSentOk(r.name || pick?.name || recipient);
      setRecipient('');
      setPick(null);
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
                  <button type="button" className="btn" onClick={() => { setExporting(exporting === c.id ? null : c.id); setSending(null); setSharing(null); setError(null); }}>
                    {t('cards.export')}
                  </button>
                  <button type="button" className="btn" onClick={() => toggleSend(c.id)}>
                    {t('cards.send')}
                  </button>
                  <button type="button" className="btn" onClick={() => { setSharing(sharing === c.id ? null : c.id); setSending(null); setExporting(null); setError(null); }}>
                    {t('share.button')}
                  </button>
                  <button type="button" className="btn" onClick={() => setConfirming(c.id)}>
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
            {sharing === c.id && <SharePanel cardId={c.id} name={c.name} />}
            {sending === c.id && (
              <form
                className="send-copy"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send(c.id);
                }}
              >
                <strong>{t('cards.sendTitle', { name: c.name || t('cards.unnamed') })}</strong>
                {people && people.friends.length > 0 && (
                  <PickList title={t('cards.sendFriends')} list={people.friends} pick={pick} onPick={(p) => { setPick(p); setRecipient(''); setSentOk(null); }} />
                )}
                {people && people.campaigns.length > 0 && (
                  <PickList title={t('cards.sendCampaigns')} list={people.campaigns} pick={pick} onPick={(p) => { setPick(p); setRecipient(''); setSentOk(null); }} />
                )}
                {people && people.friends.length === 0 && people.campaigns.length === 0 && <span className="muted small block">{t('cards.sendNoPeople')}</span>}
                <div className="pick-find">
                  <input type="search" name="send-search" value={query} placeholder={t('cards.sendSearch')} aria-label={t('cards.sendSearch')} onChange={(e) => setQuery(e.target.value)} />
                  {found && found.length === 0 && <span className="muted small">{t('cards.sendNobody')}</span>}
                </div>
                {found && found.length > 0 && <PickList title={t('cards.sendFound')} list={found} pick={pick} onPick={(p) => { setPick(p); setRecipient(''); setSentOk(null); }} />}
                <div className="pick-find">
                  <input
                    type="email"
                    name="send-email"
                    value={recipient}
                    placeholder={t('cards.sendEmail')}
                    aria-label={t('cards.sendEmail')}
                    onChange={(e) => {
                      setRecipient(e.target.value);
                      setPick(null);
                      setSentOk(null);
                    }}
                  />
                </div>
                <div className="pick-go">
                  <button type="submit" className="btn primary sm" disabled={!pick && recipient.trim() === ''}>
                    {pick ? t('cards.sendTo', { name: pick.name }) : t('cards.sendGo')}
                  </button>
                  {sentOk && <span className="ok" role="status">{t('cards.sentTo', { name: sentOk })}</span>}
                </div>
                <span className="muted small block">{t('cards.sendHint')}</span>
              </form>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A row of people to choose one of; the chosen one is pressed. */
function PickList({ title, list, pick, onPick }: { title: string; list: Person[]; pick: Person | null; onPick: (p: Person) => void }) {
  return (
    <div className="pick-group">
      <span className="pick-title">{title}</span>
      <div className="pick-list">
        {list.map((p) => (
          <button key={p.id} type="button" className="pick" aria-pressed={pick?.id === p.id} data-person={p.id} onClick={() => onPick(p)}>
            {p.name}
          </button>
        ))}
      </div>
    </div>
  );
}
