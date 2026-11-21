import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { describeRoll, type GraalResult, type Locale, type PercentileResult, type PoolResult } from '@chronomancer/engine';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { getPref, setPref } from '../consent';
import { useI18n } from '../i18n';
import { Link, navigate, useQuery } from '../router';
import { Hint } from '../ui';

/** The dice of a room (the server offers the same ones) and how many it rolls at most in one go. */
const DICE = [4, 6, 8, 10, 12, 20, 100] as const;
const MAX_DICE = 50;
const MAX_MODIFIER = 999;
const ROOM_RE = /^[\p{L}\p{N}_.\- ]+$/u;

/** Who rolled: the character typed in the roller, and the account (a guest has none). The page writes "Character – guest" or "Character – account". */
interface Who {
  character: string;
  account: string | null;
  guest: boolean;
}

type System = 'free' | 'graal' | 'coc7' | 'mage';
const SYSTEMS: System[] = ['free', 'graal', 'coc7', 'mage'];
const SYSTEM_NAME = { free: 'td.sys.free', graal: 'td.sys.graal', coc7: 'td.sys.coc7', mage: 'td.sys.mage' } as const;
const GRAAL_OUTCOME = { doom: 'td.graal.doom', complication: 'td.graal.complication', minor: 'td.graal.minor', major: 'td.graal.major' } as const;

type Roll = Who & { id: number; at: number } & (
    | { system: 'free'; groups: { sides: number; rolls: number[] }[]; modifier: number; total: number }
    | { system: 'graal'; result: GraalResult }
    | { system: 'coc7'; result: PercentileResult }
    | { system: 'mage'; result: PoolResult }
  );

/** Polish rolls "k6", English "d6". */
const dieName = (sides: number, lang: Locale): string => `${lang === 'pl' ? 'k' : 'd'}${sides}`;

/** `2k6 + 1k20 + 3` */
function expression(parts: { sides: number; count: number }[], modifier: number, lang: Locale): string {
  const text = parts.filter((p) => p.count > 0).map((p) => `${p.count}${dieName(p.sides, lang)}`).join(' + ');
  if (modifier === 0) return text;
  return `${text} ${modifier > 0 ? '+' : '−'} ${Math.abs(modifier)}`;
}

/** Where a room lives: the link that is copied and opened. */
const roomUrl = (name: string): string => `${window.location.origin}/teamdice/?room=${encodeURIComponent(name)}`;

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // an address without https has no clipboard API: the old way still works
    const box = document.createElement('textarea');
    box.value = text;
    box.setAttribute('readonly', '');
    box.style.position = 'fixed';
    box.style.opacity = '0';
    document.body.appendChild(box);
    box.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    box.remove();
    return ok;
  }
}

const tokenKey = (room: string) => `erpegownik.teamdice.token.${room.toLowerCase()}`;
const CHARACTER_KEY = 'erpegownik.teamdice.character';
const SYSTEM_KEY = 'erpegownik.teamdice.system';
const CHARACTER_MAX = 30;
const RECENT_KEY = 'erpegownik.teamdice.recent';
const RECENT_MAX = 8;

/** The rooms this browser was in lately, newest first (kept per browser, for guests and signed-in people alike; the server keeps no list). */
function recentRooms(): string[] {
  try {
    const raw: unknown = JSON.parse(read(localStorage, RECENT_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string' && x !== '').slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}
function rememberRoom(room: string) {
  const rest = recentRooms().filter((r) => r.toLowerCase() !== room.toLowerCase());
  write(localStorage, RECENT_KEY, JSON.stringify([room, ...rest].slice(0, RECENT_MAX)));
}
function forgetRoom(room: string) {
  const rest = recentRooms().filter((r) => r.toLowerCase() !== room.toLowerCase());
  write(localStorage, RECENT_KEY, rest.length > 0 ? JSON.stringify(rest) : null);
}

function read(store: Storage, key: string): string | null {
  // what goes to localStorage is a preference: the consent decides (the ticket of the room is in sessionStorage and is needed)
  if (store === localStorage) return getPref(key);
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}
function write(store: Storage, key: string, value: string | null) {
  if (store === localStorage) return setPref(key, value);
  try {
    if (value === null) store.removeItem(key);
    else store.setItem(key, value);
  } catch {
    /* storage unavailable: the page works, it just does not remember */
  }
}

/** `/teamdice`: type a room name; `/teamdice?room=name`: the room. Open to everybody. */
export function TeamDice() {
  const room = useQuery().get('room');
  return room === null ? <RoomPicker /> : <Room key={room.toLowerCase()} name={room} />;
}

function RoomPicker() {
  const { t, err } = useI18n();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>(recentRooms);

  function submit(e: FormEvent) {
    e.preventDefault();
    const clean = name.replace(/\s+/g, ' ').trim();
    if (!clean || !ROOM_RE.test(clean) || !/[\p{L}\p{N}]/u.test(clean) || [...clean].length > 40) {
      setError(err('bad_room'));
      return;
    }
    navigate(`/teamdice?room=${encodeURIComponent(clean)}`);
  }

  return (
    <div className="page narrow">
      <div className="page-head">
        <h1>{t('td.title')}</h1>
      </div>
      <p className="muted">{t('td.intro')}</p>
      <form className="stack" onSubmit={submit}>
        <label className="form-field">
          <span>
            {t('td.roomName')}
            <Hint text={t('td.roomHint')} />
          </span>
          <input type="text" name="room" maxLength={40} autoFocus autoComplete="off" value={name} onChange={(e) => { setName(e.target.value); setError(null); }} />
        </label>
        {error && <p className="msg error" role="alert">{error}</p>}
        <div className="btn-row">
          <button type="submit" className="btn primary" disabled={!name.trim()}>
            {t('td.open')}
          </button>
        </div>
      </form>
      {recent.length > 0 && (
        <section className="td-recent" aria-labelledby="td-recent-title">
          <h2 id="td-recent-title">{t('td.recent')}</h2>
          <ul>
            {recent.map((r) => (
              <li key={r.toLowerCase()}>
                <Link to={`/teamdice?room=${encodeURIComponent(r)}`} className="btn td-recent-room">
                  {r}
                </Link>
                <button type="button" className="btn td-recent-forget" aria-label={t('td.recentForget', { room: r })} title={t('td.recentForget', { room: r })} onClick={() => { forgetRoom(r); setRecent(recentRooms()); }}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** One die drawn as its own shape with the number of its sides inside: the picture is the button that adds one. */
function DieShape({ sides }: { sides: number }) {
  const body: ReactNode = (() => {
    switch (sides) {
      case 4:
        return <polygon points="24,3 45,43 3,43" />;
      case 6:
        return <rect x="8" y="8" width="32" height="32" rx="5" />;
      case 8:
        return <polygon points="24,3 42,24 24,45 6,24" />;
      case 10:
        return <polygon points="24,3 43,19 24,45 5,19" />;
      case 12:
        return <polygon points="24,3 44,18 36,43 12,43 4,18" />;
      case 20:
        return <polygon points="24,3 42,13.5 42,34.5 24,45 6,34.5 6,13.5" />;
      default:
        return <circle cx="24" cy="24" r="21" />;
    }
  })();
  const text = String(sides);
  return (
    <svg className="td-shape" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      {body}
      <text className="td-shape-n" x="24" y={sides === 4 ? 32 : 25} textAnchor="middle" dominantBaseline="central" fontSize={text.length > 2 ? 12 : sides === 4 ? 13 : 15}>
        {text}
      </text>
    </svg>
  );
}

/** A die of the strip: its shape adds one, the buttons under it take one away and add one. */
function Tile({ sides, name, label, count, min = 0, max, onChange, variant, id }: { sides: number; name: string; label: string; count: number; min?: number; max: number; onChange: (delta: number) => void; variant?: string; id?: string }) {
  const { t } = useI18n();
  return (
    <div className={`td-die${count !== 0 ? ' picked' : ''}${variant ? ` ${variant}` : ''}`} data-die={sides} data-id={id}>
      <button type="button" className="td-die-face" onClick={() => onChange(1)} disabled={count >= max} aria-label={t('td.add', { die: name })}>
        <DieShape sides={sides} />
      </button>
      <span className="td-die-label">{label}</span>
      <div className="td-count">
        <button type="button" className="td-step" onClick={() => onChange(-1)} disabled={count <= min} aria-label={t('td.remove', { die: name })}>
          −
        </button>
        <output aria-label={label}>{count}</output>
        <button type="button" className="td-step" onClick={() => onChange(1)} disabled={count >= max} aria-label={t('td.add', { die: name })}>
          +
        </button>
      </div>
    </div>
  );
}

/** A number with − and + (the difficulty, a modifier in dice). */
function Stepper({ label, value, min, max, onChange, id }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void; id: string }) {
  return (
    <div className="td-stepper" data-id={id}>
      <span className="td-die-label">{label}</span>
      <div className="td-count">
        <button type="button" className="td-step" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={`${label} −`}>
          −
        </button>
        <output aria-label={label}>{value > 0 && min < 0 ? `+${value}` : value}</output>
        <button type="button" className="td-step" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`${label} +`}>
          +
        </button>
      </div>
    </div>
  );
}

/** "Character – guest" or "Character – account"; with no character just the marker. */
function Name({ who }: { who: Who }) {
  const { t } = useI18n();
  return (
    <span className="td-name">
      {who.character !== '' && <span className="td-char">{who.character}</span>}
      {who.character !== '' && ' – '}
      <span className={who.guest ? 'td-guest' : 'td-account'}>{who.guest ? t('td.guest') : who.account}</span>
    </span>
  );
}

const sameWho = (a: Who, b: Who): boolean => a.character === b.character && a.account === b.account && a.guest === b.guest;

type Phase = 'joining' | 'in' | 'failed';
interface Me {
  room: string;
  token: string;
  you: Who;
}

/** Gets into the room at once: nobody is asked for a name. The ticket kept in this tab brings the same member back after a reload. */
function Room({ name }: { name: string }) {
  const { err, t } = useI18n();
  const [phase, setPhase] = useState<Phase>('joining');
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const retry = useRef<number | undefined>(undefined);

  const join = useCallback(async () => {
    try {
      const token = read(sessionStorage, tokenKey(name)) ?? undefined;
      const character = read(localStorage, CHARACTER_KEY) ?? undefined;
      const r = await api<{ room: string; token: string; character: string; account: string | null; guest: boolean }>('POST', '/api/teamdice/join', { room: name, token, character });
      write(sessionStorage, tokenKey(name), r.token);
      rememberRoom(r.room);
      setMe({ room: r.room, token: r.token, you: { character: r.character, account: r.account, guest: r.guest } });
      setPhase('in');
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
      setPhase('failed');
    }
  }, [name, err]);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void join();
    return () => window.clearTimeout(retry.current);
  }, [join]);

  if (phase === 'in' && me) {
    return (
      <Connected
        me={me}
        onLost={() => {
          // the room forgot us or the stream broke for good: come back with the same ticket (a new member if it is not known), not in a tight loop
          setMe(null);
          setPhase('joining');
          window.clearTimeout(retry.current);
          retry.current = window.setTimeout(() => void join(), 2000);
        }}
      />
    );
  }

  return (
    <div className="page narrow">
      <div className="page-head">
        <h1>
          {t('td.room')}: {name}
        </h1>
      </div>
      {phase === 'joining' && <p className="muted">{t('common.loading')}</p>}
      {phase === 'failed' && (
        <>
          <p className="msg error" role="alert">
            {error}
          </p>
          <div className="btn-row">
            <Link to="/teamdice" className="btn">
              {t('td.other')}
            </Link>
          </div>
        </>
      )}
    </div>
  );
}

function Connected({ me, onLost }: { me: Me; onLost: () => void }) {
  const { t, err, lang } = useI18n();
  const [rolls, setRolls] = useState<Roll[]>([]);
  const [members, setMembers] = useState<Who[]>([me.you]);
  const [you, setYou] = useState<Who>(me.you);
  const [online, setOnline] = useState(false);
  const [system, setSystem] = useState<System>(() => {
    const saved = read(localStorage, SYSTEM_KEY);
    return SYSTEMS.includes(saved as System) ? (saved as System) : 'free';
  });
  const [character, setCharacter] = useState(() => (read(localStorage, CHARACTER_KEY) ?? '').slice(0, CHARACTER_MAX));
  // what is picked, for each system on its own
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [modifier, setModifier] = useState('');
  const [graal, setGraal] = useState({ archetype: 1, grail: 0, windSix: false });
  const [coc, setCoc] = useState({ value: '50', bonus: 0 });
  const [mage, setMage] = useState({ attribute: 2, ability: 2, modifier: 0, difficulty: 6, specialty: false, explode: false });
  const [rolling, setRolling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no');
  const mine = useRef(new Set<number>());
  const lost = useRef(onLost);
  lost.current = onLost;

  // The stream: the whole state on every (re)connection, then one event per roll or change of who is here
  useEffect(() => {
    const es = new EventSource(`/api/teamdice/stream?room=${encodeURIComponent(me.room)}&token=${encodeURIComponent(me.token)}`);
    const parse = (e: MessageEvent): any => JSON.parse(e.data as string);
    es.onopen = () => setOnline(true);
    es.addEventListener('state', (e) => {
      const d = parse(e as MessageEvent);
      setRolls(d.rolls);
      setMembers(d.members);
      setYou(d.you);
      setOnline(true);
    });
    es.addEventListener('roll', (e) => {
      const { roll } = parse(e as MessageEvent) as { roll: Roll };
      setRolls((all) => (all.some((r) => r.id === roll.id) ? all : [...all, roll]));
    });
    es.addEventListener('members', (e) => setMembers(parse(e as MessageEvent).members));
    // closing the page cuts the stream too: that is not a lost ticket
    let leaving = false;
    const onHide = () => {
      leaving = true;
    };
    window.addEventListener('pagehide', onHide);
    window.addEventListener('beforeunload', onHide);
    es.onerror = () => {
      if (leaving) return;
      setOnline(false);
      // the browser tries again by itself; when it gave up (the room or the ticket is gone), join again
      if (es.readyState === EventSource.CLOSED) lost.current();
    };
    return () => {
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('beforeunload', onHide);
      es.close();
    };
  }, [me.room, me.token]);

  const pickSystem = (next: System) => {
    setSystem(next);
    setError(null);
    write(localStorage, SYSTEM_KEY, next);
  };
  const typeCharacter = (v: string) => {
    const clean = [...v].slice(0, CHARACTER_MAX).join('');
    setCharacter(clean);
    write(localStorage, CHARACTER_KEY, clean.trim() === '' ? null : clean);
  };

  const free = DICE.map((sides) => ({ sides, count: counts[sides] ?? 0 }));
  const total = free.reduce((n, p) => n + p.count, 0);
  const mod = modifier.trim() === '' || modifier === '-' || modifier === '+' ? 0 : Math.max(-MAX_MODIFIER, Math.min(MAX_MODIFIER, Math.trunc(Number(modifier)) || 0));
  const cocValue = Math.trunc(Number(coc.value));
  const magePool = mage.attribute + mage.ability + mage.modifier;

  /** What the roll button sends, whether it can be sent, and the words that say what will be rolled. */
  const plan = ((): { body: Record<string, unknown>; ready: boolean; will: string } => {
    if (system === 'graal') {
      const n = 1 + graal.archetype + graal.grail;
      return { body: { system, archetype: graal.archetype, graal: graal.grail, windSix: graal.windSix }, ready: true, will: t('td.graal.will', { n: String(n), a: String(graal.archetype), g: String(graal.grail) }) };
    }
    if (system === 'coc7') {
      const ready = Number.isFinite(cocValue) && cocValue >= 1 && cocValue <= 200;
      return { body: { system, target: cocValue, bonus: coc.bonus }, ready, will: ready ? t('td.coc.will', { value: String(cocValue) }) + (coc.bonus === 0 ? '' : coc.bonus > 0 ? ` (+${coc.bonus})` : ` (−${-coc.bonus})`) : '' };
    }
    if (system === 'mage') {
      return {
        body: { system, attribute: mage.attribute, ability: mage.ability, modifier: mage.modifier, difficulty: mage.difficulty, specialty: mage.specialty, explode: mage.explode },
        ready: magePool >= 1 && (!mage.specialty || mage.ability >= 4),
        will: t('td.mage.will', { n: String(Math.max(0, magePool)), d: String(mage.difficulty) }),
      };
    }
    return { body: { system, dice: free.filter((p) => p.count > 0), modifier: mod }, ready: total > 0, will: total > 0 ? expression(free, mod, lang) : '' };
  })();

  async function roll() {
    setRolling(true);
    setError(null);
    try {
      const r = await api<{ roll: Roll }>('POST', '/api/teamdice/roll', { room: me.room, token: me.token, character: character.trim(), ...plan.body });
      mine.current.add(r.roll.id);
      setRolls((all) => (all.some((x) => x.id === r.roll.id) ? all : [...all, r.roll]));
    } catch (e) {
      const code = e instanceof ApiError ? e.code : 'default';
      if (code === 'unknown_member' || code === 'no_room') lost.current();
      else setError(err(code));
    } finally {
      setRolling(false);
    }
  }

  function clear() {
    if (system === 'free') {
      setCounts({});
      setModifier('');
    } else if (system === 'graal') setGraal({ archetype: 1, grail: 0, windSix: false });
    else if (system === 'coc7') setCoc({ value: '50', bonus: 0 });
    else setMage({ attribute: 2, ability: 2, modifier: 0, difficulty: 6, specialty: false, explode: false });
  }

  async function copy() {
    const ok = await copyText(roomUrl(me.room));
    setCopied(ok ? 'yes' : 'failed');
    window.setTimeout(() => setCopied('no'), 2500);
  }

  const change = (sides: number, delta: number) =>
    setCounts((c) => {
      const used = DICE.reduce((n, s) => n + (c[s] ?? 0), 0);
      const now = c[sides] ?? 0;
      const next = Math.max(0, now + delta);
      if (delta > 0 && used >= MAX_DICE) return c;
      return { ...c, [sides]: next };
    });

  const time = (at: number) => new Date(at).toLocaleTimeString(lang === 'pl' ? 'pl-PL' : 'en-GB');
  const myself: Who = { character: character.trim(), account: you.account, guest: you.guest };
  const meIndex = members.findIndex((m) => sameWho(m, you));

  return (
    <div className="page wide td">
      <div className="page-head">
        <div>
          <h1>
            {t('td.room')}: {me.room}
          </h1>
          <p className="muted small td-status">
            <span className={`td-dot${online ? ' on' : ''}`} aria-hidden="true" /> {online ? t('td.connected') : t('td.connecting')} · {t('td.rollingAs')} <strong><Name who={myself} /></strong>
          </p>
        </div>
        <div className="btn-row">
          <button type="button" className="btn" onClick={() => void copy()}>
            {copied === 'yes' ? t('td.copied') : t('td.copyLink')}
          </button>
          <Link to="/teamdice" className="btn">
            {t('td.other')}
          </Link>
        </div>
      </div>
      {copied === 'failed' && <p className="msg error" role="alert">{t('td.copyFailed')}</p>}

      <p className="td-here small">
        <span className="muted">{t('td.here')}:</span>{' '}
        {members.map((m, i) => (
          <span key={i} className={`td-who${i === meIndex ? ' me' : ''}`}>
            <Name who={m} />
            {i === meIndex ? ` (${t('td.you')})` : ''}
          </span>
        ))}
      </p>

      <section className="td-strip td-picker" aria-label={t('td.dice')}>
        <div className="td-strip-top">
          <label className="td-field td-character">
            <span>{t('td.character')}</span>
            <input type="text" name="character" maxLength={CHARACTER_MAX} autoComplete="off" value={character} onChange={(e) => typeCharacter(e.target.value)} />
          </label>
          <label className="td-field td-system">
            <span>{t('td.system')}</span>
            <select name="system" value={system} onChange={(e) => pickSystem(e.target.value as System)}>
              {SYSTEMS.map((k) => (
                <option key={k} value={k}>
                  {t(SYSTEM_NAME[k])}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="muted small td-hint">{t('td.characterHint')}</p>

        <div className="td-dice" data-system={system}>
          {system === 'free' &&
            free.map(({ sides, count }) => <Tile key={sides} sides={sides} name={dieName(sides, lang)} label={dieName(sides, lang)} count={count} max={total >= MAX_DICE ? count : MAX_DICE} onChange={(d) => change(sides, d)} />)}
          {system === 'graal' && (
            <>
              <Tile id="archetype" sides={6} name={t('td.graal.archetype')} label={t('td.graal.archetype')} count={graal.archetype} max={10} onChange={(d) => setGraal((g) => ({ ...g, archetype: Math.max(0, Math.min(10, g.archetype + d)) }))} />
              <Tile id="grail" sides={6} variant="grail" name={t('td.graal.grail')} label={t('td.graal.grail')} count={graal.grail} max={10} onChange={(d) => setGraal((g) => ({ ...g, grail: Math.max(0, Math.min(10, g.grail + d)) }))} />
            </>
          )}
          {system === 'coc7' && (
            <>
              <div className="td-die picked static" data-die={100}>
                <span className="td-die-face static">
                  <DieShape sides={100} />
                </span>
                <span className="td-die-label">{dieName(100, lang)}</span>
              </div>
              <label className="td-field">
                <span>{t('td.coc.value')}</span>
                <input type="text" inputMode="numeric" name="target" maxLength={3} autoComplete="off" value={coc.value} onChange={(e) => setCoc((c) => ({ ...c, value: e.target.value.replace(/[^0-9]/g, '') }))} />
              </label>
              <div className="td-field">
                <span>{t('td.coc.bonus')}</span>
                <div className="td-seg" role="group" aria-label={t('td.coc.bonus')}>
                  {[-2, -1, 0, 1, 2].map((b) => (
                    <button key={b} type="button" className={`td-seg-btn${coc.bonus === b ? ' on' : ''}`} aria-pressed={coc.bonus === b} data-bonus={b} onClick={() => setCoc((c) => ({ ...c, bonus: b }))}>
                      {b > 0 ? `+${b}` : b < 0 ? `−${-b}` : '0'}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
          {system === 'mage' && (
            <>
              <Tile id="attribute" sides={10} name={t('td.mage.attribute')} label={t('td.mage.attribute')} count={mage.attribute} max={10} onChange={(d) => setMage((m) => ({ ...m, attribute: Math.max(0, Math.min(10, m.attribute + d)) }))} />
              <Tile id="ability" sides={10} name={t('td.mage.ability')} label={t('td.mage.ability')} count={mage.ability} max={10} onChange={(d) => setMage((m) => ({ ...m, ability: Math.max(0, Math.min(10, m.ability + d)), specialty: m.ability + d >= 4 ? m.specialty : false }))} />
              <Stepper id="modifier" label={t('td.mage.modifier')} value={mage.modifier} min={-10} max={10} onChange={(v) => setMage((m) => ({ ...m, modifier: v }))} />
              <Stepper id="difficulty" label={t('td.mage.difficulty')} value={mage.difficulty} min={2} max={10} onChange={(v) => setMage((m) => ({ ...m, difficulty: v }))} />
              <div className="td-checks">
                <label className="td-check">
                  <input type="checkbox" name="specialty" checked={mage.specialty} disabled={mage.ability < 4} onChange={(e) => setMage((m) => ({ ...m, specialty: e.target.checked }))} /> {t('td.mage.specialty')}
                </label>
                <label className="td-check">
                  <input type="checkbox" name="explode" checked={mage.explode} onChange={(e) => setMage((m) => ({ ...m, explode: e.target.checked }))} /> {t('td.mage.explode')}
                </label>
              </div>
            </>
          )}
        </div>

        {system === 'free' && (
          <label className="td-field td-mod">
            <span>{t('td.modifier')}</span>
            <input type="text" inputMode="numeric" name="modifier" maxLength={4} autoComplete="off" value={modifier} onChange={(e) => setModifier(e.target.value.replace(/[^0-9+-]/g, ''))} />
          </label>
        )}
        {system === 'graal' && (
          <label className="td-check">
            <input type="checkbox" name="windSix" checked={graal.windSix} onChange={(e) => setGraal((g) => ({ ...g, windSix: e.target.checked }))} /> {t('td.graal.windSix')}
          </label>
        )}

        <div className="td-strip-bottom">
          <p className="td-will" aria-live="polite">
            {plan.ready && plan.will !== '' ? (
              <>
                <span className="muted">{t('td.willRoll')}</span> <strong>{plan.will}</strong>
              </>
            ) : (
              <span className="muted">{t('td.pick')}</span>
            )}
          </p>
          <div className="btn-row">
            <button type="button" className="btn primary td-rollbtn" disabled={!plan.ready || rolling} onClick={() => void roll()}>
              {t('td.roll')}
            </button>
            <button type="button" className="btn" onClick={clear}>
              {t('td.clear')}
            </button>
          </div>
        </div>
        {error && <p className="msg error" role="alert">{error}</p>}
      </section>

      <section className="td-history" aria-label={t('td.history')}>
        <h2>
          {t('td.history')}
          <Hint text={t('td.memory')} />
        </h2>
        {rolls.length === 0 ? (
          <p className="muted">{t('td.empty')}</p>
        ) : (
          <ol className="td-rolls" role="log">
            {[...rolls].reverse().map((r) => (
              <li key={r.id} className={`td-roll${mine.current.has(r.id) ? ' mine' : ''}`} data-roll={r.id} data-system={r.system}>
                <div className="td-roll-head">
                  <Name who={r} />
                  <span className="muted small">
                    {r.system === 'free' ? '' : `${t(SYSTEM_NAME[r.system])} · `}
                    {time(r.at)}
                  </span>
                </div>
                <RollBody r={r} />
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

/** What a roll came out as, by system. The reading of the dice is the engine's (it is the same code that rolled them). */
function RollBody({ r }: { r: Roll }) {
  const { t, lang } = useI18n();
  if (r.system === 'free') {
    return (
      <div className="td-roll-body">
        <div className="td-groups">
          {r.groups.map((g) => (
            <span key={g.sides} className="td-group">
              <span className="muted small">
                {g.rolls.length}
                {dieName(g.sides, lang)}
              </span>
              {g.rolls.map((v, i) => (
                <span key={i} className={`td-val${v === g.sides ? ' hi' : v === 1 ? ' lo' : ''}`}>
                  {v}
                </span>
              ))}
            </span>
          ))}
          {r.modifier !== 0 && <span className="td-group td-modifier">{r.modifier > 0 ? `+${r.modifier}` : `−${Math.abs(r.modifier)}`}</span>}
        </div>
        <div className="td-total" title={t('td.total')}>
          {r.total}
        </div>
      </div>
    );
  }
  if (r.system === 'graal') {
    const d = r.result;
    const tone = d.outcome === 'major' ? 'critical' : d.outcome === 'minor' ? 'good' : d.outcome === 'complication' ? 'warn' : 'fumble';
    return (
      <div className="td-roll-body">
        <div className="td-groups">
          <span className="td-group">
            <span className="muted small">
              {d.dice.length}
              {dieName(6, lang)}
            </span>
            {d.dice.map((x, i) => (
              <span key={i} className={`td-val${x.graal ? ' grail' : ''}${x.cancelled ? ' cancelled' : ''}${x.doom ? ' lo' : x.value === 6 && !x.cancelled ? ' hi' : ''}`} title={x.cancelled ? t('td.graal.cancelled') : undefined}>
                {x.value}
              </span>
            ))}
          </span>
          {d.windRises && <span className="td-wind">{t('td.graal.wind')}</span>}
        </div>
        <div className={`td-result tone-${tone}`} data-outcome={d.outcome}>
          <div className="td-total">{d.value}</div>
          <div className="td-outcome">{t(GRAAL_OUTCOME[d.outcome])}</div>
        </div>
      </div>
    );
  }
  const text = describeRoll(r.result, lang);
  if (r.system === 'coc7') {
    const d = r.result;
    return (
      <div className="td-roll-body">
        <div className="td-groups">
          <span className="td-group">
            <span className="muted small">{dieName(100, lang)}</span>
            <span className="td-val big">{d.roll}</span>
            <span className="muted small">/ {d.target}</span>
          </span>
          {text.detail !== '' && <span className="muted small">{text.detail}</span>}
        </div>
        <div className={`td-result tone-${text.tone}`}>
          <div className="td-outcome">{text.headline.replace(/^\d+\/\d+ – /, '')}</div>
        </div>
      </div>
    );
  }
  const d = r.result;
  return (
    <div className="td-roll-body">
      <div className="td-groups">
        <span className="td-group">
          <span className="muted small">
            {d.dice.length}
            {dieName(10, lang)}
          </span>
          {d.dice.map((x, i) => (
            <span key={i} className={`td-val${x.value >= d.difficulty || x.value === 10 ? ' hi' : x.value === 1 ? ' lo' : ''}`}>
              {x.reroll ? '↻' : ''}
              {x.value}
            </span>
          ))}
        </span>
        <span className="muted small">
          {t('td.mage.difficulty')} {d.difficulty}
        </span>
      </div>
      <div className={`td-result tone-${text.tone}`}>
        <div className="td-outcome">{text.headline}</div>
      </div>
    </div>
  );
}
