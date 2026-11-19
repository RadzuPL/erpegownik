/**
 * The picture of an account taken from the provider it signed in with. Only two kinds of address are ever fetched
 * (Google's picture hosts and Discord's CDN, both over https), without following a redirect, with a time limit and a size
 * limit, and what comes back has to start like a PNG, a JPEG or a WebP: the same checks as for a picture the person uploads.
 * Nothing the provider sends is trusted beyond that, and no token is involved (the picture addresses are public).
 */

import { MAX_AVATAR_BYTES, sniffImage, type AvatarMime } from './avatar';

export interface FetchedPicture {
  mime: AvatarMime;
  bytes: Buffer;
}

export type PictureFetcher = (url: string) => Promise<FetchedPicture>;

/** `reason` is a short code, safe to log and to show (`err.<reason>` in the web app). */
export class PictureError extends Error {
  constructor(readonly reason: 'picture_host' | 'picture_unavailable' | 'avatar_too_large' | 'avatar_type') {
    super(reason);
  }
}

/** Whether this is an address we are willing to fetch a picture from. */
export function pictureAllowed(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return false;
  return u.hostname === 'cdn.discordapp.com' || /^[a-z0-9-]+\.googleusercontent\.com$/.test(u.hostname);
}

/** Google's address with a size asked for (a square of 256 px, cropped to the face), when it has the usual size suffix. */
export function googlePictureUrl(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length > 500 || !pictureAllowed(raw)) return '';
  return /=s\d+(-[a-z0-9]+)*$/.test(raw) ? raw.replace(/=s\d+(-[a-z0-9]+)*$/, '=s256-c') : raw;
}

/** Discord's address from the id and the avatar hash of `GET /users/@me`; '' when the person has no picture of their own. */
export function discordPictureUrl(id: string, hash: unknown): string {
  if (typeof hash !== 'string' || !/^(a_)?[0-9a-f]{32}$/.test(hash) || !/^\d{1,25}$/.test(id)) return '';
  // an animated picture is asked for as a PNG (its first frame); a still one as WebP, which is much smaller
  return `https://cdn.discordapp.com/avatars/${id}/${hash}.${hash.startsWith('a_') ? 'png' : 'webp'}?size=256`;
}

export function createPictureFetcher(fetchImpl: typeof fetch = fetch): PictureFetcher {
  return async (url) => {
    if (!pictureAllowed(url)) throw new PictureError('picture_host');
    let res: Response;
    try {
      res = await fetchImpl(url, { redirect: 'error', headers: { Accept: 'image/png,image/jpeg,image/webp', 'User-Agent': 'Erpegownik (self-hosted RPG diary)' }, signal: AbortSignal.timeout(10_000) });
    } catch {
      throw new PictureError('picture_unavailable');
    }
    if (!res.ok || !res.body) throw new PictureError('picture_unavailable');
    const declared = Number(res.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > MAX_AVATAR_BYTES) {
      void res.body.cancel().catch(() => undefined);
      throw new PictureError('avatar_too_large');
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = res.body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > MAX_AVATAR_BYTES) {
          void reader.cancel().catch(() => undefined);
          throw new PictureError('avatar_too_large');
        }
        chunks.push(value);
      }
    } catch (e) {
      if (e instanceof PictureError) throw e;
      throw new PictureError('picture_unavailable');
    }
    const bytes = Buffer.concat(chunks);
    const mime = sniffImage(bytes);
    if (!mime) throw new PictureError('avatar_type');
    return { mime, bytes };
  };
}
