import { useRef, useState } from 'react';
import { api, ApiError } from '../api';
import { checkImageFile, CropDialog } from '../crop';
import { useI18n } from '../i18n';

/** The picture of a card: chosen here, cropped in the browser (the CropDialog) to a small square, kept by the server for its owner. */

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
  const [cropping, setCropping] = useState<File | null>(null);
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
    setCropping(file);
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
      setCropping(null);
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
      <button type="button" className="avatar-btn" disabled={busy} title={src ? t('avatar.change') : t('avatar.add')} aria-label={src ? t('avatar.change') : t('avatar.add')} onClick={() => input.current?.click()}>
        {src ? <img src={src} alt="" /> : <span aria-hidden="true">+</span>}
      </button>
      <input ref={input} type="file" name="avatar" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => choose(e.target.files?.[0])} />
      {src && (
        <button type="button" className="avatar-remove" disabled={busy} title={t('avatar.remove')} aria-label={t('avatar.remove')} onClick={() => void remove()}>
          ×
        </button>
      )}
      {cropping && (
        <CropDialog
          file={cropping}
          title={t('crop.title.character')}
          onDone={upload}
          onCancel={() => setCropping(null)}
          onUnreadable={() => {
            setCropping(null);
            setError(t('avatar.notImage'));
          }}
        />
      )}
      {error && (
        <p className="msg error avatar-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
