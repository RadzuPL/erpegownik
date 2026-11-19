import { clearAccountAvatar, setAccountAvatar } from '../account-avatar';
import { mayViewAccount } from '../access';
import { decodeBase64, MAX_AVATAR_BYTES, sniffImage } from '../avatar';
import { limit, MIN, type App } from '../context';
import { one } from '../db';
import { HttpError, type Router } from '../http';
import { requireUser } from '../session';

/**
 * The picture of an account: set by the person (the browser has cropped and shrunk it, the server checks it again), removed by them,
 * and read by whoever sees the name of that person somewhere (`mayViewAccount`); anyone else gets 404, like for a missing picture.
 */
export function registerAccountAvatarRoutes(r: Router, app: App) {
  r.add('PUT', '/api/account/avatar', (ctx) => {
    const user = requireUser(app, ctx);
    limit(app, `account-avatar:${user.id}`, 20, MIN);
    const bytes = decodeBase64(ctx.object()['data']);
    if (!bytes) throw new HttpError(400, 'invalid_avatar');
    if (bytes.length > MAX_AVATAR_BYTES) throw new HttpError(413, 'avatar_too_large');
    const mime = sniffImage(bytes);
    if (!mime) throw new HttpError(415, 'avatar_type');
    ctx.json(200, { avatarVersion: setAccountAvatar(app, user.id, mime, bytes) });
  });

  r.add('DELETE', '/api/account/avatar', (ctx) => {
    const user = requireUser(app, ctx);
    clearAccountAvatar(app, user.id);
    ctx.json(200, { ok: true });
  });

  r.add('GET', '/api/users/:id/avatar', (ctx) => {
    const user = requireUser(app, ctx);
    const id = ctx.params['id'] ?? '';
    if (!mayViewAccount(app, user, id)) throw new HttpError(404, 'not_found');
    const pic = one<{ mime: string; data: Uint8Array; at: string }>(
      app.db,
      'SELECT a.mime, a.data, u.avatar_at AS at FROM user_avatars a JOIN users u ON u.id = a.user_id WHERE a.user_id = ?',
      id,
    );
    if (!pic) throw new HttpError(404, 'not_found');
    const etag = `"${pic.at}"`;
    const headers = { ETag: etag, 'Cache-Control': 'private, no-cache' };
    if (ctx.req.headers['if-none-match'] === etag) return ctx.bytes(304, new Uint8Array(), pic.mime, headers);
    ctx.bytes(200, pic.data, pic.mime, headers);
  });
}
