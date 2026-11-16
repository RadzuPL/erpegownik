import type { ServerResponse } from 'node:http';
import { GraalError, RollError, rollDice, rollGraal, rollPercentile, rollPool, type GraalResult, type PercentileResult, type PoolResult, type Rng } from '@chronomancer/engine';
import { newToken } from './security';

/**
 * Team dice: rooms where friends roll dice and all see the same history at once. No account is needed. Everything lives in
 * memory (a restart empties the rooms, on purpose: nothing about the people is kept), and the dice are rolled here, by the
 * engine's `rollDice`, so that a browser cannot post a made-up result.
 */

/** The dice a room offers. */
export const DIE_SIDES = [4, 6, 8, 10, 12, 20, 100] as const;
/** Safety limits, not rules. */
export const MAX_ROOM_DICE = 50;
export const MAX_MODIFIER = 999;
export const MAX_HISTORY = 100;
export const MAX_MEMBERS = 30;
export const MAX_ROOMS = 500;
export const MAX_STREAMS_PER_MEMBER = 3;
export const MAX_STREAMS_PER_IP = 12;
/** The name of the character a person rolls as (typed in the roller; not an identity, only a label). */
export const CHARACTER_MAX = 30;
export const ROOM_NAME_MAX = 40;
/** A member who has no open page for this long is forgotten. */
export const MEMBER_GRACE_MS = 5 * 60_000;
/** An empty room keeps its history for this long. */
export const ROOM_KEEP_MS = 2 * 60 * 60_000;
export const HEARTBEAT_MS = 20_000;

export type TeamdiceCode = 'bad_room' | 'bad_character' | 'room_full' | 'too_many_rooms' | 'no_room' | 'unknown_member' | 'no_dice' | 'bad_dice' | 'too_many_streams';

export class TeamdiceError extends Error {
  constructor(readonly code: TeamdiceCode) {
    super(code);
  }
}

/** The ways of rolling a room offers: free dice, and the tests of three systems (their rules are in the engine, with the pages of the books). */
export const ROOM_SYSTEMS = ['free', 'graal', 'coc7', 'mage'] as const;
export type RoomSystem = (typeof ROOM_SYSTEMS)[number];

/**
 * Who rolled: the name of the character (typed in the roller, may be empty) and the account (the display name of a signed-in
 * person), or neither, which makes a guest. The page writes "Character – guest" or "Character – Account".
 */
export interface Who {
  character: string;
  /** The display name of the account, or null for a guest (also for a signed-in person who has not set one). */
  account: string | null;
  guest: boolean;
}

interface RollBase extends Who {
  id: number;
  at: number;
}

export type RoomRoll = RollBase &
  (
    | { system: 'free'; groups: { sides: number; rolls: number[] }[]; modifier: number; total: number }
    | { system: 'graal'; result: GraalResult }
    | { system: 'coc7'; result: PercentileResult }
    | { system: 'mage'; result: PoolResult }
  );

/** Who is in a room. */
export type Presence = Who;

export interface DiceChoice {
  sides: number;
  count: number;
}

interface Member extends Who {
  token: string;
  streams: Set<ServerResponse>;
  lastSeen: number;
}

class Room {
  readonly members = new Map<string, Member>();
  readonly rolls: RoomRoll[] = [];
  nextId = 1;
  lastActivity: number;
  constructor(
    readonly key: string,
    readonly name: string,
    now: number,
  ) {
    this.lastActivity = now;
  }
  online(): Presence[] {
    return [...this.members.values()].filter((m) => m.streams.size > 0).map((m) => whoOf(m));
  }
}

/** Room name: letters, digits, spaces, `_`, `-`, `.`; one to 40 characters, at least one letter or digit. Throws `bad_room`. */
export function cleanRoomName(raw: unknown): string {
  if (typeof raw !== 'string') throw new TeamdiceError('bad_room');
  const name = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!/^[\p{L}\p{N}_.\- ]+$/u.test(name) || !/[\p{L}\p{N}]/u.test(name) || [...name].length > ROOM_NAME_MAX) throw new TeamdiceError('bad_room');
  return name;
}

/** Name of a character: up to 30 characters, no control or invisible ones; nothing at all is fine. Throws `bad_character`. */
export function cleanCharacter(raw: unknown): string {
  if (raw === undefined || raw === null) return '';
  if (typeof raw !== 'string') throw new TeamdiceError('bad_character');
  const name = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  if ([...name].length > CHARACTER_MAX || /[\p{C}\u2028\u2029]/u.test(name)) throw new TeamdiceError('bad_character');
  return name;
}

const whoOf = (m: Who): Who => ({ character: m.character, account: m.account, guest: m.guest });

const roomKey = (name: string): string => name.toLowerCase();

export class Rooms {
  private readonly rooms = new Map<string, Room>();
  private readonly ipStreams = new Map<string, number>();
  private readonly timer: NodeJS.Timeout;
  private ticks = 0;

  constructor(private readonly now: () => number = Date.now) {
    this.timer = setInterval(() => this.tick(), HEARTBEAT_MS);
    this.timer.unref();
  }

  get size(): number {
    return this.rooms.size;
  }

  exists(rawName: string): boolean {
    return this.rooms.has(roomKey(cleanRoomName(rawName)));
  }

  /**
   * Enters a room, making it when it is new. Nobody has to give a name: a person is a guest until the page says whose account it
   * is (`account`, the display name of a signed-in person). A member who comes back with the token the server gave is the same
   * member; one with no token or a token the room does not know is a new one.
   */
  join(rawName: string, opts: { token?: unknown; character?: unknown; account?: string | null }): { room: Room; member: Member } {
    const name = cleanRoomName(rawName);
    const key = roomKey(name);
    const now = this.now();
    const character = cleanCharacter(opts.character);
    const account = opts.account && opts.account !== '' ? opts.account : null;
    let room = this.rooms.get(key);
    if (room && typeof opts.token === 'string') {
      const back = room.members.get(opts.token);
      if (back) {
        back.lastSeen = now;
        back.account = account;
        back.guest = account === null;
        if (opts.character !== undefined) back.character = character;
        return { room, member: back };
      }
    }
    if (!room) {
      if (this.rooms.size >= MAX_ROOMS) {
        this.sweep(now);
        if (this.rooms.size >= MAX_ROOMS) throw new TeamdiceError('too_many_rooms');
      }
      room = new Room(key, name, now);
      this.rooms.set(key, room);
    }
    if (room.members.size >= MAX_MEMBERS) {
      this.sweep(now);
      if (room.members.size >= MAX_MEMBERS) throw new TeamdiceError('room_full');
    }
    const member: Member = { token: newToken(), character, account, guest: account === null, streams: new Set(), lastSeen: now };
    room.members.set(member.token, member);
    room.lastActivity = now;
    this.broadcast(room, 'members', { members: room.online() });
    return { room, member };
  }

  private find(rawName: unknown, token: unknown): { room: Room; member: Member } {
    let room: Room | undefined;
    try {
      room = this.rooms.get(roomKey(cleanRoomName(rawName)));
    } catch {
      room = undefined;
    }
    if (!room) throw new TeamdiceError('no_room');
    const member = typeof token === 'string' ? room.members.get(token) : undefined;
    if (!member) throw new TeamdiceError('unknown_member');
    return { room, member };
  }

  /** The dice of one roll, checked: known kinds, whole counts, at most MAX_ROOM_DICE in all. */
  static checkChoice(dice: unknown, modifier: unknown): { choice: DiceChoice[]; modifier: number } {
    if (!Array.isArray(dice) || dice.length > DIE_SIDES.length * 2) throw new TeamdiceError('bad_dice');
    const bySides = new Map<number, number>();
    for (const d of dice) {
      if (typeof d !== 'object' || d === null) throw new TeamdiceError('bad_dice');
      const { sides, count } = d as Record<string, unknown>;
      if (typeof sides !== 'number' || !(DIE_SIDES as readonly number[]).includes(sides)) throw new TeamdiceError('bad_dice');
      if (typeof count !== 'number' || !Number.isInteger(count) || count < 0 || count > MAX_ROOM_DICE) throw new TeamdiceError('bad_dice');
      if (count > 0) bySides.set(sides, (bySides.get(sides) ?? 0) + count);
    }
    const mod = modifier === undefined || modifier === null ? 0 : modifier;
    if (typeof mod !== 'number' || !Number.isInteger(mod) || Math.abs(mod) > MAX_MODIFIER) throw new TeamdiceError('bad_dice');
    const choice = [...bySides.entries()].sort((a, b) => a[0] - b[0]).map(([sides, count]) => ({ sides, count }));
    const total = choice.reduce((n, c) => n + c.count, 0);
    if (total === 0) throw new TeamdiceError('no_dice');
    if (total > MAX_ROOM_DICE) throw new TeamdiceError('bad_dice');
    return { choice, modifier: mod };
  }

  /** One roll of any of the systems: `body` is what the browser sent (`system`, then the numbers that system asks for). */
  roll(rawName: unknown, token: unknown, body: Record<string, unknown>, rng: Rng): RoomRoll {
    const { room, member } = this.find(rawName, token);
    const system = body['system'] === undefined ? 'free' : body['system'];
    if (typeof system !== 'string' || !(ROOM_SYSTEMS as readonly string[]).includes(system)) throw new TeamdiceError('bad_dice');
    // the character the person rolls as is typed in the roller and sent with the roll
    const before = member.character;
    if (body['character'] !== undefined) member.character = cleanCharacter(body['character']);
    const base = { id: room.nextId++, at: this.now(), ...whoOf(member) };
    let entry: RoomRoll;
    try {
      entry = { ...base, ...rollSystem(system as RoomSystem, body, rng) };
    } catch (e) {
      room.nextId--;
      member.character = before; // a refused roll changes nothing, the character included
      if (e instanceof RollError || e instanceof GraalError) throw new TeamdiceError('bad_dice');
      throw e;
    }
    room.rolls.push(entry);
    if (room.rolls.length > MAX_HISTORY) room.rolls.splice(0, room.rolls.length - MAX_HISTORY);
    member.lastSeen = base.at;
    room.lastActivity = base.at;
    this.broadcast(room, 'roll', { roll: entry });
    if (member.character !== before) this.broadcast(room, 'members', { members: room.online() });
    return entry;
  }

  /** Opens a stream (Server-Sent Events) for a member: the whole state first, then every change. */
  attach(rawName: unknown, token: unknown, res: ServerResponse, ip: string): void {
    const { room, member } = this.find(rawName, token);
    if (member.streams.size >= MAX_STREAMS_PER_MEMBER || (this.ipStreams.get(ip) ?? 0) >= MAX_STREAMS_PER_IP) throw new TeamdiceError('too_many_streams');
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    res.on('error', () => undefined);
    const wasOnline = member.streams.size > 0;
    member.streams.add(res);
    this.ipStreams.set(ip, (this.ipStreams.get(ip) ?? 0) + 1);
    member.lastSeen = this.now();
    res.on('close', () => {
      member.streams.delete(res);
      const left = (this.ipStreams.get(ip) ?? 1) - 1;
      if (left <= 0) this.ipStreams.delete(ip);
      else this.ipStreams.set(ip, left);
      member.lastSeen = this.now();
      if (member.streams.size === 0) this.broadcast(room, 'members', { members: room.online() });
    });
    send(res, 'state', { room: room.name, you: whoOf(member), members: room.online(), rolls: room.rolls });
    if (!wasOnline) this.broadcast(room, 'members', { members: room.online() }, res);
  }

  private broadcast(room: Room, event: string, data: unknown, except?: ServerResponse): void {
    const frame = frameOf(event, data);
    for (const m of room.members.values()) for (const res of m.streams) if (res !== except) write(res, frame);
  }

  /** Forgets members nobody has seen for a while and rooms nobody comes back to. */
  sweep(now = this.now()): void {
    for (const [key, room] of this.rooms) {
      for (const [token, m] of room.members) if (m.streams.size === 0 && now - m.lastSeen > MEMBER_GRACE_MS) room.members.delete(token);
      if (room.members.size === 0 && now - room.lastActivity > ROOM_KEEP_MS) this.rooms.delete(key);
    }
  }

  private tick(): void {
    for (const room of this.rooms.values()) for (const m of room.members.values()) for (const res of m.streams) write(res, ': ping\n\n');
    if (++this.ticks % 3 === 0) this.sweep();
  }

  /** Ends every stream (the server is stopping). */
  close(): void {
    clearInterval(this.timer);
    for (const room of this.rooms.values()) for (const m of room.members.values()) for (const res of m.streams) res.end();
  }
}

/** An integer from `body[key]` within the limits, or the default when it is missing; anything else is a bad request. */
function intOf(body: Record<string, unknown>, key: string, min: number, max: number, fallback?: number): number {
  const v = body[key];
  if (v === undefined || v === null) {
    if (fallback === undefined) throw new TeamdiceError('bad_dice');
    return fallback;
  }
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw new TeamdiceError('bad_dice');
  return v;
}

const flagOf = (body: Record<string, unknown>, key: string): boolean => {
  const v = body[key];
  if (v === undefined || v === null) return false;
  if (typeof v !== 'boolean') throw new TeamdiceError('bad_dice');
  return v;
};

/** The limits of what a person may ask a room to roll: safety, not rules (the rules are in the engine). */
export const MAX_COC_VALUE = 200;

type Rolled = RoomRoll extends infer R ? (R extends unknown ? Omit<R, keyof RollBase> : never) : never;

function rollSystem(system: RoomSystem, body: Record<string, unknown>, rng: Rng): Rolled {
  if (system === 'graal') {
    // Mroczny Graal, extended edition pp. 6-8: the Test die, the dice of the Archetype, the Graal dice; Wind of Corruption 6 makes a 2 a Doom too
    const result = rollGraal({ archetype: intOf(body, 'archetype', 0, 10, 0), graal: intOf(body, 'graal', 0, 10, 0), windSix: flagOf(body, 'windSix') }, rng);
    return { system, result };
  }
  if (system === 'coc7') {
    // Call of Cthulhu 7e, Keeper's Book pp. 101-102: d100 against a value, bonus and penalty dice
    const result = rollPercentile({ kind: 'percentile', label: 'room', target: intOf(body, 'target', 1, MAX_COC_VALUE), dice: intOf(body, 'bonus', -2, 2, 0), test: 'skill' }, rng);
    return { system, result };
  }
  if (system === 'mage') {
    // Mage: The Ascension handbook pp. 79-80, 120: attribute + ability (a specialty on the ability), a modifier in dice, a difficulty
    const result = rollPool(
      {
        kind: 'pool',
        label: 'room',
        parts: [
          { label: 'attribute', dots: intOf(body, 'attribute', 0, 10, 0) },
          { label: 'ability', dots: intOf(body, 'ability', 0, 10, 0), ...(flagOf(body, 'specialty') ? { specialty: true } : {}) },
        ],
        modifier: intOf(body, 'modifier', -10, 10, 0),
        difficulty: intOf(body, 'difficulty', 2, 10, 6),
        ...(flagOf(body, 'explode') ? { explode: true } : {}),
      },
      rng,
    );
    return { system, result };
  }
  const { choice, modifier } = Rooms.checkChoice(body['dice'], body['modifier']);
  const expr = choice.map((c) => `${c.count}d${c.sides}`).join('+') + (modifier === 0 ? '' : modifier > 0 ? `+${modifier}` : String(modifier));
  const result = rollDice({ kind: 'dice', label: 'room', expr }, rng);
  const groups = result.terms.filter((t): t is Extract<typeof t, { rolls: number[] }> => 'rolls' in t).map((t) => ({ sides: t.sides, rolls: t.rolls }));
  return { system: 'free', groups, modifier, total: result.total };
}

const frameOf = (event: string, data: unknown): string => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
const send = (res: ServerResponse, event: string, data: unknown): void => write(res, frameOf(event, data));

/** A client that does not read is cut off instead of piling up memory. */
function write(res: ServerResponse, frame: string): void {
  if (res.destroyed || res.writableEnded) return;
  if (res.writableLength > 1_000_000) {
    res.destroy();
    return;
  }
  res.write(frame);
}
