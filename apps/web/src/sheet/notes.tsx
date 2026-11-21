import { useCallback, useEffect, useRef, useState } from 'react';
import { Area } from '../area';
import { api, ApiError } from '../api';
import { useI18n } from '../i18n';
import { Hint } from '../ui';

/** The notes of a card: a title and a text each. Seen by the owner only; every note saves itself a moment after typing stops. */

interface Note {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  /** How many times the note was changed; the server refuses a change that names an older number. */
  rev: number;
}

/** Today's date as the title of a new note: 2026-11-02 (the day on the player's own clock). */
export function todayTitle(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

type State = 'saved' | 'dirty' | 'saving' | 'error' | 'conflict' | 'gone';

function NoteCard({ cardId, note, onDelete }: { cardId: string; note: Note; onDelete(id: string): void }) {
  const { t, date } = useI18n();
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);
  const [state, setState] = useState<State>('saved');
  const [confirming, setConfirming] = useState(false);
  const latest = useRef({ title, body });
  const timer = useRef<number | undefined>(undefined);
  const dirty = useRef(false);
  const saving = useRef(false);
  /** The number of the last change of this note that this window knows of; the server refuses a save that names an older one. */
  const revRef = useRef(note.rev);
  /** True while the server holds a newer version (or none) than this window: autosave stops until the player chooses. */
  const stopped = useRef(false);
  const url = `/api/characters/${cardId}/notes/${note.id}`;

  const save = useCallback(
    async (final = false): Promise<void> => {
      window.clearTimeout(timer.current);
      if (!dirty.current || stopped.current) return;
      // An earlier save is still on its way and the number is about to change: wait for it. Leaving the tab cannot wait,
      // so that last save goes without the number (the last one wins) rather than being refused and lost.
      if (saving.current && !final) {
        timer.current = window.setTimeout(() => void save(), 300);
        return;
      }
      const rev = saving.current ? undefined : revRef.current;
      dirty.current = false;
      saving.current = true;
      setState('saving');
      try {
        const r = await api<{ rev?: number }>('PUT', url, { ...latest.current, rev });
        revRef.current = r?.rev ?? revRef.current;
        saving.current = false;
        setState(dirty.current ? 'dirty' : 'saved');
      } catch (e) {
        saving.current = false;
        dirty.current = true;
        if (e instanceof ApiError && e.status === 409 && e.code === 'note_changed') {
          // changed from another window or device since this one saw it: nothing was written, the player decides
          stopped.current = true;
          setState('conflict');
        } else if (e instanceof ApiError && e.status === 404) {
          // deleted from another window: there is nothing to save to, the text stays on the screen to be copied
          stopped.current = true;
          setState('gone');
        } else {
          setState('error');
          timer.current = window.setTimeout(() => void save(), 5000);
        }
      }
    },
    [url],
  );

  // Leaving the tab (or the page) saves what is still waiting
  useEffect(() => () => void save(true), [save]);

  /** Ends a conflict: take the saved note (this window's changes are dropped) or save this window's text over it. */
  async function resolve(keepMine: boolean) {
    try {
      const r = await api<{ note: Note }>('GET', url);
      revRef.current = r.note.rev;
      stopped.current = false;
      if (keepMine) {
        dirty.current = true;
        setState('dirty');
        void save();
      } else {
        setTitle(r.note.title);
        setBody(r.note.body);
        latest.current = { title: r.note.title, body: r.note.body };
        dirty.current = false;
        setState('saved');
      }
    } catch (e) {
      // deleted in the meantime: the text stays here; anything else (no answer): the conflict stays, the buttons stay
      if (e instanceof ApiError && e.status === 404) setState('gone');
    }
  }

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
          {t(
            state === 'saved'
              ? 'notes.saved'
              : state === 'error'
                ? 'notes.error'
                : state === 'conflict'
                  ? 'notes.statusConflict'
                  : state === 'gone'
                    ? 'notes.statusGone'
                    : 'notes.saving',
          )}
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
          <button type="button" className="btn sm" onClick={() => setConfirming(true)}>
            {t('common.delete')}
          </button>
        )}
      </div>
      {state === 'conflict' && (
        <div className="msg warn conflict-note" role="alert">
          <p>{t('notes.conflict')}</p>
          <div className="btn-row">
            <button type="button" className="btn sm" onClick={() => void resolve(false)}>
              {t('notes.conflictLoad')}
            </button>
            <button type="button" className="btn primary sm" onClick={() => void resolve(true)}>
              {t('notes.conflictKeep')}
            </button>
          </div>
        </div>
      )}
      {state === 'gone' && (
        <p className="msg warn" role="alert">
          {t('notes.gone')}
        </p>
      )}
      <Area where="note" name="note-body" className="note-body" rows={6} maxLength={50000} value={body} aria-label={t('notes.body')} placeholder={t('notes.body')} onChange={(e) => edit({ body: e.target.value })} />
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
      <h2>
        {t('sheet.notes')}
        <Hint text={t('notes.private')} />
      </h2>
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
