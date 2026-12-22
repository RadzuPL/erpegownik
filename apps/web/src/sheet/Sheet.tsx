import { createContext, Fragment, useCallback, useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  CardEvaluator,
  iavPointsUsed,
  fifthOf,
  formatValue,
  GHOST_ACTIONS,
  GHOST_KINDS,
  ghostFor,
  ghostKey,
  ghostKeys,
  halfOf,
  HEALTH_MARKS,
  HEALTH_STATES,
  healthBoxes,
  MAX_TEMP_DOTS,
  parseSettings,
  parseSupplyDice,
  nameKey,
  tempKey,
  usedKey,
  withDamageBonus,
  xpPrice,
  xpTraits,
  advancementAward,
  regenerationKinds,
  settleRegeneration,
  spendAdvancement,
  type AfterlifeField,
  type CardSettings,
  type DotsField,
  type GhostKind,
  type Field,
  type HealthField,
  type Labels,
  type Locale,
  type LevelsField,
  type NumberField,
  type Section,
  type SkillField,
  type TableField,
  type Template,
  type TugField,
  type Val,
  type Values,
  IA_CRITICAL_MAX,
} from '@chronomancer/engine';
import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';
import { api, ApiError, type LoadedTemplate } from '../api';
import { Area } from '../area';
import { Hint, Meta } from '../ui';
import { useAuth } from '../auth';
import { useI18n, type TKey } from '../i18n';
import { useCssHeight } from '../measure';
import { navigate } from '../router';
import { AvatarPicker, avatarUrl } from './avatar';
import { NotesPanel } from './notes';
import { nameOf, tip, TipLayer } from './tips';
import type { FoCtl } from './fallout';
import type { IaCtl, IavCtl } from './ironangels';
import { CardSettingsPanel, DevelopmentPanel, DiceButton, DiceCountButton, GraalButton, KeplerButton, RollBar, RollButton, useDevelopment, useRolls, type DevCtl, type KeplerCtl, type LogCampaign, type MageCtl, type ObscureCtl, type RollCtl, type YearZeroCtl } from './rolls';

type Row = Record<string, unknown>;
type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error' | 'conflict';

interface SheetApi {
  ev: CardEvaluator;
  values: Values;
  labels: Labels;
  lang: Locale;
  t(key: TKey, params?: Record<string, string | number>): string;
  L(key: string): string;
  /** The full name with the abbreviation: "Siła (S)"; just the label when there is no full name. */
  name(id: string): string;
  set(id: string, value: unknown): void;
  /** The template of the card: part of where a text area is, so that its height is remembered per system. */
  tpl: string;
  /** The card is somebody else's (an administrator or a GM looks at it): nothing can be changed. */
  readOnly: boolean;
  /** The name of the owner's account: what the "Player" field shows until something is typed in it. */
  ownerName: string;
  /** Null when the sheet has no rolls. */
  rolls: RollCtl | null;
  /** How the sheet rolls (the template's `roll`): a number field with `roll: true` rolls a Graal test on a `graal` sheet, a percentile test otherwise. */
  rollKind?: Template['roll'];
  /** The template's `percentileRules` (`dg`: Delta Green). */
  percentileRules?: Template['percentileRules'];
  /** The development phase; null when no skill of the sheet has a tick box. */
  dev: DevCtl | null;
  /** The values as the server last gave them (when the sheet was opened, or reloaded after a conflict): the dots of a `grow` field that were saved then cannot be taken back. */
  loaded: Values;
  /** The padlock of the dots that only grow (Kepler): while it is shut no such dot can be changed at all, so that nothing is bought by a slip of the finger. Null when the sheet has none or cannot be changed. */
  dotLock: { locked: boolean; toggle(): void } | null;
}

const SheetCtx = createContext<SheetApi | null>(null);

function useSheet(): SheetApi {
  const v = useContext(SheetCtx);
  if (!v) throw new Error('SheetCtx missing');
  return v;
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');


/** A column drawn as text (left aligned, as wide as it is): text, pick and list columns, and a number column that asks for `align: "left"`. */
function isTextColumn(c: { type: string; align?: string }): boolean {
  return c.type === 'text' || c.type === 'textarea' || c.type === 'select' || c.type === 'choice' || c.type === 'supply' || c.align === 'left';
}

/** An id for a table row: 10 characters from the browser's own randomness. */
function newRowId(): string {
  const b = new Uint8Array(8);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(36).padStart(2, '0')).join('').slice(0, 10);
}

/** What a public link brings besides the values: how it was made and the system's names (a visitor cannot read the catalog). */
interface SharedInfo {
  live: boolean;
  takenAt: string | null;
  system: { name: Record<string, string>; variant: Record<string, string> } | null;
}

/**
 * The sheet. With `id` it is a sheet of the signed-in person (their own, or somebody else's that they may read); with `token` it is the
 * sheet behind a public link (`/v/<token>`): the same page as a GM sees, read only, with no notes, no settings and no rolls.
 */
export function Sheet(props: { id: string; token?: undefined } | { id?: undefined; token: string }) {
  const token = props.token;
  const id = props.id ?? token!;
  const { t, err, lang, date } = useI18n();
  const { catalog: systems } = useAuth();

  const [loaded, setLoaded] = useState<LoadedTemplate | null>(null);
  const [missing, setMissing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [templateId, setTemplateId] = useState('');
  const [values, setValues] = useState<Values>({});
  const [status, setStatus] = useState<SaveStatus>('saved');
  const [settings, setSettings] = useState<CardSettings>(() => parseSettings(undefined));
  const [avatarVersion, setAvatarVersion] = useState<string | null>(null);
  /** The campaigns this card is put in (the owner only): the ones whose log its rolls may go to. */
  const [campaigns, setCampaigns] = useState<LogCampaign[]>([]);
  /** The numbers of the last change of the settings and of the picture that this window knows of (the server refuses an older one). */
  const [settingsRev, setSettingsRev] = useState<number | undefined>(undefined);
  const [avatarRev, setAvatarRev] = useState<number | undefined>(undefined);
  const [access, setAccess] = useState<'owner' | 'editor' | 'admin' | 'gm' | 'member' | 'shared'>(token ? 'shared' : 'owner');
  const [sharedInfo, setSharedInfo] = useState<SharedInfo | null>(null);
  const [owner, setOwner] = useState<{ displayName: string; email?: string }>({ displayName: '' });
  const [sharedIn, setSharedIn] = useState<string[]>([]);
  // An editor is a member of a campaign whose game master put the card in as the shared card of its kind: they change its values like its
  // owner, and nothing else of it (the notes, the settings, the picture and the rolls that are posted stay with the owner).
  const ownsCard = access === 'owner';
  const readOnly = access !== 'owner' && access !== 'editor';
  const readOnlyRef = useRef(false);
  readOnlyRef.current = readOnly;

  const valuesRef = useRef<Values>({});
  /** What the server last gave: a copy that this window's own changes do not touch. */
  const loadedRef = useRef<Values>({});
  const dirty = useRef(false);
  const saving = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  /** The number of the last save of this card that this window knows of; the server refuses a save that names an older one. */
  const revRef = useRef<number | undefined>(undefined);
  /** True while the server holds a newer version than this window: autosave stops until the player chooses. */
  const conflict = useRef(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (token) {
          const c = await api<{ character: { templateId: string; values: Values; avatarVersion: string | null; live: boolean; takenAt: string | null } } & LoadedTemplate & { system: SharedInfo['system'] }>('GET', `/api/shared/${encodeURIComponent(token)}`);
          if (!alive) return;
          valuesRef.current = c.character.values ?? {};
          loadedRef.current = valuesRef.current;
          setValues(valuesRef.current);
          setAvatarVersion(c.character.avatarVersion);
          setSharedInfo({ live: c.character.live, takenAt: c.character.takenAt, system: c.system });
          setTemplateId(c.character.templateId);
          setLoaded({ template: c.template, labels: c.labels });
          return;
        }
        const c = await api<{ character: { templateId: string; values: Values; rev?: number; settings?: unknown; avatarVersion?: string | null; settingsRev?: number; avatarRev?: number; access?: 'owner' | 'editor' | 'admin' | 'gm' | 'member'; sharedIn?: string[]; owner?: { displayName: string; email?: string } } }>('GET', `/api/characters/${id}`);
        const tpl = await api<LoadedTemplate>('GET', `/api/templates/${c.character.templateId}`);
        if (!alive) return;
        revRef.current = c.character.rev;
        valuesRef.current = c.character.values ?? {};
        loadedRef.current = valuesRef.current;
        setValues(valuesRef.current);
        setSettings(parseSettings(c.character.settings));
        setAvatarVersion(c.character.avatarVersion ?? null);
        setSettingsRev(c.character.settingsRev);
        setAvatarRev(c.character.avatarRev);
        setAccess(c.character.access ?? 'owner');
        setOwner(c.character.owner ?? { displayName: '' });
        setSharedIn(c.character.sharedIn ?? []);
        readOnlyRef.current = c.character.access !== undefined && c.character.access !== 'owner' && c.character.access !== 'editor';
        setTemplateId(c.character.templateId);
        // a fellow player reads the basics only: the sections the template marks `public`
        setLoaded(c.character.access === 'member' ? { ...tpl, template: { ...tpl.template, sections: tpl.template.sections.filter((sec) => sec.public) } } : tpl);
      } catch (e) {
        if (!alive) return;
        if (e instanceof ApiError && e.status === 404) setMissing(true);
        else setLoadError(err(e instanceof ApiError ? e.code : 'default'));
      }
    })();
    return () => {
      alive = false;
    };
  }, [id, token]);

  const flush = useCallback(async (): Promise<void> => {
    window.clearTimeout(timer.current);
    if (!dirty.current || saving.current || conflict.current) return;
    saving.current = true;
    dirty.current = false;
    setStatus('saving');
    try {
      const saved = await api<{ rev?: number }>('PUT', `/api/characters/${id}`, { values: valuesRef.current, rev: revRef.current });
      revRef.current = saved?.rev ?? revRef.current;
      setStatus(dirty.current ? 'dirty' : 'saved');
    } catch (e) {
      dirty.current = true;
      if (e instanceof ApiError && e.status === 409 && e.code === 'card_changed') {
        // saved from another window or device since this one loaded: nothing was written, the player decides
        conflict.current = true;
        window.clearTimeout(timer.current);
        setStatus('conflict');
        saving.current = false;
        return;
      }
      setStatus('error');
      const retryable = !(e instanceof ApiError) || e.status === 0 || e.status >= 500;
      if (retryable) timer.current = window.setTimeout(() => void flushRef.current(), 5000);
      saving.current = false;
      return;
    }
    saving.current = false;
    if (dirty.current) timer.current = window.setTimeout(() => void flushRef.current(), 300);
  }, [id]);

  const flushRef = useRef(flush);
  flushRef.current = flush;

  /**
   * The settings and the picture were changed from another window or device since this one saw them: nothing was written,
   * so this takes the saved ones (the values of the sheet have their own conflict, above) and the player may change them again.
   */
  const reloadExtras = useCallback(async (): Promise<void> => {
    try {
      const c = await api<{ character: { settings?: unknown; avatarVersion?: string | null; settingsRev?: number; avatarRev?: number } }>('GET', `/api/characters/${id}`);
      setSettings(parseSettings(c.character.settings));
      setSettingsRev(c.character.settingsRev);
      setAvatarVersion(c.character.avatarVersion ?? null);
      setAvatarRev(c.character.avatarRev);
      const l = await api<{ campaigns: LogCampaign[] }>('GET', `/api/characters/${id}/log-campaigns`);
      setCampaigns(l.campaigns);
    } catch {
      /* the answer did not come: the old state stays, the message says it was not saved */
    }
  }, [id]);

  /** Ends a conflict: take the saved version (this window's changes are dropped) or save this window's version over it. */
  const resolveConflict = useCallback(
    async (keepMine: boolean): Promise<void> => {
      try {
        const c = await api<{ character: { values: Values; rev?: number } }>('GET', `/api/characters/${id}`);
        revRef.current = c.character.rev;
        conflict.current = false;
        window.clearTimeout(timer.current);
        if (keepMine) {
          dirty.current = true;
          setStatus('dirty');
          void flushRef.current();
        } else {
          valuesRef.current = c.character.values ?? {};
          loadedRef.current = valuesRef.current;
          setValues(valuesRef.current);
          dirty.current = false;
          setStatus('saved');
        }
      } catch {
        // the answer did not come: the conflict stays, the buttons stay
      }
    },
    [id],
  );

  useEffect(() => {
    const onHide = () => {
      if (!dirty.current || conflict.current) return;
      // While a save is on its way the number is about to change, so a last save made as the page closes goes without it
      // (the last one wins) rather than being refused and lost.
      const rev = saving.current ? undefined : revRef.current;
      void api('PUT', `/api/characters/${id}`, { values: valuesRef.current, rev }, true).catch(() => undefined);
    };
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      void flushRef.current();
    };
  }, [id]);

  const update = useCallback((next: Values) => {
    valuesRef.current = next;
    setValues(next);
    dirty.current = true;
    setStatus('dirty');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flushRef.current(), 800);
  }, []);

  const set = useCallback(
    (fid: string, value: unknown) => {
      if (readOnlyRef.current) return; // somebody else's card: nothing is changed, nothing is saved
      const next: Values = { ...valuesRef.current };
      const empty =
        value === undefined || value === '' || value === false || (Array.isArray(value) && value.length === 0);
      if (empty) delete next[fid];
      else next[fid] = value;
      update(next);
    },
    [update],
  );

  const template: Template | null = loaded?.template ?? null;
  const ev = useMemo(() => (template ? new CardEvaluator(template, values) : null), [template, values]);
  const labels: Labels = loaded?.labels[lang] ?? {};

  // The campaigns are asked for apart from the card: only its owner may, and a failing answer must not look like a sign-out
  useEffect(() => {
    if (token || access !== 'owner') return;
    let alive = true;
    api<{ campaigns: LogCampaign[] }>('GET', `/api/characters/${id}/log-campaigns`).then(
      (l) => alive && setCampaigns(l.campaigns),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [id, token, access]);

  const rolls = useRolls(id, settings, lang, err, campaigns, loaded?.template.percentileRules);
  // The padlock of the dots that only grow: shut whenever the sheet is opened
  const [dotsLocked, setDotsLocked] = useState(true);
  const hasGrow = useMemo(() => Boolean(template?.sections.some((sec) => sec.fields.some((f) => f.type === 'dots' && f.grow))), [template]);
  const devSkills = useMemo(
    () => (template ? template.sections.flatMap((s) => s.fields).filter((f): f is SkillField & { type: 'skill' } => f.type === 'skill' && f.mark === true) : []),
    [template],
  );
  const dev = useDevelopment({ ev, values, L: (key: string) => labels[key] ?? key, set }, devSkills, rolls);

  const api_: SheetApi | null = useMemo(
    () =>
      ev
        ? { ev, values, labels, lang, t, tpl: templateId, L: (key: string) => labels[key] ?? key, name: (id: string) => nameOf(labels, id), set, readOnly, ownerName: owner.displayName, rolls: template?.roll && ownsCard ? rolls : null, rollKind: template?.roll, percentileRules: template?.percentileRules, dev: devSkills.length > 0 && ownsCard ? dev : null, loaded: loadedRef.current, dotLock: hasGrow && ownsCard && !readOnly ? { locked: dotsLocked, toggle: () => setDotsLocked((v) => !v) } : null }
        : null,
    [ev, values, labels, lang, t, templateId, set, rolls, template, dev, devSkills, readOnly, ownsCard, owner.displayName, hasGrow, dotsLocked],
  );

  const name = str(values['name']).trim();
  const pictureSrc = token ? (avatarVersion ? `/api/shared/${encodeURIComponent(token)}/avatar?v=${encodeURIComponent(avatarVersion)}` : null) : avatarUrl(id, avatarVersion);
  useEffect(() => {
    document.title = `${name || t('sheet.untitled')} – Erpegownik`;
    return () => {
      document.title = 'Erpegownik';
    };
  }, [name, t]);

  if (missing) return <div className="center muted">{token ? t('shared.notFound') : t('common.notFound')}</div>;
  if (loadError) return <p className="msg error">{loadError}</p>;
  if (!loaded || !template || !api_) return <div className="center muted">{t('common.loading')}</div>;

  let variantLabel = templateId;
  if (sharedInfo?.system) variantLabel = `${sharedInfo.system.name[lang] ?? ''} · ${sharedInfo.system.variant[lang] ?? ''}`;
  else for (const s of systems) {
    const v = s.variants.find((x) => x.templateId === templateId);
    if (v) variantLabel = `${s.name[lang] ?? s.id} · ${v.name[lang] ?? v.id}`;
  }

  const statusText: Record<SaveStatus, TKey> = {
    saved: 'sheet.saved',
    dirty: 'sheet.dirty',
    saving: 'sheet.saving',
    error: 'sheet.error',
    conflict: 'sheet.statusConflict',
  };

  // The identity card opens the left column of the sheet (docs/agent/design-system.md): the picture, the name, the system and whether the
  // sheet is saved. Printing lives on the Settings tab; the way back is the menu of the app.
  const identity = (
    <div className="sheet-id">
      <div className="sheet-id-top">
        {!ownsCard ? (
          pictureSrc && <img className="avatar-static" src={pictureSrc} alt="" />
        ) : (
          <AvatarPicker
            cardId={id}
            version={avatarVersion}
            rev={avatarRev}
            onChange={(version, rev) => {
              setAvatarVersion(version);
              setAvatarRev(rev);
            }}
            onConflict={reloadExtras}
          />
        )}
        <div className="sheet-title">
          <strong>{name || t('sheet.untitled')}</strong>
        </div>
      </div>
      <div className="sheet-id-foot">
        <Meta className="sheet-variant" parts={variantLabel.split(' · ')} />
        {!token && (
          <span className={`save ${status}`} role="status" aria-live="polite">
            {t(statusText[status])}
          </span>
        )}
      </div>
    </div>
  );

  return (
    <SheetCtx.Provider value={api_}>
      <div className="sheet">
        {status === 'conflict' && (
          <div className="msg warn conflict-note" role="alert">
            <p>{t('sheet.conflict')}</p>
            <div className="btn-row">
              <button type="button" className="btn sm" onClick={() => void resolveConflict(false)}>
                {t('sheet.conflictLoad')}
              </button>
              <button type="button" className="btn primary sm" onClick={() => void resolveConflict(true)}>
                {t('sheet.conflictKeep')}
              </button>
            </div>
          </div>
        )}
        {access === 'owner' && sharedIn.length > 0 && (
          <p className="readonly-note shared-note" role="note" data-shared-owner>
            {t('sheet.sharedOwnerNote', { campaigns: sharedIn.join(', ') })}
          </p>
        )}
        {access === 'editor' && (
          <p className="readonly-note shared-note" role="note">
            {t('sheet.sharedNote', { player: owner.displayName || t('campaign.noName') })}
          </p>
        )}
        {readOnly && (
          <p className="readonly-note" role="note">
            {token
              ? sharedInfo?.live
                ? t('sheet.readonlyLive')
                : t('sheet.readonlySnapshot', { date: sharedInfo?.takenAt ? date(sharedInfo.takenAt) : '' })
              : t(access === 'admin' ? 'sheet.readonlyAdmin' : 'sheet.readonlyGm', { player: owner.displayName || t('campaign.noName'), email: owner.email ?? '' })}
          </p>
        )}
        <SheetTabs
          template={template}
          characterId={id}
          settings={settings}
          settingsRev={settingsRev}
          campaigns={campaigns}
          onSettings={(s, rev) => {
            setSettings(s);
            setSettingsRev(rev);
          }}
          onSettingsConflict={reloadExtras}
          avatar={pictureSrc} readOnly={readOnly} ownsCard={ownsCard} identity={identity} printHref={token ? null : `/c/${encodeURIComponent(id)}/print`} />
      </div>
    </SheetCtx.Provider>
  );
}

interface TabDef {
  id: string;
  sections: Section[];
}

/** Sections that share a `tab` form one tab; a section without `tab` is a tab of its own. */
function tabsOf(sections: Section[]): TabDef[] {
  const out: TabDef[] = [];
  for (const sec of sections) {
    const id = sec.tab ?? sec.id;
    const tab = out.find((x) => x.id === id);
    if (tab) tab.sections.push(sec);
    else out.push({ id, sections: [sec] });
  }
  return out;
}

const hashTab = () => {
  try {
    return decodeURIComponent(window.location.hash.slice(1));
  } catch {
    return '';
  }
};

/** One tab visible at a time. The open tab is kept in the URL hash, so a reload (or a shared link) returns to it. */
const SETTINGS_TAB = 'settings';
/** On a phone the left column's sections are a tab of their own, the first one (they would otherwise push the tabs a screen down). */
const SIDE_TAB = '_side';
const NARROW = '(max-width: 900px)';

/** Whether the screen is as narrow as a phone; follows a rotation or a resized window. */
function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => typeof matchMedia === 'function' && matchMedia(NARROW).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const m = matchMedia(NARROW);
    const on = () => setNarrow(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return narrow;
}
const NOTES_TAB = 'session_notes';

function SheetTabs(props: {
  template: Template;
  characterId: string;
  settings: CardSettings;
  settingsRev: number | undefined;
  campaigns: LogCampaign[];
  onSettings(s: CardSettings, rev: number | undefined): void;
  onSettingsConflict(): Promise<void>;
  avatar: string | null;
  readOnly: boolean;
  /** The notes and the settings of a card are its owner's: a view that is read only or edited by a member of a campaign has neither tab. */
  ownsCard: boolean;
  /** The card at the top of the left column: picture, name, system, save state. */
  identity: ReactNode;
  /** Where the printable sheet is (null on a shared link): offered on the Settings tab. */
  printHref: string | null;
}) {
  const { template, characterId, settings, settingsRev, campaigns, onSettings, onSettingsConflict, avatar, readOnly, ownsCard, identity, printHref } = props;
  const s = useSheet();
  // Every card has a last tab with its own settings; it is not part of the template.
  // A section with `when` (the back of an OBSCURE card) exists only while its switch is on: there is no tab, and nothing to look at, before the character is dead.
  const shownKey = template.sections.map((sec) => (!sec.when || s.values[sec.when] === true ? '1' : '0')).join('');
  const narrow = useNarrow();
  // `side` sections stay in the left column on every tab, under the identity card (what changes during play: points, Conditions)
  const side = template.sections.filter((sec) => sec.side && (!sec.when || s.values[sec.when] === true));
  const sideTab = narrow && side.length > 0;
  const tabs = useMemo(
    () => [
      ...(sideTab ? [{ id: SIDE_TAB, sections: side }] : []),
      ...tabsOf(template.sections.filter((sec) => !sec.side && (!sec.when || s.values[sec.when] === true))),
      ...(readOnly || !ownsCard ? [] : [{ id: NOTES_TAB, sections: [] as Section[] }, { id: SETTINGS_TAB, sections: [] as Section[] }]),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [template, readOnly, ownsCard, shownKey, sideTab],
  );
  const [wanted, setWanted] = useState(hashTab);
  const navRef = useRef<HTMLElement | null>(null);
  const measureNav = useCssHeight('--nav-h');
  const setNav = (el: HTMLElement | null) => {
    navRef.current = el;
    measureNav(el);
  };
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  // with no tab asked for, the sheet opens on its first own tab, also on a phone where the left column's tab comes first
  const active = tabs.find((x) => x.id === wanted) ?? tabs.find((x) => x.id !== SIDE_TAB) ?? tabs[0]!;

  // Editing the hash by hand (or following a link to another tab of the same card) switches the tab too.
  useEffect(() => {
    const onHash = () => setWanted(hashTab());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const select = (id: string, focus = false) => {
    setWanted(id);
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#${encodeURIComponent(id)}`);
    if (focus) buttons.current[tabs.findIndex((x) => x.id === id)]?.focus();
    // The tab bar stays in view while the page scrolls; a new tab starts at its top, just under the bar.
    window.requestAnimationFrame(() => {
      const nav = navRef.current;
      const panel = document.getElementById('sheet-panel');
      if (!nav || !panel) return;
      const gap = panel.getBoundingClientRect().top - nav.getBoundingClientRect().bottom;
      if (gap < 0) window.scrollBy({ top: gap - 6 });
    });
  };

  const onKey = (e: KeyboardEvent) => {
    const i = tabs.indexOf(active);
    let next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    select(tabs[next]!.id, true);
  };

  // Luck exists on the Call of Cthulhu sheet only; asking for a field that is not there is an error
  const hasLuck = template.sections.some((sec) => sec.fields.some((f) => f.id === 'luck'));
  const luckNow = hasLuck ? s.ev.value('luck') : null;
  // Mroczny Graal: a roll that says the Wind of Corruption rises offers to raise it (the `wind` field, one level, never above its highest)
  const windField = template.roll === 'graal' ? template.sections.flatMap((sec) => sec.fields).find((f) => f.id === 'wind') : undefined;
  const windMax = windField && 'max' in windField && typeof windField.max === 'number' ? windField.max : 6;
  const windNow = windField ? s.ev.value('wind') : null;
  const windCtl = windField
    ? { now: typeof windNow === 'number' ? windNow : null, max: windMax, raise: () => typeof windNow === 'number' && s.set('wind', Math.min(windMax, windNow + 1)) }
    : undefined;
  const yz = template.roll === 'yearzero' ? yearZeroCtl(template, s) : undefined;
  const ob = template.roll === 'obscure' ? obscureCtl(template, s) : undefined;
  const kp = template.roll === 'kepler' ? keplerCtl(template, s) : undefined;
  const mg = template.roll === 'pool' ? mageCtl(template, s) : undefined;
  const ia = template.ironangels ? iaCtl(template, s) : undefined;
  const fo = template.fallout ? foCtl(template, s) : undefined;
  const iav = template.ironangelsVehicle ? iavCtl(template, s) : undefined;
  const label = (id: string) => (id === SIDE_TAB ? s.t('sheet.sideTab') : id === SETTINGS_TAB ? s.t('sheet.settings') : id === NOTES_TAB ? s.t('sheet.notes') : (s.labels[`tab.${id}`] ?? s.L(`section.${id}`)));

  return (
    <div className={`sheet-frame${s.rolls ? ' with-rolls' : ''}`} data-system={template?.system}>
      <aside className="sheet-side" data-system={template?.system}>
        {identity}
        {side.length > 0 && !sideTab && (
          <fieldset className="sheet-fieldset sheet-side-secs" disabled={readOnly}>
            {side.map((sec) => (
              <SectionView key={sec.id} sec={sec} showTitle />
            ))}
          </fieldset>
        )}
      </aside>
      <div className="sheet-centre">
      <nav className="sec-nav" ref={setNav} role="tablist" aria-label={s.t('sheet.sections')} onKeyDown={onKey}>
        {tabs.map((tab, i) => (
          <button
            key={tab.id}
            ref={(el: HTMLButtonElement | null) => {
              buttons.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`tab-${tab.id}`}
            aria-selected={tab === active}
            aria-controls="sheet-panel"
            tabIndex={tab === active ? 0 : -1}
            onClick={() => select(tab.id)}
          >
            {label(tab.id)}
          </button>
        ))}
      </nav>
      <div className="sheet-body" data-system={template?.system}>
        <fieldset id="sheet-panel" className="sheet-panel sheet-fieldset" disabled={readOnly} role="tabpanel" aria-labelledby={`tab-${active.id}`} key={active.id}>
          {active.id === NOTES_TAB ? (
            <NotesPanel cardId={characterId} />
          ) : active.id === SETTINGS_TAB ? (
            <>
              {printHref && (
                <section className="sec sec-print">
                  <h2>{s.t('sheet.printTitle')}</h2>
                  <p className="btn-row inline">
                    <a className="btn" href={printHref} target="_blank" rel="noopener">
                      {s.t('sheet.print')}
                    </a>
                  </p>
                </section>
              )}
              <CardSettingsPanel characterId={characterId} settings={settings} rev={settingsRev} onSaved={onSettings} onConflict={onSettingsConflict} campaigns={campaigns} luckRule={template.roll === 'percentile' && !template.percentileRules} poolRules={template.roll === 'pool'} />
            </>
          ) : (
            <>
              {s.dotLock && active.sections.some((sec) => sec.fields.some((f) => f.type === 'dots' && f.grow)) && <DotLockBar />}
              {bandRuns(sectionRows(active.sections)).map((run) => {
                const rows = run.rows.map((row) =>
                  row.length === 1 ? (
                    <SectionView key={row[0]!.id} sec={row[0]!} showTitle={active.sections.length > 1 || !!run.band} />
                  ) : (
                    <div key={row[0]!.id} className="sec-row">
                      <SectionView sec={row[0]!} showTitle />
                      <div className="sec-col">
                        {row.slice(1).map((sec) => (
                          <SectionView key={sec.id} sec={sec} showTitle />
                        ))}
                      </div>
                    </div>
                  ),
                );
                return run.band ? (
                  <div key={run.rows[0]![0]!.id} className="band" data-band={run.band}>
                    <div className="band-label">
                      <span>{s.L(`band.${run.band}`)}</span>
                    </div>
                    <div className="band-body">{rows}</div>
                  </div>
                ) : (
                  <Fragment key={run.rows[0]![0]!.id}>{rows}</Fragment>
                );
              })}
            </>
          )}
        </fieldset>
      </div>
      </div>
        {s.rolls && (
          <div className="sheet-rolls">
          <RollBar
            template={template}
            ev={s.ev}
            labels={s.labels}
            lang={s.lang}
            rolls={s.rolls}
            openSettings={() => select(SETTINGS_TAB)}
            values={s.values}
            onMark={(id) => s.set(usedKey(id), true)}
            luck={typeof luckNow === 'number' ? luckNow : null}
            onSpendLuck={(cost) => typeof luckNow === 'number' && s.set('luck', Math.max(0, luckNow - cost))}
            wind={windCtl}
            dev={s.dev}
            avatar={avatar}
            yz={yz}
            ob={ob}
            kp={kp}
            mg={mg}
            ia={ia}
            iav={iav}
            fo={fo}
          />
          </div>
        )}
      <TipLayer ev={s.ev} labels={s.labels} lang={s.lang} />
    </div>
  );
}

/**
 * What a Year Zero sheet (Tajemnice Pętli, Tajemnice Powodzi) gives the roll bar. The sheet's own ids are the contract: `cond_nervous`,
 * `cond_scared`, `cond_tired`, `cond_hurt` (a die each) and `cond_exhausted`; `luck_now` (the Loop only); `pride` or `shame` with
 * `<id>_used`; the table `scars` with a `used` mark in each row (the Flood). A sheet without one of them just has no such button.
 */
function yearZeroCtl(template: Template, s: SheetApi): YearZeroCtl {
  const has = (id: string) => template.sections.some((sec) => sec.fields.some((f) => f.id === id));
  const box = (id: string) => ({ id, label: s.L(id), ticked: s.values[id] === true });
  const luckNow = has('luck_now') ? s.ev.value('luck_now') : null;
  const boastKind = has('pride') ? 'pride' : has('shame') ? 'shame' : null;
  const rows = Array.isArray(s.values['scars']) ? (s.values['scars'] as Array<Record<string, unknown>>) : [];
  return {
    // Vaesen lists its kinds of Conditions in the template; the Loop and the Flood have the four that count for every roll
    kinds: template.conditions
      ? template.conditions.map((k) => ({ attributes: k.attributes, boxes: k.fields.map(box), exhausted: box(k.exhausted) }))
      : [{ attributes: null, boxes: ['nervous', 'scared', 'tired', 'hurt'].map((c) => box(`cond_${c}`)), exhausted: box('cond_exhausted') }],
    tick: (id) => s.set(id, true),
    luck: has('luck_now') ? { now: typeof luckNow === 'number' ? luckNow : null, spend: () => typeof luckNow === 'number' && s.set('luck_now', Math.max(0, luckNow - 1)) } : null,
    boast: boastKind ? { kind: boastKind, used: s.values[`${boastKind}_used`] === true, mark: () => s.set(`${boastKind}_used`, true) } : null,
    scars: has('scars')
      ? {
          options: rows.flatMap((r, index) => (typeof r['scar'] === 'string' && r['scar'].trim() !== '' && r['used'] !== 1 ? [{ index, text: r['scar'] }] : [])),
          mark: (index) => s.set('scars', rows.map((r, i) => (i === index ? { ...r, used: 1 } : r))),
        }
      : null,
    setCell: (table, index, col, value) => {
      const list = Array.isArray(s.values[table]) ? (s.values[table] as Array<Record<string, unknown>>) : [];
      if (index < 0 || index >= list.length) return;
      s.set(table, list.map((r, i) => (i === index ? { ...r, [col]: value } : r)));
    },
  };
}

/**
 * What an OBSCURE sheet gives the roll bar. The sheet's own ids are the contract: `pe` (Energy Points now), `pl` (Fear Points), the tables `weapons`
 * (`weapon`, `weapon_mod`), `devices` (`device`), `other` (`other_item`) and `food` (`food_item`, `food_mod`), and the switch `dead`. Spending Energy Points
 * for a test is the player's declared act, so the bar takes them off the card itself; what a failed test costs is the Observer's ruling, so that
 * is a button on the roll in the log.
 */
function obscureCtl(template: Template, s: SheetApi): ObscureCtl {
  const has = (id: string) => template.sections.some((sec) => sec.fields.some((f) => f.id === id));
  const rows = (id: string): Array<Record<string, unknown>> => (Array.isArray(s.values[id]) ? (s.values[id] as Array<Record<string, unknown>>) : []);
  const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
  const peNow = has('pe') ? s.ev.value('pe') : null;
  const plNow = has('pl') ? s.ev.value('pl') : null;
  // fitting equipment gives +1 unless the item says another modifier (p. 16)
  const gear = [
    ...rows('devices').flatMap((r, i) => (text(r['device']) ? [{ key: `devices:${i}`, label: text(r['device']), mod: 1 }] : [])),
    ...rows('weapons').flatMap((r, i) => (text(r['weapon']) ? [{ key: `weapons:${i}`, label: text(r['weapon']), mod: typeof r['weapon_mod'] === 'number' ? r['weapon_mod'] : 1 }] : [])),
    ...rows('other').flatMap((r, i) => (text(r['other_item']) ? [{ key: `other:${i}`, label: text(r['other_item']), mod: 1 }] : [])),
  ];
  const food = rows('food').flatMap((r, i) => (text(r['food_item']) ? [{ key: `food:${i}`, label: text(r['food_item']), mod: typeof r['food_mod'] === 'number' ? r['food_mod'] : 0 }] : []));
  const take = (n: number) => typeof peNow === 'number' && s.set('pe', Math.max(0, peNow - n));
  return {
    pe: typeof peNow === 'number' ? peNow : null,
    fear: typeof plNow === 'number' ? plNow : 0,
    dead: s.values['dead'] === true,
    spend: take,
    lose: take,
    gear,
    food,
  };
}

/**
 * What a Mage sheet gives the roll bar (`MageCtl`): the sheet's own ids are the contract. `arete` and the Spheres (`sph_<name>`) make the roll of
 * magic, `wound_penalty` and `health` the wounds, `willpower_points` the Willpower to spend, `quintessence` and `paradox` the line they share, the
 * tables `foci_list` (`focus_sphere`, `focus_item`, `focus_lost`) and `conditions` (`cond_name`, `cond_mod`, `cond_when`, `cond_always`), and the
 * settings `magic_coincidental`, `magic_vulgar`, `magic_quint_limit`, `magic_paradox_vulgar`, `magic_paradox_botch`. A pool sheet without `arete`
 * gets nothing (undefined), and the bar stays the plain roll of traits.
 */
function mageCtl(template: Template, s: SheetApi): MageCtl | undefined {
  const fields = template.sections.flatMap((sec) => sec.fields);
  const has = (id: string) => fields.some((f) => f.id === id || (f.type === 'tug' && f.other === id));
  if (!has('arete')) return undefined;
  const num = (id: string, fallback = 0): number => {
    if (!has(id)) return fallback;
    const v = s.ev.value(id);
    return typeof v === 'number' ? v : fallback;
  };
  const rows = (id: string): Array<Record<string, unknown>> => (Array.isArray(s.values[id]) ? (s.values[id] as Array<Record<string, unknown>>) : []);
  const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
  const tug = fields.find((f): f is TugField => f.type === 'tug' && f.id === 'quintessence');
  const health = fields.find((f): f is HealthField => f.type === 'health');
  const wp = has('willpower_points') ? s.ev.value('willpower_points') : null;
  return {
    arete: num('arete', 1),
    spheres: fields
      .filter((f) => f.type === 'dots' && f.id.startsWith('sph_'))
      .map((f) => ({ id: f.id, short: f.id.slice(4), label: s.L(f.id), dots: num(f.id) })),
    wounds: Math.max(0, -num('wound_penalty')),
    down: health !== undefined && num(health.id) >= health.levels,
    willpower: typeof wp === 'number' ? wp : null,
    spendWillpower: () => typeof wp === 'number' && s.set('willpower_points', Math.max(0, wp - 1)),
    quintessence: num('quintessence'),
    spendQuintessence: (n) => s.set('quintessence', Math.max(0, num('quintessence') - n) || undefined),
    // Paradox fills the line from the other end and never takes more than is left of it (the sheet's own rule for the `tug`)
    addParadox: (n, spent = 0) => {
      if (!tug) return;
      // `spent`: Quintessence taken off by the same roll, which this render does not see yet
      const q = Math.max(0, (typeof s.values['quintessence'] === 'number' ? (s.values['quintessence'] as number) : 0) - spent);
      const p = typeof s.values['paradox'] === 'number' ? (s.values['paradox'] as number) : 0;
      s.set('paradox', Math.max(0, Math.min(tug.max - q, p + n)) || undefined);
    },
    foci: rows('foci_list').map((r) => ({ sphere: text(r['focus_sphere']), item: text(r['focus_item']), lost: r['focus_lost'] === 1 })),
    conditions: rows('conditions').flatMap((r, i) => {
      const name = text(r['cond_name']);
      const mod = typeof r['cond_mod'] === 'number' ? (r['cond_mod'] as number) : 0;
      return name && mod !== 0 ? [{ key: `${i}:${name}`, name, mod, always: r['cond_always'] === 1, when: text(r['cond_when']) }] : [];
    }),
    rules: {
      coincidental: num('magic_coincidental', 3),
      vulgar: num('magic_vulgar', 4),
      quintLimit: num('magic_quint_limit', 3),
      paradoxVulgar: num('magic_paradox_vulgar', 1),
      paradoxBotch: num('magic_paradox_botch', 1),
    },
  };
}

/** What a Kepler sheet gives the roll bar: the Willpower it has now (a point is crossed out when a success is bought with it). */
function keplerCtl(template: Template, s: SheetApi): KeplerCtl {
  const now = template.sections.some((sec) => sec.fields.some((f) => f.id === 'willpower')) ? s.ev.value('willpower') : null;
  return { willpower: typeof now === 'number' ? now : null, spend: (n) => typeof now === 'number' && s.set('willpower', Math.max(0, now - n)) };
}

/** What an Iron Angels sheet gives the roll bar: the template's `ironangels` block names the fields. */
function iaCtl(template: Template, s: SheetApi): IaCtl {
  const cfg = template.ironangels!;
  const fields = template.sections.flatMap((sec) => sec.fields);
  const num = (id: string): number | null => {
    if (!fields.some((f) => f.id === id)) return null;
    const v = s.ev.value(id);
    return typeof v === 'number' ? v : null;
  };
  const rows = (id: string): Array<Record<string, unknown>> => (Array.isArray(s.values[id]) ? (s.values[id] as Array<Record<string, unknown>>) : []);
  const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
  const damageMax = (id: string): number => {
    const f = fields.find((x) => x.id === id);
    if (f && f.type === 'dots') {
      const cap = f.max ?? 5;
      const from = f.maxFrom ? num(f.maxFrom) : null;
      return from === null ? cap : Math.min(cap, from);
    }
    return 99;
  };
  const physDmg = num(cfg.damage.physical) ?? 0;
  const mentDmg = num(cfg.damage.mental) ?? 0;
  const physMax = damageMax(cfg.damage.physical);
  const mentMax = damageMax(cfg.damage.mental);
  return {
    cfg,
    pr: num(cfg.recognition) ?? 0,
    cortex: (num(cfg.cortex) ?? 0) >= 1,
    power: (attribute) => {
      const id = cfg.power[attribute];
      const v = id ? s.values[id] : undefined;
      return typeof v === 'string' && v !== '' ? v : undefined;
    },
    armorPoints: num(cfg.armorPoints),
    weapons: rows(cfg.weapons.table).flatMap((r, i) => {
      const name = text(r[cfg.weapons.name]);
      const mod = r[cfg.weapons.mod];
      const dmg = cfg.weapons.damage ? r[cfg.weapons.damage] : undefined;
      return name ? [{ key: `${i}:${name}`, name, mod: typeof mod === 'number' ? mod : 0, ...(typeof dmg === 'number' && dmg > 0 ? { damage: dmg } : {}) }] : [];
    }),
    determination: cfg.determination ? num(cfg.determination) : null,
    spendDetermination: () => {
      const id = cfg.determination;
      const now = id ? num(id) : null;
      if (id && now !== null && now > 0) s.set(id, now - 1);
    },
    skillName: (id) => text(s.values[`${id}_name`]) || undefined,
    overloaded: physMax > 0 && physDmg >= physMax,
    brokenDown: mentMax > 0 && mentDmg >= mentMax,
    critical: {
      physical: cfg.critical && physMax > 0 && physDmg >= physMax ? (num(cfg.critical.physical) ?? 0) : null,
      mental: cfg.critical && mentMax > 0 && mentDmg >= mentMax ? (num(cfg.critical.mental) ?? 0) : null,
    },
    strain: (kind) => {
      const id = kind === 'physical' ? cfg.damage.physical : cfg.damage.mental;
      const now = num(id) ?? 0;
      const max = kind === 'physical' ? physMax : mentMax;
      // a damage past the Resilience is the next Critical Wound or Trauma (p. 45): the threshold goes up instead of a box
      const crit = cfg.critical ? (kind === 'physical' ? cfg.critical.physical : cfg.critical.mental) : undefined;
      if (now >= max && crit) s.set(crit, Math.min(IA_CRITICAL_MAX, (num(crit) ?? 0) + 1));
      else s.set(id, Math.min(max, now + 1));
    },
  };
}

/** What a Fallout 2D20 sheet gives the roll bar: the template's `fallout` block names the fields. */
function foCtl(template: Template, s: SheetApi): FoCtl {
  const cfg = template.fallout!;
  const w = cfg.weapons;
  const num = (id: string): number => {
    const v = s.ev.value(id);
    return typeof v === 'number' ? v : 0;
  };
  const luckPoints = num(cfg.luckPoints);
  const rows = Array.isArray(s.values[w.table]) ? (s.values[w.table] as Array<Record<string, unknown>>) : [];
  return {
    cfg,
    attributes: template.sections.flatMap((sec) => sec.fields).flatMap((f) => (f.type === 'number' && f.pool === 'attribute' ? [f.id] : [])),
    tagged: (skill) => s.values[cfg.skills.find((k) => k.skill === skill)?.spec ?? ''] === true,
    overload: cfg.overload ? num(cfg.overload.field) : 0,
    melee: num(cfg.melee.field),
    weapons: rows.flatMap((r, row) => {
      const name = str(r[w.name]).trim();
      const type = r[w.type];
      const rate = r[w.rate];
      const dice = r[w.dice];
      if (!name) return [];
      return [
        {
          key: `${row}:${name}`,
          row,
          name,
          skill: cfg.skills.find((k) => k.target === r[w.skill])?.skill,
          dice: typeof dice === 'number' ? dice : 0,
          effects: str(r[w.effects]).trim(),
          ...(type === 'physical' || type === 'energy' || type === 'radiation' || type === 'poison' ? { type } : {}),
          ...(typeof rate === 'number' ? { rate } : {}),
        },
      ];
    }),
    luckPoints,
    spendLuck: () => s.set(cfg.luckPoints, Math.max(0, luckPoints - 1)),
  };
}

/** What an Iron Angels vehicle sheet gives the roll bar: the template's `ironangelsVehicle` block names the fields. */
function iavCtl(template: Template, s: SheetApi): IavCtl {
  const cfg = template.ironangelsVehicle!;
  const fields = template.sections.flatMap((sec) => sec.fields);
  const num = (id: string): number | null => {
    if (!fields.some((f) => f.id === id)) return null;
    const v = s.ev.value(id);
    return typeof v === 'number' ? v : null;
  };
  const rows = Array.isArray(s.values[cfg.weapons.table]) ? (s.values[cfg.weapons.table] as Array<Record<string, unknown>>) : [];
  const loss = num(cfg.aiLoss) ?? 0;
  return {
    aiAuto: num(cfg.ai.auto) ?? 0,
    aiAssist: num(cfg.ai.assist) ?? 0,
    aiLoss: loss,
    armor: num(cfg.armor),
    hull: num(cfg.hull),
    damage: num(cfg.hullDamage) ?? 0,
    weapons: rows.flatMap((r, i) => {
      const name = typeof r[cfg.weapons.name] === 'string' ? (r[cfg.weapons.name] as string).trim() : '';
      const mod = r[cfg.weapons.mod];
      const dmg = cfg.weapons.damage ? r[cfg.weapons.damage] : undefined;
      const count = cfg.weapons.count ? r[cfg.weapons.count] : undefined;
      return name
        ? [{ key: `${i}:${name}`, name, mod: typeof mod === 'number' ? mod : 0, ...(typeof dmg === 'number' && dmg > 0 ? { damage: dmg } : {}), ...(typeof count === 'number' ? { count } : {}) }]
        : [];
    }),
    points: iavPointsUsed(cfg, s.values),
    altitude: cfg.altitude ? (num(cfg.altitude) ?? 0) : null,
    loseLevel: () => {
      const f = fields.find((x) => x.id === cfg.aiLoss);
      const max = f && f.type === 'number' && f.max !== undefined ? f.max : 6;
      s.set(cfg.aiLoss, Math.min(max, loss + 1));
    },
    useOne: (key) => {
      const col = cfg.weapons.count;
      const i = Number(key.split(':')[0]);
      const row = rows[i];
      if (!col || !row || typeof row[col] !== 'number' || (row[col] as number) <= 0) return;
      s.set(cfg.weapons.table, rows.map((r, j) => (j === i ? { ...r, [col]: (r[col] as number) - 1 } : r)) as never);
    },
    fieldRepair: () => {
      const now = num(cfg.hullDamage) ?? 0;
      if (now > 0) s.set(cfg.hullDamage, now - 1);
    },
    fullRepair: () => {
      s.set(cfg.hullDamage, 0);
      s.set(cfg.aiLoss, 0);
    },
  };
}

/** The tick box that says a character is dead (OBSCURE): asks before it marks the death and before it brings the character back. */
function DeathSwitch({ f }: { f: AfterlifeField }) {
  const s = useSheet();
  const dead = s.values[f.id] === true;
  const [asking, setAsking] = useState(false);
  const ghosts = s.ev.template.sections.flatMap((sec) => sec.fields).filter((x): x is AfterlifeField => x.type === 'afterlife' && x.part === 'ghost' && x.of === f.id);
  const mark = () => {
    setAsking(false);
    s.set(f.id, true);
    // the back of the card is a tab of its own that has just come to exist
    window.requestAnimationFrame(() => {
      const target = s.ev.template.sections.find((sec) => sec.when === f.id);
      if (target) window.location.hash = `#${encodeURIComponent(target.tab ?? target.id)}`;
    });
  };
  const revive = () => {
    setAsking(false);
    // dying again is a new ghost: what was rolled and ticked is forgotten
    for (const g of ghosts) for (const key of [g.id, ...ghostKeys(g.id)]) s.set(key, undefined);
    s.set(f.id, undefined);
    window.location.hash = '';
  };
  return (
    <div className="fld death-switch" data-dead={dead ? 'true' : 'false'}>
      <p className={`death-note${dead ? ' dead' : ''}`}>{dead ? s.t('death.deadNote') : s.t('death.aliveNote')}</p>
      {asking ? (
        <div className="death-ask" role="alertdialog" aria-label={dead ? s.t('death.reviveAsk') : s.t('death.markAsk')}>
          <p>{dead ? s.t('death.reviveAsk') : s.t('death.markAsk')}</p>
          <div className="btn-row inline">
            <button type="button" className="btn primary sm" name={dead ? 'death-revive-yes' : 'death-mark-yes'} onClick={dead ? revive : mark}>
              {dead ? s.t('death.reviveYes') : s.t('death.markYes')}
            </button>
            <button type="button" className="btn sm" name="death-cancel" onClick={() => setAsking(false)}>
              {s.t('death.cancel')}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className={`btn sm${dead ? '' : ' danger'}`} name={dead ? 'death-revive' : 'death-mark'} onClick={() => setAsking(true)}>
          {dead ? s.t('death.revive') : s.t('death.mark')}
        </button>
      )}
    </div>
  );
}

/**
 * The back of an OBSCURE card, "Umarłeś" (p. 21). A die rolled once decides the active kind of ghost: it goes to the campaign's log and to Discord as
 * a plain die with a neutral name, so only the number is read out (`Total: 2`), never which ghost it makes. Both kinds are drawn and the player can switch
 * the active one; the three actions of a kind can be ticked only while it is the active one.
 */
function Ghost({ f }: { f: AfterlifeField }) {
  const s = useSheet();
  const raw = s.values[f.id];
  const active: GhostKind | null = typeof raw === 'string' && (GHOST_KINDS as readonly string[]).includes(raw) ? (raw as GhostKind) : null;
  const [rolled, setRolled] = useState<{ n: number; kind: GhostKind } | null>(null);
  const rollable = Boolean(s.rolls) && !s.readOnly;
  async function rollDie() {
    const r = await s.rolls?.roll({ kind: 'dice', label: s.t('ghost.rollLabel'), expr: '1d6' });
    if (r?.kind !== 'dice') return;
    const kind = ghostFor(r.total);
    setRolled({ n: r.total, kind });
    s.set(f.id, kind);
  }
  return (
    <div className="afterlife" data-ghost={active ?? 'none'}>
      <p className="ghost-intro">{s.t('ghost.intro')}</p>
      {rollable && (
        <div className="ghost-roll">
          <button type="button" className="btn primary sm" name="ghost-roll" disabled={s.rolls?.busy} onClick={() => void rollDie()}>
            🎲 {s.t('ghost.roll')}
          </button>
          {rolled && (
            <span className="ghost-rolled" role="status" data-ghost-rolled={rolled.n}>
              {s.t('ghost.rolled', { n: rolled.n, kind: s.L(`${f.id}.${rolled.kind}`) })}
            </span>
          )}
        </div>
      )}
      <div className="ghost-switch" role="group" aria-label={s.t('ghost.switch')}>
        <span className="muted small">{s.t('ghost.switch')}</span>
        {GHOST_KINDS.map((k) => (
          <button key={k} type="button" className={`chip toggle${active === k ? ' on' : ''}`} name={`ghost-kind-${k}`} aria-pressed={active === k} onClick={() => s.set(f.id, k)}>
            {s.L(`${f.id}.${k}`)}
          </button>
        ))}
      </div>
      {active === null && <p className="muted small">{s.t('ghost.none')}</p>}
      <div className="ghost-kinds">
        {GHOST_KINDS.map((k) => (
          <section key={k} className={`ghost-kind${active === k ? ' active' : ' off'}`} data-kind={k} aria-label={s.L(`${f.id}.${k}`)}>
            <h3>
              {s.L(`${f.id}.${k}`)} <small className="muted">{active === k ? s.t('ghost.active') : s.t('ghost.inactive')}</small>
            </h3>
            <ul>
              {Array.from({ length: GHOST_ACTIONS }, (_, i) => i + 1).map((n) => (
                <li key={n}>
                  <label>
                    <input
                      type="checkbox"
                      name={ghostKey(f.id, k, n)}
                      disabled={active !== k || s.readOnly}
                      checked={s.values[ghostKey(f.id, k, n)] === true}
                      onChange={(e) => s.set(ghostKey(f.id, k, n), e.target.checked)}
                    />
                    <span>{s.L(`${f.id}.${k}.${n}`)}</span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <DeathSwitchRevive switchId={f.of!} />
    </div>
  );
}

/** The way back to the living card, on the back of the card too (the tab that shows it is the one the player is on). */
function DeathSwitchRevive({ switchId }: { switchId: string }) {
  const s = useSheet();
  const field = s.ev.template.sections.flatMap((sec) => sec.fields).find((x): x is AfterlifeField => x.id === switchId && x.type === 'afterlife');
  return field && !s.readOnly ? <DeathSwitch f={field} /> : null;
}

/** Consecutive fields that share a `group` are drawn in one box; the rest stand alone. */
function groupFields(fields: Field[]): Array<{ group?: string; fields: Field[] }> {
  const out: Array<{ group?: string; fields: Field[] }> = [];
  for (const f of fields) {
    const g = f.group;
    const last = out[out.length - 1];
    if (g && last && last.group === g) last.fields.push(f);
    else out.push({ group: g, fields: [f] });
  }
  return out;
}

/** Following rows whose first sections have the same `band` are drawn together under the band's label (the profiles of a Delta Green sheet). */
function bandRuns(rows: Section[][]): Array<{ band?: string; rows: Section[][] }> {
  const runs: Array<{ band?: string; rows: Section[][] }> = [];
  for (const row of rows) {
    const band = row[0]!.band;
    const last = runs[runs.length - 1];
    if (band && last && last.band === band) last.rows.push(row);
    else runs.push({ band, rows: [row] });
  }
  return runs;
}

/** A section with `beside` joins the row of the one before it. */
function sectionRows(sections: Section[]): Section[][] {
  const rows: Section[][] = [];
  for (const sec of sections) {
    if (sec.beside && rows.length > 0) rows[rows.length - 1]!.push(sec);
    else rows.push([sec]);
  }
  return rows;
}

/** The skills of a Fallout sheet: one row for each group (a number, its tick box, its worked-out value), sorted by name as on the paper sheet. */
function Ratings({ sec }: { sec: Section }) {
  const s = useSheet();
  const rows = groupFields(sec.fields)
    .flatMap((g) => {
      const level = g.fields.find((f): f is NumberField & { type: 'number' } => f.type === 'number');
      return level ? [{ level, tick: g.fields.find((f) => f.type === 'checkbox'), target: g.fields.find((f) => f.type === 'computed') }] : [];
    })
    .sort((a, b) => s.L(a.level.id).localeCompare(s.L(b.level.id), s.lang));
  const head = (key: number) => (
    <div key={`h${key}`} className={`rating-row rating-head${key > 0 ? ' second' : ''}`} aria-hidden="true">
      <span>{s.L('ratings.spec')}</span>
      <span />
      <span>{s.L('ratings.level')}</span>
      <span>{s.L('ratings.target')}</span>
    </div>
  );
  const half = Math.ceil(rows.length / 2);
  return (
    <div className="ratings">
      {[rows.slice(0, half), rows.slice(half)].map((part, k) => (
        <div key={k} className="rating-col">
          {head(k)}
          {part.map(({ level, tick, target }) => {
            const raw = s.values[level.id];
            const name = s.L(level.id);
            return (
              <div key={level.id} className="rating-row" data-rating={level.id} data-tagged={tick && s.values[tick.id] === true ? '' : undefined} {...tip(level.id)}>
                {tick ? <input type="checkbox" name={tick.id} aria-label={s.L(tick.id)} checked={s.values[tick.id] === true} onChange={(e) => s.set(tick.id, e.target.checked)} /> : <span />}
                {s.rolls ? (
                  <button type="button" className="lab-text pick" title={s.t('sheet.pickRoll', { name })} onClick={() => s.rolls!.pickPool({ ability: level.id, ...(level.defaultAttribute ? { attribute: level.defaultAttribute } : {}) })}>
                    {name} {level.defaultAttribute && <small>{s.labels[`${level.defaultAttribute}.short`]}</small>}
                  </button>
                ) : (
                  <span className="lab-text">
                    {name} {level.defaultAttribute && <small>{s.labels[`${level.defaultAttribute}.short`]}</small>}
                  </span>
                )}
                <NumberInput id={level.id} min={level.min} max={level.max} label={name} value={typeof raw === 'number' ? raw : ''} placeholder={s.ev.defaultValue(level.id)} onChange={(v) => s.set(level.id, v)} />
                {target ? (
                  <output name={target.id} {...tip(target.id)}>
                    {formatValue(s.ev.value(target.id), s.lang)}
                  </output>
                ) : (
                  <span />
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function SectionView({ sec, showTitle }: { sec: Section; showTitle: boolean }) {
  const s = useSheet();
  const title = s.L(`section.${sec.id}`);
  let body;
  if (sec.layout === 'skills') {
    const skills = sec.fields
      .filter((f): f is SkillField & { type: 'skill' } => f.type === 'skill')
      .sort((a, b) => s.L(a.id).localeCompare(s.L(b.id), s.lang));
    const rest = sec.fields.filter((f) => f.type !== 'skill');
    body = (
      <>
        {/* only once something is ticked for development (or rolled and waiting): an empty phase is noise */}
        {s.dev && (s.dev.marked.length > 0 || Object.keys(s.dev.rolled).length > 0) && <DevelopmentPanel dev={s.dev} sheet={s} lang={s.lang} />}
        <div className="skills">
          {skills.map((f) => (
            <SkillRow key={f.id} f={f} />
          ))}
        </div>
        {rest.map((f) => (
          <FieldView key={f.id} f={f} sectionSize={sec.fields.length} sectionId={sec.id} />
        ))}
      </>
    );
  } else if (sec.layout === 'ratings') {
    body = <Ratings sec={sec} />;
  } else if (sec.layout === 'tabs') {
    body = <TabbedGroups sec={sec} />;
  } else {
    body = (
      <div className={`layout-${sec.layout}${sec.single ? ' single' : ''}`}>
        {groupFields(sec.fields).map((g) =>
          g.group ? (
            <Fragment key={g.fields[0]!.id}>
            <div
              className={`group${g.fields.every((f) => f.type === 'dots') ? ' dots-group' : ''}${g.fields.every((f) => f.type === 'number' && f.pool) ? ' pool-group' : ''}`}
              data-group={g.group}
            >
              {s.labels[`group.${g.group}`] && <h3 className="group-title">{s.labels[`group.${g.group}`]}</h3>}
              {g.fields.map((f) => (
                <FieldView key={f.id} f={f} sectionSize={sec.fields.length} sectionId={sec.id} />
              ))}
              {s.labels[`group.${g.group}.after`] && (
                // a word printed after the boxes of the group (Delta Green: "adapted" after three boxes), lit when all of them are ticked
                <span className={`group-after${g.fields.every((f) => f.type === 'checkbox' && s.values[f.id] === true) ? ' on' : ''}`}>{s.labels[`group.${g.group}.after`]}</span>
              )}
            </div>
            {s.ev.template.xp && g.fields.some((f) => f.id === s.ev.template.xp!.spent) && <XpCalc />}
            </Fragment>
          ) : s.ev.template.advancement?.pool === g.fields[0]!.id ? (
            // the pool of the questions after a game: the button that opens them goes right after it
            <div key={g.fields[0]!.id} className="adv-pool">
              <FieldView f={g.fields[0]!} sectionSize={sec.fields.length} sectionId={sec.id} />
              <AdvancementButton />
              <SpendButtons />
            </div>
          ) : s.ev.template.regeneration?.flaws.table === g.fields[0]!.id ? (
            // the regeneration roll after a Mystery goes under the Flaws (it settles them and the Gifts)
            <div key={g.fields[0]!.id} className="tbl-with">
              <FieldView f={g.fields[0]!} sectionSize={sec.fields.length} sectionId={sec.id} />
              <RegenerationButton />
            </div>
          ) : g.fields[0]!.id === 'weapons' && s.labels['combat.title'] ? (
            // Vaesen pp. 58-61: what is a slow and what a fast action in combat, beside the weapons
            <div key={g.fields[0]!.id} className="tbl-with">
              <FieldView f={g.fields[0]!} sectionSize={sec.fields.length} sectionId={sec.id} />
              <CombatButton />
            </div>
          ) : (
            <FieldView key={g.fields[0]!.id} f={g.fields[0]!} sectionSize={sec.fields.length} sectionId={sec.id} />
          ),
        )}
      </div>
    );
  }
  // The end of a scene: the temporary dots go (a button only while there are some)
  const withTemp = sec.fields.filter((f): f is DotsField & { type: 'dots' } => f.type === 'dots' && f.temp === true);
  const anyTemp = withTemp.some((f) => s.ev.tempDots(f.id) > 0);
  return (
    <section id={`sec-${sec.id}`} className={`sec sec-${sec.id}`}>
      {showTitle && <h2>{title}</h2>}
      {body}
      {anyTemp && (
        <p className="temp-clear">
          <button type="button" className="btn sm" onClick={() => withTemp.forEach((f) => s.set(tempKey(f.id), undefined))}>
            {s.t('sheet.tempClear')}
          </button>
        </p>
      )}
    </section>
  );
}

/**
 * The questions after a game (the `advancement` block of the template, Vaesen): a button beside the pool opens a window over the page with the
 * questions; the answers live only in the window, *Accept* adds a point for each "yes" to the pool (one change of the sheet, saved like any other)
 * and closes it, *Cancel* and Escape close it with nothing changed. Drawn at the end of <body>, like the crop dialog, with the system's look.
 */
function AdvancementButton() {
  const s = useSheet();
  const [open, setOpen] = useState(false);
  if (s.readOnly) return null;
  return (
    <>
      <button type="button" className="btn sm adv-open" name="adv-open" onClick={() => setOpen(true)}>
        {s.t('sheet.adv.open')}
      </button>
      {open && <AdvancementDialog close={() => setOpen(false)} />}
    </>
  );
}

function AdvancementDialog({ close }: { close: () => void }) {
  const s = useSheet();
  const adv = s.ev.template.advancement!;
  const [yes, setYes] = useState<string[]>([]);
  const first = useRef<HTMLInputElement | null>(null);
  const award = advancementAward(s.ev.template, s.values, yes);
  const full = 'error' in award && award.error === 'pool_full';
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    first.current?.focus();
    const onKey = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      back?.focus();
    };
  }, []);
  const accept = () => {
    if ('error' in award) return;
    Object.entries(award.patch).forEach(([k, v]) => s.set(k, v));
    close();
  };
  const toggle = (q: string) => setYes((now) => (now.includes(q) ? now.filter((x) => x !== q) : [...now, q]));
  return createPortal(
    <div className="adv-backdrop" data-system={s.ev.template.system} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="adv-dialog" role="dialog" aria-modal="true" aria-labelledby="adv-title" data-advancement>
        <h2 id="adv-title">{s.L('adv.title')}</h2>
        {s.labels['adv.hint'] && <p className="adv-hint">{s.labels['adv.hint']}</p>}
        <ol className="adv-list">
          {adv.questions.map((q, i) => (
            <li key={q}>
              <label className="chk">
                <input ref={i === 0 ? first : undefined} type="checkbox" name={`adv-${q}`} checked={yes.includes(q)} onChange={() => toggle(q)} />
                <span>{s.L(`adv.${q}`)}</span>
              </label>
            </li>
          ))}
        </ol>
        <div className="adv-foot">
          <span className="adv-count" data-adv-points={yes.length}>
            {full ? s.t('sheet.adv.full') : s.t('sheet.adv.points', { n: yes.length, pool: s.L(adv.pool) })}
          </span>
          <span className="btn-row inline">
            <button type="button" className="btn sm" name="adv-cancel" onClick={close}>
              {s.t('sheet.adv.cancel')}
            </button>
            <button type="button" className="btn sm primary" name="adv-accept" disabled={'error' in award} onClick={accept}>
              {s.t('sheet.adv.accept')}
            </button>
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** A dialog over the page with the system's look (drawn at the end of <body>): Escape and a click beside it close it, focus comes back after. */
function Dialog({ title, close, children, name }: { title: string; close: () => void; children: ReactNode; name: string }) {
  const s = useSheet();
  const box = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    box.current?.querySelector<HTMLElement>('input, select, textarea, button')?.focus();
    const onKey = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      back?.focus();
    };
  }, []);
  return createPortal(
    <div className="adv-backdrop" data-system={s.ev.template.system} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="adv-dialog" role="dialog" aria-modal="true" aria-labelledby={`${name}-title`} data-dialog={name} ref={box}>
        <h2 id={`${name}-title`}>{title}</h2>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Vaesen p. 25: with enough points, buttons beside the pool spend them on a skill (+1) or a talent (a new row), each in a small window. */
function SpendButtons() {
  const s = useSheet();
  const spend = s.ev.template.advancement?.spend;
  const [open, setOpen] = useState<'' | 'skill' | 'talent'>('');
  if (!spend || s.readOnly) return null;
  const pool = s.values[s.ev.template.advancement!.pool];
  if (typeof pool !== 'number' || pool < spend.cost) return null;
  return (
    <>
      <span className="btn-row inline adv-spend">
        <button type="button" className="btn sm" name="spend-skill" onClick={() => setOpen('skill')}>
          + {s.t('sheet.spend.skill')}
        </button>
        {spend.talents && (
          <button type="button" className="btn sm" name="spend-talent" onClick={() => setOpen('talent')}>
            + {s.t('sheet.spend.talent')}
          </button>
        )}
      </span>
      {open && <SpendDialog kind={open} close={() => setOpen('')} />}
    </>
  );
}

function SpendDialog({ kind, close }: { kind: 'skill' | 'talent'; close: () => void }) {
  const s = useSheet();
  const adv = s.ev.template.advancement!;
  const spend = adv.spend!;
  const num = (id: string) => (typeof s.values[id] === 'number' ? (s.values[id] as number) : 0);
  const fields = s.ev.template.sections.flatMap((x) => x.fields);
  const maxOf = (id: string) => {
    const f = fields.find((x) => x.id === id);
    return f && f.type === 'number' && f.max !== undefined ? f.max : Infinity;
  };
  const open = spend.skills.filter((id) => num(id) < maxOf(id));
  const [skill, setSkill] = useState(open[0] ?? '');
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const result = spendAdvancement(s.ev.template, s.values, kind === 'skill' ? { skill } : { talent: { name, description: desc } }, newRowId);
  const accept = () => {
    if ('error' in result) return;
    Object.entries(result.patch).forEach(([k, v]) => s.set(k, v));
    const cost = s.t('sheet.spend.cost', { n: result.cost, pool: s.L(adv.pool) });
    if (result.skill) s.rolls?.note(s.t('sheet.spend.noteSkill', { name: s.L(result.skill.id) }), [`${result.skill.before} → ${result.skill.after}`, cost]);
    else if (result.talent) s.rolls?.note(s.t('sheet.spend.noteTalent', { name: name.trim() }), [cost]);
    close();
  };
  return (
    <Dialog name="spend" title={kind === 'skill' ? s.t('sheet.spend.skillTitle') : s.t('sheet.spend.talentTitle')} close={close}>
      {kind === 'skill' ? (
        <label className="fld">
          <span>{s.t('sheet.spend.which')}</span>
          <select name="spend-which" value={skill} onChange={(e) => setSkill(e.target.value)}>
            {open.map((id) => (
              <option key={id} value={id}>
                {s.L(id)} ({num(id)} → {num(id) + 1})
              </option>
            ))}
          </select>
        </label>
      ) : (
        <>
          <label className="fld">
            <span>{s.L(`${spend.talents!.table}.${spend.talents!.name}`)}</span>
            <input type="text" name="spend-name" maxLength={500} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="fld">
            <span>{s.L(`${spend.talents!.table}.${spend.talents!.description}`)}</span>
            <textarea name="spend-desc" rows={6} maxLength={5000} placeholder={s.t('sheet.spend.descHint')} value={desc} onChange={(e) => setDesc(e.target.value)} />
          </label>
        </>
      )}
      <div className="adv-foot">
        <span className="adv-count">{s.t('sheet.spend.cost', { n: spend.cost, pool: s.L(adv.pool) })}</span>
        <span className="btn-row inline">
          <button type="button" className="btn sm" name="spend-cancel" onClick={close}>
            {s.t('sheet.adv.cancel')}
          </button>
          <button type="button" className="btn sm primary" name="spend-accept" disabled={'error' in result} onClick={accept}>
            {s.t('sheet.adv.accept')}
          </button>
        </span>
      </div>
    </Dialog>
  );
}

/**
 * Vaesen p. 88: the regeneration roll after a Mystery. For each kind with a Gift or a Flaw not yet permanent: the dice of the kind's attributes
 * (and extra dice, which Headquarters upgrades give) are rolled like any roll of the sheet (the log, the campaign); then the player picks, up to the
 * successes, which Flaws go away and which Gifts stay; *Accept* writes it (the rest: Flaws for good, Gifts gone) and puts what happened in the log.
 */
function RegenerationButton() {
  const s = useSheet();
  const [open, setOpen] = useState(false);
  if (s.readOnly || !s.rolls) return null;
  const kinds = regenerationKinds(s.ev.template, s.values);
  return (
    <p className="regen-open">
      <button type="button" className="btn sm" name="regen-open" disabled={kinds.length === 0} title={kinds.length === 0 ? s.t('sheet.regen.none') : undefined} onClick={() => setOpen(true)}>
        {s.t('sheet.regen.open')}
      </button>
      {open && <RegenerationDialog close={() => setOpen(false)} />}
    </p>
  );
}

function RegenerationDialog({ close }: { close: () => void }) {
  const s = useSheet();
  // the kinds as they were when the window opened: the picks belong to them, whatever the table does meanwhile
  const [kinds] = useState(() => regenerationKinds(s.ev.template, s.values));
  const [extra, setExtra] = useState<Record<string, number>>({});
  const [got, setGot] = useState<Record<string, number>>({});
  const [keep, setKeep] = useState<string[]>([]);
  const [heal, setHeal] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const kindLabel = (id: string) => s.t(id === 'physical' ? 'sheet.regen.physical' : id === 'mental' ? 'sheet.regen.mental' : 'sheet.regen.other', { name: id });
  const roll = async (k: (typeof kinds)[number]) => {
    if (!s.rolls) return;
    setBusy(true);
    const dice = Math.max(1, Math.min(30, k.dice + (extra[k.id] ?? 0)));
    const r = await s.rolls.roll({ kind: 'yearzero', label: `${kindLabel(k.id)} (${k.attributes.map((a) => s.L(a)).join(' + ')})`, dice, plain: true });
    setBusy(false);
    if (r && r.kind === 'yearzero') setGot((g) => ({ ...g, [k.id]: r.successes }));
  };
  const picked = (k: (typeof kinds)[number]) => k.gifts.filter((x) => keep.includes(x.id)).length + k.flaws.filter((x) => heal.includes(x.id)).length;
  const ready = kinds.every((k) => got[k.id] !== undefined);
  const outcome = ready ? settleRegeneration(s.ev.template, s.values, got, keep, heal) : null;
  const accept = () => {
    if (!outcome || 'error' in outcome) return;
    Object.entries(outcome.patch).forEach(([k, v]) => s.set(k, v));
    const lines = [
      ...(outcome.giftsKept.length ? [s.t('sheet.regen.giftsKept', { list: outcome.giftsKept.join(', ') })] : []),
      ...(outcome.giftsLost.length ? [s.t('sheet.regen.giftsLost', { list: outcome.giftsLost.join(', ') })] : []),
      ...(outcome.flawsHealed.length ? [s.t('sheet.regen.flawsHealed', { list: outcome.flawsHealed.join(', ') })] : []),
      ...(outcome.flawsKept.length ? [s.t('sheet.regen.flawsKept', { list: outcome.flawsKept.join(', ') })] : []),
    ];
    s.rolls?.note(s.t('sheet.regen.title'), lines);
    close();
  };
  const unnamed = s.t('sheet.regen.unnamed');
  const tick = (list: string[], set: (v: string[]) => void, id: string, k: (typeof kinds)[number]) => {
    if (list.includes(id)) set(list.filter((x) => x !== id));
    else if (picked(k) < (got[k.id] ?? 0)) set([...list, id]);
  };
  return (
    <Dialog name="regen" title={s.t('sheet.regen.title')} close={close}>
      {s.labels['regen.hint'] && <p className="adv-hint">{s.labels['regen.hint']}</p>}
      {kinds.map((k) => {
        const n = got[k.id];
        const full = n !== undefined && picked(k) >= n;
        return (
          <fieldset key={k.id} className="regen-kind" data-regen={k.id}>
            <legend>{kindLabel(k.id)}</legend>
            <div className="regen-roll">
              <span>{s.t('sheet.regen.dice', { n: k.dice + (extra[k.id] ?? 0) })}</span>
              {n === undefined ? (
                <>
                  <span className="stepper" role="group" aria-label={s.t('sheet.regen.extra')}>
                    <button type="button" className="btn sm" aria-label={s.t('roll.yz.less')} disabled={(extra[k.id] ?? 0) <= 0} onClick={() => setExtra({ ...extra, [k.id]: Math.max(0, (extra[k.id] ?? 0) - 1) })}>
                      −
                    </button>
                    <output className="stepper-value">+{extra[k.id] ?? 0}</output>
                    <button type="button" className="btn sm" aria-label={s.t('roll.yz.more')} disabled={(extra[k.id] ?? 0) >= 10} onClick={() => setExtra({ ...extra, [k.id]: Math.min(10, (extra[k.id] ?? 0) + 1) })}>
                      +
                    </button>
                  </span>
                  <button type="button" className="btn sm primary" name={`regen-roll-${k.id}`} disabled={busy || s.rolls?.busy} onClick={() => void roll(k)}>
                    🎲 {s.t('roll.roll')}
                  </button>
                </>
              ) : (
                <b className="regen-got" data-successes={n}>
                  {s.t('sheet.regen.got', { n, left: n - picked(k) })}
                </b>
              )}
            </div>
            <ul className="regen-list">
              {k.flaws.map((x) => (
                <li key={x.id}>
                  <label className="chk">
                    <input type="checkbox" name={`regen-flaw-${x.id}`} disabled={n === undefined || (full && !heal.includes(x.id))} checked={heal.includes(x.id)} onChange={() => tick(heal, setHeal, x.id, k)} />
                    <span>{s.t('sheet.regen.heal', { name: x.name || unnamed })}</span>
                  </label>
                </li>
              ))}
              {k.gifts.map((x) => (
                <li key={x.id}>
                  <label className="chk">
                    <input type="checkbox" name={`regen-gift-${x.id}`} disabled={n === undefined || (full && !keep.includes(x.id))} checked={keep.includes(x.id)} onChange={() => tick(keep, setKeep, x.id, k)} />
                    <span>{s.t('sheet.regen.keep', { name: x.name || unnamed })}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        );
      })}
      <div className="adv-foot">
        <span className="adv-count">{ready ? '' : s.t('sheet.regen.rollFirst')}</span>
        <span className="btn-row inline">
          <button type="button" className="btn sm" name="regen-cancel" onClick={close}>
            {s.t('sheet.adv.cancel')}
          </button>
          <button type="button" className="btn sm primary" name="regen-accept" disabled={!outcome || 'error' in outcome} onClick={accept}>
            {s.t('sheet.adv.accept')}
          </button>
        </span>
      </div>
    </Dialog>
  );
}

/** Vaesen p. 60: the typical slow and fast actions in combat and their skills (names only), in a window opened beside the weapons. */
const COMBAT_SLOW: Array<[string, string]> = [
  ['melee', 'close_combat'], ['firearm', 'ranged_combat'], ['unarmed', 'force'], ['grapple', 'force'], ['flee', 'agility'], ['persuade', 'manipulation'],
  ['lure', 'agility'], ['ritual', ''], ['assess', 'vigilance'], ['wounds', 'medicine'], ['climb', 'agility'],
];
const COMBAT_FAST: Array<[string, string]> = [
  ['draw', ''], ['pick_up', ''], ['dodge', 'agility'], ['parry', 'close_combat/force'], ['break_free', 'force'], ['seize', 'force'], ['chase', 'agility'],
  ['resist_magic', 'varies'], ['shout', ''], ['turn', ''], ['door', ''], ['candle', ''], ['move', ''], ['move_zone', ''], ['cover', ''],
];

function CombatButton() {
  const s = useSheet();
  const [open, setOpen] = useState(false);
  const skillName = (v: string) => (v === '' ? '—' : v === 'varies' ? s.L('combat.varies') : v.split('/').map((x) => s.L(x)).join(' / '));
  const table = (rows: Array<[string, string]>, kind: 'slow' | 'fast') => (
    <table className="grid-table combat-table" data-combat={kind}>
      <thead>
        <tr>
          <th>{s.L(`combat.${kind}`)}</th>
          <th>{s.L('combat.skill')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([a, sk]) => (
          <tr key={a}>
            <td>{s.L(`combat.${a}`)}</td>
            <td>{skillName(sk)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <p className="combat-open">
      <button type="button" className="btn sm" name="combat-open" onClick={() => setOpen(true)}>
        {s.L('combat.title')}…
      </button>
      {open && (
        <Dialog name="combat" title={s.L('combat.title')} close={() => setOpen(false)}>
          {s.labels['combat.hint'] && <p className="adv-hint">{s.labels['combat.hint']}</p>}
          <div className="combat-tables">
            {table(COMBAT_SLOW, 'slow')}
            {table(COMBAT_FAST, 'fast')}
          </div>
          <div className="adv-foot">
            <span />
            <button type="button" className="btn sm" name="combat-close" onClick={() => setOpen(false)}>
              {s.t('common.close')}
            </button>
          </div>
        </Dialog>
      )}
    </p>
  );
}

/**
 * The experience calculator (the `xp` block of the template): pick a trait, see what its next dot costs in experience (and in free points at
 * creation), and buy it: the dot goes on and the cost goes onto the experience spent, in one change of the sheet. Not offered for a sheet that
 * cannot be changed.
 */
function XpCalc() {
  const s = useSheet();
  const xp = s.ev.template.xp!;
  const traits = xpTraits(s.ev.template);
  const [field, setField] = useState(traits[0]?.field ?? '');
  const price = field ? xpPrice(s.ev.template, s.ev, field) : null;
  const available = s.ev.value(xp.available);
  const left = typeof available === 'number' ? available : 0;
  const spentNow = s.ev.value(xp.spent);
  const canBuy = !s.readOnly && price !== null && price.xp !== null && price.xp <= left;
  const buy = () => {
    if (!canBuy || !price || price.xp === null) return;
    s.set(field, price.to);
    s.set(xp.spent, (typeof spentNow === 'number' ? spentNow : 0) + price.xp);
  };
  return (
    <div className="xp-calc" data-xp-calc>
      <h3 className="group-title">
        {s.t('sheet.xp.title')} <Hint text={s.t('sheet.xp.hint')} />
      </h3>
      <div className="xp-calc-row">
        <select name="xp-trait" aria-label={s.t('sheet.xp.trait')} value={field} onChange={(e) => setField(e.target.value)}>
          {xp.groups.map((g) => (
            <optgroup key={g.id} label={s.L(`xp.${g.id}`)}>
              {g.fields.map((id) => {
                const v = s.ev.value(id);
                return (
                  <option key={id} value={id}>
                    {s.L(id)} ({typeof v === 'number' ? v : 0})
                  </option>
                );
              })}
            </optgroup>
          ))}
        </select>
        <span className="xp-price" data-xp-price={price?.xp ?? ''}>
          {price === null
            ? ''
            : price.xp === null
              ? s.t('sheet.xp.max')
              : s.t('sheet.xp.price', { from: price.from, to: price.to, xp: price.xp }) + (price.affinity ? ` · ${s.t('sheet.xp.affinity')}` : '')}
          {price?.freebie != null && price.xp !== null ? ` · ${s.t('sheet.xp.freebie', { n: price.freebie })}` : ''}
        </span>
        {!s.readOnly && (
          <button type="button" className="btn sm" name="xp-buy" disabled={!canBuy} onClick={buy}>
            {price?.xp != null ? s.t('sheet.xp.buy', { xp: price.xp }) : s.t('sheet.xp.buyNone')}
          </button>
        )}
      </div>
      {price?.xp != null && price.xp > left && <p className="muted small">{s.t('sheet.xp.short', { n: price.xp - left })}</p>}
    </div>
  );
}

function FieldView({ f, sectionSize, sectionId }: { f: Field; sectionSize: number; sectionId: string }) {
  const s = useSheet();
  switch (f.type) {
    case 'text': {
      // a mirror reads and writes the field it shows a second time, and looks like it (its list of names, its choices)
      const target = f.mirror ? s.ev.field(f.mirror) : undefined;
      const base = target && target.type === 'text' ? target : f;
      const key = base.id;
      if (base.options) {
        return (
          <div className="fld">
            <span className="lab-row marked">
              <label htmlFor={`f-${f.id}`}>{s.L(f.id)}</label>
            </span>
            <select id={`f-${f.id}`} name={f.id} value={str(s.values[key])} onChange={(e) => s.set(key, e.target.value || undefined)}>
              <option value="">—</option>
              {base.options.map((o) => (
                <option key={o} value={o}>
                  {s.L(`${base.id}.${o}`)}
                </option>
              ))}
            </select>
          </div>
        );
      }
      // a field named like its section needs no second heading (the label stays for a screen reader)
      const echoText = s.L(f.id) === s.L(`section.${sectionId}`) && !f.mark;
      return (
        <div className="fld">
          <span className={echoText ? 'sr-only' : 'lab-row marked'}>
            <label htmlFor={`f-${f.id}`}>{s.L(f.id)}</label>
            {f.mark && <MarkBox id={f.id} />}
          </span>
          <input
            id={`f-${f.id}`}
            type="text"
            name={f.id}
            maxLength={500}
            list={base.suggest ? `dl-${f.id}` : undefined}
            value={str(s.values[key])}
            placeholder={base.defaultFrom === 'account_name' ? s.ownerName : undefined}
            onChange={(e) => s.set(key, e.target.value)}
          />
          {base.suggest && <Suggestions id={`dl-${f.id}`} list={base.suggest} />}
        </div>
      );
    }
    case 'textarea': {
      // a field named like its section needs no second heading (the label stays for a screen reader)
      const echo = s.L(f.id) === s.L(`section.${sectionId}`);
      return (
        <div className={`fld area${f.wide ? ' wide' : ''}`}>
          <span className={echo && !f.mark ? 'sr-only' : 'lab-row marked'}>
            <label htmlFor={`f-${f.id}`} className={echo ? 'sr-only' : undefined}>{s.L(f.id)}</label>
            {f.mark && <MarkBox id={f.id} />}
          </span>
          <Area
            id={`f-${f.id}`}
            where={`${s.tpl}:${f.id}`}
            name={f.id}
            rows={f.rows ?? 4}
            maxLength={20000}
            placeholder={s.labels[`${f.id}.placeholder`]}
            value={str(s.values[f.id])}
            onChange={(e) => s.set(f.id, e.target.value)}
          />
        </div>
      );
    }
    case 'checkbox':
      return (
        <label className={`chk${f.wide ? ' wide' : ''}`}>
          <input type="checkbox" name={f.id} checked={s.values[f.id] === true} onChange={(e) => s.set(f.id, e.target.checked)} />
          <span>{s.L(f.id)}</span>
        </label>
      );
    case 'number':
      return <NumberFld f={f} />;
    case 'skill':
      return <SkillRow f={f} />;
    case 'dots':
      return <DotsFld f={f} />;
    case 'computed':
      return (
        <div className="fld calc" {...tip(f.id)}>
          <span className="lab-row">
            <span>{s.L(f.id)}</span>
            {f.roll && s.rolls && <RollButton label={s.L(f.id)} target={s.ev.value(f.id)} rolls={s.rolls} test={f.test} />}
            {f.opposed && s.rolls && <OpposedButton f={f} />}
          </span>
          <output name={f.id}>{f.format === 'name' && typeof s.ev.value(f.id) === 'number' ? s.L(`${f.id}.${s.ev.value(f.id) as number}`) : formatValue(s.ev.value(f.id), s.lang, f.format)}</output>
          {f.thresholds && <Thresholds v={s.ev.value(f.id)} />}
        </div>
      );
    case 'tug':
      return <TugFld f={f} />;
    case 'levels':
      return <LevelsFld f={f} />;
    case 'afterlife':
      return f.part === 'switch' ? <DeathSwitch f={f} /> : <Ghost f={f} />;
    case 'health':
      return <HealthFld f={f} />;
    case 'table':
      return <TableFld f={f} showLabel={sectionSize > 1} />;
  }
}

/** Year Zero: picks the player's side of an opposed test into the roll bar (attribute + skill + this value, the bartering chip on). */
function OpposedButton({ f }: { f: Field & { type: 'computed' } }) {
  const s = useSheet();
  if (!f.opposed || !s.rolls) return null;
  const title = s.L(`${f.id}.opposed`);
  return (
    <button type="button" className="rollbtn" name={`${f.id}-opposed`} title={title} aria-label={title} onClick={() => s.rolls?.pickPool({ attribute: f.opposed!.attribute, ability: f.opposed!.skill, trade: true })}>
      🎲
    </button>
  );
}

/** The tick box at the right end of the label of a text field with `mark` ("used in this Mystery"); stored under `<id>_used`. */
function MarkBox({ id }: { id: string }) {
  const s = useSheet();
  return (
    <label className="mark-chk">
      <input type="checkbox" name={usedKey(id)} checked={s.values[usedKey(id)] === true} onChange={(e) => s.set(usedKey(id), e.target.checked)} />
      <span>{s.L(`${id}.mark`)}</span>
    </label>
  );
}

/** The names a text field offers while typing (`suggestions` of the template), in the language of the sheet; any other text is taken too. */
function Suggestions({ id, list }: { id: string; list: string }) {
  const s = useSheet();
  const items = s.ev.template.suggestions?.[list] ?? [];
  return (
    <datalist id={id}>
      {items.map((x) => (
        <option key={x} value={s.L(`suggest.${list}.${x}`)} />
      ))}
    </datalist>
  );
}

function NumberInput(props: {
  id: string;
  value: number | '';
  placeholder: Val;
  min?: number;
  max?: number;
  label?: string;
  onChange(v: number | undefined): void;
}) {
  return (
    <input
      type="number"
      inputMode="numeric"
      name={props.id}
      min={props.min}
      max={props.max}
      value={props.value}
      aria-label={props.label}
      placeholder={props.placeholder === null || props.placeholder === undefined ? '' : String(props.placeholder)}
      // the mouse wheel over a focused number would change it while the page scrolls: the wheel scrolls the page only
      onWheel={(e) => e.currentTarget.blur()}
      onChange={(e) => {
        const raw = e.target.value;
        if (raw === '') return props.onChange(undefined);
        const n = Number(raw);
        if (Number.isFinite(n)) props.onChange(props.max !== undefined ? Math.min(props.max, Math.round(n)) : Math.round(n));
      }}
    />
  );
}

/** A number times `n` (a Delta Green statistic ×5); empty when the number is. */
const timesOf = (v: Val, n: number): number | null => (typeof v === 'number' ? v * n : null);

function Thresholds({ v }: { v: Val }) {
  const { t } = useSheet();
  return (
    <span className="thr">
      <span title={t('sheet.half')}>
        ½ <b>{halfOf(v) ?? '—'}</b>
      </span>
      <span title={t('sheet.fifth')}>
        ⅕ <b>{fifthOf(v) ?? '—'}</b>
      </span>
    </span>
  );
}

function ResetButton({ id }: { id: string }) {
  const s = useSheet();
  if (!s.ev.isOverridden(id)) return null;
  return (
    <button type="button" className="reset" title={s.t('sheet.resetValue')} aria-label={s.t('sheet.resetValue')} onClick={() => s.set(id, undefined)}>
      ↺
    </button>
  );
}

/** The name of a roll of an Archetype: what the player typed in a `<group>_name` field of the same group (the universal sheet), else the title of the group. */
function graalLabel(s: ReturnType<typeof useSheet>, f: NumberField & { type: 'number' }): string {
  if (!f.group) return s.name(f.id);
  const typed = s.values[`${f.group}_name`];
  return typeof typed === 'string' && typed.trim() !== '' ? typed.trim() : s.L(`group.${f.group}`);
}

function NumberFld({ f }: { f: NumberField & { type: 'number' } }) {
  const s = useSheet();
  const raw = s.values[f.id];
  return (
    // `data-zero`: nothing or 0, so that a sheet can grey the untrained skills out (Vaesen)
    <div className={`fld num${f.thresholds ? ' chr' : ''}${f.pool ? ` pool-${f.pool}` : ''}`} data-zero={raw === undefined || raw === 0 ? '' : undefined} {...tip(f.id)}>
      <span className="lab-row">
        {f.pool && s.rolls ? (
          <button
            type="button"
            className="lab-text pick"
            title={s.t('sheet.pickRoll', { name: s.name(f.id) })}
            onClick={() => s.rolls!.pickPool(f.pool !== 'ability' ? { attribute: f.id } : { ability: f.id, ...(f.defaultAttribute ? { attribute: f.defaultAttribute } : {}) })}
          >
            {s.name(f.id)}
          </button>
        ) : (
          <span className="lab-text">{s.name(f.id)}</span>
        )}
        {f.roll && s.rolls && s.rollKind === 'graal' && (
          <GraalButton label={graalLabel(s, f)} archetype={s.ev.value(f.id)} windSix={!!s.ev.field('wind') && Number(s.ev.value('wind')) >= 6} noWind={!s.ev.field('wind')} rolls={s.rolls} />
        )}
        {f.roll && s.rolls && s.rollKind === 'yearzero' && <DiceCountButton label={s.labels[`${f.id}.alone`] ?? s.name(f.id)} dice={s.ev.value(f.id)} rolls={s.rolls} />}
        {f.roll && s.rolls && s.rollKind !== 'graal' && s.rollKind !== 'yearzero' && <RollButton label={s.name(f.id)} target={f.times ? timesOf(s.ev.value(f.id), f.times) : s.ev.value(f.id)} rolls={s.rolls} test={f.test} />}
      </span>
      <span className="num-line">
        <NumberInput
          id={f.id}
          min={f.min}
          max={f.max}
          label={s.name(f.id)}
          value={typeof raw === 'number' ? raw : ''}
          placeholder={s.ev.defaultValue(f.id)}
          onChange={(v) => s.set(f.id, v)}
        />
        <ResetButton id={f.id} />
        {f.thresholds && <Thresholds v={s.ev.value(f.id)} />}
        {f.times && (
          <span className="thr" data-times={f.id}>
            <span title={s.t('sheet.times', { n: f.times })}>
              ×{f.times} <b>{timesOf(s.ev.value(f.id), f.times) ?? '—'}</b>
            </span>
          </span>
        )}
      </span>
    </div>
  );
}

function SkillRow({ f }: { f: SkillField & { type: 'skill' } }) {
  const s = useSheet();
  const raw = s.values[f.id];
  const value = s.ev.value(f.id);
  // "Język Obcy (angielski)": what was written next to the name goes into the roll as well
  const spec = f.named ? str(s.values[nameKey(f.id)]).trim() : '';
  const rollName = spec ? `${s.L(f.id)} (${spec})` : s.L(f.id);
  // Delta Green has no half and fifth values, and its tick box is for a failure (starter p. 13)
  const dg = s.percentileRules === 'dg';
  return (
    <div className={`skill${dg ? ' no-thresholds' : ''}`} data-skill={f.id} {...tip(f.id)}>
      <span className="skill-used">
        {f.mark && (
          <input
            type="checkbox"
            name={usedKey(f.id)}
            checked={s.values[usedKey(f.id)] === true}
            title={s.t(dg ? 'skill.usedDg' : 'skill.used')}
            aria-label={`${s.L(f.id)}: ${s.t(dg ? 'skill.usedDg' : 'skill.used')}`}
            onChange={(e) => s.set(usedKey(f.id), e.target.checked)}
          />
        )}
      </span>
      <span className="skill-name">
        {/* the dice stay at the end of the name, also when a long name wraps */}
        <span className="skill-text">
          {s.L(f.id)}
          {f.roll && s.rolls && (
            <>
              {'\u00a0'}
              <RollButton label={rollName} target={value} rolls={s.rolls} markId={f.mark ? f.id : undefined} test={f.test} />
            </>
          )}
        </span>
        {f.named && (
          <input
            type="text"
            className="skill-spec"
            name={nameKey(f.id)}
            maxLength={60}
            value={str(s.values[nameKey(f.id)])}
            placeholder={s.t('skill.nameHint')}
            aria-label={`${s.L(f.id)}: ${s.t('skill.nameHint')}`}
            onChange={(e) => s.set(nameKey(f.id), e.target.value)}
          />
        )}
      </span>
      <span className="skill-base" title={s.t('sheet.base')}>
        {f.base !== undefined ? `${String(f.base).padStart(2, '0')}%` : s.t('sheet.auto')}
      </span>
      <span className="skill-val">
        <NumberInput
          id={f.id}
          min={0}
          max={999}
          label={s.L(f.id)}
          value={typeof raw === 'number' ? raw : ''}
          placeholder={s.ev.defaultValue(f.id)}
          onChange={(v) => s.set(f.id, v)}
        />
        <ResetButton id={f.id} />
      </span>
      {!dg && (
        <>
          <span className="box" title={s.t('sheet.half')}>
            {halfOf(value) ?? '—'}
          </span>
          <span className="box" title={s.t('sheet.fifth')}>
            {fifthOf(value) ?? '—'}
          </span>
        </>
      )}
    </div>
  );
}

/**
 * A supply of the equipment: boxes, some of them used (the half hours of a battery, the shots of a camera, the rounds of a gun). The number of boxes is typed
 * or rolled with the dice of the item (🎲); a click on a box says how many are used, a click on the last used one takes it back.
 */
function SupplyCell({ label, name, rowLabel, total, used, max, dice, onTotal, onUsed }: { label: string; name: string; rowLabel: string; total: number; used: number; max: number; dice?: string; onTotal(n: number | undefined, dice?: string): void; onUsed(n: number): void }) {
  const s = useSheet();
  const valid = dice !== undefined && parseSupplyDice(dice) !== undefined;
  const title = rowLabel ? `${label}: ${rowLabel}` : label;
  const roll = async () => {
    if (!dice || !valid || !s.rolls) return;
    const r = await s.rolls.roll({ kind: 'dice', label: s.t('sheet.supplyRollLabel', { name: rowLabel || label, dice }), expr: dice });
    if (r && r.kind === 'dice') onTotal(Math.min(max, r.total), dice);
  };
  return (
    <span className="supply-cell">
      <NumberInput id={name} min={0} max={max} label={title} value={total > 0 ? total : ''} placeholder={null} onChange={(v) => onTotal(typeof v === 'number' && v > 0 ? v : undefined)} />
      {valid && s.rolls && (
        <button type="button" className="rollbtn" title={s.t('sheet.supplyRoll', { dice: dice! })} aria-label={s.t('sheet.supplyRoll', { dice: dice! })} disabled={s.rolls.busy} onClick={() => void roll()}>
          🎲
        </button>
      )}
      {total > 0 && (
        <span className="dots" role="group" aria-label={title}>
          {Array.from({ length: total }, (_, i) => i + 1).map((k) => (
            <button key={k} type="button" className={`dot box${k <= used ? ' on' : ''}`} aria-pressed={k <= used} aria-label={`${title}: ${k}`} onClick={() => onUsed(k === used ? k - 1 : k)} />
          ))}
        </span>
      )}
    </span>
  );
}

/** Dots of a rating: clicking the last filled one takes it back by one. */
function DotRow({ value, max, shape, auto, label, onPick, locked = 0 }: { value: number; max: number; shape?: 'dot' | 'box'; auto?: boolean; label: string; onPick(n: number): void; locked?: number }) {
  return (
    <span className="dots" role="group" aria-label={label}>
      {Array.from({ length: max }, (_, i) => i + 1).map((k) => (
        <button
          key={k}
          type="button"
          className={`dot${shape === 'box' ? ' box' : ''}${k <= value ? ' on' : ''}${auto && k <= value ? ' auto' : ''}${k <= locked ? ' locked' : ''}`}
          aria-pressed={k <= value}
          aria-label={`${label}: ${k}`}
          onClick={() => onPick(k)}
        />
      ))}
    </span>
  );
}

/** The padlock above the skills: shut when the sheet is opened, so that the dots (which can only be bought, never taken back) are not changed by a slip. */
function DotLockBar() {
  const s = useSheet();
  const lock = s.dotLock!;
  return (
    <div className="dot-lock">
      <button
        type="button"
        className={`btn sm dot-lock-btn${lock.locked ? '' : ' open'}`}
        name="dot-lock"
        aria-pressed={!lock.locked}
        title={s.t(lock.locked ? 'sheet.lock.openTitle' : 'sheet.lock.shutTitle')}
        onClick={lock.toggle}
      >
        <span aria-hidden="true">{lock.locked ? '🔒' : '🔓'}</span> {s.t(lock.locked ? 'sheet.lock.locked' : 'sheet.lock.open')}
      </button>
      <span className="muted small">{s.t('sheet.lock.hint')}</span>
    </div>
  );
}

/** A trait rated in dots or boxes. Clicking the last filled one takes it back by one. */
function DotsFld({ f }: { f: DotsField }) {
  const s = useSheet();
  // the boxes are as many as the maximum that is typed in another field (Energy Points: the maximum of the character), never more than `max`
  const cap = f.maxFrom ? s.ev.value(f.maxFrom) : null;
  const max = typeof cap === 'number' && cap >= 1 ? Math.min(f.max ?? 5, Math.round(cap)) : (f.max ?? 5);
  // A `grow` field only goes up: the printed dots and the ones that were saved before this visit stay (a dot added in this visit can still be taken back)
  const savedDots = typeof s.loaded[f.id] === 'number' ? (s.loaded[f.id] as number) : 0;
  const min = Math.max(f.min ?? 0, f.grow ? Math.max(f.base ?? 0, savedDots) : 0);
  const raw = s.values[f.id];
  const typed = typeof raw === 'number';
  const shown = s.ev.value(f.id);
  const value = typeof shown === 'number' ? shown : 0;
  // With the padlock shut nothing on a `grow` field can be changed, not even buying a dot
  const shut = Boolean(f.grow && s.dotLock?.locked);
  const click = (k: number) => {
    if (shut) return;
    const next = k === value && k > min ? k - 1 : k;
    if (next >= min) s.set(f.id, next);
  };
  // Dots a spell added for the scene: stored next to the trait, shown after its own dots
  const temp = s.ev.tempDots(f.id);
  const setTemp = (n: number) => s.set(tempKey(f.id), n > 0 ? Math.min(MAX_TEMP_DOTS, n) : undefined);
  const name = s.L(f.id);
  // What a roll of this skill is called: an extra skill is the name typed in its place
  const typedName = typeof s.values[`${f.id}_name`] === 'string' ? (s.values[`${f.id}_name`] as string).trim().slice(0, 80) : '';
  const rollName = typedName || name;
  // A name in the roll builder's reach picks itself in the roller when clicked (an ability brings its usual attribute)
  const pick = f.pool && s.rolls ? s.rolls : null;
  const dotsBlock = (
    <span className="dots-wrap">
      <DotRow value={value} max={max} shape={f.shape} auto={!typed} label={name} onPick={click} locked={shut ? max : f.grow ? min : 0} />
      {f.temp && (
        <span className="dots temp-dots" role="group" aria-label={`${name}: ${s.t('sheet.tempLabel')}`}>
          {Array.from({ length: temp }, (_, i) => i + 1).map((k) => (
            <button
              key={k}
              type="button"
              className="dot on temp"
              title={s.t('sheet.tempRemove')}
              aria-label={`${name}: ${s.t('sheet.tempLabel')} ${k}`}
              onClick={() => setTemp(k === temp ? k - 1 : k)}
            />
          ))}
          <button type="button" className="temp-add" title={s.t('sheet.tempAdd')} aria-label={`${name}: ${s.t('sheet.tempAdd')}`} disabled={temp >= MAX_TEMP_DOTS} onClick={() => setTemp(temp + 1)}>
            +
          </button>
        </span>
      )}
    </span>
  );
  return (
    <div className={`fld dots-fld${f.markFirst ? ' mark-first' : ''}`} data-dots={f.id} {...tip(f.id)}>
      {f.markFirst && dotsBlock}
      {pick ? (
        <button
          type="button"
          className="dots-label pick"
          title={s.t('sheet.pickRoll', { name })}
          onClick={() => pick.pickPool(f.pool !== 'ability' ? { attribute: f.id } : { ability: f.id, ...(f.defaultAttribute ? { attribute: f.defaultAttribute } : {}) })}
        >
          {name}
        </button>
      ) : (
        <span className="dots-label">{name}</span>
      )}
      {!f.markFirst && dotsBlock}
      {f.roll && s.rolls && s.rollKind === 'kepler' && (
        <KeplerButton label={rollName} level={s.ev.value(f.id)} rolls={s.rolls} />
      )}
      {/* the slot is always there, so that the dots do not jump sideways when the button appears */}
      <span className="reset-slot">
        {!f.grow && <ResetButton id={f.id} />}
      </span>
    </div>
  );
}

/**
 * The health levels (World of Darkness): a box for every level, a click goes round empty, bashing `/`, lethal `X` and aggravated `*`. Under them how
 * many boxes are marked, of which kind, and the penalty that the sheet's `wound_penalty` works out (it goes into every roll of the sheet).
 */
function HealthFld({ f }: { f: HealthField }) {
  const s = useSheet();
  const boxes = healthBoxes(s.values[f.id], f.levels);
  const marked = boxes.filter((b) => b > 0).length;
  const count = (k: number) => boxes.filter((b) => b === k).length;
  const kinds = [1, 2, 3].filter((k) => count(k) > 0).map((k) => `${s.L(`${f.id}.state.${k}`)} ${count(k)}`);
  const set = (i: number, state: number) => {
    const next = boxes.map((b, j) => (j === i ? state : b));
    while (next.length > 0 && next[next.length - 1] === 0) next.pop();
    s.set(f.id, next.length > 0 ? next : undefined);
  };
  const penalty = s.ev.field('wound_penalty') ? s.ev.value('wound_penalty') : null;
  const deepest = s.ev.value(f.id);
  return (
    <div className="fld health-fld" data-health={f.id}>
      <span className="lab-row">
        <span {...tip(f.id)}>{s.L(f.id)}</span>
        <output name={`${f.id}-count`} className="health-count">
          {s.t('sheet.health.count', { n: marked, max: f.levels })}
        </output>
      </span>
      <ol className="health-track">
        {boxes.map((b, i) => {
          const level = s.L(`${f.id}.level.${i + 1}`);
          const state = b > 0 ? s.L(`${f.id}.state.${b}`) : s.t('sheet.health.empty');
          return (
            <li key={i} className={`health-level${b > 0 ? ' hit' : ''}`}>
              <button
                type="button"
                className={`health-box s${b}`}
                name={`${f.id}-${i + 1}`}
                aria-label={`${level}: ${state}`}
                title={s.t('sheet.health.cycle')}
                onClick={() => set(i, (b + 1) % (HEALTH_STATES + 1))}
                onContextMenu={(e) => {
                  // a right click (a long press) empties the box at once
                  e.preventDefault();
                  if (b > 0) set(i, 0);
                }}
              >
                {HEALTH_MARKS[b]}
              </button>
              <span className="health-name">{level}</span>
            </li>
          );
        })}
      </ol>
      <small className="muted health-sum">
        {kinds.length > 0 ? kinds.join(' · ') : s.t('sheet.health.none')}
        {typeof penalty === 'number' && penalty !== 0 ? ` · ${s.t('sheet.health.penalty', { n: -penalty })}` : ''}
        {typeof deepest === 'number' && deepest >= f.levels ? ` · ${s.t('sheet.health.down')}` : ''}
      </small>
    </div>
  );
}

/** Two values on one line: the first fills it from the left, the second from the right, and they never overlap. */
function TugFld({ f }: { f: TugField }) {
  const s = useSheet();
  const whole = (id: string): number => {
    const v = s.ev.value(id);
    return typeof v === 'number' ? Math.max(0, Math.min(f.max, Math.round(v))) : 0;
  };
  const a = whole(f.id);
  const b = whole(f.other);
  const full = a + b >= f.max;
  const setA = (n: number) => s.set(f.id, Math.max(0, Math.min(n, f.max - b)) || undefined);
  const setB = (n: number) => s.set(f.other, Math.max(0, Math.min(n, f.max - a)) || undefined);
  const nameA = s.L(f.id);
  const nameB = s.L(f.other);
  /** A click on a box: one that is filled takes the value back to it (or one lower), an empty one goes to the nearer end. */
  const click = (i: number) => {
    if (i <= a) return setA(i === a ? i - 1 : i);
    if (i > f.max - b) {
      const k = f.max - i + 1;
      return setB(k === b ? k - 1 : k);
    }
    return i - a <= f.max - b - i + 1 ? setA(i) : setB(f.max - i + 1);
  };
  const stepper = (name: string, value: number, set: (n: number) => void, room: boolean) => (
    <span className="tug-step">
      <button type="button" aria-label={s.t('sheet.tugLess', { name })} disabled={value <= 0} onClick={() => set(value - 1)}>
        −
      </button>
      <b>{value}</b>
      <button type="button" aria-label={s.t('sheet.tugMore', { name })} disabled={!room} onClick={() => set(value + 1)}>
        +
      </button>
    </span>
  );
  return (
    <div className="fld tug-fld" data-tug={f.id}>
      <div className="tug-head">
        <span className="tug-name q" {...tip(f.id)}>
          {nameA}
          {stepper(nameA, a, setA, !full)}
        </span>
        <span className="tug-name p" {...tip(f.other)}>
          {stepper(nameB, b, setB, !full)}
          {nameB}
        </span>
      </div>
      <div className="tug-line" role="group" aria-label={`${nameA} / ${nameB}`}>
        {Array.from({ length: f.max }, (_, i) => i + 1).map((i) => (
          <button key={i} type="button" className={`tug-box${i <= a ? ' q' : i > f.max - b ? ' p' : ''}`} aria-label={`${i}`} onClick={() => click(i)} />
        ))}
      </div>
      {full && <small className="muted tug-full">{s.t('sheet.tugFull')}</small>}
    </div>
  );
}

/** Every group of a section is a small tab of its own: the nine Spheres of a mage, each with its texts. */
function TabbedGroups({ sec }: { sec: Section }) {
  const s = useSheet();
  const groups = groupFields(sec.fields).filter((g): g is { group: string; fields: Field[] } => g.group !== undefined);
  const key = `erpegownik.sub.${sec.id}`;
  const [wanted, setWanted] = useState<string>(() => {
    try {
      return window.sessionStorage.getItem(key) ?? '';
    } catch {
      return '';
    }
  });
  const active = groups.find((g) => g.group === wanted) ?? groups[0];
  if (!active) return null;
  const pick = (g: string) => {
    setWanted(g);
    try {
      window.sessionStorage.setItem(key, g);
    } catch {
      /* the choice is only a convenience */
    }
  };
  /** The rating of the trait that a group of texts belongs to, to show in its tab. */
  const rating = (g: { fields: Field[] }): number | null => {
    const lv = g.fields.find((f): f is LevelsField & { type: 'levels' } => f.type === 'levels');
    if (!lv) return null;
    const v = s.ev.value(lv.of);
    return typeof v === 'number' ? v : 0;
  };
  const onKey = (e: KeyboardEvent) => {
    const i = groups.indexOf(active);
    const next = e.key === 'ArrowRight' ? (i + 1) % groups.length : e.key === 'ArrowLeft' ? (i - 1 + groups.length) % groups.length : -1;
    if (next < 0) return;
    e.preventDefault();
    pick(groups[next]!.group);
    (e.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('button')[next]?.focus();
  };
  return (
    <div className="subtabs-wrap">
      <div className="subtabs" role="tablist" aria-label={s.L(`section.${sec.id}`)} onKeyDown={onKey}>
        {groups.map((g) => {
          const r = rating(g);
          return (
            <button key={g.group} type="button" role="tab" aria-selected={g === active} tabIndex={g === active ? 0 : -1} onClick={() => pick(g.group)}>
              {s.labels[`group.${g.group}`] ?? g.group}
              {r !== null && r > 0 && <span className="badge">{r}</span>}
            </button>
          );
        })}
      </div>
      <div className="subpanel" role="tabpanel">
        {active.fields.map((f) => (
          <FieldView key={f.id} f={f} sectionSize={sec.fields.length} sectionId={sec.id} />
        ))}
      </div>
    </div>
  );
}

/** A text box for every dot that another trait has now (what each dot of a Sphere allows). A template can print the book's own words for a level above its box (`<id>.effect.<n>`). */
function LevelsFld({ f }: { f: LevelsField & { type: 'levels' } }) {
  const s = useSheet();
  const target = s.ev.field(f.of);
  const ofMax = target && target.type === 'dots' ? (target.max ?? 5) : 5;
  const v = s.ev.value(f.of);
  const rating = Math.max(0, Math.min(f.max, typeof v === 'number' ? Math.round(v) : 0));
  const raw = s.values[f.id];
  const texts: string[] = Array.isArray(raw) ? raw.map((x) => (typeof x === 'string' ? x : '')) : [];
  const setText = (i: number, text: string) => {
    const next = [...texts];
    while (next.length <= i) next.push('');
    next[i] = text;
    while (next.length > 0 && next[next.length - 1] === '') next.pop();
    s.set(f.id, next);
  };
  // texts written for dots above the rating are kept, only not shown
  const above = texts.map((t, i) => (i >= rating && t.trim() !== '' ? i + 1 : 0)).filter((n) => n > 0);
  return (
    <div className="levels" data-levels={f.id}>
      {/* a template can word these itself (<id>.rating, .level, .placeholder, .none, .hidden); an empty .rating leaves out the second row of dots */}
      {s.labels[`${f.id}.rating`] !== '' && (
        <div className="levels-head">
          <span className="dots-label">{s.labels[`${f.id}.rating`] ?? s.t('sheet.sphereRating', { name: s.L(f.of) })}</span>
          <DotRow value={rating} max={ofMax} label={s.L(f.of)} onPick={(k) => s.set(f.of, k === rating ? k - 1 : k)} />
        </div>
      )}
      {rating === 0 && <p className="muted small">{s.labels[`${f.id}.none`] ?? s.t('sheet.levelsNone')}</p>}
      {Array.from({ length: rating }, (_, i) => i + 1).map((n) => (
        <label key={n} className="fld area level">
          <span className="level-title">
            {(s.labels[`${f.id}.level`] ?? s.t('sheet.levelN', { n: '{n}' })).replace('{n}', String(n))} <span className="level-dots">{'●'.repeat(n)}</span>
          </span>
          {/* what the book says about this level (label <id>.effect.<n>), apart from the player's own text below it */}
          {s.labels[`${f.id}.effect.${n}`] && <small className="muted level-effect" data-level-effect={n}>{s.labels[`${f.id}.effect.${n}`]}</small>}
          <Area where={`${s.tpl}:${f.id}.level`} name={`${f.id}_${n}`} rows={3} maxLength={5000} placeholder={s.labels[`${f.id}.placeholder`] ?? s.t('sheet.levelPlaceholder')} value={texts[n - 1] ?? ''} onChange={(e) => setText(n - 1, e.target.value)} />
        </label>
      ))}
      {above.length > 0 && <small className="muted">{(s.labels[`${f.id}.hidden`] ?? s.t('sheet.levelsHidden', { levels: '{levels}' })).replace('{levels}', above.join(', '))}</small>}
    </div>
  );
}

function TableFld({ f, showLabel }: { f: TableField & { type: 'table' }; showLabel: boolean }) {
  const s = useSheet();
  const rr = f.rolls;
  /** The buttons of a weapon: attack (a combat roll) next to its skill value, damage next to the dice. */
  const weaponButtons = (col: string, name: string, cells: Record<string, Val>, row: Row | undefined, damageText: string) => {
    if (!rr || !s.rolls) return null;
    if (col === rr.attack) {
      const malfunction = rr.malfunction ? Number(str(row?.[rr.malfunction]).trim()) : NaN;
      const bonus = s.ev.value('damage_bonus');
      const expr = damageText.trim() ? withDamageBonus(damageText, typeof bonus === 'string' ? bonus : null) : undefined;
      return (
        <RollButton
          label={s.t('roll.attack', { name })}
          target={cells[col]}
          rolls={s.rolls}
          test="combat"
          damage={expr ? { label: s.t('roll.damage', { name }), expr } : undefined}
          malfunction={Number.isInteger(malfunction) && malfunction >= 1 && malfunction <= 100 ? malfunction : undefined}
        />
      );
    }
    if (col === rr.damage) {
      const bonus = s.ev.value('damage_bonus');
      const expr = damageText.trim() ? withDamageBonus(damageText, typeof bonus === 'string' ? bonus : null) : undefined;
      const missingBonus = damageText.trim() !== '' && expr === undefined;
      return <DiceButton label={s.t('roll.damage', { name })} expr={expr} rolls={s.rolls} unit="damage" why={missingBonus ? s.t('roll.damageNoBonus') : s.t('roll.damageWhy')} />;
    }
    return null;
  };
  const stored = s.values[f.id];
  const rows: Row[] = Array.isArray(stored) ? (stored as Row[]) : [];
  const colLabel = (cid: string) => s.L(`${f.id}.${cid}`);
  // A longer text of a row goes on a line of its own under the row, as wide as the table
  const cols = f.columns.filter((c) => c.type !== 'textarea' || c.inline);
  const longCols = f.columns.filter((c) => c.type === 'textarea' && !c.inline);
  const widths = cols.some((c) => c.width !== undefined);
  const sk = f.skills;
  /** "Walka Wręcz (Bicz)": the kind and the name of an extra skill, as it is called in the log and in the weapons list. */
  const skillName = (r: Row): string => {
    const kind = sk ? str(r[sk.prefix]) : '';
    const name = sk ? str(r[sk.name]).trim() : '';
    const kindText = kind ? s.L(`${f.id}.${sk!.prefix}.${kind}`) : '';
    return kindText && name ? `${kindText} (${name})` : kindText || name || s.t('sheet.skillUnnamed');
  };

  /** The extra skills a weapon can use (combat kinds, and those with no kind), by the name they are called. */
  const extras = (tableId: string) => {
    const table = s.ev.field(tableId);
    if (!table || table.type !== 'table' || !table.skills) return [];
    const list = s.ev.extraSkills(tableId).filter((x) => x.combat);
    const stored = Array.isArray(s.values[tableId]) ? (s.values[tableId] as Row[]) : [];
    const cfg = table.skills;
    return list.map((x) => {
      const r = stored.find((row) => `${tableId}:${str(row['_id'])}` === x.ref) ?? {};
      const kindText = x.prefix ? s.L(`${tableId}.${cfg.prefix}.${x.prefix}`) : '';
      return { ref: x.ref, title: kindText && x.name ? `${kindText} (${x.name})` : kindText || x.name || str(r[cfg.name]) || s.t('sheet.skillUnnamed') };
    });
  };

  // Rows that were added before they had an id of their own get one (other fields point at a row by it)
  useEffect(() => {
    if (f.rowIds && rows.some((r) => typeof r['_id'] !== 'string')) s.set(f.id, rows.map((r) => (typeof r['_id'] === 'string' ? r : { ...r, _id: newRowId() })));
  }, [f.rowIds, f.id, rows, s]);

  const setRows = (next: Row[]) => s.set(f.id, next);
  /** Several cells of one row in one save (a roll sets the number of boxes, empties the used ones and remembers the dice). */
  const setCells = (index: number, changes: Record<string, unknown>) => {
    s.set(
      f.id,
      rows.map((r, j) => {
        if (j !== index) return r;
        const copy: Row = { ...r };
        for (const [k, v] of Object.entries(changes)) {
          if (v === undefined || v === '') delete copy[k];
          else copy[k] = v;
        }
        return copy;
      }),
    );
  };
  const setCell = (index: number, col: string, value: unknown) => {
    const next = rows.map((r, i) => {
      if (i !== index) return r;
      const copy: Row = { ...r };
      if (value === undefined || value === '') delete copy[col];
      else copy[col] = value;
      return copy;
    });
    s.set(f.id, next);
  };

  return (
    <div className="tbl">
      {showLabel && <h3>{s.L(f.id)}</h3>}
      <div className="table-wrap">
        <table className={`grid-table t-${f.id}${widths ? ' sized' : ''}`}>
          <thead>
            <tr>
              {cols.map((c) => (
                <th
                  key={c.id}
                  className={`${isTextColumn(c) ? '' : 'num'}${c.type === 'supply' ? ' supply-col' : ''}`}
                  // a supply keeps the room of all its boxes (the number, the dice and one box per possible use), so the row never jumps
                  style={c.width !== undefined ? { width: `${c.width}%` } : c.type === 'supply' ? { width: `${5.6 + (c.max ?? 12) * 1.45}rem` } : undefined}
                >
                  {colLabel(c.id)}
                </th>
              ))}
              <th aria-hidden="true" className="rm-col" />
            </tr>
          </thead>
          <tbody>
            {(f.fixedRows ?? []).map((fr) => {
              const cells = s.ev.row(f.id, { fixedId: fr.id });
              return (
                <tr key={fr.id} className="fixed">
                  {cols.map((c) => {
                    const spec = fr.cells[c.id];
                    const v = cells[c.id] ?? null;
                    const text = spec?.textKey ? s.L(spec.textKey) : v === null ? '' : String(v);
                    const nameSpec = rr ? fr.cells[rr.name] : undefined;
                    const name = nameSpec?.textKey ? s.L(nameSpec.textKey) : s.t('sheet.weaponUnnamed');
                    const damageSpec = rr ? fr.cells[rr.damage] : undefined;
                    const damageText = damageSpec?.textKey ? s.L(damageSpec.textKey) : '';
                    return (
                      <td key={c.id} className={isTextColumn(c) ? '' : 'num'}>
                        {text}
                        {weaponButtons(c.id, name, cells, undefined, damageText)}
                      </td>
                    );
                  })}
                  <td />
                </tr>
              );
            })}
            {rows.map((row, i) => {
              const cells = s.ev.row(f.id, { values: row });
              const weaponName = rr ? str(row[rr.name]).trim() || s.t('sheet.weaponUnnamed') : '';
              const damageText = rr ? str(row[rr.damage]) : '';
              return (
                <Fragment key={i}>
                <tr>
                  {cols.map((c) => (
                    <td key={c.id} data-col={c.id} data-label={colLabel(c.id)} className={`${isTextColumn(c) ? '' : 'num'}${(rr && (c.id === rr.attack || c.id === rr.damage)) || (sk && c.id === sk.value) || (c.id === 'weapon_skill' && s.rolls && str(row[c.id])) ? ' has-roll' : ''}`}>
                      {sk && c.id === sk.value && s.rolls && (
                        <RollButton
                          label={skillName(row)}
                          target={typeof row[sk.value] === 'number' ? row[sk.value] : row[sk.base]}
                          rolls={s.rolls}
                          test={sk.combat.includes(str(row[sk.prefix])) ? 'combat' : 'skill'}
                        />
                      )}
                      {rr && (c.id === rr.attack || c.id === rr.damage) && weaponButtons(c.id, weaponName, cells, row, damageText)}
                      {c.id === 'weapon_skill' && s.rolls && str(row[c.id]) && (
                        <button
                          type="button"
                          className="rollbtn"
                          name={`${f.id}_${i}_attack`}
                          title={s.t('roll.yz.attack', { name: str(row[f.columns[0]!.id]).trim() || '?' })}
                          aria-label={s.t('roll.yz.attack', { name: str(row[f.columns[0]!.id]).trim() || '?' })}
                          onClick={() => s.rolls?.pickPool({ action: `attack:${i}` })}
                        >
                          🎲
                        </button>
                      )}
                      {c.type === 'computed' ? (
                        <span className="calc-cell">{formatValue(cells[c.id] ?? null, s.lang)}</span>
                      ) : c.type === 'choice' ? (
                        <select name={`${f.id}_${i}_${c.id}`} aria-label={colLabel(c.id)} value={str(row[c.id])} onChange={(e) => setCell(i, c.id, e.target.value)}>
                          <option value="">—</option>
                          {c.options.map((o) => (
                            <option key={o} value={o}>
                              {s.L(`${f.id}.${c.id}.${o}`)}
                            </option>
                          ))}
                        </select>
                      ) : c.type === 'select' ? (
                        <select name={`${f.id}_${i}_${c.id}`} aria-label={colLabel(c.id)} value={str(row[c.id])} onChange={(e) => setCell(i, c.id, e.target.value)}>
                          <option value="">—</option>
                          {c.options.map((o) => (
                            <option key={o} value={o}>
                              {s.L(o)}
                            </option>
                          ))}
                          {c.plus && extras(c.plus).length > 0 && (
                            <optgroup label={s.L(c.plus)}>
                              {extras(c.plus).map((x) => (
                                <option key={x.ref} value={x.ref}>
                                  {x.title}
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                      ) : c.type === 'text' ? (
                        <>
                          <input
                            type="text"
                            maxLength={500}
                            name={`${f.id}_${i}_${c.id}`}
                            aria-label={colLabel(c.id)}
                            list={c.suggest ? `dl-${f.id}-${c.id}` : undefined}
                            value={str(row[c.id])}
                            onChange={(e) => setCell(i, c.id, e.target.value)}
                          />
                          {c.suggest && i === 0 && <Suggestions id={`dl-${f.id}-${c.id}`} list={c.suggest} />}
                        </>
                      ) : c.type === 'checkbox' ? (
                        <input
                          type="checkbox"
                          name={`${f.id}_${i}_${c.id}`}
                          aria-label={colLabel(c.id)}
                          checked={row[c.id] === 1}
                          onChange={(e) => setCell(i, c.id, e.target.checked ? 1 : '')}
                        />
                      ) : c.type === 'dots' ? (
                        <DotRow
                          value={typeof row[c.id] === 'number' ? (row[c.id] as number) : 0}
                          max={c.max ?? 5}
                          label={colLabel(c.id)}
                          onPick={(k) => setCell(i, c.id, k === row[c.id] ? k - 1 : k)}
                        />
                      ) : c.type === 'supply' ? (
                        <SupplyCell
                          label={colLabel(c.id)}
                          name={`${f.id}_${i}_${c.id}`}
                          rowLabel={str(row[f.columns[0]!.id]).trim()}
                          total={typeof row[c.id] === 'number' ? (row[c.id] as number) : 0}
                          used={typeof row[`${c.id}_used`] === 'number' ? (row[`${c.id}_used`] as number) : 0}
                          max={c.max ?? 12}
                          dice={typeof row[`${c.id}_dice`] === 'string' ? (row[`${c.id}_dice`] as string) : c.dice}
                          onTotal={(n, dice) => setCells(i, { [c.id]: n, [`${c.id}_used`]: undefined, ...(dice ? { [`${c.id}_dice`]: dice } : {}) })}
                          onUsed={(n) => setCell(i, `${c.id}_used`, n > 0 ? n : undefined)}
                        />
                      ) : c.type === 'textarea' ? (
                        <textarea
                          rows={1}
                          maxLength={5000}
                          name={`${f.id}_${i}_${c.id}`}
                          aria-label={colLabel(c.id)}
                          value={str(row[c.id])}
                          onChange={(e) => setCell(i, c.id, e.target.value)}
                        />
                      ) : (
                        <NumberInput
                          id={`${f.id}_${i}_${c.id}`}
                          min={c.type === 'number' ? (c.min ?? 0) : 0}
                          max={c.type === 'number' ? (c.max ?? 9999) : 9999}
                          label={colLabel(c.id)}
                          value={typeof row[c.id] === 'number' ? (row[c.id] as number) : ''}
                          placeholder={c.from ? (cells[c.id] ?? null) : null}
                          onChange={(v) => setCell(i, c.id, v)}
                        />
                      )}
                    </td>
                  ))}
                  <td className="rm">
                    <button
                      type="button"
                      className="icon"
                      title={s.t('sheet.removeRow')}
                      aria-label={s.t('sheet.removeRow')}
                      onClick={() => setRows(rows.filter((_, j) => j !== i))}
                    >
                      ×
                    </button>
                  </td>
                </tr>
                {longCols.map((c) => (
                  <tr key={c.id} className="row-extra">
                    <td colSpan={cols.length + 1}>
                      <Area
                        where={`${s.tpl}:${f.id}.${c.id}`}
                        rows={2}
                        maxLength={5000}
                        aria-label={colLabel(c.id)}
                        placeholder={colLabel(c.id)}
                        value={str(row[c.id])}
                        onChange={(e) => setCell(i, c.id, e.target.value)}
                      />
                    </td>
                  </tr>
                ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="btn-row inline">
        <button type="button" className="btn sm" onClick={() => s.set(f.id, [...rows, f.rowIds ? { _id: newRowId() } : {}])}>
          {s.t('sheet.addRow')}
        </button>
        {f.columns.map((c) =>
          c.type === 'supply' && c.reset ? (
            <button
              key={c.id}
              type="button"
              className="btn sm"
              name={`${f.id}-${c.id}-reset`}
              disabled={!rows.some((r) => typeof r[`${c.id}_used`] === 'number' && (r[`${c.id}_used`] as number) > 0)}
              onClick={() => s.set(f.id, rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== `${c.id}_used`))))}
            >
              ↺ {s.L(`${f.id}.${c.id}.reset`)}
            </button>
          ) : null,
        )}
      </div>
    </div>
  );
}
