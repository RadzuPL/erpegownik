import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../api';
import { useI18n } from '../i18n';

/** The notes of a card: a title and a text each. Seen by the owner only; every note saves itself a moment after typing stops. */

interface Note {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}

/** Today's date as the title of a new note: 2026-11-02 (the day on the player's own clock). */
export function todayTitle(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

type State = 'saved' | 'dirty' | 'saving' | 'error';

function NoteCard({ cardId, note, onDelete }: { cardId: string; note: Note; onDelete(id: string): void }) {
  const { t, date } = useI18n();
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);
  const [state, setState] = useState<State>('saved');
  const [confirming, setConfirming] = useState(false);
  const latest = useRef({ title, body });
  const timer = useRef<number | undefined>(undefined);
  const dirty = useRef(false);

  const save = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    setState('saving');
    try {
      await api('PUT', `/api/characters/${cardId}/notes/${note.id}`, latest.current);
      setState(dirty.current ? 'dirty' : 'saved');
    } catch {
      dirty.current = true;
      setState('error');
      timer.current = window.setTimeout(() => void save(), 5000);
    }
  }, [cardId, note.id]);

  // Leaving the tab (or the page) saves what is still waiting
  useEffect(() => () => void save(), [save]);

  const edit = (next: { title?: string; body?: string }) => {
    if (next.title !== undefined) setTitle(next.title);
    if (next.body !== undefined) setBody(next.body);
    latest.current = { title: next.title ?? latest.current.title, body: next.body ?? latest.current.body };
    dirty.current = true;
    setState('dirty');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save(), 800);
  };

  return (
    <li className="note" data-note={note.id}>
      <div className="note-head">
        <input type="text" name="note-title" className="note-title" maxLength={100} value={title} placeholder={t('notes.title')} aria-label={t('notes.title')} onChange={(e) => edit({ title: e.target.value })} />
        <span className={`save ${state}`} role="status">
          {t(state === 'saved' ? 'notes.saved' : state === 'error' ? 'notes.error' : 'notes.saving')}
        </span>
        {confirming ? (
          <>
            <button type="button" className="btn danger sm" onClick={() => onDelete(note.id)}>
              {t('common.confirm')}
            </button>
            <button type="button" className="btn ghost sm" onClick={() => setConfirming(false)}>
              {t('common.cancel')}
            </button>
          </>
        ) : (
          <button type="button" className="btn ghost sm" onClick={() => setConfirming(true)}>
            {t('common.delete')}
          </button>
        )}
      </div>
      <textarea name="note-body" className="note-body" rows={6} maxLength={50000} value={body} aria-label={t('notes.body')} placeholder={t('notes.body')} onChange={(e) => edit({ body: e.target.value })} />
      <small className="muted">{t('notes.created', { date: date(note.createdAt) })}</small>
    </li>
  );
}

export function NotesPanel({ cardId }: { cardId: string }) {
  const { t, err } = useI18n();
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ notes: Note[] }>('GET', `/api/characters/${cardId}/notes`).then(
      (r) => setNotes(r.notes),
      (e) => setError(err(e instanceof ApiError ? e.code : 'default')),
    );
  }, [cardId]);

  async function add() {
    setError(null);
    try {
      const r = await api<{ note: Note }>('POST', `/api/characters/${cardId}/notes`, { title: todayTitle(), body: '' });
      setNotes((n) => [r.note, ...(n ?? [])]);
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  async function remove(id: string) {
    try {
      await api('DELETE', `/api/characters/${cardId}/notes/${id}`);
      setNotes((n) => (n ? n.filter((x) => x.id !== id) : n));
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  return (
    <section className="sec sec-notes">
      <h2>{t('sheet.notes')}</h2>
      <p className="muted small">{t('notes.private')}</p>
      <div className="btn-row">
        <button type="button" className="btn primary" onClick={() => void add()}>
          + {t('notes.new')}
        </button>
      </div>
      {error && <p className="msg error" role="alert">{error}</p>}
      {notes === null && !error && <p className="muted">{t('common.loading')}</p>}
      {notes && notes.length === 0 && <p className="empty">{t('notes.empty')}</p>}
      <ul className="notes">
        {notes?.map((n) => (
          <NoteCard key={n.id} cardId={cardId} note={n} onDelete={(id) => void remove(id)} />
        ))}
      </ul>
    </section>
  );
}
