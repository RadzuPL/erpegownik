import { HOUR, limit, type App } from '../context';
import { all, nowIso, one, run, tx } from '../db';
import { HttpError, type Router } from '../http';
import { notify } from '../notify';
import { newToken } from '../security';
import { requireUser } from '../session';

interface FriendshipRow {
  id: number;
  requester_id: string;
  addressee_id: string;
  status: 'pending' | 'accepted';
}

interface PersonRow {
  id: string;
  display_name: string;
  avatar_at?: string | null;
}

/** The name shown for a person: always the chosen name, never the e-mail address (an account without one shows as an empty string). */
const person = (p: PersonRow) => ({ id: p.id, name: p.display_name });
/** The same, with the version of the picture: for the lists of people the viewer is allowed to know (`mayViewAccount` covers every one of them). */
const personWithPicture = (p: PersonRow) => ({ ...person(p), avatarVersion: p.avatar_at ?? null });

/** The shortest search that is accepted; with fewer characters nearly everybody would match. */
export const MIN_SEARCH = 3;
const MAX_RESULTS = 10;

/**
 * Friends and the search for people. A profile is found only when its owner turned `searchable` on (and has a name), and only by
 * signed-in, active accounts; the answer holds the name and nothing else. A friend request needs the other side to agree. A friend
 * sees nothing more of an account than a stranger in a shared campaign does: the name.
 */
export function registerFriendRoutes(r: Router, app: App) {
  const between = (a: string, b: string) =>
    one<FriendshipRow>(
      app.db,
      'SELECT * FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)',
      a,
      b,
      b,
      a,
    );

  r.add('GET', '/api/friends', (ctx) => {
    const user = requireUser(app, ctx);
    const friends = all<PersonRow & { friendship_id: number }>(
      app.db,
      `SELECT u.id, u.display_name, u.avatar_at, f.id AS friendship_id FROM friendships f
       JOIN users u ON u.id = CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END
       WHERE f.status = 'accepted' AND (f.requester_id = ? OR f.addressee_id = ?) AND u.status = 'active'
       ORDER BY u.display_name COLLATE NOCASE, u.id`,
      user.id,
      user.id,
      user.id,
    );
    const incoming = all<PersonRow & { friendship_id: number; created_at: string }>(
      app.db,
      `SELECT u.id, u.display_name, u.avatar_at, f.id AS friendship_id, f.created_at FROM friendships f JOIN users u ON u.id = f.requester_id
       WHERE f.addressee_id = ? AND f.status = 'pending' AND u.status = 'active' ORDER BY f.id`,
      user.id,
    );
    const outgoing = all<PersonRow & { friendship_id: number; created_at: string }>(
      app.db,
      `SELECT u.id, u.display_name, u.avatar_at, f.id AS friendship_id, f.created_at FROM friendships f JOIN users u ON u.id = f.addressee_id
       WHERE f.requester_id = ? AND f.status = 'pending' AND u.status = 'active' ORDER BY f.id`,
      user.id,
    );
    ctx.json(200, {
      friends: friends.map((p) => ({ ...personWithPicture(p), friendshipId: p.friendship_id })),
      incoming: incoming.map((p) => ({ ...personWithPicture(p), friendshipId: p.friendship_id, createdAt: p.created_at })),
      outgoing: outgoing.map((p) => ({ ...personWithPicture(p), friendshipId: p.friendship_id, createdAt: p.created_at })),
    });
  });

  // People who agreed to be found, by a part of their name. `relation` says what is already between the two of you.
  r.add('GET', '/api/friends/search', (ctx) => {
    const user = requireUser(app, ctx);
    limit(app, `friend-search:${user.id}`, 60, HOUR);
    const q = (ctx.url.searchParams.get('q') ?? '').trim().replace(/\s+/g, ' ');
    if (q.length < MIN_SEARCH) throw new HttpError(400, 'search_too_short');
    if (q.length > 40) throw new HttpError(400, 'invalid_body');
    const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const rows = all<PersonRow>(
      app.db,
      `SELECT id, display_name FROM users WHERE searchable = 1 AND status = 'active' AND display_name <> '' AND id <> ?
       AND display_name LIKE ? ESCAPE '\\' ORDER BY display_name COLLATE NOCASE, id LIMIT ?`,
      user.id,
      like,
      MAX_RESULTS,
    );
    ctx.json(200, {
      people: rows.map((p) => {
        const f = between(user.id, p.id);
        const relation = !f ? null : f.status === 'accepted' ? 'friend' : f.requester_id === user.id ? 'requested' : 'incoming';
        return { ...person(p), relation };
      }),
    });
  });

  // Asks somebody to be friends. Only a profile that can be found, or one that already asked us (then it is simply accepted).
  r.add('POST', '/api/friends/requests', (ctx) => {
    const user = requireUser(app, ctx);
    limit(app, `friend-request:${user.id}`, 20, HOUR);
    // the other side must be able to see who is asking
    if (user.display_name === '') throw new HttpError(400, 'profile_name_required');
    const id = ctx.object()['userId'];
    if (typeof id !== 'string' || id.length > 64) throw new HttpError(400, 'invalid_body');
    if (id === user.id) throw new HttpError(400, 'invalid_body');
    const target = one<PersonRow & { searchable: number }>(app.db, "SELECT id, display_name, searchable FROM users WHERE id = ? AND status = 'active'", id);
    const existing = target ? between(user.id, target.id) : undefined;
    // somebody who hides their profile answers exactly like somebody who does not exist, unless they asked us first
    if (!target || (!existing && target.searchable !== 1)) throw new HttpError(404, 'not_found');
    if (existing) {
      if (existing.status === 'accepted') throw new HttpError(409, 'already_friends');
      if (existing.requester_id === user.id) throw new HttpError(409, 'already_requested');
      // they asked first: asking back is agreeing
      tx(app.db, () => {
        run(app.db, "UPDATE friendships SET status = 'accepted', accepted_at = ? WHERE id = ?", nowIso(), existing.id);
        notify(app, [target.id], 'friend_accepted', { userId: user.id, name: user.display_name });
      });
      ctx.json(200, { status: 'accepted' });
      return;
    }
    tx(app.db, () => {
      run(app.db, "INSERT INTO friendships (requester_id, addressee_id, status, created_at) VALUES (?, ?, 'pending', ?)", user.id, target.id, nowIso());
      notify(app, [target.id], 'friend_request', { userId: user.id, name: user.display_name });
    });
    ctx.json(201, { status: 'requested' });
  });

  // ---------- the friend link ----------
  // A person's own link: whoever opens it while signed in can add them with one click, also when the profile is hidden (sharing the
  // link is the consent). One link per account; making a new one stops the old one. It is a key, so it is stored as it is (the owner
  // must be able to show it again) and never goes into the export of the user's data.

  r.add('GET', '/api/friend-link', (ctx) => {
    const user = requireUser(app, ctx);
    const row = one<{ token: string }>(app.db, 'SELECT token FROM friend_links WHERE user_id = ?', user.id);
    ctx.json(200, { link: row ? { token: row.token } : null });
  });

  r.add('POST', '/api/friend-link', (ctx) => {
    const user = requireUser(app, ctx);
    limit(app, `write:${user.id}`, 600, HOUR);
    // the page behind the link says who invites: without a name that would be nobody
    if (user.display_name === '') throw new HttpError(400, 'profile_name_required');
    const token = newToken();
    run(
      app.db,
      `INSERT INTO friend_links (user_id, token, created_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET token = excluded.token, created_at = excluded.created_at`,
      user.id,
      token,
      nowIso(),
    );
    ctx.json(200, { link: { token } });
  });

  r.add('DELETE', '/api/friend-link', (ctx) => {
    const user = requireUser(app, ctx);
    limit(app, `write:${user.id}`, 600, HOUR);
    run(app.db, 'DELETE FROM friend_links WHERE user_id = ?', user.id);
    ctx.empty();
  });

  /** Who a link belongs to: only an active account that still has a name; anything else is the same "not found". */
  const owner = (token: string) => {
    const row = one<PersonRow>(
      app.db,
      `SELECT u.id, u.display_name FROM friend_links l JOIN users u ON u.id = l.user_id
       WHERE l.token = ? AND u.status = 'active' AND u.display_name <> ''`,
      token,
    );
    if (!row) throw new HttpError(404, 'invalid_invite');
    return row;
  };

  r.add('GET', '/api/friend-link/:token', (ctx) => {
    const user = requireUser(app, ctx);
    limit(app, `friend-link:ip:${ctx.ip}`, 120, HOUR);
    const from = owner(ctx.params['token'] ?? '');
    const f = from.id === user.id ? undefined : between(user.id, from.id);
    const relation = from.id === user.id ? 'self' : !f ? null : f.status === 'accepted' ? 'friend' : f.requester_id === user.id ? 'requested' : 'incoming';
    ctx.json(200, { from: person(from), relation, needsName: user.display_name === '' });
  });

  // Opening the link and agreeing makes the two of them friends at once; an open request between them is simply accepted.
  r.add('POST', '/api/friend-link/:token/accept', (ctx) => {
    const user = requireUser(app, ctx);
    limit(app, `friend-link-accept:${user.id}`, 30, HOUR);
    const from = owner(ctx.params['token'] ?? '');
    if (from.id === user.id) throw new HttpError(400, 'invalid_body');
    // the owner sees who joined, so the newcomer needs a name
    if (user.display_name === '') throw new HttpError(400, 'profile_name_required');
    const existing = between(user.id, from.id);
    if (existing?.status === 'accepted') throw new HttpError(409, 'already_friends');
    tx(app.db, () => {
      if (existing) run(app.db, "UPDATE friendships SET status = 'accepted', accepted_at = ? WHERE id = ?", nowIso(), existing.id);
      else run(app.db, "INSERT INTO friendships (requester_id, addressee_id, status, created_at, accepted_at) VALUES (?, ?, 'accepted', ?, ?)", user.id, from.id, nowIso(), nowIso());
      notify(app, [from.id], 'friend_joined', { userId: user.id, name: user.display_name });
    });
    ctx.json(200, { status: 'accepted', from: person(from) });
  });

  // The person who was asked agrees.
  r.add('POST', '/api/friends/:id/accept', (ctx) => {
    const user = requireUser(app, ctx);
    limit(app, `write:${user.id}`, 600, HOUR);
    const id = Number(ctx.params['id']);
    const f = Number.isInteger(id) ? one<FriendshipRow>(app.db, 'SELECT * FROM friendships WHERE id = ?', id) : undefined;
    if (!f || f.addressee_id !== user.id) throw new HttpError(404, 'not_found');
    if (f.status === 'accepted') throw new HttpError(409, 'already_friends');
    tx(app.db, () => {
      run(app.db, "UPDATE friendships SET status = 'accepted', accepted_at = ? WHERE id = ?", nowIso(), f.id);
      notify(app, [f.requester_id], 'friend_accepted', { userId: user.id, name: user.display_name });
    });
    ctx.json(200, { status: 'accepted' });
  });

  // Declines a request, takes back one's own, or ends a friendship; either side may. The other side is not told.
  r.add('DELETE', '/api/friends/:id', (ctx) => {
    const user = requireUser(app, ctx);
    limit(app, `write:${user.id}`, 600, HOUR);
    const id = Number(ctx.params['id']);
    const f = Number.isInteger(id) ? one<FriendshipRow>(app.db, 'SELECT * FROM friendships WHERE id = ?', id) : undefined;
    if (!f || (f.requester_id !== user.id && f.addressee_id !== user.id)) throw new HttpError(404, 'not_found');
    tx(app.db, () => {
      run(app.db, 'DELETE FROM friendships WHERE id = ?', f.id);
      // an invitation was a favour between friends: it ends with the friendship
      run(app.db, 'DELETE FROM invitations WHERE (inviter_id = ? AND invitee_id = ?) OR (inviter_id = ? AND invitee_id = ?)', f.requester_id, f.addressee_id, f.addressee_id, f.requester_id);
    });
    ctx.empty();
  });
}

/** Whether two accounts are friends. The invitations of the next slice use it: only a friend can be invited by name. */
export function areFriends(app: App, a: string, b: string): boolean {
  return (
    one<{ n: number }>(
      app.db,
      `SELECT COUNT(*) AS n FROM friendships WHERE status = 'accepted'
       AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))`,
      a,
      b,
      b,
      a,
    )?.n === 1
  );
}
