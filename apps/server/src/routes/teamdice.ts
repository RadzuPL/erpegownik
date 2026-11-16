import type { App } from '../context';
import { HOUR, limit, MIN } from '../context';
import { HttpError, type Router } from '../http';
import { sessionUser } from '../session';
import { TeamdiceError, type TeamdiceCode } from '../teamdice';

const STATUS: Record<TeamdiceCode, number> = {
  bad_room: 400,
  bad_character: 400,
  bad_dice: 400,
  no_dice: 400,
  room_full: 409,
  too_many_rooms: 503,
  no_room: 404,
  unknown_member: 401,
  too_many_streams: 429,
};

/** Runs `fn`, turning a room error into the answer the browser reads. */
function guard<T>(fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    if (e instanceof TeamdiceError) throw new HttpError(STATUS[e.code], e.code);
    throw e;
  }
}

/**
 * Team dice (`/teamdice`): rooms of friends who roll together. Open to everyone, signed in or not; a signed-in person with a
 * display name is shown beside the character they roll as, everybody else is marked as a guest. Nothing is stored (see `teamdice.ts`).
 */
export function registerTeamdiceRoutes(r: Router, app: App) {
  r.add('POST', '/api/teamdice/join', (ctx) => {
    limit(app, `td:join:${ctx.ip}`, 30, 10 * MIN);
    const body = ctx.object();
    const room = body['room'];
    const user = sessionUser(app, ctx);
    // a signed-in person with a display name is shown under it; everybody else is a guest
    const account = user?.display_name.trim() ? user.display_name.trim() : null;
    guard(() => {
      if (typeof room === 'string' && !app.rooms.exists(room)) limit(app, `td:new:${ctx.ip}`, 10, HOUR);
    });
    const { room: joined, member } = guard(() => app.rooms.join(room as string, { token: body['token'], character: body['character'], account }));
    ctx.json(200, { room: joined.name, token: member.token, character: member.character, account: member.account, guest: member.guest });
  });

  r.add('POST', '/api/teamdice/roll', (ctx) => {
    limit(app, `td:roll:${ctx.ip}`, 120, MIN);
    const body = ctx.object();
    if (typeof body['token'] === 'string') limit(app, `td:roll:${body['token'].slice(0, 64)}`, 40, MIN);
    const roll = guard(() => app.rooms.roll(body['room'], body['token'], body, app.rng));
    ctx.json(200, { roll });
  });

  // Server-Sent Events: the page opens it once and every roll of the room arrives on it
  r.add('GET', '/api/teamdice/stream', (ctx) => {
    limit(app, `td:stream:${ctx.ip}`, 60, 10 * MIN);
    guard(() => app.rooms.attach(ctx.url.searchParams.get('room'), ctx.url.searchParams.get('token'), ctx.res, ctx.ip));
  });
}
