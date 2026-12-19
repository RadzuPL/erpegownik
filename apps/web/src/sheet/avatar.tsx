import { useRef, useState } from 'react';
import { api, ApiError } from '../api';
import { checkImageFile, imageFromTransfer, PictureDialog } from '../crop';
import { useI18n } from '../i18n';

/**
 * The picture of a card: chosen here (a file, a picture pasted from the clipboard, or a file dropped on the button), cropped in the
 * browser (PictureDialog) to a small square, kept by the server for its owner.
 */

export const avatarUrl = (cardId: string, version: string | null | undefined): string | null =>
  version ? `/api/characters/${encodeURIComponent(cardId)}/avatar?v=${encodeURIComponent(version)}` : null;

export function AvatarPicker(props: {
  cardId: string;
  version: string | null;
  /** The number of the last change of the picture that this window knows of; the server refuses a change that names an older one. */
  rev: number | undefined;
  onChange(version: string | null, rev: number | undefined): void;
  /** The picture was changed elsewhere: the sheet loads the saved one. */
  onConflict(): Promise<void>;
}) {
  const { cardId, version, rev, onChange, onConflict } = props;
  const { t, err } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The dialog is open: on the crop of a file chosen or dropped outside it, or (null) on the choice of a picture. */
  const [open, setOpen] = useState<{ file: File | null } | null>(null);
  const [over, setOver] = useState(false);
  const src = avatarUrl(cardId, version);

  /** A refusal because the picture was changed elsewhere loads the saved one and says so; anything else is shown as it is. */
  async function fail(e: unknown, fallback: string) {
    if (e instanceof ApiError && e.status === 409 && e.code === 'avatar_changed') {
      await onConflict();
      setError(t('avatar.changedElsewhere'));
    } else setError(e instanceof ApiError ? err(e.code) : fallback);
  }

  /** A file was chosen: look at it, and open the crop when it can be a picture. */
  function choose(file: File | undefined) {
    if (input.current) input.current.value = '';
    if (!file) return;
    setError(null);
    const bad = checkImageFile(file);
    if (bad) return setError(t(bad === 'tooBig' ? 'avatar.tooBig' : 'avatar.notImage'));
    setOpen({ file });
  }

  /** The cropped square arrives from the dialog: it is sent, and the dialog closes whatever the answer. */
  async function upload(data: string) {
    setBusy(true);
    try {
      const r = await api<{ avatarVersion: string; rev?: number }>('PUT', `/api/characters/${cardId}/avatar`, { data, rev });
      onChange(r.avatarVersion, r.rev);
    } catch (e) {
      await fail(e, t('avatar.notImage'));
    } finally {
      setBusy(false);
      setOpen(null);
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ rev?: number }>('DELETE', `/api/characters/${cardId}/avatar${rev === undefined ? '' : `?rev=${rev}`}`);
      onChange(null, r?.rev);
    } catch (e) {
      await fail(e, err('default'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="avatar-picker">
      <button
        type="button"
        className={`avatar-btn${over ? ' over' : ''}`}
        disabled={busy}
        title={src ? t('avatar.change') : t('avatar.add')}
        aria-label={src ? t('avatar.change') : t('avatar.add')}
        onClick={() => {
          setError(null);
          setOpen({ file: null });
        }}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const file = imageFromTransfer(e.dataTransfer);
          if (file) choose(file);
          else setError(t('avatar.notImage'));
        }}
      >
        {src ? <img src={src} alt="" /> : <span aria-hidden="true">+</span>}
      </button>
      <input ref={input} type="file" name="avatar" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => choose(e.target.files?.[0])} />
      {src && (
        <button type="button" className="avatar-remove" disabled={busy} title={t('avatar.remove')} aria-label={t('avatar.remove')} onClick={() => void remove()}>
          ×
        </button>
      )}
      {open && <PictureDialog initial={open.file} title={t('crop.title.character')} onDone={upload} onCancel={() => setOpen(null)} />}
      {error && (
        <p className="msg error avatar-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
