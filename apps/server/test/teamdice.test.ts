import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { Rng } from '@chronomancer/engine';
import { cleanCharacter, cleanRoomName, MAX_HISTORY, MAX_MEMBERS, MEMBER_GRACE_MS, ROOM_KEEP_MS, Rooms } from '../src/teamdice';
import { startApp, type Client, type TestApp } from './helpers';

/** Returns the values it is told; the app draws from it instead of from the operating system. */
class Script implements Rng {
  private i = 0;
  constructor(public values: number[] = []) {}
  set(values: number[]): void {
    this.values = values;
    this.i = 0;
  }
  int(min: number, max: number): number {
    const v = this.values[this.i++] ?? min;
    assert.ok(v >= min && v <= max, `scripted ${v} is outside ${min}..${max}`);
    return v;
  }
}

/** An open stream: frames come in as they are sent. */
interface Frame {
  event: string;
  data: any;
}
class Stream {
  frames: Frame[] = [];
  private waiting: Array<() => void> = [];
  private readonly ctrl = new AbortController();
  status = 0;
  private constructor() {}
  static async open(url: string, ip: string): Promise<Stream> {
    const s = new Stream();
    const res = await fetch(url, { headers: { 'x-forwarded-for': ip }, signal: s.ctrl.signal });
    s.status = res.status;
    if (res.status !== 200) {
      await res.body?.cancel();
      return s;
    }
    assert.match(res.headers.get('content-type') ?? '', /^text\/event-stream/);
    void s.pump(res.body!.getReader());
    return s;
  }
  private async pump(reader: ReadableStreamDefaultReader<Uint8Array>) {
    const dec = new TextDecoder();
    let buf = '';
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let at: number;
        while ((at = buf.indexOf('\n\n')) >= 0) {
          const raw = buf.slice(0, at);
          buf = buf.slice(at + 2);
          const ev = /^event: (.+)$/m.exec(raw)?.[1];
          const data = /^data: (.+)$/m.exec(raw)?.[1];
          if (ev && data) this.frames.push({ event: ev, data: JSON.parse(data) });
          this.waiting.splice(0).forEach((w) => w());
        }
      }
    } catch {
      /* closed */
    }
    this.waiting.splice(0).forEach((w) => w());
  }
  /** The first frame (from `from` on) of this event, waiting for it up to two seconds. */
  async next(event: string, from = 0): Promise<Frame> {
    const deadline = Date.now() + 2000;
    for (;;) {
      const f = this.frames.slice(from).find((x) => x.event === event);
      if (f) return f;
      if (Date.now() > deadline) throw new Error(`no "${event}" frame; got ${JSON.stringify(this.frames)}`);
      await new Promise<void>((r) => {
        this.waiting.push(r);
        setTimeout(r, 100);
      });
    }
  }
  close() {
    this.ctrl.abort();
  }
}

describe('room names and character names', () => {
  it('accept letters, digits, spaces, _ - . and refuse the rest', () => {
    for (const ok of ['ekipa', 'Sesja 3', 'nazwa_pokoju', 'Zew-Cthulhu.7', 'łódź', 'A', '  two   spaces  ']) assert.doesNotThrow(() => cleanRoomName(ok), ok);
    assert.equal(cleanRoomName('  two   spaces  '), 'two spaces');
    assert.equal(cleanRoomName('a\nb'), 'a b', 'a line break is just a space');
    for (const bad of ['', '   ', '___', '-', 'a/b', 'a?b', 'a&b', '<b>x</b>', 'x'.repeat(41), 'a\u200bb', 42, null, undefined, {}]) {
      assert.throws(() => cleanRoomName(bad), (e: any) => e.code === 'bad_room', String(bad));
    }
    assert.doesNotThrow(() => cleanRoomName('x'.repeat(40)));
  });

  it('a character name is at most 30 characters, no control or invisible ones, and may be left empty', () => {
    assert.equal(cleanCharacter('  Aragorn   Strider  '), 'Aragorn Strider');
    assert.equal(cleanCharacter('Żółć <3'), 'Żółć <3');
    assert.equal(cleanCharacter(undefined), '');
    assert.equal(cleanCharacter(null), '');
    assert.equal(cleanCharacter('   '), '');
    for (const bad of ['x'.repeat(31), 'a\u0007b', 'a\u200bb', 'a\u202eb', 7, {}, []]) assert.throws(() => cleanCharacter(bad), (e: any) => e.code === 'bad_character', String(bad));
    assert.doesNotThrow(() => cleanCharacter('x'.repeat(30)));
  });
});

describe('choosing the dice', () => {
  const ok = (dice: unknown, mod?: unknown) => Rooms.checkChoice(dice, mod);
  const bad = (dice: unknown, mod: unknown, code: string) => assert.throws(() => ok(dice, mod), (e: any) => e.code === code, `${JSON.stringify(dice)} ${mod}`);

  it('joins the same kind, drops the zero ones and sorts by size', () => {
    assert.deepEqual(ok([{ sides: 20, count: 1 }, { sides: 6, count: 2 }, { sides: 6, count: 1 }, { sides: 8, count: 0 }], 3), {
      choice: [{ sides: 6, count: 3 }, { sides: 20, count: 1 }],
      modifier: 3,
    });
  });
  it('refuses what is not a die of the room, a fraction, a negative count, too many dice, a huge modifier', () => {
    bad([], 0, 'no_dice');
    bad([{ sides: 6, count: 0 }], 5, 'no_dice');
    bad([{ sides: 7, count: 1 }], 0, 'bad_dice');
    bad([{ sides: 1000, count: 1 }], 0, 'bad_dice');
    bad([{ sides: 6, count: 1.5 }], 0, 'bad_dice');
    bad([{ sides: 6, count: -1 }], 0, 'bad_dice');
    bad([{ sides: 6, count: '2' }], 0, 'bad_dice');
    bad([{ sides: 6, count: 51 }], 0, 'bad_dice');
    bad([{ sides: 6, count: 30 }, { sides: 8, count: 21 }], 0, 'bad_dice');
    bad([{ sides: 6, count: 1 }], 1000, 'bad_dice');
    bad([{ sides: 6, count: 1 }], 1.5, 'bad_dice');
    bad([{ sides: 6, count: 1 }], '3', 'bad_dice');
    bad('2d6', 0, 'bad_dice');
    bad([null], 0, 'bad_dice');
    assert.doesNotThrow(() => ok([{ sides: 6, count: 50 }], -999));
  });
});

describe('time in the rooms', () => {
  it('forgets a member nobody has seen, and then a room nobody comes back to', () => {
    let now = 1_000_000;
    const rooms = new Rooms(() => now);
    try {
      const { member } = rooms.join('Ekipa', { character: 'Ala' });
      assert.equal(rooms.size, 1);
      now += MEMBER_GRACE_MS - 1;
      rooms.sweep();
      assert.doesNotThrow(() => rooms.roll('Ekipa', member.token, { dice: [{ sides: 6, count: 1 }] }, new Script([3])), 'still known inside the grace time');
      now += MEMBER_GRACE_MS + 1;
      rooms.sweep();
      assert.throws(() => rooms.roll('Ekipa', member.token, { dice: [{ sides: 6, count: 1 }] }, new Script([3])), (e: any) => e.code === 'unknown_member');
      assert.equal(rooms.size, 1, 'the empty room keeps its history for a while');
      now += ROOM_KEEP_MS + 1;
      rooms.sweep();
      assert.equal(rooms.size, 0);
    } finally {
      rooms.close();
    }
  });

  it('a room is full at MAX_MEMBERS', () => {
    const rooms = new Rooms();
    try {
      for (let i = 0; i < MAX_MEMBERS; i++) rooms.join('Tłum', { character: `gracz ${i}` });
      assert.throws(() => rooms.join('Tłum', { character: 'jeden za dużo' }), (e: any) => e.code === 'room_full');
    } finally {
      rooms.close();
    }
  });
});

describe('team dice over HTTP', () => {
  let app: TestApp;
  const rng = new Script();
  before(async () => {
    app = await startApp({ rng });
  });
  after(async () => {
    await app.close();
  });

  const join = (c: Client, room: string, extra: Record<string, unknown> = {}) => c.post('/api/teamdice/join', { room, ...extra });
  const d = (sides: number, count: number) => ({ sides, count });
  const q = (room: string, token: string) => `${app.url}/api/teamdice/stream?room=${encodeURIComponent(room)}&token=${encodeURIComponent(token)}`;

  it('needs no account and no name: a guest gets a token, and may say which character they roll as', async () => {
    const c = app.client();
    const r = await join(c, 'Ekipa Testowa', { character: 'Ala' });
    assert.equal(r.status, 200);
    assert.deepEqual(Object.keys(r.json).sort(), ['account', 'character', 'guest', 'room', 'token']);
    assert.equal(r.json.character, 'Ala');
    assert.equal(r.json.account, null);
    assert.equal(r.json.guest, true);
    assert.equal(r.json.room, 'Ekipa Testowa');
    assert.ok(r.json.token.length >= 40);
    const bare = await join(app.client(), 'Ekipa Testowa');
    assert.equal(bare.status, 200, 'not even a character name is needed');
    assert.equal(bare.json.character, '');
  });

  it('the same room by another spelling is the same room, and two people may play the same character', async () => {
    const a = await join(app.client(), 'Wspólny', { character: 'Ala' });
    const b = await join(app.client(), 'wspólny', { character: 'ALA' });
    assert.equal(b.status, 200);
    assert.notEqual(a.json.token, b.json.token, 'the token, not the name, tells people apart');
    assert.equal(b.json.room, 'Wspólny', 'it keeps the name of the person who made it');
    assert.equal((await join(app.client(), 'Inny', { character: 'Ala' })).status, 200);
  });

  it('refuses a bad room name, a bad character name, and a foreign origin', async () => {
    const c = app.client();
    assert.equal((await join(c, 'a/b', { character: 'Ala' })).json.error, 'bad_room');
    assert.equal((await join(c, '', { character: 'Ala' })).json.error, 'bad_room');
    assert.equal((await c.post('/api/teamdice/join', { character: 'Ala' })).json.error, 'bad_room');
    assert.equal((await join(c, 'Pokój', { character: 'x'.repeat(31) })).json.error, 'bad_character');
    assert.equal((await join(c, 'Pokój', { character: 'x\u0000y' })).json.error, 'bad_character');
    assert.equal((await join(c, 'Pokój', { character: 5 })).json.error, 'bad_character');
    const evil = await c.req('POST', '/api/teamdice/join', { room: 'Pokój', character: 'Ala' }, { origin: 'http://evil.test' });
    assert.equal(evil.status, 403);
  });

  it('whoever comes back with the token is the same member; a token the room does not know makes a new one', async () => {
    const c = app.client();
    const first = await join(c, 'Powrót', { character: 'Ala' });
    const again = await join(c, 'Powrót', { token: first.json.token });
    assert.equal(again.status, 200);
    assert.equal(again.json.character, 'Ala', 'the character is kept');
    assert.equal(again.json.token, first.json.token);
    const renamed = await join(c, 'Powrót', { token: first.json.token, character: 'Ola' });
    assert.equal(renamed.json.character, 'Ola');
    const elsewhere = await join(app.client(), 'Inny pokój', { token: first.json.token });
    assert.notEqual(elsewhere.json.token, first.json.token, 'a token of another room is no ticket');
    const made = await join(app.client(), 'Powrót', { token: 'zmyślony' });
    assert.equal(made.status, 200);
    assert.notEqual(made.json.token, 'zmyślony');
  });

  it('a signed-in person is shown with the display name of the account, the e-mail never leaves, and the body cannot claim another account', async () => {
    const u = await app.user('td.named@example.com');
    await u.req('PATCH', '/api/auth/me', { displayName: 'Radzu Mistrz' });
    const r = await join(u, 'Konta', { character: 'Aragorn', account: 'Ktoś Inny', guest: true });
    assert.equal(r.json.account, 'Radzu Mistrz', 'the account comes from the session, never from the body');
    assert.equal(r.json.guest, false);
    assert.equal(r.json.character, 'Aragorn');
    const again = await join(u, 'Konta', {});
    assert.equal(again.json.account, 'Radzu Mistrz', 'a second page of the same account is no problem');
    assert.ok(!JSON.stringify([r.json, again.json]).includes('td.named@example.com'));

    const guest = await join(app.client(), 'Konta', { character: 'Radzu Mistrz' });
    assert.equal(guest.json.guest, true, 'a guest who types the same name is still marked as a guest');
    assert.equal(guest.json.account, null);

    const nameless = await app.user('td.nameless@example.com');
    const n = await join(nameless, 'Konta', { character: 'Bezimienny' });
    assert.equal(n.json.guest, true, 'an account with no display name is shown as a guest');
    assert.equal(n.json.account, null);
  });

  describe('rolling', () => {
    it('is done by the server, shown in full and kept in the history', async () => {
      const c = app.client();
      const me = (await join(c, 'Rzuty', { character: 'Ala' })).json;
      rng.set([4, 5, 17]); // two d6, then the d20
      const r = await c.post('/api/teamdice/roll', { room: 'Rzuty', token: me.token, dice: [d(20, 1), d(6, 2), d(8, 0)], modifier: -2 });
      assert.equal(r.status, 200);
      assert.deepEqual(
        { ...r.json.roll, at: 0 },
        { id: 1, at: 0, character: 'Ala', account: null, guest: true, system: 'free', groups: [{ sides: 6, rolls: [4, 5] }, { sides: 20, rolls: [17] }], modifier: -2, total: 4 + 5 + 17 - 2 },
      );
      assert.ok(Math.abs(r.json.roll.at - Date.now()) < 5000);
      rng.set([100]);
      const p = await c.post('/api/teamdice/roll', { room: 'rzuty', token: me.token, dice: [d(100, 1)] });
      assert.equal(p.json.roll.id, 2);
      assert.equal(p.json.roll.total, 100);
      assert.equal(p.json.roll.modifier, 0);
    });

    it('needs a member of an existing room and a sane choice', async () => {
      const c = app.client();
      const me = (await join(c, 'Wąskie', { character: 'Ala' })).json;
      const roll = (body: Record<string, unknown>) => c.post('/api/teamdice/roll', { room: 'Wąskie', token: me.token, ...body });
      assert.equal((await c.post('/api/teamdice/roll', { room: 'Nie ma takiego', token: me.token, dice: [d(6, 1)] })).status, 404);
      assert.equal((await c.post('/api/teamdice/roll', { room: 'Wąskie', token: 'zmyślony', dice: [d(6, 1)] })).status, 401);
      assert.equal((await c.post('/api/teamdice/roll', { room: 'Wąskie', dice: [d(6, 1)] })).status, 401);
      assert.equal((await roll({ dice: [] })).json.error, 'no_dice');
      assert.equal((await roll({ dice: [d(7, 1)] })).json.error, 'bad_dice');
      assert.equal((await roll({ dice: [d(6, 51)] })).json.error, 'bad_dice');
      assert.equal((await roll({ dice: [d(6, 1)], modifier: 1000 })).json.error, 'bad_dice');
      assert.equal((await roll({ dice: 'k6' })).json.error, 'bad_dice');
      assert.equal((await roll({})).json.error, 'bad_dice');
    });

    it('keeps the last 100 rolls', async () => {
      const c = app.client();
      const me = (await join(c, 'Historia', { character: 'Ala' })).json;
      rng.set([]);
      const mine = new Rooms();
      try {
        const t = mine.join('H', { character: 'x' }).member.token;
        for (let i = 0; i < MAX_HISTORY + 5; i++) mine.roll('H', t, { dice: [{ sides: 6, count: 1 }] }, new Script([1]));
        const s = await Stream.open(q('Historia', me.token), c.ip);
        assert.equal((await s.next('state')).data.rolls.length, 0);
        s.close();
        const room = (mine as any).rooms.get('h');
        assert.equal(room.rolls.length, MAX_HISTORY);
        assert.equal(room.rolls[0].id, 6, 'the oldest ones went');
        assert.equal(room.rolls.at(-1).id, MAX_HISTORY + 5);
      } finally {
        mine.close();
      }
    });
  });

  describe('display names: one name, one account', () => {
    it('a display name is unique across accounts, whatever the capitals and the spaces', async () => {
      const a = await app.user('td.name-a@example.com');
      const b = await app.user('td.name-b@example.com');
      assert.equal((await a.req('PATCH', '/api/auth/me', { displayName: 'Jedyna Nazwa' })).status, 200);
      assert.equal((await b.req('PATCH', '/api/auth/me', { displayName: 'jedyna  NAZWA' })).json.error, 'display_name_taken');
      assert.equal((await b.req('PATCH', '/api/auth/me', { displayName: ' Jedyna Nazwa ' })).status, 409);
      assert.equal((await a.req('PATCH', '/api/auth/me', { displayName: 'JEDYNA NAZWA' })).status, 200, 'the owner may change the capitals of their own name');
      assert.equal((await b.req('PATCH', '/api/auth/me', { displayName: 'Inna Nazwa' })).status, 200);
      assert.equal((await a.req('PATCH', '/api/auth/me', { displayName: 'Inna Nazwa' })).json.error, 'display_name_taken');
      assert.equal((await a.req('PATCH', '/api/auth/me', { displayName: '' })).status, 200, 'a name can be emptied, and then it is free');
      assert.equal((await b.req('PATCH', '/api/auth/me', { displayName: 'Jedyna Nazwa' })).status, 200);
    });

    it('a name that is only different in the capitals of a letter with a diacritic is the same name too', async () => {
      const a = await app.user('td.pl-a@example.com');
      const b = await app.user('td.pl-b@example.com');
      await a.req('PATCH', '/api/auth/me', { displayName: 'Żółw Łukasz' });
      assert.equal((await b.req('PATCH', '/api/auth/me', { displayName: 'żółw łukasz' })).json.error, 'display_name_taken');
    });
  });

  describe('guests are marked', () => {
    it('a roll, the list of people and the state say who is a guest and which account everybody else is', async () => {
      const u = await app.user('td.mark@example.com');
      await u.req('PATCH', '/api/auth/me', { displayName: 'Zarejestrowany Zbyszek' });
      const g = app.client();
      const guest = (await join(g, 'Znacznik', { character: 'Przygodny' })).json;
      const known = (await join(u, 'Znacznik', { character: 'Geralt' })).json;
      const gs = await Stream.open(q('Znacznik', guest.token), g.ip);
      assert.deepEqual((await gs.next('state')).data.you, { character: 'Przygodny', account: null, guest: true });
      const ks = await Stream.open(q('Znacznik', known.token), u.ip);
      assert.deepEqual((await ks.next('state')).data.you, { character: 'Geralt', account: 'Zarejestrowany Zbyszek', guest: false });
      const people = (await gs.next('members', 0)).data.members;
      assert.deepEqual(people.sort((a: any, b: any) => a.character.localeCompare(b.character)), [
        { character: 'Geralt', account: 'Zarejestrowany Zbyszek', guest: false },
        { character: 'Przygodny', account: null, guest: true },
      ]);
      rng.set([3]);
      const r1 = await g.post('/api/teamdice/roll', { room: 'Znacznik', token: guest.token, dice: [d(6, 1)] });
      rng.set([4]);
      const r2 = await u.post('/api/teamdice/roll', { room: 'Znacznik', token: known.token, dice: [d(6, 1)] });
      assert.deepEqual([r1.json.roll.character, r1.json.roll.account, r1.json.roll.guest], ['Przygodny', null, true]);
      assert.deepEqual([r2.json.roll.character, r2.json.roll.account, r2.json.roll.guest], ['Geralt', 'Zarejestrowany Zbyszek', false]);
      gs.close();
      ks.close();
    });

    it('the character can be changed with a roll, and the roll carries the name that was typed', async () => {
      const c = app.client();
      const me = (await join(c, 'Wcielenie', { character: 'Pierwsza' })).json;
      rng.set([3]);
      assert.equal((await c.post('/api/teamdice/roll', { room: 'Wcielenie', token: me.token, dice: [d(6, 1)] })).json.roll.character, 'Pierwsza', 'no name in the roll: the last one stays');
      rng.set([3]);
      assert.equal((await c.post('/api/teamdice/roll', { room: 'Wcielenie', token: me.token, character: '  Druga  ', dice: [d(6, 1)] })).json.roll.character, 'Druga');
      rng.set([3]);
      assert.equal((await c.post('/api/teamdice/roll', { room: 'Wcielenie', token: me.token, character: '', dice: [d(6, 1)] })).json.roll.character, '', 'an empty name is a roll with no character');
      assert.equal((await c.post('/api/teamdice/roll', { room: 'Wcielenie', token: me.token, character: 'x'.repeat(31), dice: [d(6, 1)] })).json.error, 'bad_character');
    });
  });

  describe('the systems', () => {
    let c: Client;
    let token: string;
    const roll = (body: Record<string, unknown>) => c.post('/api/teamdice/roll', { room: 'Systemy', token, ...body });
    before(async () => {
      c = app.client();
      token = (await join(c, 'Systemy', { character: 'Ala' })).json.token;
    });

    it('free dice are the default and can be asked for by name', async () => {
      rng.set([5]);
      assert.equal((await roll({ system: 'free', dice: [d(6, 1)] })).json.roll.system, 'free');
      rng.set([5]);
      assert.equal((await roll({ dice: [d(6, 1)] })).json.roll.system, 'free');
      assert.equal((await roll({ system: 'nie ma' })).json.error, 'bad_dice');
      assert.equal((await roll({ system: 7 })).json.error, 'bad_dice');
    });

    it('Mroczny Graal: the engine reads the dice (the Test die, the Archetype, the Graal dice)', async () => {
      rng.set([1, 4, 5, 5, 1, 3]); // the example of p. 7: 1, 4, 5, 5 and Graal 1, 3
      const r = (await roll({ system: 'graal', archetype: 3, graal: 2 })).json.roll;
      assert.equal(r.system, 'graal');
      assert.equal(r.result.outcome, 'complication');
      assert.equal(r.result.value, 4);
      assert.equal(r.result.windRises, true);
      assert.deepEqual(r.result.dice.map((x: any) => [x.value, x.graal, x.cancelled]), [[1, false, false], [4, false, false], [5, false, true], [5, false, true], [1, true, false], [3, true, false]]);
      rng.set([2, 5]);
      const six = (await roll({ system: 'graal', archetype: 1, windSix: true })).json.roll;
      assert.equal(six.result.windSix, true);
      assert.equal(six.result.outcome, 'doom', 'at Wind 6 the 2 is a Doom and cancels the 5: nothing but the Doom is left');
      rng.set([2, 5, 4]);
      assert.equal((await roll({ system: 'graal', archetype: 2, windSix: true })).json.roll.result.value, 4);
    });

    it('Mroczny Graal: nonsense is refused', async () => {
      for (const body of [{ archetype: -1 }, { archetype: 11 }, { archetype: 1.5 }, { archetype: 'x' }, { archetype: 1, graal: 11 }, { archetype: 1, windSix: 'tak' }]) {
        assert.equal((await roll({ system: 'graal', ...body })).json.error, 'bad_dice', JSON.stringify(body));
      }
    });

    it('Call of Cthulhu: d100 against the value, with bonus and penalty dice', async () => {
      rng.set([2, 3]); // the tens die 2, the units die 3 -> 23
      const r = (await roll({ system: 'coc7', target: 50, bonus: 0 })).json.roll;
      assert.equal(r.system, 'coc7');
      assert.equal(r.result.roll, 23);
      assert.equal(r.result.level, 'hard', '23 is at or under half of 50');
      assert.equal(r.result.target, 50);
      for (const body of [{ target: 0 }, { target: 201 }, { target: 50.5 }, { target: 50, bonus: 3 }, { target: 50, bonus: -3 }, {}]) {
        assert.equal((await roll({ system: 'coc7', ...body })).json.error, 'bad_dice', JSON.stringify(body));
      }
      rng.set([1, 2, 3, 4]);
      assert.equal((await roll({ system: 'coc7', target: 50, bonus: 2 })).json.roll.result.tens.length, 3);
    });

    it('Mage: attribute + ability against a difficulty', async () => {
      rng.set([7, 6, 1, 9]); // 2 + 2 dice; difficulty 6: 7, 6, 9 are successes, the 1 takes one away
      const r = (await roll({ system: 'mage', attribute: 2, ability: 2, difficulty: 6 })).json.roll;
      assert.equal(r.system, 'mage');
      assert.equal(r.result.hits, 3);
      assert.equal(r.result.ones, 1);
      assert.equal(r.result.successes, 2);
      assert.equal(r.result.dice.length, 4);
      for (const body of [{ attribute: 0, ability: 0 }, { attribute: 11 }, { ability: 3, specialty: true }, { attribute: 2, difficulty: 1 }, { attribute: 2, difficulty: 11 }, { attribute: 2, modifier: 11 }, { attribute: 2, explode: 'tak' }]) {
        assert.equal((await roll({ system: 'mage', ...body })).json.error, 'bad_dice', JSON.stringify(body));
      }
      rng.set([5, 5, 5, 5, 5, 5]);
      assert.equal((await roll({ system: 'mage', attribute: 2, ability: 4, specialty: true, difficulty: 6, modifier: 1 })).status, 200);
    });

    it('a refused roll does not use up a place in the history', async () => {
      const x = app.client();
      const me = (await join(x, 'Numery', { character: 'Ala' })).json;
      rng.set([3]);
      assert.equal((await x.post('/api/teamdice/roll', { room: 'Numery', token: me.token, dice: [d(6, 1)] })).json.roll.id, 1);
      assert.equal((await x.post('/api/teamdice/roll', { room: 'Numery', token: me.token, system: 'graal', archetype: 99 })).status, 400);
      rng.set([3]);
      assert.equal((await x.post('/api/teamdice/roll', { room: 'Numery', token: me.token, dice: [d(6, 1)] })).json.roll.id, 2);
    });
  });

  describe('the stream', () => {
    it('sends the state first, with the history; a bad ticket gets no stream', async () => {
      const c = app.client();
      const me = (await join(c, 'Na żywo', { character: 'Ala' })).json;
      rng.set([6]);
      await c.post('/api/teamdice/roll', { room: 'Na żywo', token: me.token, dice: [d(6, 1)] });
      const s = await Stream.open(q('Na żywo', me.token), c.ip);
      try {
        const st = (await s.next('state')).data;
        assert.equal(st.room, 'Na żywo');
        assert.deepEqual(st.you, { character: 'Ala', account: null, guest: true });
        assert.deepEqual(st.members, [{ character: 'Ala', account: null, guest: true }]);
        assert.equal(st.rolls.length, 1);
        assert.equal(st.rolls[0].total, 6);
      } finally {
        s.close();
      }
      assert.equal((await Stream.open(q('Na żywo', 'zmyślony'), c.ip)).status, 401);
      assert.equal((await Stream.open(q('Nie ma', me.token), c.ip)).status, 404);
    });

    it('brings a roll of one person to everybody in the room, and only to them', async () => {
      const [ca, cb, cc] = [app.client(), app.client(), app.client()];
      const a = (await join(ca, 'Para', { character: 'Ala' })).json;
      const b = (await join(cb, 'Para', { character: 'Ola' })).json;
      const x = (await join(cc, 'Obcy', { character: 'Ela' })).json;
      const [sa, sb, sx] = [await Stream.open(q('Para', a.token), ca.ip), await Stream.open(q('Para', b.token), cb.ip), await Stream.open(q('Obcy', x.token), cc.ip)];
      try {
        await sa.next('state');
        await sb.next('state');
        await sx.next('state');
        rng.set([2, 3, 12]);
        const r = await cb.post('/api/teamdice/roll', { room: 'Para', token: b.token, dice: [d(6, 2), d(12, 1)], modifier: 1 });
        assert.equal(r.status, 200);
        const got = (await sa.next('roll')).data.roll;
        assert.equal(got.character, 'Ola');
        assert.equal(got.total, 2 + 3 + 12 + 1);
        assert.equal((await sb.next('roll')).data.roll.id, got.id, 'the roller sees it on the stream too');
        await new Promise((r) => setTimeout(r, 150));
        assert.equal(sx.frames.filter((f) => f.event === 'roll').length, 0, 'another room hears nothing');
      } finally {
        [sa, sb, sx].forEach((s) => s.close());
      }
    });

    it('tells who is here when somebody opens a page or closes it', async () => {
      const [ca, cb] = [app.client(), app.client()];
      const a = (await join(ca, 'Obecność', { character: 'Ala' })).json;
      const b = (await join(cb, 'Obecność', { character: 'Ola' })).json;
      const sa = await Stream.open(q('Obecność', a.token), ca.ip);
      try {
        const st = await sa.next('state');
        assert.deepEqual(st.data.members, [{ character: 'Ala', account: null, guest: true }], 'Ola has no page open yet');
        const from = sa.frames.length;
        const sb = await Stream.open(q('Obecność', b.token), cb.ip);
        assert.deepEqual((await sa.next('members', from)).data.members.map((m: any) => m.character).sort(), ['Ala', 'Ola']);
        const from2 = sa.frames.length;
        sb.close();
        assert.deepEqual((await sa.next('members', from2)).data.members, [{ character: 'Ala', account: null, guest: true }]);
      } finally {
        sa.close();
      }
    });

    it('a character changed with a roll reaches the list of people at once; a refused roll changes nothing', async () => {
      const [ca, cb] = [app.client(), app.client()];
      const a = (await join(ca, 'Zmiana', { character: 'Ala' })).json;
      const b = (await join(cb, 'Zmiana', { character: 'Ola' })).json;
      const sa = await Stream.open(q('Zmiana', a.token), ca.ip);
      const sb = await Stream.open(q('Zmiana', b.token), cb.ip);
      try {
        await sa.next('state');
        await sa.next('members'); // Ola's page opening
        const from = sa.frames.length;
        rng.set([3]);
        await cb.post('/api/teamdice/roll', { room: 'Zmiana', token: b.token, character: 'Ola Druga', dice: [d(6, 1)] });
        assert.deepEqual((await sa.next('members', from)).data.members.map((m: any) => m.character).sort(), ['Ala', 'Ola Druga']);
        const from2 = sa.frames.length;
        const bad = await cb.post('/api/teamdice/roll', { room: 'Zmiana', token: b.token, character: 'Trzecia', dice: [d(7, 1)] });
        assert.equal(bad.json.error, 'bad_dice');
        rng.set([3]);
        const ok = await cb.post('/api/teamdice/roll', { room: 'Zmiana', token: b.token, dice: [d(6, 1)] });
        assert.equal(ok.json.roll.character, 'Ola Druga', 'the refused roll did not change the character');
        assert.ok(!sa.frames.slice(from2).some((f: any) => f.event === 'members'), 'no new list when nothing changed');
      } finally {
        sa.close();
        sb.close();
      }
    });

    it('a member has at most three pages open, an address at most twelve', async () => {
      const c = app.client();
      const me = (await join(c, 'Limit stron', { character: 'Ala' })).json;
      const open: Stream[] = [];
      try {
        for (let i = 0; i < 3; i++) open.push(await Stream.open(q('Limit stron', me.token), c.ip));
        assert.deepEqual(open.map((s) => s.status), [200, 200, 200]);
        assert.equal((await Stream.open(q('Limit stron', me.token), c.ip)).status, 429);
        const many = app.client();
        for (let i = 0; i < 4; i++) {
          const m = (await join(many, `Limit adresu ${i}`, { character: 'Ala' })).json;
          for (let j = 0; j < 3; j++) {
            const s = await Stream.open(q(`Limit adresu ${i}`, m.token), many.ip);
            open.push(s);
            if (i * 3 + j >= 12) assert.equal(s.status, 429, `stream ${i * 3 + j + 1} from one address`);
            else assert.equal(s.status, 200);
          }
        }
      } finally {
        open.forEach((s) => s.close());
      }
    });
  });

  describe('limits', () => {
    it('a person can roll 40 times a minute, an address can open 10 new rooms an hour', async () => {
      const c = app.client();
      const me = (await join(c, 'Limit rzutów', { character: 'Ala' })).json;
      rng.set(Array(100).fill(1));
      let last = 0;
      for (let i = 0; i < 41; i++) last = (await c.post('/api/teamdice/roll', { room: 'Limit rzutów', token: me.token, dice: [d(6, 1)] })).status;
      assert.equal(last, 429);

      const maker = app.client();
      const codes: number[] = [];
      for (let i = 0; i < 12; i++) codes.push((await join(maker, `Nowy ${i}`, { character: 'Ala' })).status);
      assert.deepEqual(codes, [200, 200, 200, 200, 200, 200, 200, 200, 200, 200, 429, 429]);
      assert.equal((await join(maker, 'Nowy 0', { character: 'Ola' })).status, 200, 'entering a room that exists is not making one');
    });
  });
});
