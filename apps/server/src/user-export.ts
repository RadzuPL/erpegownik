import { parseUi } from './ui-prefs';
import { makeCardFile, parseSettings } from '@chronomancer/engine';
import type { App } from './context';
import { all, one, type UserRow } from './db';
import { NO_PASSWORD } from './security';

/** The version of the file. Raise it when a field is renamed or removed (adding one does not need it). */
export const EXPORT_VERSION = 2;

/**
 * Everything the account holds, as one JSON document the person can keep: their own entries and what they were part of.
 * It never holds what protects an account (the password hash, session, activation and reset tokens) nor what works as a key
 * (the links of invitations, polls and sign-ups), and it never holds another account's e-mail address or id: other people appear
 * under the name they chose, as they do on the pages the exporting person can open.
 */
/** The picture of the account, as the person set it (the bytes as base64), or null. */
function pictureOf(app: App, userId: string): { type: string; setAt: string | null; data: string } | null {
  const pic = one<{ mime: string; data: Uint8Array }>(app.db, 'SELECT mime, data FROM user_avatars WHERE user_id = ?', userId);
  if (!pic) return null;
  return { type: pic.mime, setAt: one<{ at: string | null }>(app.db, 'SELECT avatar_at AS at FROM users WHERE id = ?', userId)?.at ?? null, data: Buffer.from(pic.data).toString('base64') };
}

export function buildUserExport(app: App, user: UserRow) {
  const q = <T>(sql: string, ...p: (string | number)[]) => all<T>(app.db, sql, ...p);
  const named = (display: string | null, typed: string | null) => (display && display !== '' ? display : typed ?? '');

  const campaigns = q<{ id: string; name: string; system_name: string | null; description: string; status: string; visibility: string; created_at: string }>(
    `SELECT c.id, c.name, sy.name AS system_name, c.description, c.status, c.visibility, c.created_at
     FROM campaigns c LEFT JOIN systems sy ON sy.id = c.system_id WHERE c.owner_id = ? ORDER BY c.created_at, c.id`,
    user.id,
  );
  const members = q<{ campaign_id: string; name: string; display_name: string | null; role: string; account: number }>(
    `SELECT m.campaign_id, m.name, u.display_name, m.role, m.user_id IS NOT NULL AS account
     FROM campaign_members m LEFT JOIN users u ON u.id = m.user_id
     WHERE m.campaign_id IN (SELECT id FROM campaigns WHERE owner_id = ?) ORDER BY m.id`,
    user.id,
  );
  const sessions = q<{
    id: string; campaign_id: string | null; system_name: string | null; date: string; time: string | null; duration_min: number | null; status: string;
    title: string; description: string; visibility: string; capacity: number | null; signup_capacity: number | null; created_at: string; updated_at: string;
  }>(
    `SELECT s.id, s.campaign_id, COALESCE(sy.name, csy.name) AS system_name, s.date, s.time, s.duration_min, s.status, s.title, s.description,
            s.visibility, s.capacity, s.signup_capacity, s.created_at, s.updated_at
     FROM sessions_log s LEFT JOIN systems sy ON sy.id = s.system_id
     LEFT JOIN campaigns c ON c.id = s.campaign_id LEFT JOIN systems csy ON csy.id = c.system_id
     WHERE s.owner_id = ? ORDER BY s.date, COALESCE(s.time, ''), s.id`,
    user.id,
  );
  const participants = q<{ session_id: string; name: string; display_name: string | null; role: string; account: number }>(
    `SELECT p.session_id, p.name, u.display_name, p.role, p.user_id IS NOT NULL AS account
     FROM session_participants p LEFT JOIN users u ON u.id = p.user_id
     WHERE p.session_id IN (SELECT id FROM sessions_log WHERE owner_id = ?) ORDER BY p.id`,
    user.id,
  );
  const announcements = q<{ campaign_id: string | null; session_id: string | null; text: string; created_at: string; mine: number }>(
    `SELECT a.campaign_id, a.session_id, a.text, a.created_at, a.author_id = ? AS mine FROM announcements a
     WHERE a.campaign_id IN (SELECT id FROM campaigns WHERE owner_id = ?) OR a.session_id IN (SELECT id FROM sessions_log WHERE owner_id = ?)
     ORDER BY a.created_at, a.id`,
    user.id,
    user.id,
    user.id,
  );
  const polls = q<{ id: string; campaign_id: string | null; session_id: string | null; title: string; description: string; allow_guests: number; status: string; chosen_option_id: string | null; created_at: string; closed_at: string | null }>(
    'SELECT id, campaign_id, session_id, title, description, allow_guests, status, chosen_option_id, created_at, closed_at FROM polls WHERE owner_id = ? ORDER BY created_at, id',
    user.id,
  );
  const options = q<{ id: string; poll_id: string; date: string; time: string | null }>(
    'SELECT id, poll_id, date, time FROM poll_options WHERE poll_id IN (SELECT id FROM polls WHERE owner_id = ?) ORDER BY poll_id, position',
    user.id,
  );
  const votes = q<{ vote_id: string; poll_id: string; guest_name: string; display_name: string | null; option_id: string; answer: string }>(
    `SELECT v.id AS vote_id, v.poll_id, v.guest_name, u.display_name, a.option_id, a.answer
     FROM poll_votes v LEFT JOIN users u ON u.id = v.user_id JOIN poll_answers a ON a.vote_id = v.id JOIN poll_options o ON o.id = a.option_id
     WHERE v.poll_id IN (SELECT id FROM polls WHERE owner_id = ?) ORDER BY v.created_at, v.id, o.position`,
    user.id,
  );

  const byKey = <T>(rows: T[], key: (r: T) => string | null) => {
    const m = new Map<string, T[]>();
    for (const r of rows) {
      const k = key(r);
      if (k === null) continue;
      m.set(k, [...(m.get(k) ?? []), r]);
    }
    return m;
  };
  const membersOf = byKey(members, (m) => m.campaign_id);
  const peopleOf = byKey(participants, (p) => p.session_id);
  const noteOfCampaign = byKey(announcements, (a) => a.campaign_id);
  const noteOfSession = byKey(announcements, (a) => a.session_id);
  const optionsOf = byKey(options, (o) => o.poll_id);
  const votesOf = byKey(votes, (v) => v.poll_id);
  const person = (p: { name: string; display_name: string | null; role: string; account: number }) => ({ name: named(p.display_name, p.name), role: p.role, hasAccount: p.account === 1 });
  const notes = (rows: { text: string; created_at: string; mine: number }[] | undefined) =>
    (rows ?? []).map((a) => ({ text: a.text, createdAt: a.created_at, writtenByMe: a.mine === 1 }));

  return {
    format: 'erpegownik-export',
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    account: {
      email: user.email,
      displayName: user.display_name,
      language: user.locale,
      createdAt: user.created_at,
      findableByName: user.searchable === 1,
      screen: parseUi(user.ui),
      picture: pictureOf(app, user.id),
      signIn: {
        password: user.password_hash !== NO_PASSWORD,
        providers: q<{ provider: string }>('SELECT provider FROM identities WHERE user_id = ? ORDER BY provider', user.id).map((i) => i.provider),
      },
    },
    systems: q<{ name: string }>('SELECT name FROM systems WHERE created_by = ? ORDER BY name COLLATE NOCASE', user.id).map((s) => s.name),
    campaigns: campaigns.map((c) => ({
      id: c.id,
      name: c.name,
      system: c.system_name,
      description: c.description,
      status: c.status,
      createdAt: c.created_at,
      members: (membersOf.get(c.id) ?? []).map(person),
      announcements: notes(noteOfCampaign.get(c.id)),
    })),
    sessions: sessions.map((s) => ({
      id: s.id,
      campaignId: s.campaign_id,
      system: s.system_name,
      date: s.date,
      time: s.time,
      durationMin: s.duration_min,
      status: s.status,
      title: s.title,
      description: s.description,
      capacity: s.capacity,
      signupCapacity: s.signup_capacity,
      createdAt: s.created_at,
      updatedAt: s.updated_at,
      participants: (peopleOf.get(s.id) ?? []).map(person),
      announcements: notes(noteOfSession.get(s.id)),
    })),
    polls: polls.map((p) => {
      const opts = optionsOf.get(p.id) ?? [];
      const label = (id: string | null) => {
        const o = opts.find((x) => x.id === id);
        return o ? { date: o.date, time: o.time } : null;
      };
      const who = new Map<string, { name: string; answers: { date: string; time: string | null; answer: string }[] }>();
      for (const v of votesOf.get(p.id) ?? []) {
        const w = who.get(v.vote_id) ?? { name: named(v.display_name, v.guest_name), answers: [] };
        const o = label(v.option_id);
        if (o) w.answers.push({ ...o, answer: v.answer });
        who.set(v.vote_id, w);
      }
      return {
        id: p.id,
        campaignId: p.campaign_id,
        sessionId: p.session_id,
        title: p.title,
        description: p.description,
        guestsAllowed: p.allow_guests === 1,
        status: p.status,
        createdAt: p.created_at,
        closedAt: p.closed_at,
        options: opts.map((o) => ({ date: o.date, time: o.time })),
        chosen: label(p.chosen_option_id),
        votes: [...who.values()],
      };
    }),
    // what the account took part in without owning it
    partOf: {
      campaigns: q<{ name: string; owner: string | null; role: string }>(
        `SELECT c.name, u.display_name AS owner, m.role FROM campaign_members m JOIN campaigns c ON c.id = m.campaign_id
         LEFT JOIN users u ON u.id = c.owner_id WHERE m.user_id = ? AND c.owner_id <> ? ORDER BY c.name COLLATE NOCASE`,
        user.id,
        user.id,
      ).map((c) => ({ name: c.name, organiser: c.owner ?? '', role: c.role })),
      sessions: q<{ title: string; campaign: string | null; date: string; time: string | null; status: string; owner: string | null; role: string }>(
        `SELECT s.title, c.name AS campaign, s.date, s.time, s.status, u.display_name AS owner, p.role
         FROM session_participants p JOIN sessions_log s ON s.id = p.session_id LEFT JOIN campaigns c ON c.id = s.campaign_id
         LEFT JOIN users u ON u.id = s.owner_id WHERE p.user_id = ? AND s.owner_id <> ? ORDER BY s.date, COALESCE(s.time, ''), s.id`,
        user.id,
        user.id,
      ).map((s) => ({ title: s.title, campaign: s.campaign, date: s.date, time: s.time, status: s.status, organiser: s.owner ?? '', role: s.role })),
      signups: q<{ title: string; campaign: string | null; date: string; time: string | null; status: string; created_at: string }>(
        `SELECT s.title, c.name AS campaign, s.date, s.time, g.status, g.created_at FROM session_signups g JOIN sessions_log s ON s.id = g.session_id
         LEFT JOIN campaigns c ON c.id = s.campaign_id WHERE g.user_id = ? ORDER BY s.date, g.id`,
        user.id,
      ).map((s) => ({ title: s.title, campaign: s.campaign, date: s.date, time: s.time, status: s.status, signedUpAt: s.created_at })),
      absences: q<{ title: string; campaign: string | null; date: string; time: string | null; created_at: string }>(
        `SELECT s.title, c.name AS campaign, s.date, s.time, a.created_at FROM session_absences a JOIN sessions_log s ON s.id = a.session_id
         LEFT JOIN campaigns c ON c.id = s.campaign_id WHERE a.user_id = ? ORDER BY s.date, COALESCE(s.time, ''), s.id`,
        user.id,
      ).map((s) => ({ title: s.title, campaign: s.campaign, date: s.date, time: s.time, markedAt: s.created_at })),
      // the rolls this account made into the log of a campaign (its own part of what the others read there)
      rolls: q<{ campaign: string; session: string | null; session_date: string | null; character_name: string; created_at: string; request: string; result: string }>(
        `SELECT c.name AS campaign, s.title AS session, s.date AS session_date, r.character_name, r.created_at, r.request, r.result
         FROM roll_log r JOIN campaigns c ON c.id = r.campaign_id LEFT JOIN sessions_log s ON s.id = r.session_id
         WHERE r.user_id = ? ORDER BY r.id`,
        user.id,
      ).map((x) => ({
        campaign: x.campaign,
        session: x.session_date ? { date: x.session_date, title: x.session ?? '' } : null,
        character: x.character_name,
        at: x.created_at,
        request: JSON.parse(x.request) as unknown,
        result: JSON.parse(x.result) as unknown,
      })),
      // the shared cards of the campaigns the account is in that are another account's (its own are among `cards`): the card is edited by the members
      sharedCards: q<{ campaign: string; kind: string; card: string; owner: string | null }>(
        `SELECT c.name AS campaign, s.kind, ch.name AS card, u.display_name AS owner FROM campaign_shared_cards s
         JOIN campaigns c ON c.id = s.campaign_id JOIN characters ch ON ch.id = s.character_id LEFT JOIN users u ON u.id = ch.owner_id
         WHERE ch.owner_id <> ? AND s.campaign_id IN (SELECT campaign_id FROM campaign_members WHERE user_id = ?) ORDER BY c.name COLLATE NOCASE, s.kind`,
        user.id,
        user.id,
      ).map((x) => ({ campaign: x.campaign, kind: x.kind, card: x.card, owner: x.owner ?? '' })),
      pollVotes: q<{ title: string; date: string; time: string | null; answer: string }>(
        `SELECT p.title, o.date, o.time, a.answer FROM poll_votes v JOIN polls p ON p.id = v.poll_id JOIN poll_answers a ON a.vote_id = v.id
         JOIN poll_options o ON o.id = a.option_id WHERE v.user_id = ? AND p.owner_id <> ? ORDER BY p.created_at, p.id, o.position`,
        user.id,
        user.id,
      ),
    },
    // character sheets: each as the card file of `docs/en/export.md` (typed values, optional rules, picture, notes), so that one of them can be imported again
    cards: q<{ id: string; template_id: string; template_version: number; name: string; data: string; settings: string }>(
      'SELECT id, template_id, template_version, name, data, settings FROM characters WHERE owner_id = ? ORDER BY created_at, id',
      user.id,
    ).map((c) => {
      const json = (text: string): unknown => {
        try {
          return JSON.parse(text) as unknown;
        } catch {
          return undefined;
        }
      };
      const values = json(c.data);
      const pic = all<{ mime: string; data: Uint8Array }>(app.db, 'SELECT mime, data FROM character_avatars WHERE character_id = ?', c.id)[0];
      return makeCardFile({
        appVersion: app.config.version,
        template: { id: c.template_id, version: c.template_version },
        name: c.name,
        values: typeof values === 'object' && values !== null && !Array.isArray(values) ? (values as Record<string, unknown>) : {},
        rules: parseSettings(json(c.settings)).rules,
        picture: pic ? { mime: pic.mime, data: Buffer.from(pic.data).toString('base64') } : undefined,
        notes: all<{ title: string; body: string; created_at: string; updated_at: string }>(
          app.db,
          'SELECT title, body, created_at, updated_at FROM character_notes WHERE character_id = ? ORDER BY created_at DESC, rowid DESC',
          c.id,
        ).map((n) => ({ title: n.title, body: n.body, createdAt: n.created_at, updatedAt: n.updated_at })),
      });
    }),
    // the tags of one's own sheets, each with the names of the sheets that carry it
    cardTags: q<{ id: string; name: string }>('SELECT id, name FROM card_tags WHERE owner_id = ? ORDER BY name_key, id', user.id).map((t) => ({
      name: t.name,
      cards: all<{ name: string }>(
        app.db,
        'SELECT ch.name FROM character_tags ct JOIN characters ch ON ch.id = ct.character_id WHERE ct.tag_id = ? ORDER BY ch.name COLLATE NOCASE, ch.id',
        t.id,
      ).map((c) => c.name),
    })),
    busyTimes: q<{ date: string; from_time: string | null; to_time: string | null }>(
      'SELECT date, from_time, to_time FROM busy_slots WHERE user_id = ? ORDER BY date, COALESCE(from_time, \'\'), id',
      user.id,
    ).map((b) => ({ date: b.date, from: b.from_time, to: b.to_time })),
    friends: {
      friends: q<{ display_name: string }>(
        `SELECT u.display_name FROM friendships f JOIN users u ON u.id = CASE WHEN f.requester_id = ?1 THEN f.addressee_id ELSE f.requester_id END
         WHERE f.status = 'accepted' AND (f.requester_id = ?1 OR f.addressee_id = ?1) ORDER BY u.display_name COLLATE NOCASE`,
        user.id,
      ).map((f) => f.display_name),
      requestsSent: q<{ display_name: string }>(
        `SELECT u.display_name FROM friendships f JOIN users u ON u.id = f.addressee_id WHERE f.requester_id = ? AND f.status = 'pending' ORDER BY f.id`,
        user.id,
      ).map((f) => f.display_name),
      requestsReceived: q<{ display_name: string }>(
        `SELECT u.display_name FROM friendships f JOIN users u ON u.id = f.requester_id WHERE f.addressee_id = ? AND f.status = 'pending' ORDER BY f.id`,
        user.id,
      ).map((f) => f.display_name),
    },
    notifications: q<{ kind: string; data: string; created_at: string; read_at: string | null }>(
      'SELECT kind, data, created_at, read_at FROM notifications WHERE user_id = ? ORDER BY id',
      user.id,
    ).map((n) => ({ kind: n.kind, data: safeJson(n.data), createdAt: n.created_at, readAt: n.read_at })),
  };
}

/** The data of a notification, without what points at another account or works as a key. */
function safeJson(s: string): unknown {
  try {
    const d = JSON.parse(s) as Record<string, unknown>;
    if (d === null || typeof d !== 'object' || Array.isArray(d)) return {};
    for (const k of ['userId', 'token', 'invitationId']) delete d[k];
    return d;
  } catch {
    return {};
  }
}
