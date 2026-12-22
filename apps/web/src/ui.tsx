import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { api, ApiError, type PersonRole, type Person, type SessionItem, type SessionStatus } from './api';
import { useAuth } from './auth';
import { fmtDate, fmtDuration, tileParts } from './dates';
import { useI18n, type TKey } from './i18n';
import { Link, useLocation } from './router';

/** Loads `path` (null = do not load) and again whenever it changes or `reload()` is called. */
export function useFetch<T>(path: string | null) {
  const { err } = useI18n();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (path === null) return;
    let live = true;
    api<T>('GET', path).then(
      (d) => {
        if (live) {
          setData(d);
          setError(null);
        }
      },
      (e) => {
        if (live) setError(err(e instanceof ApiError ? e.code : 'default'));
      },
    );
    return () => {
      live = false;
    };
    // `err` changes with the language; the data does not
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, tick]);

  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { data, error, reload, setData };
}

/** Only a path inside the app is a valid place to go back to. */
export function safeBack(value: string | null, fallback: string): string {
  return value && value.startsWith('/') && !value.startsWith('//') ? value : fallback;
}

export const useCurrentPath = (): string => useLocation();

export function StatusBadge({ status }: { status: SessionStatus }) {
  const { t } = useI18n();
  return <span className={`badge st-${status}`}>{t(`status.${status}` as TKey)}</span>;
}

/**
 * A small "?" with an explanation in a bubble, for what does not have to stay on the page once the interface is known. It opens on hover
 * and on keyboard focus (a tap focuses it on a phone). The text is plain; blank lines in it make paragraphs. Put it next to a heading
 * or a label. The bubble is moved sideways when it would leave the window.
 */
export function Hint({ text }: { text: string | string[] }) {
  const joined = Array.isArray(text) ? text.filter(Boolean).join('\n\n') : text;
  function place(el: HTMLElement) {
    const width = Math.min(352, window.innerWidth - 24);
    const left = el.getBoundingClientRect().left;
    const over = left + width - (window.innerWidth - 12);
    el.style.setProperty('--hint-x', over > 0 ? `${-over}px` : '0px');
  }
  return (
    <span
      className="hint-btn"
      role="note"
      tabIndex={0}
      aria-label={joined}
      data-hint={joined}
      onMouseEnter={(e) => place(e.currentTarget)}
      onFocus={(e) => place(e.currentTarget)}
    >
      ?
    </span>
  );
}

/** The viewer was away from this session: it stays on their list but does not count in their statistics. */
export function AbsentBadge() {
  const { t } = useI18n();
  return (
    <span className="badge absent" title={t('sessionCards.absentHint')}>
      {t('sessionCards.absent')}
    </span>
  );
}

export function RoleBadge({ role }: { role: PersonRole }) {
  const { t } = useI18n();
  return <span className={`badge ${role}`}>{t(`role.${role}` as TKey)}</span>;
}

/** What a session is called everywhere: "Campaign: Session", only the campaign when the session has no title, only the title for a one-shot. */
export function sessionName(s: { title: string; campaignName: string | null }, oneShot: string): string {
  if (s.campaignName && s.title) return `${s.campaignName}: ${s.title}`;
  return s.campaignName || s.title || oneShot;
}

/**
 * The band of a panel (docs/agent/design-system.md): the title at the left, and at the right a count or a link to another page. Links to
 * other pages always go here, never under a list.
 */
export function Band(props: { id?: string; title: ReactNode; right?: ReactNode }) {
  return (
    <h2 className="ds-band" id={props.id}>
      <span className="ds-band-title">{props.title}</span>
      {props.right !== undefined && <span className="ds-band-right">{props.right}</span>}
    </h2>
  );
}

/**
 * Parts of a line joined by a dot when they fit on one line. When the line wraps, the dot that would start the new line is clipped (the
 * parts carry their dot on their left, inside a margin the box hides), so a dot never starts or ends a line.
 */
export function Meta({ parts, className }: { parts: ReactNode[]; className?: string }) {
  const shown = parts.filter((x) => x !== null && x !== undefined && x !== false && x !== '');
  return (
    <span className={`meta${className ? ` ${className}` : ''}`}>
      <span className="meta-in">
        {shown.map((x, i) => (
          <span className="meta-part" key={i}>
            {x}
          </span>
        ))}
      </span>
    </span>
  );
}

/** A small square date: the month on a strip, the day under it. */
export function DateTile({ date }: { date: string }) {
  const { lang } = useI18n();
  const d = tileParts(date, lang);
  return (
    <span className="date-tile" aria-hidden="true">
      <span className="date-tile-month">{d.month}</span>
      <span className="date-tile-day">{d.day}</span>
    </span>
  );
}

/** One session as a compact row with a date tile (the start page): the name, the weekday, time, system and role, and the actions. */
export function SessionLine({ s, back, actions, aside }: { s: SessionItem; back: string; actions?: ReactNode; aside?: ReactNode }) {
  const { t, lang } = useI18n();
  const name = sessionName(s, t('sessions.oneShot'));
  const when = [tileParts(s.date, lang).weekday, s.time].filter(Boolean).join(' ');
  return (
    <li className={`sline st-${s.status}`}>
      <DateTile date={s.date} />
      <Link to={`/sessions/${s.id}?back=${encodeURIComponent(back)}`} className="sline-main">
        <span className="sr-only">{fmtDate(s.date, lang)} </span>
        <strong>{name}</strong>
        <Meta
          className="small"
          parts={[when, s.systemName, t(`role.${s.myRole}` as TKey), s.absent ? t('sessionCards.absent') : null]}
        />
      </Link>
      {aside && <span className="sline-aside">{aside}</span>}
      {actions}
    </li>
  );
}

/** One session in a list: the date and time, what it was, the system, the role and the status. */
export function SessionRow({ s, back, actions }: { s: SessionItem; back: string; actions?: ReactNode }) {
  const { t, lang } = useI18n();
  const name = sessionName(s, t('sessions.oneShot'));
  return (
    <li className={`session-row st-${s.status}`}>
      <Link to={`/sessions/${s.id}?back=${encodeURIComponent(back)}`} className="session-main">
        <span className="session-date">
          {fmtDate(s.date, lang)}
          {s.time ? ` · ${s.time}` : ''}
        </span>
        <strong>{name}</strong>
        <span className="session-sub small">
          {[
            s.systemName ? <span key="s">{s.systemName}</span> : null,
            s.durationMin !== null ? <span key="d">{fmtDuration(s.durationMin)}</span> : null,
            s.people.length > 0 ? <span key="p">{t('sessions.people', { n: s.people.length + 1 })}</span> : null,
          ]
            .filter(Boolean)
            .flatMap((x, i) => (i === 0 ? [x] : [<span key={`sep${i}`} className="sep" aria-hidden="true">·</span>, x]))}
        </span>
      </Link>
      <span className="session-badges">
        <RoleBadge role={s.myRole} />
        {s.absent && <AbsentBadge />}
        <StatusBadge status={s.status} />
      </span>
      {actions}
    </li>
  );
}

/** A button that asks "sure?" before it does the thing. */
export function DangerButton(props: { label: string; onConfirm(): void | Promise<void>; disabled?: boolean; small?: boolean }) {
  const { t } = useI18n();
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" className={`btn danger${props.small ? ' sm' : ''}`} disabled={props.disabled} onClick={() => setAsking(true)}>
        {props.label}
      </button>
    );
  }
  return (
    <span className="btn-row inline">
      <button
        type="button"
        className={`btn danger${props.small ? ' sm' : ''}`}
        disabled={props.disabled}
        onClick={() => {
          setAsking(false);
          void props.onConfirm();
        }}
      >
        {t('common.confirm')}
      </button>
      <button type="button" className={`btn ghost${props.small ? ' sm' : ''}`} onClick={() => setAsking(false)}>
        {t('common.cancel')}
      </button>
    </span>
  );
}

/** The other people of a session or a campaign, typed in by hand: a name and a role. */
export function PeopleEditor(props: { value: Person[]; onChange(v: Person[]): void; hint?: string }) {
  const { t } = useI18n();
  const set = (i: number, patch: Partial<Person>) => props.onChange(props.value.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  return (
    <div className="people">
      {props.value.map((p, i) => (
        <div className="people-row" key={i}>
          <input
            type="text"
            name={`person-${i}`}
            maxLength={40}
            placeholder={t('session.personName')}
            aria-label={t('session.personName')}
            value={p.name}
            onChange={(e) => set(i, { name: e.target.value })}
          />
          <select name={`person-role-${i}`} aria-label={t('campaign.myRole')} value={p.role} onChange={(e) => set(i, { role: e.target.value as PersonRole })}>
            <option value="player">{t('role.player')}</option>
            <option value="gm">{t('role.gm')}</option>
          </select>
          <button type="button" className="btn ghost sm" aria-label={t('common.remove')} onClick={() => props.onChange(props.value.filter((_, j) => j !== i))}>
            ×
          </button>
        </div>
      ))}
      <div className="btn-row">
        <button type="button" className="btn sm" disabled={props.value.length >= 30} onClick={() => props.onChange([...props.value, { name: '', role: 'player' }])}>
          {t('session.addPerson')}
        </button>
      </div>
      {props.hint && <p className="muted small">{props.hint}</p>}
    </div>
  );
}

/** A picker of the user's own systems, with a small form to add one more. */
export function SystemSelect(props: { value: string; onChange(id: string): void; emptyLabel: string; name?: string }) {
  const { t, err, lang } = useI18n();
  // the games that have sheets here are offered as suggestions: a new account starts with an empty list of its own
  const { systems, catalog, reloadSystems } = useAuth();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function add() {
    setError(null);
    try {
      const r = await api<{ system: { id: string } }>('POST', '/api/systems', { name });
      await reloadSystems();
      props.onChange(r.system.id);
      setName('');
      setAdding(false);
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  return (
    <div className="system-select">
      <div className="btn-row inline">
        <select name={props.name ?? 'system'} value={props.value} onChange={(e) => props.onChange(e.target.value)}>
          <option value="">{props.emptyLabel}</option>
          {systems.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <button type="button" className="btn sm" aria-expanded={adding} onClick={() => setAdding((v) => !v)}>
          {t('session.addSystem')}
        </button>
        {systems.length > 0 && (
          <a className="btn sm" href="/systems" target="_blank" rel="noopener">
            {t('session.manageSystems')}
          </a>
        )}
      </div>
      {adding && (
        <div className="btn-row inline">
          <datalist id="known-systems">
            {catalog.map((s) => (
              <option key={s.id} value={s.name[lang] ?? s.id} />
            ))}
          </datalist>
          <input type="text" name="new-system" list="known-systems" autoComplete="off" maxLength={60} placeholder={t('session.systemPlaceholder')} value={name} onChange={(e) => setName(e.target.value)} />
          <button type="button" className="btn primary sm" disabled={name.trim() === ''} onClick={() => void add()}>
            {t('common.add')}
          </button>
          <button
            type="button"
            className="btn ghost sm"
            onClick={() => {
              setAdding(false);
              setName('');
              setError(null);
            }}
          >
            {t('common.cancel')}
          </button>
        </div>
      )}
      {error && <p className="msg error" role="alert">{error}</p>}
    </div>
  );
}

/** Prev / next under a long list, with where in it the page stands ("26–50 of 170"). Nothing when everything fits on one page. */
export function Pager({ page, size, total, onPage }: { page: number; size: number; total: number; onPage: (p: number) => void }) {
  const { t } = useI18n();
  const pages = Math.max(1, Math.ceil(total / size));
  if (pages <= 1) return null;
  const from = (page - 1) * size + 1;
  const to = Math.min(total, page * size);
  return (
    <nav className="pager" aria-label={t('pager.label')}>
      <button type="button" className="btn sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        {t('pager.prev')}
      </button>
      <span className="pager-at muted">{t('pager.range', { from, to, n: total })}</span>
      <button type="button" className="btn sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        {t('pager.next')}
      </button>
    </nav>
  );
}
