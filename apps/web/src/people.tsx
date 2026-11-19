import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { useI18n } from './i18n';

/**
 * The building blocks of every list of people (the accounts of a campaign, of a session, the sign-ups): a round picture, one row with the
 * person and what they bring, and a menu of the things that can be done with them. One look everywhere, so that a new list is made
 * of these and not of its own buttons.
 */

/** One or two letters from a name: two words give the first letters of both, one word its first letter; a name with no letters gives "?". */
export function initials(name: string): string {
  const words = name.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? [];
  if (words.length === 0) return '?';
  const first = [...words[0]!][0]!;
  const second = words.length > 1 ? [...words[1]!][0]! : '';
  return (first + second).toLocaleUpperCase();
}

/** The address of the picture of an account, with its version so that a new picture is fetched; null when there is none. */
export const accountAvatarUrl = (userId: string, version: string | null | undefined): string | null =>
  version ? `/api/users/${encodeURIComponent(userId)}/avatar?v=${encodeURIComponent(version)}` : null;

/** A round picture; without one, the letters of the name in the same circle. `size` is one of the three sizes of the stylesheet. */
export function Avatar(props: { name: string; src?: string | null; size?: 'sm' | 'md' | 'lg' }) {
  const size = props.size ?? 'md';
  if (props.src) return <img className={`avatar ${size}`} src={props.src} alt="" />;
  return (
    <span className={`avatar ${size}`} aria-hidden="true">
      {initials(props.name)}
    </span>
  );
}

export interface MenuAction {
  /** Goes to `data-action`, for the tests. */
  id: string;
  label: string;
  onSelect(): void | Promise<void>;
  /** A thing that takes something away: asked twice, the second time with this text. */
  confirm?: string;
  danger?: boolean;
}

/** The "⋯" button of a row and the list it opens: Escape and a click outside close it, the arrows move, a dangerous item asks once more. */
export function ActionMenu(props: { label: string; actions: MenuAction[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    setAsking(null);
    wrap.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const away = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  if (props.actions.length === 0) return null;

  const arrows = (e: ReactKeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = [...(wrap.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    items[(at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
    e.preventDefault();
  };

  function pick(a: MenuAction) {
    if (a.confirm && asking !== a.id) {
      setAsking(a.id);
      return;
    }
    setOpen(false);
    void a.onSelect();
  }

  return (
    <div className="row-menu" ref={wrap}>
      <button type="button" ref={trigger} className="row-menu-btn" aria-label={props.label} title={props.label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      {open && (
        <div className="menu" role="menu" onKeyDown={arrows}>
          {props.actions.map((a) => (
            <button key={a.id} type="button" role="menuitem" data-action={a.id} className={`menu-item${a.danger ? ' danger' : ''}${asking === a.id ? ' asking' : ''}`} onClick={() => pick(a)}>
              {asking === a.id ? (a.confirm ?? t('common.confirm')) : a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * One person in a list: the picture, the name with its badges, a second line (the character, the date of a sign-up), the menu of actions
 * at the right, and, under it all, whatever the row needs to ask or say (`below`).
 */
export function PersonRow(props: {
  name: string;
  /** What the letters of the circle are made of when the name shown is a stand-in ("no name"): the real name, which may be empty. */
  avatarName?: string;
  /** The picture of the character in the row, when it has one: it wins over the picture of the account, which wins over the letters. */
  characterSrc?: string | null;
  /** The picture of the account (`accountAvatarUrl`): shown when the person has one and the row has no character picture. */
  accountSrc?: string | null;
  /** After the name: "(you)", the role, a mark of absence. */
  badges?: ReactNode;
  /** The second line. */
  sub?: ReactNode;
  /** A control that belongs to the row and is used often (the picker of one's own character): at the right edge, before the menu. */
  aside?: ReactNode;
  actions?: MenuAction[];
  menuLabel?: string;
  below?: ReactNode;
  absent?: boolean;
  attrs?: Record<string, string | undefined>;
}) {
  const { t } = useI18n();
  return (
    <li className={`person${props.absent ? ' is-absent' : ''}`} {...props.attrs}>
      <Avatar name={props.avatarName ?? props.name} src={props.characterSrc ?? props.accountSrc} />
      <div className="person-main">
        <div className="person-name">
          <strong>{props.name}</strong>
          {props.badges}
        </div>
        {props.sub && <div className="person-sub">{props.sub}</div>}
      </div>
      {(props.aside || (props.actions && props.actions.length > 0)) && (
        <div className="person-end">
          {props.aside}
          {props.actions && props.actions.length > 0 && <ActionMenu label={props.menuLabel ?? t('people.actions')} actions={props.actions} />}
        </div>
      )}
      {props.below && <div className="person-below">{props.below}</div>}
    </li>
  );
}

/** A character in the second line of a row: its name, a link when it may be opened. The picture is the one of the row. */
export function CharacterTag(props: { name: string; link?: ReactNode; note?: ReactNode }) {
  return (
    <span className="char-tag">
      {props.link ?? <span>{props.name}</span>}
      {props.note}
    </span>
  );
}
