import type { AvatarMime } from './avatar';
import type { App } from './context';
import { nowIso, run, tx } from './db';
import { PictureError } from './picture-import';

/** Sets the picture of an account (the bytes were checked by the caller) and returns its version, the time it was set. */
export function setAccountAvatar(app: App, userId: string, mime: AvatarMime, bytes: Uint8Array): string {
  const at = nowIso();
  tx(app.db, () => {
    run(app.db, 'INSERT INTO user_avatars (user_id, mime, data) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET mime = excluded.mime, data = excluded.data', userId, mime, bytes);
    run(app.db, 'UPDATE users SET avatar_at = ? WHERE id = ?', at, userId);
  });
  return at;
}

export function clearAccountAvatar(app: App, userId: string): void {
  tx(app.db, () => {
    run(app.db, 'DELETE FROM user_avatars WHERE user_id = ?', userId);
    run(app.db, 'UPDATE users SET avatar_at = NULL WHERE id = ?', userId);
  });
}

/**
 * Takes the picture a provider named and makes it the account's picture. Returns null when it worked, else a short code
 * (`err.<code>` in the web app); it never throws, because a picture that could not be fetched must not stop a sign-in.
 */
export async function importProviderPicture(app: App, userId: string, url: string): Promise<string | null> {
  if (!url) return 'picture_none';
  try {
    const pic = await app.fetchPicture(url);
    setAccountAvatar(app, userId, pic.mime, pic.bytes);
    return null;
  } catch (e) {
    const reason = e instanceof PictureError ? e.reason : 'picture_unavailable';
    console.warn(`[avatar] import failed: ${reason}`);
    return reason;
  }
}
