/**
 * The picture of a card. The browser shrinks it to a small square before it is sent; what arrives here is checked
 * anyway: a size limit, and the first bytes have to be those of a PNG, a JPEG or a WebP. Nothing else is accepted (no
 * SVG, which could carry a script), and it is always served with the type found here, never one that the client names.
 */

export const MAX_AVATAR_BYTES = 300_000;

export type AvatarMime = 'image/png' | 'image/jpeg' | 'image/webp';

export function sniffImage(b: Uint8Array): AvatarMime | undefined {
  const at = (i: number): number => b[i] ?? -1;
  if (b.length >= 8 && at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47 && at(4) === 0x0d && at(5) === 0x0a && at(6) === 0x1a && at(7) === 0x0a) return 'image/png';
  if (b.length >= 3 && at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return 'image/jpeg';
  if (b.length >= 12 && at(0) === 0x52 && at(1) === 0x49 && at(2) === 0x46 && at(3) === 0x46 && at(8) === 0x57 && at(9) === 0x45 && at(10) === 0x42 && at(11) === 0x50) return 'image/webp';
  return undefined;
}

export const avatarFileName = (mime: AvatarMime): string => `avatar.${mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg'}`;

/** Standard base64 only, no data: prefix; undefined for anything else. The size limit proper is checked on the bytes. */
export function decodeBase64(text: unknown): Buffer | undefined {
  if (typeof text !== 'string' || text.length === 0 || text.length > 900_000) return undefined;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(text) || text.length % 4 !== 0) return undefined;
  return Buffer.from(text, 'base64');
}
