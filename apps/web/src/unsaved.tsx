import { useEffect, useRef, type ReactNode } from 'react';
import { setGuard } from './guard';
import { useI18n } from './i18n';

/**
 * Tells whether a form holds changes that were not saved: it compares the form with the first value it had since the last `rebase`
 * (the record was loaded, or saved). While it differs, leaving the page asks first (`guard.ts`). Call `markClean` right before
 * moving on after a successful save, and `rebase` when the form is filled again from the server.
 */
export function useUnsaved<T>(value: T | null): { dirty: boolean; markClean(): void; rebase(): void } {
  const { t } = useI18n();
  const base = useRef<string | null>(null);
  const cur = value === null ? null : JSON.stringify(value);
  if (base.current === null && cur !== null) base.current = cur;
  const dirty = cur !== null && cur !== base.current;
  const message = t('unsaved.confirm');
  useEffect(() => {
    setGuard(dirty ? message : null);
    return () => setGuard(null);
  }, [dirty, message]);
  return {
    dirty,
    markClean() {
      base.current = cur;
      setGuard(null);
    },
    rebase() {
      base.current = null;
    },
  };
}

/**
 * The save button of a long form, kept at the bottom of the window so that it is never out of sight (or forgotten), with a word
 * when something is not saved yet. The buttons are not part of a `<form>`: the page may be on a tab that holds no form.
 */
export function SaveBar(props: { dirty: boolean; saving: boolean; saveLabel: string; onSave(): void; onCancel(): void; error?: string | null; saved?: boolean; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="save-bar" role="region" aria-label={t('unsaved.region')}>
      {props.error && (
        <p className="msg error" role="alert">
          {props.error}
        </p>
      )}
      <div className="save-bar-row">
        <span className={`save-state ${props.dirty ? 'dirty' : ''}`} role="status">
          {props.dirty ? t('unsaved.badge') : props.saved ? t('common.saved') : ''}
        </span>
        <button type="button" className="btn primary" disabled={props.saving} onClick={props.onSave}>
          {props.saveLabel}
        </button>
        <button type="button" className="btn ghost" onClick={props.onCancel}>
          {t('common.cancel')}
        </button>
        {props.children}
      </div>
    </div>
  );
}
