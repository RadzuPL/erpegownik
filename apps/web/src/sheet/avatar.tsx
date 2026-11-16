import { useRef, useState } from 'react';
import { api, ApiError } from '../api';
import { useI18n } from '../i18n';

/** The picture of a card: chosen here, shrunk in the browser to a small square, kept by the server for its owner. */

const SIZE = 256;
const MAX_FILE_BYTES = 20 * 1024 * 1024;

export const avatarUrl = (cardId: string, version: string | null | undefined): string | null =>
  version ? `/api/characters/${encodeURIComponent(cardId)}/avatar?v=${encodeURIComponent(version)}` : null;

/**
 * The picture cropped to a square from its middle and scaled to SIZE pixels, as base64 of a JPEG.
 * It is decoded with createImageBitmap, not through a blob: address in an <img>, which the page's policy does not allow.
 */
export async function shrinkImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    if (!side) throw new Error('empty image');
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const g = canvas.getContext('2d');
    if (!g) throw new Error('no canvas');
    // JPEG has no transparency: what shows through is the colour of the sheet
    g.fillStyle = '#1a2229';
    g.fillRect(0, 0, SIZE, SIZE);
    g.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    return dataUrl.slice(dataUrl.indexOf(',') + 1);
  } finally {
    bitmap.close();
  }
}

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
  const src = avatarUrl(cardId, version);

  /** A refusal because the picture was changed elsewhere loads the saved one and says so; anything else is shown as it is. */
  async function fail(e: unknown, fallback: string) {
    if (e instanceof ApiError && e.status === 409 && e.code === 'avatar_changed') {
      await onConflict();
      setError(t('avatar.changedElsewhere'));
    } else setError(e instanceof ApiError ? err(e.code) : fallback);
  }

  async function choose(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') return setError(t('avatar.notImage'));
    if (file.size > MAX_FILE_BYTES) return setError(t('avatar.tooBig'));
    setBusy(true);
    try {
      const data = await shrinkImage(file);
      const r = await api<{ avatarVersion: string; rev?: number }>('PUT', `/api/characters/${cardId}/avatar`, { data, rev });
      onChange(r.avatarVersion, r.rev);
    } catch (e) {
      await fail(e, t('avatar.notImage'));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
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
      <input ref={input} type="file" name="avatar" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => void choose(e.target.files?.[0])} />
      {src && (
        <button type="button" className="avatar-remove" disabled={busy} title={t('avatar.remove')} aria-label={t('avatar.remove')} onClick={() => void remove()}>
          ×
        </button>
      )}
      {error && (
        <p className="msg error avatar-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
