import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  boostYearZero,
  canAct,
  buyKepler,
  canActKepler,
  canActYearZero,
  canBuyKepler,
  canPushIronAngels,
  iaComplication,
  pushIronAngels,
  canRerollKepler,
  canRerollFallout,
  falloutRolled,
  rerollFallout,
  KEPLER_DEFAULT_DICE,
  KEPLER_MAX_BOUGHT,
  KEPLER_MAX_DICE,
  rerollKepler,
  canBoostYearZero,
  canLuckYearZero,
  canPush,
  canPushYearZero,
  canSpendLuck,
  luckYearZero,
  OBSCURE_MAX_ENERGY,
  pushYearZero,
  YEARZERO_BOOSTS,
  createRng,
  describeRoll,
  levelText,
  luckOptions,
  checkDiceExpression,
  performRoll,
  pushRoll,
  spendLuck as spendLuckLocal,
  RollError,
  usedKey,
  type CardEvaluator,
  type CardSettings,
  type DevelopmentRollResult,
  type DotsField,
  type NumberField,
  type Labels,
  type Locale,
  type LuckLevel,
  type PercentileRequest,
  type PercentileResult,
  type GraalRollResult,
  type KeplerDieKind,
  type KeplerRollResult,
  type FalloutDamageRollResult,
  type FalloutRollResult,
  type IronAngelsRollResult,
  type ObscureRollResult,
  type PoolRequest,
  type TestKind,
  type YearZeroBoost,
  type YearZeroResult,
  type RollRequest,
  type RollResult,
  type SkillField,
  type Template,
  type Val,
  type Values,
} from '@chronomancer/engine';
import { api, ApiError, type DiscordStatus, type NamedId } from '../api';
import { getPref, setPref } from '../consent';
import { useI18n, type TKey } from '../i18n';
import { Hint } from '../ui';
import { FalloutBar, FalloutBody, type FoCtl } from './fallout';
import { IronAngelsBar, IronAngelsBody, IronAngelsVehicleBar, type IaCtl, type IavCtl } from './ironangels';

/** Rolls and settings of one card. Local rolls are made here, in the browser; Discord rolls are made by the server. */

/** Why a roll went out from the bot and not as the player (the server says it after a Discord roll and after the test message). */
interface HookNote {
  via?: 'webhook' | 'bot';
  hook?: string;
  hookDetail?: string;
}
function hookWhy(t: (key: TKey) => string, a: HookNote): string | undefined {
  if (a.via !== 'bot' || !a.hook) return undefined;
  const text =
    a.hook === 'no_permission' ? t('roll.hook.noPermission') : a.hook === 'name' ? t('roll.hook.name') : a.hook === 'rejected' ? t('roll.hook.rejected') : t('roll.hook.unavailable');
  return a.hookDetail ? `${text} (${a.hookDetail})` : text;
}

const localRng = createRng();
const LOG_SIZE = 60;

// ---------------------------------------------------------------------------
// The log: everything that happened at the table, newest first
// ---------------------------------------------------------------------------

export interface RollEntry {
  id: number;
  at: number;
  /** A roll... */
  result?: RollResult;
  /** ...or a note, such as "development applied". */
  note?: { title: string; lines: string[] };
  /** What was asked, so that a local push can roll the same test again. */
  request?: RollRequest;
  /** The roll was written to the log of the campaign (and its session of the day). */
  logged?: boolean;
  /** It was meant for the log of the campaign, but the server did not write it (the card is no longer in that campaign). */
  notLogged?: boolean;
  /** The message reached the Discord channel. */
  sent?: boolean;
  /** The message waits in Discord's queue (the channel is busy). */
  queued?: boolean;
  /** Why it did not reach Discord, when the card is set to Discord. */
  notSent?: string;
  /** It reached Discord, but from the bot itself and not as the player: what the server said (worded where it is drawn). */
  asBot?: HookNote;
  /** A skill that this roll succeeded with and that can be ticked for the development phase (Keeper's Book p. 105). */
  markId?: string;
  /** The server's id of a failed roll that can still be pushed or bought up. */
  rollId?: string;
  /** The damage of the weapon this attack was made with: after a hit it can be rolled from the log. */
  damage?: { label: string; expr: string };
  /** The Wind of Corruption was raised from this Mroczny Graal roll (the button is gone). */
  windRaised?: boolean;
  /** The Energy Points a failed OBSCURE test cost were taken off the card from this entry (the button is gone). */
  peTaken?: boolean;
  /** A failure that can still be pushed or bought up (pp. 95-96, 110, 111): what exactly depends on the test, see `canPush` and `canSpendLuck`. */
  actions?: boolean;
}

/** What a roll may carry besides the request. */
export interface RollMeta {
  /** The skill it was made for: a success can be ticked for development. */
  markId?: string;
  /** The attack of a weapon: its damage, to be rolled after a hit. */
  damage?: { label: string; expr: string };
}

/** What a click on the name of an attribute or an ability puts in the dice roller of a Mage sheet. */
export interface PoolPick {
  /** Changes with every click, so that clicking the same name twice still counts. */
  n: number;
  attribute?: string;
  ability?: string;
  /** Year Zero: the bartering chip on (an opposed Manipulation test, Vaesen p. 73), and a combat action of the bar (`attack:<row>`, `dodge`, `parry_armed`, `parry_unarmed`). */
  trade?: boolean;
  action?: string;
}

/** A campaign a card may send its rolls to (see GET /api/characters/:id/log-campaigns). */
export interface LogCampaign {
  id: string;
  name: string;
}

export interface RollCtl {
  settings: CardSettings;
  /** The campaign whose log the card's rolls go to; null when the card has none. */
  campaign: LogCampaign | null;
  /** This roll goes to that campaign's log (and Discord); off means a roll that stays on this screen. Back to on after every roll. */
  toCampaign: boolean;
  setToCampaign(on: boolean): void;
  /** The last click on a name in the sheet that picks something for the dice roller; null before the first. */
  pick: PoolPick | null;
  pickPool(p: Omit<PoolPick, 'n'>): void;
  log: RollEntry[];
  busy: boolean;
  error: string | null;
  /** Bonus (+) or penalty (-) dice for the next percentile roll; back to 0 after every roll. */
  dice: number;
  setDice(n: number): void;
  /** The template's `percentileRules`: `dg` makes every percentile and development roll of the sheet a Delta Green one. */
  rules?: 'dg';
  /** Delta Green: the modifier of the next test in per cent (−40..40, starter p. 33); back to 0 after every roll. */
  modifier: number;
  setModifier(n: number): void;
  /** Graal dice for the next Mroczny Graal test; back to 0 after every roll. */
  graal: number;
  setGraal(n: number): void;
  /** Kepler: how many dice and which kind of dice the next test uses; back to six ordinary ones after every roll. */
  kepler: { dice: number; kind: KeplerDieKind };
  setKepler(next: Partial<{ dice: number; kind: KeplerDieKind }>): void;
  roll(req: RollRequest, meta?: RollMeta): Promise<RollResult | undefined>;
  /** Kepler: rerolls one die of a roll, or buys a success with a point of Willpower; a new entry that shows how the roll changed. */
  keplerAct(entryId: number, act: { action: 'reroll'; index: number } | { action: 'buy' }): Promise<KeplerRollResult | undefined>;
  /** Iron Angels: pushes a roll (the whole pool again); a new entry. */
  iaPush(entryId: number): Promise<IronAngelsRollResult | undefined>;
  /** Fallout 2D20: rerolls the picked dice of a test or of a roll of damage; a new entry. */
  foReroll(entryId: number, indices: number[]): Promise<FalloutRollResult | FalloutDamageRollResult | undefined>;
  /** The second and last try of a failed roll (pp. 95-96). */
  push(entryId: number): Promise<void>;
  /** Pays Luck to lower a failed roll to a level (p. 110). Gives the price, or nothing when it did not work. */
  spendLuck(entryId: number, level: LuckLevel): Promise<number | undefined>;
  /** Tajemnice Pętli / Powodzi: a push, Luck or an automatic success on a roll, in place (the entry keeps its place in the log). */
  yearZero(entryId: number, action: 'push' | 'luck' | YearZeroBoost): Promise<YearZeroResult | undefined>;
  /** Rolls the damage of the weapon of an attack that hit (once). */
  rollDamage(entryId: number): Promise<void>;
  /** Remembers that the Wind of Corruption was raised from this entry. */
  markWindRaised(entryId: number): void;
  /** Remembers that the Energy Points a failed OBSCURE test cost were taken off the card from this entry. */
  markPeTaken(entryId: number): void;
  note(title: string, lines: string[]): void;
  clear(): void;
}

/**
 * p. 105: tick a skill after a success, but not after a success that a bonus die helped with (nor, p. 111, one that Luck changed).
 * Delta Green (the starter's sheet, p. 13): the box is ticked after a failure instead.
 */
function markable(req: RollRequest, result: RollResult, meta?: RollMeta): string | undefined {
  if (!meta?.markId || req.kind !== 'percentile' || result.kind !== 'percentile') return undefined;
  const success = result.level !== 'fail' && result.level !== 'fumble';
  if (result.rules === 'dg') return success ? undefined : meta.markId;
  return success && req.dice <= 0 && !result.luck ? meta.markId : undefined;
}

/** Something can still be done about the roll: a push or Luck, or an automatic success. */
const actionable = (r: RollResult): boolean =>
  r.kind === 'yearzero' ? canActYearZero(r) : r.kind === 'kepler' ? canActKepler(r) : r.kind === 'ironangels' ? canPushIronAngels(r) : r.kind === 'fallout' || r.kind === 'falloutdamage' ? canRerollFallout(r) : canAct(r);

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** What the browser kept from an earlier visit is only trusted when it has the shape of an entry. */
function plausible(e: unknown): e is RollEntry {
  if (typeof e !== 'object' || e === null) return false;
  const x = e as Record<string, any>;
  if (!isNum(x['id']) || !isNum(x['at'])) return false;
  if (x['note'] !== undefined) return typeof x['note']?.title === 'string' && Array.isArray(x['note']?.lines) && x['note'].lines.every((l: unknown) => typeof l === 'string');
  const r = x['result'];
  if (typeof r !== 'object' || r === null || typeof r.label !== 'string') return false;
  if (r.kind === 'percentile') return isNum(r.roll) && isNum(r.target) && isNum(r.dice) && Array.isArray(r.tens) && typeof r.level === 'string';
  if (r.kind === 'development') return isNum(r.roll) && isNum(r.value) && isNum(r.after) && typeof r.improved === 'boolean';
  if (r.kind === 'dice') return Array.isArray(r.terms) && isNum(r.total);
  if (r.kind === 'graal') return Array.isArray(r.dice) && isNum(r.dooms) && isNum(r.value) && typeof r.outcome === 'string';
  if (r.kind === 'obscure') return Array.isArray(r.dice) && Array.isArray(r.energyDice) && Array.isArray(r.fearDice) && isNum(r.total) && typeof r.panic === 'boolean';
  if (r.kind === 'kepler') return Array.isArray(r.dice) && Array.isArray(r.each) && isNum(r.level) && isNum(r.bought) && isNum(r.total);
  if (r.kind === 'ironangels') return Array.isArray(r.dice) && Array.isArray(r.each) && isNum(r.successes) && isNum(r.pushes) && isNum(r.maxPushes) && typeof r.strain === 'string';
  if (r.kind === 'fallout') return [r.dice, r.each, r.rerolled, r.was].every(Array.isArray) && isNum(r.successes) && isNum(r.difficulty) && isNum(r.complication);
  if (r.kind === 'falloutdamage') return [r.dice, r.rerolled, r.was].every(Array.isArray) && isNum(r.damage) && isNum(r.effects);
  if (r.kind === 'yearzero') return Array.isArray(r.dice) && Array.isArray(r.rerolled) && Array.isArray(r.boosts) && isNum(r.sixes) && isNum(r.successes);
  if (r.kind === 'pool') return Array.isArray(r.dice) && Array.isArray(r.parts) && isNum(r.difficulty) && isNum(r.successes) && typeof r.outcome === 'string';
  return false;
}

const logKey = (characterId: string) => `erpegownik:log:${characterId}`;

function loadLog(characterId: string): RollEntry[] {
  try {
    const raw = getPref(logKey(characterId));
    const v: unknown = raw ? JSON.parse(raw) : [];
    // Entries from before the kind of test was kept are tests of skills
    const fix = (e: RollEntry): RollEntry => {
      const res = e.result;
      if (res?.kind === 'percentile' && !res.test) e = { ...e, result: { ...res, test: 'skill' } };
      const req = e.request;
      if (req?.kind === 'percentile' && !req.test) e = { ...e, request: { ...req, test: 'skill' } };
      return e;
    };
    return Array.isArray(v) ? v.filter(plausible).map(fix).slice(0, LOG_SIZE) : [];
  } catch {
    return [];
  }
}

function saveLog(characterId: string, log: RollEntry[]): void {
  setPref(logKey(characterId), JSON.stringify(log));
}

/** Today's date on this device, as the diary writes dates; the server decides which session of the campaign is meant by it. */
function localDay(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function useRolls(
  characterId: string,
  settings: CardSettings,
  lang: Locale,
  errText: (code: string) => string,
  campaigns: LogCampaign[] = [],
  rules?: 'dg',
): RollCtl {
  const [log, setLog] = useState<RollEntry[]>(() => loadLog(characterId));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dice, setDice] = useState(0);
  const [modifier, setModifier] = useState(0);
  const [graal, setGraal] = useState(0);
  const [kepler, setKeplerState] = useState<{ dice: number; kind: KeplerDieKind }>({ dice: KEPLER_DEFAULT_DICE, kind: 'normal' });
  const setKepler = useCallback((next: Partial<{ dice: number; kind: KeplerDieKind }>) => setKeplerState((k) => ({ ...k, ...next })), []);
  const counter = useRef(log.reduce((m, e) => Math.max(m, e.id), 0));
  const logRef = useRef(log);
  logRef.current = log;

  useEffect(() => saveLog(characterId, log), [characterId, log]);
  // The card was set to fewer bonus and penalty dice than are chosen now
  useEffect(() => {
    if (Math.abs(dice) > settings.rules.maxDice) setDice(0);
  }, [dice, settings.rules.maxDice]);

  const add = useCallback((entry: Omit<RollEntry, 'id' | 'at'>) => {
    setLog((l) => [{ ...entry, id: ++counter.current, at: Date.now() }, ...l].slice(0, LOG_SIZE));
  }, []);
  const patch = useCallback((id: number, change: Partial<RollEntry>) => {
    setLog((l) => l.map((e) => (e.id === id ? { ...e, ...change } : e)));
  }, []);

  const [toCampaign, setToCampaign] = useState(true);
  const campaign: LogCampaign | null = settings.logCampaign ? (campaigns.find((c) => c.id === settings.logCampaign) ?? { id: settings.logCampaign, name: '' }) : null;
  const discordSet = settings.roll.mode === 'discord' && Boolean(settings.roll.channelId);
  // A card with a campaign rolls through the server (which logs it and posts to Discord, when that is set) unless this roll is kept local;
  // a card without one rolls through the server only for Discord, as before.
  const viaServer = campaign ? toCampaign : discordSet;

  /** Runs one thing that rolls, with the busy flag and the error line around it. */
  const guarded = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
      setBusy(true);
      setError(null);
      try {
        return await fn();
      } catch (e) {
        setError(errText(e instanceof ApiError ? e.code : e instanceof RollError ? e.code : 'default'));
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [errText],
  );

  type Answer = { result: RollResult; rollId?: string; posted?: boolean; queued?: boolean; error?: string; cost?: number; logged?: boolean } & HookNote;
  const fromAnswer = (a: Answer, wantLog: boolean) => ({
    logged: a.logged === true ? true : undefined,
    notLogged: wantLog && a.logged !== true ? true : undefined,
    sent: a.posted === true,
    queued: a.queued,
    notSent: a.error ? errText(a.error) : undefined,
    asBot: a.posted === true && a.via === 'bot' && a.hook ? { via: a.via, hook: a.hook, hookDetail: a.hookDetail } : undefined,
  });

  const roll = useCallback(
    (req: RollRequest, meta?: RollMeta) =>
      guarded(async () => {
        // No bonus or penalty dice on a Sanity test (Keeper's Book p. 170)
        if (req.kind === 'percentile' && req.test === 'sanity') req = { ...req, dice: 0 };
        // Delta Green: no bonus dice, the Handler's modifier instead (starter p. 33); its development adds 1D4
        if (rules === 'dg' && req.kind === 'percentile') req = { ...req, rules, dice: 0, ...(modifier !== 0 ? { modifier } : {}) };
        if (rules === 'dg' && req.kind === 'development') req = { ...req, rules };
        let entry: Omit<RollEntry, 'id' | 'at'>;
        if (viaServer) {
          const a = await api<Answer>('POST', `/api/characters/${characterId}/roll`, { request: req, lang, today: localDay() });
          entry = { result: a.result, request: req, ...fromAnswer(a, campaign !== null), rollId: a.rollId, actions: actionable(a.result) && a.rollId !== undefined, markId: markable(req, a.result, meta), damage: meta?.damage };
        } else {
          const result = performRoll(req, localRng);
          entry = { result, request: req, sent: false, actions: actionable(result), markId: markable(req, result, meta), damage: meta?.damage };
        }
        add(entry);
        setToCampaign(true);
        if (req.kind === 'percentile' && req.dice !== 0) setDice(0);
        if (req.kind === 'percentile' && modifier !== 0) setModifier(0);
        if (req.kind === 'graal' && req.graal !== 0) setGraal(0);
        if (req.kind === 'kepler') setKeplerState({ dice: KEPLER_DEFAULT_DICE, kind: 'normal' });
        return entry.result!;
      }),
    [guarded, viaServer, campaign, characterId, lang, add, errText, rules, modifier],
  );

  const push = useCallback(
    async (entryId: number) => {
      const e = logRef.current.find((x) => x.id === entryId);
      if (!e || !e.actions || e.request?.kind !== 'percentile') return;
      patch(entryId, { actions: false }); // one try only, whatever happens next
      await guarded(async () => {
        const meta: RollMeta = { markId: e.markId };
        if (e.rollId) {
          const a = await api<Answer>('POST', `/api/characters/${characterId}/roll/${e.rollId}/push`, { lang, today: localDay() });
          add({ result: a.result, request: e.request, ...fromAnswer(a, e.logged === true), markId: markable(e.request!, a.result, meta), damage: e.damage });
        } else {
          const result = pushRoll(e.request as PercentileRequest, localRng);
          add({ result, request: e.request, sent: false, markId: markable(e.request!, result, meta), damage: e.damage });
        }
      });
    },
    [guarded, characterId, lang, add, patch, errText],
  );

  const spendLuck = useCallback(
    async (entryId: number, level: LuckLevel) => {
      const e = logRef.current.find((x) => x.id === entryId);
      if (!e || !e.actions || e.result?.kind !== 'percentile') return undefined;
      return guarded(async () => {
        const meta: RollMeta = { markId: e.markId };
        let result: RollResult;
        let cost: number;
        let extra: Partial<RollEntry> = { sent: false };
        if (e.rollId) {
          const a = await api<Answer>('POST', `/api/characters/${characterId}/roll/${e.rollId}/luck`, { level, lang, today: localDay() });
          result = a.result;
          cost = a.cost ?? 0;
          extra = fromAnswer(a, e.logged === true);
        } else {
          const bought = spendLuckLocal(e.result as PercentileResult, level);
          if (!bought) throw new RollError('empty_pool'); // cannot happen: the buttons only offer reachable levels
          result = bought;
          cost = bought.luck!.spent;
        }
        // the old roll is replaced by the new one: its damage and its tick go (the first would otherwise be dealt twice, and p. 111 forbids the second)
        patch(entryId, { actions: false, damage: undefined, markId: undefined });
        add({ result, request: e.request, ...extra, markId: markable(e.request!, result, meta), damage: e.damage });
        return cost;
      });
    },
    [guarded, characterId, lang, add, patch, errText],
  );

  const yearZero = useCallback(
    async (entryId: number, action: 'push' | 'luck' | YearZeroBoost) => {
      const e = logRef.current.find((x) => x.id === entryId);
      if (!e || !e.actions || e.result?.kind !== 'yearzero') return undefined;
      const before = e.result;
      return guarded(async () => {
        let result: YearZeroResult | undefined;
        let extra: Partial<RollEntry> = {};
        let nextId: string | undefined;
        if (e.rollId) {
          const a = await api<Answer>('POST', `/api/characters/${characterId}/roll/${e.rollId}/yearzero`, { action, lang, today: localDay() });
          result = a.result.kind === 'yearzero' ? a.result : undefined;
          extra = fromAnswer(a, e.logged === true);
          nextId = a.rollId;
        } else {
          result = action === 'push' ? pushYearZero(before, localRng) : action === 'luck' ? luckYearZero(before, localRng) : boostYearZero(before, action);
          extra = { sent: false };
        }
        if (!result) throw new RollError('empty_pool'); // cannot happen: the buttons only offer what is possible
        // the roll that was made stays as it was, and the push, Luck or boost is a new entry that shows how it came about
        patch(entryId, { actions: false });
        add({ result, request: e.request, ...extra, rollId: nextId, actions: actionable(result) && (!e.rollId || nextId !== undefined) });
        return result;
      });
    },
    [guarded, characterId, lang, add, patch, errText],
  );

  const keplerAct = useCallback(
    async (entryId: number, act: { action: 'reroll'; index: number } | { action: 'buy' }) => {
      const e = logRef.current.find((x) => x.id === entryId);
      if (!e || !e.actions || e.result?.kind !== 'kepler') return undefined;
      const before = e.result;
      return guarded(async () => {
        let result: KeplerRollResult | undefined;
        let extra: Partial<RollEntry> = {};
        let nextId: string | undefined;
        if (e.rollId) {
          const a = await api<Answer>('POST', `/api/characters/${characterId}/roll/${e.rollId}/kepler`, { ...act, lang, today: localDay() });
          result = a.result.kind === 'kepler' ? a.result : undefined;
          extra = fromAnswer(a, e.logged === true);
          nextId = a.rollId;
        } else {
          const next = act.action === 'reroll' ? rerollKepler(before, act.index, localRng) : buyKepler(before);
          result = next ? { ...next, label: before.label } : undefined;
          extra = { sent: false };
        }
        if (!result) throw new RollError('empty_pool'); // cannot happen: the buttons only offer what is possible
        // the roll that was made stays as it was, and the reroll or the bought success is a new entry that shows how it came about
        patch(entryId, { actions: false });
        add({ result, request: e.request, ...extra, rollId: nextId, actions: canActKepler(result) && (!e.rollId || nextId !== undefined) });
        return result;
      });
    },
    [guarded, characterId, lang, add, patch, errText],
  );

  const foReroll = useCallback(
    async (entryId: number, indices: number[]) => {
      const e = logRef.current.find((x) => x.id === entryId);
      const before = e?.result;
      const request = e?.request;
      if (!e || !e.actions || (before?.kind !== 'fallout' && before?.kind !== 'falloutdamage') || (request?.kind !== 'fallout' && request?.kind !== 'falloutdamage')) return undefined;
      return guarded(async () => {
        let result: FalloutRollResult | FalloutDamageRollResult | undefined;
        let extra: Partial<RollEntry> = {};
        let nextId: string | undefined;
        if (e.rollId) {
          const a = await api<Answer>('POST', `/api/characters/${characterId}/roll/${e.rollId}/fallout`, { action: 'reroll', indices, lang, today: localDay() });
          result = a.result.kind === 'fallout' || a.result.kind === 'falloutdamage' ? a.result : undefined;
          extra = fromAnswer(a, e.logged === true);
          nextId = a.rollId;
        } else {
          const next = rerollFallout(before, indices, localRng);
          result = next ? falloutRolled(request, next) : undefined;
          extra = { sent: false };
        }
        if (!result) throw new RollError('empty_pool'); // cannot happen: only dice that may be rerolled can be picked
        // the roll that was made stays as it was, and the reroll is a new entry that shows how it came about
        patch(entryId, { actions: false });
        add({ result, request, ...extra, rollId: nextId, actions: canRerollFallout(result) && (!e.rollId || nextId !== undefined) });
        return result;
      });
    },
    [guarded, characterId, lang, add, patch, errText],
  );

  const iaPush = useCallback(
    async (entryId: number) => {
      const e = logRef.current.find((x) => x.id === entryId);
      if (!e || !e.actions || e.result?.kind !== 'ironangels') return undefined;
      const before = e.result;
      return guarded(async () => {
        let result: IronAngelsRollResult | undefined;
        let extra: Partial<RollEntry> = {};
        let nextId: string | undefined;
        if (e.rollId) {
          const a = await api<Answer>('POST', `/api/characters/${characterId}/roll/${e.rollId}/ironangels`, { action: 'push', lang, today: localDay() });
          result = a.result.kind === 'ironangels' ? a.result : undefined;
          extra = fromAnswer(a, e.logged === true);
          nextId = a.rollId;
        } else {
          const next = pushIronAngels(before, localRng);
          result = next ? { ...next, label: before.label, ...(before.parts ? { parts: before.parts } : {}) } : undefined;
          extra = { sent: false };
        }
        if (!result) throw new RollError('empty_pool'); // cannot happen: the button is only offered while a push is allowed
        // the roll that was made stays as it was; the push is a new entry (p. 37: the second roll stands)
        patch(entryId, { actions: false });
        add({ result, request: e.request, ...extra, rollId: nextId, actions: canPushIronAngels(result) && (!e.rollId || nextId !== undefined) });
        return result;
      });
    },
    [guarded, characterId, lang, add, patch, errText],
  );

  const rollDamage = useCallback(
    async (entryId: number) => {
      const e = logRef.current.find((x) => x.id === entryId);
      if (!e?.damage) return;
      const { label, expr } = e.damage;
      patch(entryId, { damage: undefined }); // once per hit
      await roll({ kind: 'dice', label, expr, unit: 'damage' });
    },
    [patch, roll],
  );

  const note = useCallback((title: string, lines: string[]) => add({ note: { title, lines } }), [add]);
  const clear = useCallback(() => setLog([]), []);
  const markWindRaised = useCallback((entryId: number) => patch(entryId, { windRaised: true }), [patch]);
  const markPeTaken = useCallback((entryId: number) => patch(entryId, { peTaken: true }), [patch]);

  const [pick, setPick] = useState<PoolPick | null>(null);
  const pickCounter = useRef(0);
  const pickPool = useCallback((p: Omit<PoolPick, 'n'>) => setPick({ ...p, n: ++pickCounter.current }), []);

  return { settings, campaign, toCampaign, setToCampaign, pick, pickPool, log, busy, error, dice, setDice, rules, modifier, setModifier, graal, setGraal, kepler, setKepler, roll, keplerAct, iaPush, foReroll, push, spendLuck, yearZero, rollDamage, markWindRaised, markPeTaken, note, clear };
}

// ---------------------------------------------------------------------------
// The development phase (Call of Cthulhu, Keeper's Book pp. 105-106)
// ---------------------------------------------------------------------------

/** What the development phase needs from the sheet; the sheet's own API satisfies it. */
export interface DevSheet {
  ev: { value(id: string): Val } | null;
  values: Values;
  L(key: string): string;
  set(id: string, value: unknown): void;
}

export interface DevCtl {
  /** Skills ticked "used with success". */
  marked: SkillField[];
  /** The tests rolled so far, by skill id. A test is dropped when its skill is no longer ticked or its value was changed. */
  rolled: Record<string, DevelopmentRollResult>;
  open: boolean;
  setOpen(open: boolean): void;
  /** One test, for one skill: a roll like the others (so it goes to Discord when the card is set to). */
  rollOne(id: string): Promise<void>;
  /** Puts the rolled results on the sheet, wipes those ticks, and leaves a note in the log. */
  apply(): void;
  busy: boolean;
  /** Delta Green: the ticks are failures and every one adds 1D4 (the texts of the panel follow). */
  dg: boolean;
}

export function useDevelopment(sheet: DevSheet, skills: SkillField[], rolls: RollCtl): DevCtl {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [rolledRaw, setRolled] = useState<Record<string, DevelopmentRollResult>>({});

  const marked = useMemo(() => skills.filter((f) => f.mark && sheet.values[usedKey(f.id)] === true), [skills, sheet.values]);
  const rolled = useMemo(() => {
    const out: Record<string, DevelopmentRollResult> = {};
    for (const f of marked) {
      const r = rolledRaw[f.id];
      if (r && sheet.ev?.value(f.id) === r.value) out[f.id] = r;
    }
    return out;
  }, [marked, rolledRaw, sheet.ev]);

  const rollOne = useCallback(
    async (id: string) => {
      const value = sheet.ev?.value(id);
      if (typeof value !== 'number' || rolledRaw[id]) return;
      const r = await rolls.roll({ kind: 'development', label: sheet.L(id), value }, {});
      if (r?.kind === 'development') setRolled((prev) => ({ ...prev, [id]: r }));
    },
    [sheet, rolls, rolledRaw],
  );

  const apply = useCallback(() => {
    const ids = Object.keys(rolled);
    if (ids.length === 0) return;
    const lines: string[] = [];
    let sanity = 0;
    for (const id of ids) {
      const r = rolled[id]!;
      if (r.improved) {
        sheet.set(id, r.after);
        lines.push(t('dev.noteSkill', { skill: r.label, from: r.value, to: r.after }));
      } else {
        lines.push(t('dev.noteStays', { skill: r.label, value: r.value }));
      }
      sheet.set(usedKey(id), undefined); // p. 106: wipe the ticks of the tests that were made
      sanity += r.sanity ?? 0;
    }
    if (sanity > 0) {
      const san = sheet.ev?.value('san');
      const max = sheet.ev?.value('san_max');
      if (typeof san === 'number') {
        const to = Math.min(typeof max === 'number' ? max : 99, san + sanity);
        sheet.set('san', to);
        lines.push(t('dev.noteSanity', { n: sanity, from: san, to }));
      } else {
        lines.push(t('dev.noteSanityManual', { n: sanity }));
      }
    }
    rolls.note(t('dev.applied'), lines);
    setRolled((prev) => {
      const next = { ...prev };
      for (const id of ids) delete next[id];
      return next;
    });
  }, [rolled, sheet, rolls, t]);

  return { marked, rolled, open, setOpen, rollOne, apply, busy: rolls.busy, dg: rolls.rules === 'dg' };
}

// ---------------------------------------------------------------------------
// The log on the right
// ---------------------------------------------------------------------------

interface BarProps {
  template: Template;
  ev: CardEvaluator;
  labels: Labels;
  lang: Locale;
  rolls: RollCtl;
  openSettings(): void;
  /** The ticks "used with success", and how to set one. */
  values: Values;
  onMark(skillId: string): void;
  /** Luck the character has now (null when the field is empty), and how to pay some of it. */
  luck: number | null;
  onSpendLuck(cost: number): void;
  dev: DevCtl | null;
  /** Mroczny Graal: the Wind of Corruption now (null when the card has no value), its highest level, and how to raise it by one. */
  wind?: { now: number | null; max: number; raise(): void };
  /** The picture of the card (address), shown small next to every roll. */
  avatar?: string | null;
  /** Tajemnice Pętli / Powodzi: what the sheet has to say about Conditions, Luck, Pride, Shame and Scars. */
  yz?: YearZeroCtl;
  /** OBSCURE: the Energy and Fear Points, the equipment and the food of the sheet, and the way to take Energy Points off it. */
  ob?: ObscureCtl;
  /** Kepler: the Willpower the sheet has now and the way to cross a point of it out. */
  kp?: KeplerCtl;
  /** Iron Angels: what the sheet says about the pool, and the way to tick the damage a push costs. */
  ia?: IaCtl;
  /** Fallout 2D20: the specialisations, the overload, the weapons and the Luck points of the sheet. */
  fo?: FoCtl;
  /** Iron Angels, a vehicle: the AI, the armour, the Hull and the weapons, and the way to note a lost AI level. */
  iav?: IavCtl;
  /** Mage: wounds, Willpower, conditions and what a roll of magic needs. */
  mg?: MageCtl;
}

/**
 * What a Mage sheet gives the roll bar. The sheet's own ids are the contract (`mageCtl` in Sheet.tsx): `arete`, the Spheres `sph_*`, `wound_penalty`
 * and `health`, `willpower_points`, `quintessence` / `paradox`, the tables `foci_list` and `conditions`, and the settings `magic_*`.
 */
export interface MageCtl {
  arete: number;
  spheres: Array<{ id: string; short: string; label: string; dots: number }>;
  /** Dice the wounds take away now (0 when none). */
  wounds: number;
  /** The deepest health level is marked: the character cannot act. */
  down: boolean;
  willpower: number | null;
  spendWillpower(): void;
  quintessence: number;
  spendQuintessence(n: number): void;
  /** `spent`: Quintessence the same roll took off, so that the room left on the line is right. */
  addParadox(n: number, spent?: number): void;
  /** The props (foci) of the sheet: the Sphere (`short` id, or `any`), the thing, whether it is lost. */
  foci: Array<{ sphere: string; item: string; lost: boolean }>;
  /** Temporary conditions with what they add to the difficulty; `always` ones go into every roll by themselves. */
  conditions: Array<{ key: string; name: string; mod: number; always: boolean; when: string }>;
  rules: { coincidental: number; vulgar: number; quintLimit: number; paradoxVulgar: number; paradoxBotch: number };
}

/** What the player turned on for the next roll besides the dice: the wound penalty, a point of Willpower, the conditions. Back to the default after a roll. */
interface Extras {
  wounds: boolean;
  willpower: boolean;
  conds: string[];
}
const defaultExtras = (mg: MageCtl | undefined): Extras => ({ wounds: true, willpower: false, conds: (mg?.conditions ?? []).filter((c) => c.always).map((c) => c.key) });

const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');

/** The chips of the extras, the same on an ordinary roll and on a roll of magic. */
function ExtrasRow({ mg, extras, setExtras }: { mg: MageCtl; extras: Extras; setExtras(e: Extras): void }) {
  const { t } = useI18n();
  const toggleCond = (key: string) => setExtras({ ...extras, conds: extras.conds.includes(key) ? extras.conds.filter((k) => k !== key) : [...extras.conds, key] });
  return (
    <div className="pool-extras" role="group" aria-label={t('roll.mage.extras')}>
      {mg.wounds > 0 && (
        <button type="button" name="pool-wounds" className={`chip toggle${extras.wounds ? ' on' : ''}`} aria-pressed={extras.wounds} title={t('roll.mage.woundsTitle')} onClick={() => setExtras({ ...extras, wounds: !extras.wounds })}>
          {t('roll.mage.wounds', { n: mg.wounds })}
        </button>
      )}
      {mg.willpower !== null && (
        <button
          type="button"
          name="pool-willpower"
          className={`chip toggle${extras.willpower ? ' on' : ''}`}
          aria-pressed={extras.willpower}
          disabled={mg.willpower < 1}
          title={t('roll.mage.willpowerTitle')}
          onClick={() => setExtras({ ...extras, willpower: !extras.willpower })}
        >
          {t('roll.mage.willpower', { n: mg.willpower })}
        </button>
      )}
      {mg.conditions.map((c) => (
        <button
          key={c.key}
          type="button"
          name="pool-condition"
          className={`chip toggle${extras.conds.includes(c.key) ? ' on' : ''}`}
          aria-pressed={extras.conds.includes(c.key)}
          title={c.when ? t('roll.mage.condWhen', { when: c.when }) : t('roll.mage.condTitle')}
          onClick={() => toggleCond(c.key)}
        >
          {c.name} ({t('roll.mage.diff')} {signed(c.mod)})
        </button>
      ))}
      {mg.down && <span className="msg warn small">{t('roll.mage.down')}</span>}
    </div>
  );
}

/** What the extras turned on change: dice the wounds take, the sum of the conditions for the difficulty, their names for the label. */
function extrasEffect(mg: MageCtl | undefined, extras: Extras): { wounds: number; condMod: number; condNames: string[]; willpower: boolean } {
  if (!mg) return { wounds: 0, condMod: 0, condNames: [], willpower: false };
  const on = mg.conditions.filter((c) => extras.conds.includes(c.key));
  return {
    wounds: extras.wounds ? mg.wounds : 0,
    condMod: on.reduce((n, c) => n + c.mod, 0),
    condNames: on.map((c) => `${c.name} ${signed(c.mod)}`),
    willpower: extras.willpower && (mg.willpower ?? 0) >= 1,
  };
}

/**
 * The roll of magic (Mage): a pool of Arete against a difficulty that the sheet works out from the highest Sphere used and the kind of magic, with
 * the table's numbers from the `magic_*` fields (the 2nd edition is not quoted for them: they are settings, 3 and 4 by default), lowered by the
 * Quintessence spent and changed by the conditions and a correction of the GM. After the roll the sheet takes the Quintessence and the point of
 * Willpower off itself and adds the Paradox of vulgar magic; the Paradox of a botch is offered with a button.
 */
function MagicBuilder({ rolls, mg }: { rolls: RollCtl; mg: MageCtl }) {
  const { t } = useI18n();
  const [picked, setPicked] = useState<string[]>([]);
  const [vulgar, setVulgar] = useState(false);
  const [quint, setQuint] = useState(0);
  const [correction, setCorrection] = useState(0);
  const [extras, setExtras] = useState<Extras>(() => defaultExtras(mg));
  const [botch, setBotch] = useState<number | null>(null);

  const used = mg.spheres.filter((sp) => picked.includes(sp.id) && sp.dots > 0);
  const highest = used.reduce((n, sp) => Math.max(n, sp.dots), 0);
  const quintRoom = Math.max(0, Math.min(mg.rules.quintLimit, mg.quintessence));
  const spend = Math.min(quint, quintRoom);
  const fx = extrasEffect(mg, extras);
  const add = vulgar ? mg.rules.vulgar : mg.rules.coincidental;
  const raw = highest + add - spend + fx.condMod + correction;
  const difficulty = Math.max(2, Math.min(10, raw));
  const dice = mg.arete - fx.wounds;
  const noFocus = used.filter((sp) => !mg.foci.some((f) => (f.sphere === sp.short || f.sphere === 'any') && !f.lost && f.item.trim() !== ''));
  const ready = used.length > 0 && (dice >= 1 || fx.willpower) && !rolls.busy;

  async function submit() {
    if (!ready) return;
    const label = `${t('roll.mage.magic')}: ${used.map((sp) => sp.label).join(', ')}`.slice(0, 80);
    const r = await rolls.roll({
      kind: 'pool',
      label,
      parts: [{ label: `Arete`, dots: Math.min(10, mg.arete) }],
      modifier: 0,
      difficulty,
      ...(fx.wounds ? { wounds: fx.wounds } : {}),
      ...(fx.willpower ? { willpower: true } : {}),
      magic: { vulgar, spheres: used.map((sp) => sp.label), quintessence: spend, ...(noFocus.length ? { noFocus: noFocus.map((sp) => sp.label) } : {}) },
      ...(rolls.settings.rules.explodeTens ? { explode: true } : {}),
    });
    if (!r || r.kind !== 'pool') return;
    if (spend > 0) mg.spendQuintessence(spend);
    if (fx.willpower) mg.spendWillpower();
    if (vulgar && mg.rules.paradoxVulgar > 0) mg.addParadox(mg.rules.paradoxVulgar, spend);
    setBotch(vulgar && r.outcome === 'botch' && mg.rules.paradoxBotch > 0 ? highest * mg.rules.paradoxBotch : null);
    setQuint(0);
    setCorrection(0);
    setExtras(defaultExtras(mg));
  }

  const parts = [`${t('roll.mage.highest')} ${highest}`, `${vulgar ? t('roll.mage.vulgar') : t('roll.mage.coincidental')} +${add}`];
  if (spend) parts.push(`${t('roll.mage.quint')} −${spend}`);
  for (const c of fx.condNames) parts.push(c);
  if (correction) parts.push(`${t('roll.mage.correction')} ${signed(correction)}`);

  return (
    <form
      className="pool magic"
      data-magic
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="magic-spheres" role="group" aria-label={t('roll.mage.spheres')}>
        {mg.spheres.filter((sp) => sp.dots > 0).map((sp) => {
          const on = picked.includes(sp.id);
          return (
            <button
              key={sp.id}
              type="button"
              name="magic-sphere"
              data-sphere={sp.id}
              className={`chip toggle${on ? ' on' : ''}`}
              aria-pressed={on}
              onClick={() => setPicked(on ? picked.filter((x) => x !== sp.id) : [...picked, sp.id])}
            >
              {sp.label} {'●'.repeat(sp.dots)}
            </button>
          );
        })}
      </div>
      <div className="seg" role="group" aria-label={t('roll.mage.kind')}>
        <button type="button" name="magic-coincidental" className={!vulgar ? 'on' : ''} aria-pressed={!vulgar} onClick={() => setVulgar(false)}>
          {t('roll.mage.coincidental')}
        </button>
        <button type="button" name="magic-vulgar" className={vulgar ? 'on' : ''} aria-pressed={vulgar} onClick={() => setVulgar(true)}>
          {t('roll.mage.vulgar')}
        </button>
      </div>
      <label>
        <span>{t('roll.mage.quintSpend', { n: mg.quintessence })}</span>
        <select name="magic-quintessence" value={spend} onChange={(e) => setQuint(Number(e.target.value))}>
          {Array.from({ length: quintRoom + 1 }, (_, i) => i).map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>{t('roll.mage.correction')}</span>
        <select name="magic-correction" value={correction} onChange={(e) => setCorrection(Number(e.target.value))}>
          {Array.from({ length: 11 }, (_, i) => i - 5).map((n) => (
            <option key={n} value={n}>
              {signed(n)}
            </option>
          ))}
        </select>
      </label>
      <ExtrasRow mg={mg} extras={extras} setExtras={setExtras} />
      {used.length > 0 ? (
        <p className="small magic-sum" data-magic-difficulty={difficulty}>
          {t('roll.mage.sum', { dice: Math.max(0, dice), st: difficulty })} <span className="muted">({parts.join(' · ')})</span>
        </p>
      ) : (
        <p className="muted small">{t('roll.mage.pick')}</p>
      )}
      {raw > 10 && used.length > 0 && <p className="msg warn small">{t('roll.mage.over10', { n: raw })}</p>}
      {noFocus.length > 0 && (
        <p className="msg warn small" data-no-focus>
          {t('roll.mage.noFocus', { spheres: noFocus.map((sp) => sp.label).join(', ') })}
        </p>
      )}
      <button type="submit" className="btn primary" disabled={!ready}>
        {t('roll.mage.roll')} ({Math.max(0, dice)})
      </button>
      {botch !== null && (
        <p className="msg warn small magic-botch">
          {t('roll.mage.botch', { n: botch })}{' '}
          <button
            type="button"
            className="btn sm"
            name="magic-botch-paradox"
            onClick={() => {
              mg.addParadox(botch);
              setBotch(null);
            }}
          >
            {t('roll.mage.addParadox', { n: botch })}
          </button>{' '}
          <button type="button" className="btn ghost sm" onClick={() => setBotch(null)}>
            {t('common.cancel')}
          </button>
        </p>
      )}
    </form>
  );
}

/** A Mage sheet rolls either traits (an Attribute and an Ability) or magic (Arete); the bar shows one of the two. */
function MageBars(props: Pick<BarProps, 'template' | 'ev' | 'labels' | 'lang' | 'rolls'> & { mg: MageCtl }) {
  const { t } = useI18n();
  const [mode, setMode] = useState<'traits' | 'magic'>('traits');
  // a click on a trait in the sheet brings the roll of traits back
  useEffect(() => {
    if (props.rolls.pick) setMode('traits');
  }, [props.rolls.pick?.n]);
  return (
    <>
      <div className="seg mage-mode" role="group" aria-label={t('roll.mage.mode')}>
        <button type="button" name="mode-traits" className={mode === 'traits' ? 'on' : ''} aria-pressed={mode === 'traits'} onClick={() => setMode('traits')}>
          {t('roll.mage.traits')}
        </button>
        <button type="button" name="mode-magic" className={mode === 'magic' ? 'on' : ''} aria-pressed={mode === 'magic'} onClick={() => setMode('magic')}>
          {t('roll.mage.magic')}
        </button>
      </div>
      {mode === 'traits' ? <PoolBuilder {...props} /> : <MagicBuilder rolls={props.rolls} mg={props.mg} />}
    </>
  );
}

/** A tick box of a Condition as the sheet has it now. */
export interface ConditionBox {
  id: string;
  label: string;
  ticked: boolean;
}

/**
 * The Conditions that count for some of the Attributes: the Loop's four count for every roll (`attributes` null); Vaesen has a physical
 * kind (Physique and Precision) and a mental one (Logic and Empathy), each with its own three boxes and its own Exhaustion.
 */
export interface ConditionKindCtl {
  attributes: string[] | null;
  /** The boxes that take a die away, in the book's order. */
  boxes: ConditionBox[];
  /** Exhaustion (Wycieńczenie): the sheet does not roll. */
  exhausted: ConditionBox;
}

/** What a Year Zero sheet gives the roll bar: the Conditions (a -1 die each, a push ticks one) and what an automatic success is spent from. */
export interface YearZeroCtl {
  kinds: ConditionKindCtl[];
  tick(id: string): void;
  /** Luck points left and the way to spend one; null when the sheet has no Luck (the Flood) or no value. */
  luck: { now: number | null; spend(): void } | null;
  /** Pride or Shame (one of them on a sheet): used once per Mystery, tick on the sheet. */
  boast: { kind: 'pride' | 'shame'; used: boolean; mark(): void } | null;
  /** Scars not yet used (the Flood): the rows and the way to mark one used. */
  scars: { options: Array<{ index: number; text: string }>; mark(index: number): void } | null;
  /** Writes one cell of a row of a table of the sheet (Vaesen: an Advantage used by a roll). */
  setCell(table: string, index: number, col: string, value: unknown): void;
}

/** The kind of Conditions that count for a roll of `attribute`; none when the Attribute is not known and there is more than one kind. */
export const kindFor = (yz: YearZeroCtl, attribute: string | undefined): ConditionKindCtl | undefined =>
  yz.kinds.find((k) => k.attributes === null || (attribute !== undefined && k.attributes.includes(attribute))) ?? (yz.kinds.length === 1 ? yz.kinds[0] : undefined);

/** Delta Green, starter p. 33: −20 or +20, −40 or +40 in exceptional cases. */
const DG_MODIFIERS = [-40, -20, 0, 20, 40];
const dgModText = (n: number): string => `${n > 0 ? '+' : '−'}${Math.abs(n)}%`;

const DICE_CHOICES: Array<[number, string, TKey]> = [
  [-2, '−2', 'roll.penalty2'],
  [-1, '−1', 'roll.penalty1'],
  [0, '0', 'roll.none'],
  [1, '+1', 'roll.bonus1'],
  [2, '+2', 'roll.bonus2'],
];

/** The short form of a roll's headline for a folded entry: the part before a line break. */
const rollSummary = (headline: string) => headline.split('\n')[0] ?? '';

/**
 * The newest roll is shown whole; every older one is folded to one line, what was rolled and its result, and opens in place
 * (docs/agent/design-system.md, the rolls panel: all sheets).
 */
function RollFold(props: { open: boolean; label: string; result: string; tone: string; children: ReactNode }) {
  if (props.open) return <>{props.children}</>;
  return (
    <details className="roll-fold">
      <summary>
        <span className="roll-fold-what">{props.label}</span>
        <span className={`roll-fold-res tone-${props.tone}`}>{props.result}</span>
      </summary>
      <div className="roll-fold-body">{props.children}</div>
    </details>
  );
}

/** How long the note about a roll stays when nobody touches it. */
const TOAST_MS = 9000;

/**
 * The result of a roll for a screen that does not show the rolls panel: on a phone, and on a computer too narrow for three columns, the
 * panel is far below the dice, so a tap on them would seem to do nothing. The note stands at the bottom of the window only while the
 * newest entry (or the error) is out of sight; a tap goes to the panel, where the push, the Luck and the details are.
 */
function RollToast({ rolls, lang, list }: { rolls: RollCtl; lang: Locale; list: HTMLElement | null }) {
  const { t } = useI18n();
  const top = rolls.log[0];
  const mark = rolls.error ? `error:${rolls.error}` : top ? `${top.id}:${JSON.stringify(top.result ?? null)}` : '';
  // what was there when the sheet opened is not news
  const seen = useRef(mark);
  const [shown, setShown] = useState<string | null>(null);
  const [away, setAway] = useState(false);

  useEffect(() => {
    if (mark === seen.current) return;
    seen.current = mark;
    setShown(mark || null);
    if (!mark) return;
    const timer = window.setTimeout(() => setShown(null), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [mark]);

  useEffect(() => {
    if (!shown || !list) return;
    const target = (rolls.error ? list.querySelector('.msg.error') : list.querySelector('.rolllog > li')) ?? list;
    const seer = new IntersectionObserver(([e]) => setAway(!e!.isIntersecting), { threshold: 0.5 });
    seer.observe(target);
    return () => {
      seer.disconnect();
      setAway(false);
    };
  }, [shown, list, rolls.error]);

  if (!shown || !away) return null;
  const text = !rolls.error && top?.result ? describeRoll(top.result, lang) : null;
  const what = rolls.error ? t('roll.title') : (top?.result?.label ?? top?.note?.title ?? '');
  const said = rolls.error ?? (text ? rollSummary(text.headline) : (top?.note?.lines[0] ?? ''));
  return createPortal(
    <div className={`roll-toast tone-${rolls.error ? 'bad' : (text?.tone ?? 'plain')}`}>
      <button
        type="button"
        className="roll-toast-main"
        title={t('roll.toastOpen')}
        onClick={() => {
          setShown(null);
          list?.scrollIntoView({ block: 'center' });
        }}
      >
        <span className="roll-toast-what">{what}</span>
        <b>{said}</b>
      </button>
      <button type="button" className="roll-toast-x" aria-label={t('common.close')} onClick={() => setShown(null)}>
        ×
      </button>
    </div>,
    document.body,
  );
}

export function RollBar({ template, ev, labels, lang, rolls, openSettings, values, onMark, luck, onSpendLuck, dev, wind, avatar, yz, ob, kp, ia, iav, mg, fo }: BarProps) {
  const { t } = useI18n();
  const target = rolls.settings.roll;
  const where =
    target.mode === 'discord' && target.channelId && (!rolls.campaign || rolls.toCampaign)
      ? t('roll.discord', { server: target.guildName ?? '?', channel: target.channelName ?? '?' })
      : rolls.campaign && rolls.toCampaign
        ? t('roll.campaign', { name: rolls.campaign.name })
        : t('roll.local');
  const [bar, setBar] = useState<HTMLElement | null>(null);
  // Which entry has its Push or Luck question open
  const [asking, setAsking] = useState<{ id: number; kind: 'push' | 'luck' | 'yzpush' | 'yzluck' | 'yzscar' } | null>(null);
  const waiting = dev ? Object.keys(dev.rolled).length : 0;

  async function doPush(id: number) {
    setAsking(null);
    await rolls.push(id);
  }
  async function doLuck(id: number, level: LuckLevel) {
    setAsking(null);
    const cost = await rolls.spendLuck(id, level);
    if (cost !== undefined) onSpendLuck(cost);
  }

  return (
    <section className="rollbar" ref={setBar} aria-label={t('roll.title')}>
      <RollToast rolls={rolls} lang={lang} list={bar} />
      {/* the same head on every sheet: the title and "clear" on one line, where the rolls go (a button to the settings) on the next */}
      <div className="rollbar-head">
        <div className="rollbar-title">
          <strong>{t('roll.title')}</strong>
          {rolls.log.length > 0 && (
            <button type="button" className="rollbar-clear" onClick={rolls.clear}>
              {t('roll.clearLog')}
            </button>
          )}
        </div>
        <div className="rollbar-where">
          <button type="button" className="rollbar-target" onClick={openSettings} title={t('roll.change')}>
            {where}
          </button>
          {rolls.campaign && (
            <button
              type="button"
              className={`chip toggle${rolls.toCampaign ? ' on' : ''}`}
              name="to-campaign"
              aria-pressed={rolls.toCampaign}
              title={t('roll.toCampaign.title', { name: rolls.campaign.name })}
              onClick={() => rolls.setToCampaign(!rolls.toCampaign)}
            >
              {t('roll.toCampaign')}
            </button>
          )}
        </div>
      </div>
      {template.roll === 'percentile' && rolls.rules === 'dg' && (
        <div className="seg dice-seg" role="group" aria-label={t('roll.dgMod')} data-dg-mod>
          {DG_MODIFIERS.map((n) => (
            <button key={n} type="button" className={rolls.modifier === n ? 'on' : ''} aria-pressed={rolls.modifier === n} title={t(n === 0 ? 'roll.dgModNone' : 'roll.dgModTitle', { n: dgModText(n) })} onClick={() => rolls.setModifier(n)}>
              {n === 0 ? '0' : dgModText(n)}
            </button>
          ))}
        </div>
      )}
      {template.roll === 'percentile' && rolls.rules !== 'dg' && (
        <div className="seg dice-seg" role="group" aria-label={t('roll.dice')}>
          {DICE_CHOICES.filter(([n]) => Math.abs(n) <= rolls.settings.rules.maxDice).map(([n, text, title]) => (
            <button key={n} type="button" className={rolls.dice === n ? 'on' : ''} aria-pressed={rolls.dice === n} title={t(title)} onClick={() => rolls.setDice(n)}>
              {text}
            </button>
          ))}
        </div>
      )}
      {template.roll === 'percentile' && <DiceRoller rolls={rolls} />}
      {template.roll === 'graal' && <GraalBar rolls={rolls} />}
      {template.roll === 'pool' && (mg ? <MageBars template={template} ev={ev} labels={labels} lang={lang} rolls={rolls} mg={mg} /> : <PoolBuilder template={template} ev={ev} labels={labels} lang={lang} rolls={rolls} />)}
      {template.roll === 'obscure' && ob && <ObscureBar rolls={rolls} ob={ob} />}
      {template.roll === 'kepler' && <KeplerBar rolls={rolls} />}
      {template.roll === 'ironangels' && ia && <IronAngelsBar template={template} ev={ev} labels={labels} rolls={rolls} ia={ia} />}
      {template.roll === 'ironangels' && iav && <IronAngelsVehicleBar rolls={rolls} iav={iav} />}
      {template.roll === 'fallout' && fo && <FalloutBar ev={ev} labels={labels} rolls={rolls} fo={fo} />}
      {template.roll === 'yearzero' && yz && <YearZeroBar template={template} ev={ev} labels={labels} lang={lang} rolls={rolls} yz={yz} />}
      {rolls.error && (
        <p className="msg error" role="alert">
          {rolls.error}
        </p>
      )}
      {rolls.log.length === 0 && waiting === 0 && template.roll === 'percentile' && <p className="muted small">{t('roll.hint')}</p>}
      {rolls.log.length === 0 && template.roll === 'graal' && <p className="muted small">{t('roll.graal.hint')}</p>}
      {rolls.log.length === 0 && template.roll === 'obscure' && <p className="muted small">{t('roll.obscure.hint')}</p>}
      {rolls.log.length === 0 && template.roll === 'yearzero' && <p className="muted small">{t('roll.yz.hint')}</p>}
      <ol className="rolllog" aria-label={t('roll.latest')} aria-live="polite">
        {waiting > 0 && dev && (
          <li className="roll pending" data-pending="development">
            <b className="roll-head">{t('roll.pendingDev', { n: waiting })}</b>
            <button type="button" className="btn primary sm" onClick={dev.apply}>
              {t('dev.apply')}
            </button>
          </li>
        )}
        {rolls.log.map((e, i) => {
          if (e.note) {
            return (
              <li key={e.id} className="roll note">
                <b className="roll-head">{e.note.title}</b>
                {e.note.lines.map((l, k) => (
                  <small key={k} className="roll-detail">
                    {l}
                  </small>
                ))}
              </li>
            );
          }
          const result = e.result!;
          const text = describeRoll(result, lang);
          const isAsking = asking?.id === e.id ? asking.kind : null;
          const options = result.kind === 'percentile' ? luckOptions(result) : [];
          return (
            <li key={e.id} className={`roll tone-${text.tone}${i === 0 && waiting === 0 ? ' latest' : ''}${avatar ? ' has-avatar' : ''}${i === 0 ? '' : ' older'}`}>
              <RollFold open={i === 0} label={result.label} result={rollSummary(text.headline)} tone={text.tone}>
              {avatar && <img className="roll-avatar" src={avatar} alt="" />}
              <span className="roll-label">{result.label}</span>
              {result.kind === 'graal' ? (
                <GraalBody r={result} />
              ) : result.kind === 'obscure' ? (
                <ObscureBody r={result} />
              ) : result.kind === 'kepler' ? (
                <KeplerBody r={result} onReroll={e.actions && kp && canRerollKepler(result) ? (index) => void rolls.keplerAct(e.id, { action: 'reroll', index }) : undefined} />
              ) : result.kind === 'yearzero' ? (
                <YearZeroBody r={result} />
              ) : result.kind === 'ironangels' ? (
                <IronAngelsBody r={result} />
              ) : result.kind === 'fallout' || result.kind === 'falloutdamage' ? (
                <FalloutBody
                  r={result}
                  reroll={
                    e.actions && fo && canRerollFallout(result)
                      ? {
                          luck: fo.luckPoints,
                          busy: rolls.busy,
                          go: async (indices, pay) => {
                            if ((await rolls.foReroll(e.id, indices)) && pay) fo.spendLuck();
                          },
                        }
                      : undefined
                  }
                />
              ) : (
                <>
                  <b className="roll-head">{text.headline}</b>
                  {text.detail && <small className="roll-detail">{text.detail}</small>}
                </>
              )}
              {e.logged && <small className="roll-sent">{t('roll.logged')}</small>}
              {e.notLogged && <small className="roll-notsent">{t('roll.notLogged')}</small>}
              {e.sent && <small className="roll-sent">{t('roll.sent')}</small>}
              {e.sent && e.asBot && <small className="roll-notsent">{t('roll.asBot', { why: hookWhy(t, e.asBot) ?? '' })}</small>}
              {e.queued && <small className="roll-notsent">{t('roll.queued')}</small>}
              {e.notSent && <small className="roll-notsent">{t('roll.notSent', { why: e.notSent })}</small>}
              <span className="roll-actions">
                {e.markId &&
                  (values[usedKey(e.markId)] === true ? (
                    <small className="roll-sent">{t('roll.markedUsed')}</small>
                  ) : (
                    <button type="button" className="btn sm" onClick={() => onMark(e.markId!)}>
                      {t('roll.markUsed')}
                    </button>
                  ))}
                {result.kind === 'ironangels' && e.actions && ia && result.strain !== 'ai' && canPushIronAngels(result) && (
                  <button
                    type="button"
                    className="btn sm"
                    data-ia-push
                    disabled={rolls.busy}
                    title={t('roll.ia.pushTitle')}
                    onClick={async () => {
                      if (await rolls.iaPush(e.id)) ia.strain(result.strain === 'mental' ? 'mental' : 'physical');
                    }}
                  >
                    {t(result.strain === 'mental' ? 'roll.ia.pushMental' : 'roll.ia.pushPhysical')}
                    {result.pushes > 0 ? ` (${t('roll.ia.again', { n: result.pushes + 1 })})` : ''}
                  </button>
                )}
                {result.kind === 'ironangels' && e.actions && iav && result.strain === 'ai' && canPushIronAngels(result) && (
                  <button
                    type="button"
                    className="btn sm"
                    data-ia-push
                    disabled={rolls.busy}
                    title={t('roll.iav.pushTitle')}
                    onClick={async () => {
                      // a critical error takes an AI level until the vehicle is repaired (p. 56): the sheet notes it, as a push of a character ticks its damage
                      const pushed = await rolls.iaPush(e.id);
                      if (pushed?.complication !== undefined && iaComplication(pushed.complication) === 'critical') iav.loseLevel();
                    }}
                  >
                    {t('roll.iav.push')}
                    {result.pushes > 0 ? ` (${t('roll.ia.again', { n: result.pushes + 1 })})` : ''}
                  </button>
                )}
                {result.kind === 'kepler' && e.actions && kp && canBuyKepler(result) && (
                  <button
                    type="button"
                    className="btn sm"
                    data-kepler-buy
                    disabled={rolls.busy || kp.willpower === null || kp.willpower < 1}
                    title={t('roll.kepler.buyTitle', { max: KEPLER_MAX_BOUGHT })}
                    onClick={async () => {
                      if (await rolls.keplerAct(e.id, { action: 'buy' })) kp.spend(1);
                    }}
                  >
                    {t('roll.kepler.buy', { n: kp.willpower ?? 0 })}
                  </button>
                )}
                {result.kind === 'obscure' && !!result.shortfall && ob && !ob.dead && (
                  e.peTaken ? (
                    <small className="roll-sent">{t('roll.obscure.taken')}</small>
                  ) : (
                    <button
                      type="button"
                      className="btn sm"
                      data-pe-lose
                      disabled={ob.pe === null}
                      title={t('roll.obscure.loseTitle')}
                      onClick={() => {
                        ob.lose(result.shortfall!);
                        rolls.markPeTaken(e.id);
                      }}
                    >
                      {t('roll.obscure.lose', { n: result.shortfall })}
                    </button>
                  )
                )}
                {result.kind === 'graal' && result.windRises && wind && (
                  e.windRaised ? (
                    <small className="roll-sent">{t('roll.graal.windRaised')}</small>
                  ) : wind.now !== null && wind.now >= wind.max ? (
                    <small className="muted">{t('roll.graal.windMax', { n: wind.max })}</small>
                  ) : (
                    <button
                      type="button"
                      className="btn sm"
                      data-wind-raise
                      disabled={wind.now === null}
                      onClick={() => {
                        wind.raise();
                        rolls.markWindRaised(e.id);
                      }}
                    >
                      {t('roll.graal.raiseWind', { n: wind.now === null ? '?' : String(wind.now + 1) })}
                    </button>
                  )
                )}
                {e.damage && result.kind === 'percentile' && result.level !== 'fail' && result.level !== 'fumble' && (
                  <button type="button" className="btn primary sm" data-damage disabled={rolls.busy} onClick={() => void rolls.rollDamage(e.id)}>
                    {t('roll.dealDamage')}
                  </button>
                )}
                {e.actions && result.kind === 'yearzero' && yz && (
                  <>
                    {canPushYearZero(result) && (
                      <button type="button" className="btn sm" data-yz="push" disabled={rolls.busy} aria-expanded={isAsking === 'yzpush'} onClick={() => setAsking(isAsking === 'yzpush' ? null : { id: e.id, kind: 'yzpush' })}>
                        {t('roll.push')}
                      </button>
                    )}
                    {yz.luck && canLuckYearZero(result) && (
                      <button type="button" className="btn sm" data-yz="luck" disabled={rolls.busy || (yz.luck.now ?? 0) < 1} aria-expanded={isAsking === 'yzluck'} onClick={() => setAsking(isAsking === 'yzluck' ? null : { id: e.id, kind: 'yzluck' })}>
                        {t('roll.luck')}
                      </button>
                    )}
                    {yz.boast && !yz.boast.used && canBoostYearZero(result, yz.boast.kind) && (
                      <button
                        type="button"
                        className="btn sm"
                        data-yz={yz.boast.kind}
                        disabled={rolls.busy}
                        title={t(yz.boast.kind === 'pride' ? 'roll.yz.prideText' : 'roll.yz.shameText')}
                        onClick={async () => {
                          const k = yz.boast!.kind;
                          if (await rolls.yearZero(e.id, k)) yz.boast!.mark();
                        }}
                      >
                        {t(yz.boast.kind === 'pride' ? 'roll.yz.pride' : 'roll.yz.shame')}
                      </button>
                    )}
                    {yz.scars && yz.scars.options.length > 0 && canBoostYearZero(result, 'scar') && (
                      <button type="button" className="btn sm" data-yz="scar" disabled={rolls.busy} aria-expanded={isAsking === 'yzscar'} onClick={() => setAsking(isAsking === 'yzscar' ? null : { id: e.id, kind: 'yzscar' })}>
                        {t('roll.yz.scar')}
                      </button>
                    )}
                  </>
                )}
                {e.actions && result.kind !== 'yearzero' && (
                  <>
                    {canPush(result) && (
                      <button type="button" className="btn sm" disabled={rolls.busy} aria-expanded={isAsking === 'push'} onClick={() => setAsking(isAsking === 'push' ? null : { id: e.id, kind: 'push' })}>
                        {t('roll.push')}
                      </button>
                    )}
                    {rolls.settings.rules.spendLuck && canSpendLuck(result) && (
                      <button type="button" className="btn sm" disabled={rolls.busy} aria-expanded={isAsking === 'luck'} onClick={() => setAsking(isAsking === 'luck' ? null : { id: e.id, kind: 'luck' })}>
                        {t('roll.luck')}
                      </button>
                    )}
                  </>
                )}
              </span>
              {isAsking === 'push' && (
                <div className="roll-ask" role="group" aria-label={t('roll.pushTitle')}>
                  <p className="small">
                    <b>{t('roll.pushTitle')}.</b> {t('roll.pushText')}
                  </p>
                  <span className="roll-actions">
                    <button type="button" className="btn primary sm" disabled={rolls.busy} onClick={() => void doPush(e.id)}>
                      {t('roll.pushGo')}
                    </button>
                    <button type="button" className="btn ghost sm" onClick={() => setAsking(null)}>
                      {t('common.cancel')}
                    </button>
                  </span>
                </div>
              )}
              {result.kind === 'yearzero' && yz && isAsking === 'yzpush' && (() => {
                // the Conditions that a push ticks are the ones of the kind of the Attribute that was rolled (all of them when it is not known)
                const kind = kindFor(yz, result.attribute);
                const pushBoxes = kind ? kind.boxes : yz.kinds.flatMap((k) => k.boxes);
                const pushKind = kind ?? yz.kinds[0]!;
                return (
                <div className="roll-ask" role="group" aria-label={t('roll.yz.pushTitle')}>
                  <p className="small">
                    <b>{t('roll.yz.pushTitle')}.</b> {t('roll.yz.pushText')}
                    {pushBoxes.every((c) => c.ticked) && <> {t(yz.kinds.some((k) => k.attributes !== null) ? 'roll.yz.pushExhaustedKind' : 'roll.yz.pushExhausted')}</>}
                  </p>
                  <span className="roll-actions">
                    {(pushBoxes.some((c) => !c.ticked) ? pushBoxes.filter((c) => !c.ticked) : [pushKind.exhausted]).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className="btn primary sm"
                        data-condition={c.id}
                        disabled={rolls.busy}
                        onClick={async () => {
                          setAsking(null);
                          if (await rolls.yearZero(e.id, 'push')) yz.tick(c.id);
                        }}
                      >
                        {c.label}
                      </button>
                    ))}
                    <button type="button" className="btn ghost sm" onClick={() => setAsking(null)}>
                      {t('common.cancel')}
                    </button>
                  </span>
                </div>
                );
              })()}
              {result.kind === 'yearzero' && yz?.luck && isAsking === 'yzluck' && (
                <div className="roll-ask" role="group" aria-label={t('roll.luck')}>
                  <p className="small">{t('roll.yz.luckText', { n: String(yz.luck.now ?? 0) })}</p>
                  <span className="roll-actions">
                    <button
                      type="button"
                      className="btn primary sm"
                      data-yz-luck-go
                      disabled={rolls.busy || (yz.luck.now ?? 0) < 1}
                      onClick={async () => {
                        setAsking(null);
                        if (await rolls.yearZero(e.id, 'luck')) yz.luck!.spend();
                      }}
                    >
                      {t('roll.yz.luckGo')}
                    </button>
                    <button type="button" className="btn ghost sm" onClick={() => setAsking(null)}>
                      {t('common.cancel')}
                    </button>
                  </span>
                </div>
              )}
              {result.kind === 'yearzero' && yz?.scars && isAsking === 'yzscar' && (
                <div className="roll-ask" role="group" aria-label={t('roll.yz.scar')}>
                  <p className="small">{t('roll.yz.scarText')}</p>
                  <span className="roll-actions">
                    {yz.scars.options.map((o) => (
                      <button
                        key={o.index}
                        type="button"
                        className="btn sm"
                        data-scar={o.index}
                        disabled={rolls.busy}
                        onClick={async () => {
                          setAsking(null);
                          if (await rolls.yearZero(e.id, 'scar')) yz.scars!.mark(o.index);
                        }}
                      >
                        {o.text}
                      </button>
                    ))}
                    <button type="button" className="btn ghost sm" onClick={() => setAsking(null)}>
                      {t('common.cancel')}
                    </button>
                  </span>
                </div>
              )}
              {isAsking === 'luck' && (
                <div className="roll-ask" role="group" aria-label={t('roll.luck')}>
                  <p className="small">{luck === null ? t('roll.luckNoValue') : t('roll.luckText', { luck })}</p>
                  <span className="roll-actions">
                    {options.map((o) => (
                      <button key={o.level} type="button" className="btn sm" data-luck={o.level} disabled={rolls.busy || luck === null || o.cost > luck} onClick={() => void doLuck(e.id, o.level)}>
                        {t('roll.luckOption', { level: levelText(o.level, lang), to: o.threshold, cost: o.cost })}
                      </button>
                    ))}
                    <button type="button" className="btn ghost sm" onClick={() => setAsking(null)}>
                      {t('common.cancel')}
                    </button>
                  </span>
                </div>
              )}
              </RollFold>
            </li>
          );
        })}
      </ol>
    </section>
  );
}


/** A Year Zero roll in the log: the dice as tiles (a 6 lit, a die rolled again marked), the result big, what the pool was made of under them. */
export function YearZeroBody({ r }: { r: YearZeroResult }) {
  const { t, lang } = useI18n();
  const text = describeRoll(r, lang);
  return (
    <div className="roll-yz">
      <div className="td-roll-body">
        <div className="td-groups">
          <span className="td-group">
            <span className="muted small">
              {r.dice.length}
              {t('roll.diceLetter').toLowerCase()}6
            </span>
            {r.dice.map((d, i) => (
              <span key={i} className={`td-val${d === 6 ? ' hi' : ''}${r.rerolled[i] ? ' again' : ''}`} title={r.rerolled[i] ? t('roll.yz.rerolled') : undefined}>
                {d}
              </span>
            ))}
          </span>
        </div>
        <div className={`td-result tone-${text.tone}`} data-successes={r.successes}>
          <div className="td-total">{r.successes}</div>
          <div className="td-outcome">{text.headline}</div>
        </div>
      </div>
      <small className="roll-detail">{text.detail.split(' · ').filter((x) => !x.startsWith('[')).join(' · ')}</small>
    </div>
  );
}

type PoolField = (DotsField | NumberField) & { pool: 'attribute' | 'ability' | 'single' };

/** Tajemnice Pętli / Powodzi: an Attribute, a skill, bonus dice; the Conditions take dice away (Loop pp. 76, 80; Flood pp. 78, 84). */
function YearZeroBar({ template, ev, labels, rolls, yz }: Pick<BarProps, 'template' | 'ev' | 'labels' | 'lang' | 'rolls'> & { yz: YearZeroCtl }) {
  const { t } = useI18n();
  const L = (id: string) => labels[id] ?? id;
  const fields = useMemo(() => template.sections.flatMap((s) => s.fields).filter((f): f is PoolField => (f.type === 'dots' || f.type === 'number') && f.pool !== undefined), [template]);
  const attributes = fields.filter((f) => f.pool === 'attribute');
  const skills = fields.filter((f) => f.pool === 'ability');
  const [attr, setAttr] = useState(attributes[0]?.id ?? '');
  const [skill, setSkill] = useState('');
  const [bonus, setBonus] = useState(0);
  const [item, setItem] = useState(false);
  const [trade, setTrade] = useState(false);
  const [action, setAction] = useState('');
  const [advantage, setAdvantage] = useState('');
  const [marks, setMarks] = useState<string[]>([]);
  const form = useRef<HTMLFormElement>(null);

  // A click on a name on the sheet picks it here: a skill brings its Attribute, an Attribute alone is rolled bare
  useEffect(() => {
    const p = rolls.pick;
    if (!p) return;
    if (p.action !== undefined) pickAction(p.action);
    else setAction('');
    if (p.trade) setTrade(true);
    if (p.action !== undefined) {
      // the action set the skill
    } else if (p.ability && skills.some((f) => f.id === p.ability)) {
      setSkill(p.ability);
      const own = skills.find((f) => f.id === p.ability)?.defaultAttribute;
      if (own) setAttr(own);
    } else if (p.attribute && attributes.some((f) => f.id === p.attribute)) {
      setAttr(p.attribute);
      setSkill('');
    }
    form.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    // only a new click counts
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rolls.pick?.n]);

  const rating = (id: string): number => {
    const v = id ? ev.value(id) : 0;
    return typeof v === 'number' ? v : 0;
  };
  // the Conditions of the kind of the Attribute take dice away; an Exhaustion of any kind stops every roll (Vaesen p. 24)
  const penalty = kindFor(yz, attr)?.boxes.filter((c) => c.ticked).length ?? 0;
  const brokenBox = yz.kinds.map((k) => k.exhausted).find((c) => c.ticked);
  const broken = brokenBox !== undefined;
  // Vaesen pp. 73-74: an item or a weapon adds as many dice as its modifier says, a worn armour takes dice from Agility tests (the sheet's tables and boxes)
  const gearOptions = useMemo(() => {
    const out: Array<{ key: string; name: string; mod: number }> = [];
    for (const [table, nameCol, modCol] of [['gear', 'gear_item', 'gear_mod'], ['weapons', 'weapon', 'weapon_mod']] as const) {
      const rows = ev.values[table];
      if (!Array.isArray(rows)) continue;
      rows.forEach((row, i) => {
        const r = row as Record<string, unknown>;
        const mod = Number(r[modCol]);
        const name = typeof r[nameCol] === 'string' ? (r[nameCol] as string).trim() : '';
        if (Number.isInteger(mod) && mod > 0) out.push({ key: `${table}:${i}`, name: name || labels[`${table}.${nameCol}`] || table, mod });
      });
    }
    return out;
  }, [ev, labels]);
  const [gearKey, setGearKey] = useState('');
  const gear = gearOptions.find((g) => g.key === gearKey);

  // Vaesen: the rows of the sheet's tables, read by their column ids (`advantages`, `gifts`, `flaws`, `weapons` with `weapon_skill`)
  const tableRows = (id: string): Array<Record<string, unknown>> => (Array.isArray(ev.values[id]) ? (ev.values[id] as Array<Record<string, unknown>>) : []);
  const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
  const hasTable = (id: string) => ev.field(id)?.type === 'table';
  // pp. 60-61: attack with a weapon on its skill, dodge on Agility, parry on Close combat armed or Force unarmed (reactions)
  const combat = useMemo(() => {
    const t0 = ev.field('weapons');
    if (!t0 || t0.type !== 'table' || !t0.columns.some((c) => c.id === 'weapon_skill')) return [];
    const out: Array<{ key: string; label: string; skill: string; weapon?: number }> = [];
    tableRows('weapons').forEach((r, i) => {
      const sk = text(r['weapon_skill']);
      if (sk) out.push({ key: `attack:${i}`, label: t('roll.yz.attack', { name: text(r['weapon']) || labels['weapons.weapon'] || '?' }), skill: sk, weapon: i });
    });
    out.push({ key: 'dodge', label: t('roll.yz.dodge'), skill: 'agility' });
    out.push({ key: 'parry_armed', label: t('roll.yz.parryArmed'), skill: 'close_combat' });
    out.push({ key: 'parry_unarmed', label: t('roll.yz.parryUnarmed'), skill: 'force' });
    return out.filter((a) => skills.some((f) => f.id === a.skill));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ev, labels, skills, t]);
  const act = combat.find((a) => a.key === action);
  function pickAction(key: string) {
    const a = combat.find((x) => x.key === key);
    setAction(a ? key : '');
    if (!a) return;
    setSkill(a.skill);
    const own = skills.find((f) => f.id === a.skill)?.defaultAttribute;
    if (own) setAttr(own);
    if (a.weapon !== undefined) {
      const g = gearOptions.find((x) => x.key === `weapons:${a.weapon}`);
      setGearKey(g ? g.key : '');
    }
  }
  // pp. 42-43: an Advantage not used yet, for the skill it supports (or one with no skill written), +2 dice
  const advantages = hasTable('advantages')
    ? tableRows('advantages').flatMap((r, index) => (text(r['adv_name']) && r['adv_used'] !== 1 && (!text(r['adv_skill']) || text(r['adv_skill']) === skill) ? [{ key: String(index), index, name: text(r['adv_name']) }] : []))
    : null;
  const adv = advantages?.find((a) => a.key === advantage);
  // pp. 66-67: a Gift or a Flaw of the chosen skill adds or takes its dice (a Flaw when the Game Master says it applies)
  const giftsFlaws = skill
    ? (['gifts', 'flaws'] as const).flatMap((table) => {
        const pre = table === 'gifts' ? 'gift' : 'flaw';
        return tableRows(table).flatMap((r, i) => {
          const mod = Number(r[`${pre}_mod`]);
          return text(r[`${pre}_skill`]) === skill && Number.isInteger(mod) && mod !== 0 ? [{ key: `${table}:${i}`, table, name: text(r[`${pre}_name`]) || labels[`${table}.${pre}_name`] || table, mod }] : [];
        });
      })
    : [];
  const marked = giftsFlaws.filter((g) => marks.includes(g.key));
  const marksMod = marked.reduce((n, g) => n + g.mod, 0);
  const armour = skill === 'agility' ? Math.min(5, Math.abs(Number(ev.values['armor_penalty']) || 0)) : 0;
  // the modifier of the standard of living counts when bartering, an opposed Manipulation test (Vaesen p. 73); the sheet that has it shows it in `living_mod`
  const livingValue = ev.field('living_mod') ? ev.value('living_mod') : null;
  const living = typeof livingValue === 'number' ? livingValue : null;
  const tradeOn = trade && skill === 'manipulation' && living !== null;
  const tradeMod = tradeOn ? living : 0;
  const extra = bonus + (item || adv ? 2 : 0) + (gear?.mod ?? 0) + tradeMod + marksMod;
  const size = Math.max(1, rating(attr) + rating(skill) + extra - penalty - armour); // at least one die, whatever the Conditions (Flood p. 78)
  const signed = (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(n)}`;

  function submit() {
    if (!attr || broken) return;
    const base = skill ? `${L(skill)} (${L(attr)})` : L(attr);
    const parts = [
      act ? `${act.label}: ${base}` : base,
      ...(gear ? [`+ ${gear.name}`] : []),
    ].join(' ');
    const notes = [
      ...(adv ? [t('roll.yz.advantageUsed', { name: adv.name })] : []),
      ...marked.map((g) => `${g.name} ${signed(g.mod)}`),
      ...(armour > 0 ? [t('roll.yz.armour', { n: String(armour) })] : []),
      ...(tradeOn ? [t('roll.yz.trade', { n: `${tradeMod > 0 ? '+' : ''}${tradeMod}` }), t('roll.yz.opposed')] : []),
    ];
    const label = [parts, ...notes].join(' · ').slice(0, 200);
    void rolls.roll({ kind: 'yearzero', label, dice: size, attribute: attr, parts: { attribute: rating(attr), skill: rating(skill), bonus: Math.max(0, Math.min(extra, 30)), penalty } }).then((r) => {
      if (r && adv) yz.setCell('advantages', adv.index, 'adv_used', 1);
    });
    setBonus(0);
    setItem(false);
    setGearKey('');
    setTrade(false);
    setAction('');
    setAdvantage('');
    setMarks([]);
  }

  return (
    <form
      className="pool yz"
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {combat.length > 0 && (
        <label>
          <span>{t('roll.yz.action')}</span>
          <select name="yz-action" value={action} onChange={(e) => pickAction(e.target.value)}>
            <option value="">—</option>
            {combat.map((a) => (
              <option key={a.key} value={a.key}>
                {a.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        <span>{t('roll.attribute')}</span>
        <select name="yz-attribute" value={attr} onChange={(e) => setAttr(e.target.value)}>
          {attributes.map((f) => (
            <option key={f.id} value={f.id}>
              {L(f.id)} ({rating(f.id)})
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>{t('roll.yz.skill')}</span>
        <select name="yz-skill" value={skill} onChange={(e) => setSkill(e.target.value)}>
          <option value="">—</option>
          {skills.map((f) => (
            <option key={f.id} value={f.id}>
              {L(f.id)} ({rating(f.id)})
            </option>
          ))}
        </select>
      </label>
      <span className="yz-bonus">
        <span id="yz-bonus-label">{t('roll.yz.bonus')}</span>
        <span className="stepper" role="group" aria-labelledby="yz-bonus-label">
          <button type="button" className="btn sm" aria-label={t('roll.yz.less')} disabled={bonus <= 0} onClick={() => setBonus(Math.max(0, bonus - 1))}>
            −
          </button>
          <output className="stepper-value" aria-live="polite">
            {bonus}
          </output>
          <button type="button" className="btn sm" aria-label={t('roll.yz.more')} disabled={bonus >= 10} onClick={() => setBonus(Math.min(10, bonus + 1))}>
            +
          </button>
        </span>
        {advantages === null && (
          <button type="button" className={`chip toggle${item ? ' on' : ''}`} name="yz-item" aria-pressed={item} onClick={() => setItem(!item)}>
            {labels['yz.item'] ?? t('roll.yz.item')}
          </button>
        )}
      </span>
      {advantages !== null && advantages.length > 0 && (
        <label>
          <span>{t('roll.yz.advantage')}</span>
          <select name="yz-advantage" value={adv ? advantage : ''} onChange={(e) => setAdvantage(e.target.value)}>
            <option value="">—</option>
            {advantages.map((a) => (
              <option key={a.key} value={a.key}>
                {a.name} (+2)
              </option>
            ))}
          </select>
        </label>
      )}
      {giftsFlaws.map((g) => (
        <button
          key={g.key}
          type="button"
          className={`chip toggle${marks.includes(g.key) ? ' on' : ''}`}
          name={`yz-${g.key.replace(':', '-')}`}
          aria-pressed={marks.includes(g.key)}
          onClick={() => setMarks(marks.includes(g.key) ? marks.filter((k) => k !== g.key) : [...marks, g.key])}
        >
          {g.name} ({signed(g.mod)})
        </button>
      ))}
      {skill === 'manipulation' && living !== null && (
        <button type="button" className={`chip toggle${trade ? ' on' : ''}`} name="yz-trade" aria-pressed={trade} onClick={() => setTrade(!trade)}>
          {t('roll.yz.tradeChip', { n: `${living > 0 ? '+' : ''}${living}` })}
        </button>
      )}
      {gearOptions.length > 0 && (
        <label>
          <span>{t('roll.yz.gear')}</span>
          <select name="yz-gear" value={gearKey} onChange={(e) => setGearKey(e.target.value)}>
            <option value="">—</option>
            {gearOptions.map((g) => (
              <option key={g.key} value={g.key}>
                {g.name} (+{g.mod})
              </option>
            ))}
          </select>
        </label>
      )}
      {armour > 0 && <small className="muted yz-penalty">{t('roll.yz.armour', { n: String(armour) })}</small>}
      {penalty > 0 && <small className="muted yz-penalty">{t('roll.yz.conditions', { n: String(penalty) })}</small>}
      {broken && (
        <small className="msg error" role="status">
          {t('roll.yz.exhausted', { name: brokenBox?.label ?? '' })}
        </small>
      )}
      <button type="submit" className="btn primary" disabled={rolls.busy || broken || !attr}>
        {t('roll.roll')} ({size})
      </button>
    </form>
  );
}

function PoolBuilder({ template, ev, labels, lang, rolls, mg }: Pick<BarProps, 'template' | 'ev' | 'labels' | 'lang' | 'rolls'> & { mg?: MageCtl }) {
  const { t } = useI18n();
  const [extras, setExtras] = useState<Extras>(() => defaultExtras(mg));
  const L = (id: string) => labels[id] ?? id;

  const fields = useMemo(
    () =>
      template.sections
        .flatMap((s) => s.fields)
        .filter((f): f is PoolField => (f.type === 'dots' || f.type === 'number') && f.pool !== undefined),
    [template],
  );
  // a trait rolled on its own (Arete, Willpower) is offered with the attributes, and takes no ability
  const attributes = fields.filter((f) => f.pool === 'attribute' || f.pool === 'single');
  const abilities = useMemo(
    () => fields.filter((f) => f.pool === 'ability').sort((a, b) => (labels[a.id] ?? a.id).localeCompare(labels[b.id] ?? b.id, lang)),
    [fields, labels, lang],
  );

  const [attr, setAttr] = useState(attributes.find((f) => f.pool === 'attribute')?.id ?? attributes[0]?.id ?? '');
  const [abilityPicked, setAbility] = useState('');
  const alone = fields.some((f) => f.id === attr && f.pool === 'single');
  const ability = alone ? '' : abilityPicked;
  const [difficulty, setDifficulty] = useState(6);
  const [modifier, setModifier] = useState(0);
  const [specialty, setSpecialty] = useState<'' | 'attribute' | 'ability'>('');
  const form = useRef<HTMLFormElement>(null);

  // A click on the name of an attribute or an ability in the sheet picks it here (an ability brings its usual attribute)
  useEffect(() => {
    const p = rolls.pick;
    if (!p) return;
    if (p.attribute && attributes.some((f) => f.id === p.attribute)) setAttr(p.attribute);
    if (p.ability && abilities.some((f) => f.id === p.ability)) setAbility(p.ability);
    form.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    // only a new click counts, not a change of the lists
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rolls.pick?.n]);

  /** The rating of a trait: what the specialty rule looks at. */
  const dots = (id: string): number => {
    const v = ev.value(id);
    return typeof v === 'number' ? v : 0;
  };
  /** What counts as dice: the rating and the temporary dots a spell added for the scene. */
  const dice = (id: string): number => ev.effectiveDots(id);
  const temp = (id: string): number => ev.tempDots(id);
  const shown = (id: string): string => (temp(id) > 0 ? `${dots(id)}+${temp(id)}` : String(dots(id)));
  const attrDice = attr ? dice(attr) : 0;
  const abilityDice = ability ? dice(ability) : 0;
  // A specialty needs four dots in the trait (Mage handbook pp. 88, 120); if the trait dropped below, forget the choice.
  // Temporary dots are left out of that count: the handbook is not asked about them.
  const attrDots = attr ? dots(attr) : 0;
  const abilityDots = ability ? dots(ability) : 0;
  const spec = (specialty === 'attribute' && attrDots >= 4) || (specialty === 'ability' && abilityDots >= 4) ? specialty : '';
  const fx = extrasEffect(mg, extras);
  const size = attrDice + abilityDice + modifier - fx.wounds;
  // the conditions turned on change the difficulty that was picked; the roll never goes outside 2-10
  const finalDifficulty = Math.max(2, Math.min(10, difficulty + fx.condMod));

  function submit() {
    if (!attr) return;
    rollWith(attr, ability, spec, finalDifficulty, modifier);
  }

  /** A roll of an attribute and an ability; the presets of the template (Initiative) come here too, with their own traits and difficulty. */
  function rollWith(attrId: string, abilityId: string, specOf: '' | 'attribute' | 'ability', diff: number, mod: number, title?: string) {
    const named = (id: string) => (temp(id) > 0 ? `${L(id)} (+${temp(id)})` : L(id));
    const parts: PoolRequest['parts'] = [{ label: named(attrId), dots: dice(attrId), specialty: specOf === 'attribute' ? true : undefined }];
    if (abilityId) parts.push({ label: L(abilityId), dots: dice(abilityId), specialty: specOf === 'ability' ? true : undefined });
    const traits = parts.map((p) => p.label).join(' + ');
    void rolls
      .roll({
        kind: 'pool',
        label: (title ? `${title}: ${traits}` : traits).slice(0, 80),
        parts,
        modifier: mod,
        difficulty: diff,
        ...(fx.wounds ? { wounds: fx.wounds } : {}),
        ...(fx.willpower ? { willpower: true } : {}),
        ...(rolls.settings.rules.explodeTens ? { explode: true } : {}),
      })
      .then((r) => {
        if (!r || !mg) return;
        if (fx.willpower) mg.spendWillpower();
        setExtras(defaultExtras(mg));
      });
  }

  return (
    <form
      className="pool"
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label>
        <span>{t('roll.attribute')}</span>
        <select name="pool-attribute" value={attr} onChange={(e) => setAttr(e.target.value)}>
          {attributes.map((f) => (
            <option key={f.id} value={f.id}>
              {L(f.id)} ({shown(f.id)})
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>{t('roll.ability')}</span>
        <select name="pool-ability" value={ability} disabled={alone} onChange={(e) => setAbility(e.target.value)}>
          <option value="">—</option>
          {abilities.map((f) => (
            <option key={f.id} value={f.id}>
              {L(f.id)} ({dots(f.id)})
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>{t('roll.difficulty')}</span>
        <select name="pool-difficulty" value={difficulty} onChange={(e) => setDifficulty(Number(e.target.value))}>
          {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>{t('roll.modifier')}</span>
        <select name="pool-modifier" value={modifier} onChange={(e) => setModifier(Number(e.target.value))}>
          {Array.from({ length: 11 }, (_, i) => i - 5).map((n) => (
            <option key={n} value={n}>
              {n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0'}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>{t('roll.specialty')}</span>
        <select name="pool-specialty" value={spec} onChange={(e) => setSpecialty(e.target.value as '' | 'attribute' | 'ability')}>
          <option value="">{t('roll.specialty.none')}</option>
          <option value="attribute" disabled={attrDots < 4}>
            {attr ? L(attr) : t('roll.attribute')}
            {attrDots < 4 ? ` (${t('roll.specialty.need4')})` : ''}
          </option>
          {ability && (
            <option value="ability" disabled={abilityDots < 4}>
              {L(ability)}
              {abilityDots < 4 ? ` (${t('roll.specialty.need4')})` : ''}
            </option>
          )}
        </select>
      </label>
      {mg && <ExtrasRow mg={mg} extras={extras} setExtras={setExtras} />}
      {(template.presets ?? []).length > 0 && (
        <div className="pool-presets">
          {(template.presets ?? []).map((p) => {
            const typed = p.difficultyFrom && ev.field(p.difficultyFrom) ? ev.value(p.difficultyFrom) : null;
            const base = typeof typed === 'number' ? typed : p.difficulty;
            const diff = Math.max(2, Math.min(10, base + fx.condMod));
            const n = dice(p.attribute) + (p.ability ? dice(p.ability) : 0) - fx.wounds;
            return (
              <button
                key={p.id}
                type="button"
                className="btn sm"
                name={`preset-${p.id}`}
                disabled={rolls.busy || (n < 1 && !fx.willpower)}
                title={`${L(p.attribute)}${p.ability ? ` + ${L(p.ability)}` : ''}, ${t('roll.difficulty')} ${diff}`}
                onClick={() => rollWith(p.attribute, p.ability ?? '', '', diff, 0, L(`preset.${p.id}`))}
              >
                🎲 {L(`preset.${p.id}`)} ({Math.max(0, n)}, {t('roll.mage.diff')} {diff})
              </button>
            );
          })}
        </div>
      )}
      {mg && finalDifficulty !== difficulty && <p className="small muted">{t('roll.mage.condDiff', { st: finalDifficulty })}</p>}
      <button type="submit" className="btn primary" disabled={rolls.busy || (size < 1 && !fx.willpower)}>
        {t('roll.roll')} ({Math.max(size, 0)})
      </button>
    </form>
  );
}

/** The small die next to a characteristic or a skill. */

/** The small die next to a characteristic, a skill, Luck, Sanity or the attack of a weapon. */
export function RollButton({
  label,
  target,
  rolls,
  markId,
  test = 'skill',
  malfunction,
  damage,
}: {
  label: string;
  target: unknown;
  rolls: RollCtl;
  markId?: string;
  test?: TestKind;
  malfunction?: number;
  damage?: { label: string; expr: string };
}) {
  const { t } = useI18n();
  const ok = typeof target === 'number' && Number.isFinite(target);
  const title = ok ? t('roll.rollFor', { name: label, target: String(target) }) : label;
  return (
    <button
      type="button"
      className="rollbtn"
      title={title}
      aria-label={title}
      disabled={!ok || rolls.busy}
      onClick={() =>
        ok &&
        void rolls.roll(
          { kind: 'percentile', label, target: target as number, dice: test === 'sanity' ? 0 : rolls.dice, test, ...(malfunction !== undefined ? { malfunction } : {}) },
          { markId, damage },
        )
      }
    >
      🎲
    </button>
  );
}

/** The test of Mroczny Graal made with the dice an Archetype has now (the Test die is added by the roll). */
/** A number that is rolled as that many dice and nothing more: no push, no Luck, no Pride (Resources, Vaesen p. 22). */
export function DiceCountButton({ label, dice, rolls }: { label: string; dice: unknown; rolls: RollCtl }) {
  const { t } = useI18n();
  const n = typeof dice === 'number' && Number.isInteger(dice) && dice >= 1 ? dice : null;
  const title = n === null ? label : t('roll.dice.for', { name: label, n: String(n) });
  return (
    <button type="button" className="rollbtn" title={title} aria-label={title} disabled={n === null || rolls.busy} onClick={() => n !== null && void rolls.roll({ kind: 'yearzero', label, dice: n, plain: true })}>
      🎲
    </button>
  );
}

export function GraalButton({ label, archetype, windSix, noWind, rolls }: { label: string; archetype: unknown; windSix: boolean; noWind?: boolean; rolls: RollCtl }) {
  const { t } = useI18n();
  const n = typeof archetype === 'number' && Number.isInteger(archetype) ? archetype : null;
  const title = n === null ? label : t('roll.graal.for', { name: label, n: String(n) });
  return (
    <button
      type="button"
      className="rollbtn"
      title={title}
      aria-label={title}
      disabled={n === null || rolls.busy}
      onClick={() => n !== null && void rolls.roll({ kind: 'graal', label, archetype: n, graal: rolls.graal, ...(windSix ? { windSix: true } : {}), ...(noWind ? { noWind: true } : {}) })}
    >
      🎲
    </button>
  );
}

const GRAAL_WORDS = { doom: 'td.graal.doom', complication: 'td.graal.complication', minor: 'td.graal.minor', major: 'td.graal.major' } as const;

/** A Mroczny Graal roll in the log: the dice as tiles (the look of the team dice), the result big, the pool and the Wind under them. */
/**
 * What an OBSCURE sheet gives the roll bar (built in `Sheet.tsx`): the Energy Points now (null when none are typed), the Fear Points, whether the character is dead,
 * how to take Energy Points off the card, the equipment that can add to a test (a modifier each) and the food and drink that heal.
 */
export interface KeplerCtl {
  /** The Willpower the character has now (null when the sheet has no value). */
  willpower: number | null;
  /** Crosses `n` points of Willpower out (the player pays when a success is bought). */
  spend(n: number): void;
}

const KEPLER_KINDS: Array<[KeplerDieKind, TKey, TKey]> = [
  ['normal', 'roll.kepler.kind.normal', 'roll.kepler.kind.normalTitle'],
  ['strong', 'roll.kepler.kind.strong', 'roll.kepler.kind.strongTitle'],
  ['weak', 'roll.kepler.kind.weak', 'roll.kepler.kind.weakTitle'],
];

/** The roll bar of Kepler: how many dice and which kind. A test is rolled from the dice button next to a skill. */
function KeplerBar({ rolls }: { rolls: RollCtl }) {
  const { t } = useI18n();
  const { dice, kind } = rolls.kepler;
  return (
    <div className="keplerbar">
      <div className="obscurebar-row">
        <span className="graalbar-label" id="kp-dice-label">
          {t('roll.kepler.dice')}
        </span>
        <span className="stepper" role="group" aria-labelledby="kp-dice-label">
          <button type="button" className="btn sm" aria-label={t('roll.kepler.diceLess')} disabled={dice <= 1} onClick={() => rolls.setKepler({ dice: dice - 1 })}>
            −
          </button>
          <output className="stepper-value" aria-live="polite" data-kepler-dice>
            {dice}
          </output>
          <button type="button" className="btn sm" aria-label={t('roll.kepler.diceMore')} disabled={dice >= KEPLER_MAX_DICE} onClick={() => rolls.setKepler({ dice: dice + 1 })}>
            +
          </button>
        </span>
        <span className="seg" role="group" aria-label={t('roll.kepler.kind')}>
          {KEPLER_KINDS.map(([k, text, title]) => (
            <button key={k} type="button" className={kind === k ? 'on' : ''} name={`kp-kind-${k}`} aria-pressed={kind === k} title={t(title)} onClick={() => rolls.setKepler({ kind: k })}>
              {t(text)}
            </button>
          ))}
        </span>
      </div>
      <p className="muted small">{t('roll.kepler.hint')}</p>
    </div>
  );
}

/** The dice button next to a Kepler skill: rolls the pool of the bar against the level of the skill. */
export function KeplerButton({ label, level, rolls }: { label: string; level: unknown; rolls: RollCtl }) {
  const { t } = useI18n();
  const n = typeof level === 'number' && Number.isInteger(level) && level >= 0 && level <= 6 ? level : null;
  const title = n === null ? label : t('roll.kepler.for', { name: label, n: String(n) });
  return (
    <button
      type="button"
      className="rollbtn"
      title={title}
      aria-label={title}
      disabled={n === null || rolls.busy}
      onClick={() => n !== null && void rolls.roll({ kind: 'kepler', label, level: n, dice: rolls.kepler.dice, dieKind: rolls.kepler.kind })}
    >
      🎲
    </button>
  );
}

/** A Kepler roll in the log: the dice as tiles (the face 0 is 10; a die that gave successes is marked, a double one more so), and the total. A die that may be rerolled is a button. */
export function KeplerBody({ r, onReroll }: { r: KeplerRollResult; onReroll?: (index: number) => void }) {
  const { t } = useI18n();
  const zero = (d: number) => (d === 10 ? 0 : d);
  const tone = r.total === 0 ? 'fumble' : 'good';
  return (
    <div className="roll-kepler" data-kepler-total={r.total}>
      <div className="td-roll-body">
        <div className="td-groups">
          <span className="td-group">
            {r.dice.map((d, i) => {
              const worth = r.each[i] ?? 0;
              const cls = `td-val${worth >= 2 ? ' hi' : worth === 1 ? '' : ' cancelled'}${r.rerolled?.index === i ? ' rerolled' : ''}`;
              const title = r.rerolled?.index === i ? t('roll.kepler.was', { n: zero(r.rerolled.was) }) : worth >= 2 ? t('roll.kepler.double') : undefined;
              return d !== 10 && onReroll ? (
                <button key={i} type="button" className={`${cls} rerollable`} data-kepler-die={i} title={t('roll.kepler.rerollTitle')} aria-label={t('roll.kepler.reroll', { n: zero(d) })} onClick={() => onReroll(i)}>
                  {zero(d)}
                </button>
              ) : (
                <span key={i} className={cls} data-kepler-die={i} title={title}>
                  {zero(d)}
                </span>
              );
            })}
          </span>
        </div>
        <div className={`td-result tone-${tone}`}>
          <div className="td-total">{r.total}</div>
          <div className="td-outcome">{t(r.total === 1 ? 'roll.kepler.success.one' : r.total % 10 >= 2 && r.total % 10 <= 4 && (r.total % 100 < 12 || r.total % 100 > 14) ? 'roll.kepler.success.few' : 'roll.kepler.success.many')}</div>
        </div>
      </div>
      <small className="roll-detail">
        {t('roll.kepler.level', { n: r.level })}
        {r.dieKind === 'strong' ? ` · ${t('roll.kepler.kind.strong')}` : r.dieKind === 'weak' ? ` · ${t('roll.kepler.kind.weak')}` : ''}
        {r.rerolled ? ` · ${t('roll.kepler.rerolled', { was: zero(r.rerolled.was), now: zero(r.dice[r.rerolled.index]!) })}` : ''}
        {r.bought > 0 ? ` · ${t('roll.kepler.bought', { n: r.bought, dice: r.successes })}` : ''}
      </small>
    </div>
  );
}

export interface ObscureCtl {
  pe: number | null;
  fear: number;
  dead: boolean;
  /** Energy Points the player declared for a test: taken off the card at once. */
  spend(n: number): void;
  /** Energy Points a failed test cost (p. 6): taken off the card when the player presses the button on the roll. */
  lose(n: number): void;
  gear: Array<{ key: string; label: string; mod: number }>;
  food: Array<{ key: string; label: string; mod: number }>;
}

/** The roll bar of OBSCURE: an Effort Test (pp. 6-9) and the die of a meal or a drink (p. 7). */
function ObscureBar({ rolls, ob }: { rolls: RollCtl; ob: ObscureCtl }) {
  const { t } = useI18n();
  const [energy, setEnergy] = useState(0);
  const [advantage, setAdvantage] = useState(false);
  const [gearKey, setGearKey] = useState('');
  const [extra, setExtra] = useState(0);
  const [st, setSt] = useState('');
  const [foodKey, setFoodKey] = useState('');
  const room = ob.pe ?? OBSCURE_MAX_ENERGY;
  const spend = Math.min(energy, room);
  const item = ob.gear.find((g) => g.key === gearKey);
  const modifier = Math.max(-10, Math.min(10, (item?.mod ?? 0) + extra));
  const typed = st.trim() === '' ? NaN : Math.round(Number(st));
  const difficulty = Number.isFinite(typed) ? Math.max(1, Math.min(40, typed)) : undefined;
  const meal = ob.food.find((g) => g.key === foodKey);
  const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');

  async function test() {
    const req: RollRequest = {
      kind: 'obscure',
      label: t('roll.obscure.title'),
      energy: spend,
      fear: Math.min(ob.fear, 12),
      modifier,
      ...(advantage ? { advantage: true } : {}),
      ...(difficulty !== undefined ? { difficulty } : {}),
    };
    const r = await rolls.roll(req);
    if (!r) return;
    if (spend > 0) ob.spend(spend);
    setEnergy(0);
    setAdvantage(false);
    setGearKey('');
    setExtra(0);
  }

  async function eat() {
    if (!meal) return;
    const expr = `1d3${meal.mod > 0 ? `+${meal.mod}` : meal.mod < 0 ? `-${Math.abs(meal.mod)}` : ''}`;
    await rolls.roll({ kind: 'dice', label: t('roll.obscure.foodLabel', { name: meal.label }), expr });
  }

  return (
    <div className="obscurebar">
      {ob.dead && <p className="muted small" role="note">{t('roll.obscure.dead')}</p>}
      <div className="obscurebar-row">
        <span className="graalbar-label" id="ob-energy-label">
          {t('roll.obscure.energy')}
        </span>
        <span className="stepper" role="group" aria-labelledby="ob-energy-label">
          <button type="button" className="btn sm" aria-label={t('roll.obscure.energyLess')} disabled={spend <= 0} onClick={() => setEnergy(Math.max(0, spend - 1))}>
            −
          </button>
          <output className="stepper-value" aria-live="polite" data-ob-energy>
            {spend}
          </output>
          <button type="button" className="btn sm" aria-label={t('roll.obscure.energyMore')} disabled={spend >= room} onClick={() => setEnergy(Math.min(room, spend + 1))}>
            +
          </button>
        </span>
        <span className="muted small" data-ob-fear>
          {t('roll.obscure.fear', { n: ob.fear })}
        </span>
      </div>
      <div className="obscurebar-row">
        <button type="button" className={`chip toggle${advantage ? ' on' : ''}`} name="ob-advantage" aria-pressed={advantage} title={t('roll.obscure.advantageTitle')} onClick={() => setAdvantage(!advantage)}>
          {t('roll.obscure.advantage')}
        </button>
        <label className="obscurebar-gear">
          <span className="sr-only">{t('roll.obscure.gear')}</span>
          <select name="ob-gear" value={gearKey} onChange={(e) => setGearKey(e.target.value)}>
            <option value="">{t('roll.obscure.gearNone')}</option>
            {ob.gear.map((g) => (
              <option key={g.key} value={g.key}>
                {g.label} ({signed(g.mod)})
              </option>
            ))}
          </select>
        </label>
        <span className="graalbar-label" id="ob-modifier-label">
          {t('roll.obscure.modifier')}
        </span>
        <span className="stepper" role="group" aria-labelledby="ob-modifier-label">
          <button type="button" className="btn sm" aria-label={t('roll.obscure.modifierLess')} disabled={modifier <= -10} onClick={() => setExtra(extra - 1)}>
            −
          </button>
          <output className="stepper-value" aria-live="polite" data-ob-modifier>
            {signed(modifier)}
          </output>
          <button type="button" className="btn sm" aria-label={t('roll.obscure.modifierMore')} disabled={modifier >= 10} onClick={() => setExtra(extra + 1)}>
            +
          </button>
        </span>
      </div>
      <div className="obscurebar-row">
        <label className="obscurebar-st">
          <span>{t('roll.obscure.st')}</span>
          <input type="number" name="ob-st" min={1} max={40} inputMode="numeric" placeholder={t('roll.obscure.stPlaceholder')} value={st} onChange={(e) => setSt(e.target.value)} />
        </label>
        <button type="button" className="btn primary sm" name="ob-test" disabled={rolls.busy || ob.dead} onClick={() => void test()}>
          {t('roll.obscure.go')}
        </button>
      </div>
      {ob.food.length > 0 && (
        <div className="obscurebar-row">
          <label className="obscurebar-gear">
            <span className="sr-only">{t('roll.obscure.food')}</span>
            <select name="ob-food" value={foodKey} onChange={(e) => setFoodKey(e.target.value)}>
              <option value="">{t('roll.obscure.food')}</option>
              {ob.food.map((g) => (
                <option key={g.key} value={g.key}>
                  {g.label} (k3 {signed(g.mod)})
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="btn sm" name="ob-eat" disabled={rolls.busy || !meal} onClick={() => void eat()}>
            {t('roll.obscure.eat')}
          </button>
        </div>
      )}
    </div>
  );
}

const OBSCURE_TONE = (r: ObscureRollResult): string => (r.panic ? 'fumble' : r.passed === undefined || r.tie ? 'neutral' : r.passed ? 'good' : 'warn');

/** An OBSCURE roll in the log: the dice of the test, the Energy Dice and the Fear Dice as tiles (the die that counts is marked), and the result. */
export function ObscureBody({ r }: { r: ObscureRollResult }) {
  const { t } = useI18n();
  const tone = OBSCURE_TONE(r);
  const counted = (list: number[], value: number): number => list.indexOf(value);
  const eHi = counted(r.energyDice, r.energyAdded);
  const fLo = counted(r.fearDice, r.fearAdded);
  return (
    <div className="roll-obscure" data-obscure-total={r.total}>
      <div className="td-roll-body">
        <div className="td-groups">
          <span className="td-group">
            <span className="muted small">{t('roll.obscure.group.test')}</span>
            {r.dice.map((d, i) => (
              <span key={i} className={`td-val${i === r.dropped ? ' cancelled' : ''}`} title={i === r.dropped ? t('roll.obscure.dropped') : undefined}>
                {d}
              </span>
            ))}
          </span>
          {r.energyDice.length > 0 && (
            <span className="td-group">
              <span className="muted small">{t('roll.obscure.group.energy')}</span>
              {r.energyDice.map((d, i) => (
                <span key={i} className={`td-val${i === eHi ? ' hi' : ' cancelled'}`}>
                  {d}
                </span>
              ))}
            </span>
          )}
          {r.fearDice.length > 0 && (
            <span className="td-group">
              <span className="muted small">{t('roll.obscure.group.fear')}</span>
              {r.fearDice.map((d, i) => (
                <span key={i} className={`td-val grail${i === fLo ? (d === 1 ? ' lo' : '') : ' cancelled'}`}>
                  {d}
                </span>
              ))}
            </span>
          )}
        </div>
        <div className={`td-result tone-${tone}`} data-outcome={r.passed === undefined ? 'none' : r.passed ? 'success' : r.tie ? 'tie' : 'failure'}>
          <div className="td-total">{r.total}</div>
          {r.difficulty !== undefined && (
            <div className="td-outcome">
              {r.passed ? t('roll.obscure.success', { st: r.difficulty }) : r.tie ? t('roll.obscure.tie', { st: r.difficulty }) : t('roll.obscure.failure', { st: r.difficulty })}
            </div>
          )}
        </div>
      </div>
      {r.modifier !== 0 && <small className="roll-detail">{t('roll.obscure.modifier')}: {r.modifier > 0 ? `+${r.modifier}` : `−${Math.abs(r.modifier)}`}</small>}
      {r.panic && <small className="td-wind" data-panic>{t('roll.obscure.panic')}</small>}
      {r.difficulty !== undefined && !r.passed && !!r.shortfall && <small className="roll-detail">{t('roll.obscure.short', { n: r.shortfall })}</small>}
    </div>
  );
}

export function GraalBody({ r }: { r: GraalRollResult }) {
  const { t } = useI18n();
  const tone = r.outcome === 'major' ? 'critical' : r.outcome === 'minor' ? 'good' : r.outcome === 'complication' ? 'warn' : 'fumble';
  const pool = r.graalDice > 0 ? t('roll.graal.poolG', { a: r.archetype, g: r.graalDice }) : t('roll.graal.pool', { a: r.archetype });
  return (
    <div className="roll-graal">
      <div className="td-roll-body">
        <div className="td-groups">
          <span className="td-group">
            <span className="muted small">
              {r.dice.length}
              {t('roll.diceLetter').toLowerCase()}6
            </span>
            {r.dice.map((x, i) => (
              <span
                key={i}
                className={`td-val${x.graal ? ' grail' : ''}${x.cancelled ? ' cancelled' : ''}${x.doom ? ' lo' : x.value === 6 && !x.cancelled ? ' hi' : ''}`}
                title={x.cancelled ? t('td.graal.cancelled') : undefined}
              >
                {x.value}
              </span>
            ))}
          </span>
        </div>
        <div className={`td-result tone-${tone}`} data-outcome={r.outcome}>
          <div className="td-total">{r.value}</div>
          <div className="td-outcome">{t(GRAAL_WORDS[r.outcome])}</div>
        </div>
      </div>
      <small className="roll-detail">{r.windSix ? `${pool} · ${t('td.graal.windSix')}` : pool}</small>
      {r.windRises && <small className="td-wind">{t('roll.graal.windRises')}</small>}
    </div>
  );
}

/** Graal dice for the next test, and a test of the Test die alone (no Archetype, nothing to lose a die to). */
function GraalBar({ rolls }: { rolls: RollCtl }) {
  const { t } = useI18n();
  const MAX = 10;
  return (
    <div className="graalbar">
      <span className="graalbar-label" id="graal-dice-label">
        {t('roll.graal.dice')}
      </span>
      <span className="stepper" role="group" aria-labelledby="graal-dice-label">
        <button type="button" className="btn sm" aria-label={t('roll.graal.less')} disabled={rolls.graal <= 0} onClick={() => rolls.setGraal(Math.max(0, rolls.graal - 1))}>
          −
        </button>
        <output className="stepper-value" aria-live="polite">
          {rolls.graal}
        </output>
        <button type="button" className="btn sm" aria-label={t('roll.graal.more')} disabled={rolls.graal >= MAX} onClick={() => rolls.setGraal(Math.min(MAX, rolls.graal + 1))}>
          +
        </button>
      </span>
      <button type="button" className="btn sm" disabled={rolls.busy} onClick={() => void rolls.roll({ kind: 'graal', label: t('roll.graal.testOnly'), archetype: 0, graal: rolls.graal })}>
        {t('roll.graal.testOnly')}
      </button>
    </div>
  );
}

/** Rolls the dice written in a text, e.g. the damage of a weapon. Disabled (with the reason) when the text is not dice. */
export function DiceButton({ label, expr, rolls, why, unit }: { label: string; expr: string | undefined; rolls: RollCtl; why: string; unit?: 'damage' }) {
  const { t } = useI18n();
  let valid = false;
  if (expr) {
    try {
      checkDiceExpression(expr);
      valid = true;
    } catch {
      valid = false;
    }
  }
  const title = valid ? t('roll.rollDice', { name: label, expr: expr! }) : why;
  return (
    <button type="button" className="rollbtn" title={title} aria-label={title} disabled={!valid || rolls.busy} onClick={() => valid && void rolls.roll({ kind: 'dice', label, expr: expr!, ...(unit ? { unit } : {}) })}>
      🎲
    </button>
  );
}

/** Free dice at the top of the log: any expression, and the usual dice at one click. */
function DiceRoller({ rolls }: { rolls: RollCtl }) {
  const { t } = useI18n();
  const [expr, setExpr] = useState('');
  const letter = t('roll.diceLetter');
  const go = (text: string) => {
    if (text.trim()) void rolls.roll({ kind: 'dice', label: text.trim().toUpperCase(), expr: text });
  };
  return (
    <details className="diceroller">
      <summary>{t('roll.freeDice')}</summary>
      <form
        className="diceroller-form"
        onSubmit={(e) => {
          e.preventDefault();
          go(expr);
        }}
      >
        <input type="text" name="dice-expression" value={expr} maxLength={120} placeholder={`1${letter}6+2`} aria-label={t('roll.freeDice')} onChange={(e) => setExpr(e.target.value)} />
        <button type="submit" className="btn sm" disabled={rolls.busy || expr.trim() === ''}>
          {t('roll.rollIt')}
        </button>
      </form>
      <span className="diceroller-quick">
        {[3, 4, 6, 8, 10, 20, 100].map((n) => (
          <button key={n} type="button" className="die-quick" disabled={rolls.busy} onClick={() => go(`1${letter}${n}`)}>
            {letter}
            {n}
          </button>
        ))}
      </span>
    </details>
  );
}

// ---------------------------------------------------------------------------
// The development phase panel (above the skills)
// ---------------------------------------------------------------------------

export function DevelopmentPanel({ dev, sheet, lang }: { dev: DevCtl; sheet: DevSheet; lang: Locale }) {
  const { t } = useI18n();
  const rolled = Object.keys(dev.rolled).length;
  return (
    <section className="dev" aria-labelledby="dev-title">
      <div className="dev-head">
        <button type="button" id="dev-title" className="btn primary sm" aria-expanded={dev.open} onClick={() => dev.setOpen(!dev.open)}>
          {t('dev.title')}
        </button>
        <span className="muted small">{t('dev.marked', { n: dev.marked.length })}</span>
        <Hint text={t(dev.dg ? 'dev.hintDg' : 'dev.hint')} />
      </div>
      {dev.open && (
        <div className="dev-body">
          {dev.marked.length === 0 ? (
            <p className="muted small">{t(dev.dg ? 'dev.noneDg' : 'dev.none')}</p>
          ) : (
            <>
              <table className="dev-table">
                <thead>
                  <tr>
                    <th>{t('dev.skill')}</th>
                    <th className="num">{t('dev.value')}</th>
                    <th>{t('dev.result')}</th>
                  </tr>
                </thead>
                <tbody>
                  {dev.marked.map((f) => {
                    const r = dev.rolled[f.id];
                    const value = sheet.ev?.value(f.id);
                    const text = r ? describeRoll(r, lang) : null;
                    return (
                      <tr key={f.id} data-dev={f.id} className={r?.improved ? 'grows' : ''}>
                        <td>{sheet.L(f.id)}</td>
                        <td className="num">{typeof value === 'number' ? value : '–'}</td>
                        <td>
                          {text ? (
                            <>
                              {text.headline}
                              {text.detail && <small className="roll-detail"> {text.detail}</small>}
                            </>
                          ) : (
                            <button type="button" className="btn sm" disabled={dev.busy || typeof value !== 'number'} onClick={() => void dev.rollOne(f.id)}>
                              {t('dev.rollOne')}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="dev-actions">
                <button type="button" className="btn primary sm" disabled={rolled === 0} onClick={dev.apply}>
                  {t('dev.applyN', { n: rolled })}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}


// ---------------------------------------------------------------------------
// Settings of the card
// ---------------------------------------------------------------------------

export function CardSettingsPanel({
  characterId,
  settings,
  rev,
  onSaved,
  onConflict,
  luckRule,
  poolRules = false,
  campaigns = [],
}: {
  characterId: string;
  settings: CardSettings;
  /** The campaigns this card is put in: the ones its rolls may be written to the log of. */
  campaigns?: LogCampaign[];
  /** The number of the last change of the settings that this window knows of; the server refuses a change that names an older one. */
  rev: number | undefined;
  onSaved(s: CardSettings, rev: number | undefined): void;
  /** The settings were changed elsewhere: the sheet loads the saved ones (and this panel follows them). */
  onConflict(): Promise<void>;
  /** The sheet has Luck and percentile tests: the optional rule about spending Luck is offered. */
  luckRule: boolean;
  /** The sheet rolls pools of d10: the optional rule about exploding tens is offered. */
  poolRules?: boolean;
}) {
  const { t, err, lang } = useI18n();
  const [status, setStatus] = useState<DiscordStatus | null>(null);
  const [mode, setMode] = useState(settings.roll.mode);
  const [guild, setGuild] = useState(settings.roll.guildId ?? '');
  const [channel, setChannel] = useState(settings.roll.channelId ?? '');
  const [guilds, setGuilds] = useState<NamedId[] | null>(null);
  const [channels, setChannels] = useState<NamedId[] | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const fail = (e: unknown) => setMessage({ ok: false, text: err(e instanceof ApiError ? e.code : 'default') });

  // The saved settings changed under this panel (loaded after a conflict): its own choices follow them.
  useEffect(() => {
    setMode(settings.roll.mode);
    setGuild(settings.roll.guildId ?? '');
    setChannel(settings.roll.channelId ?? '');
  }, [settings.roll.mode, settings.roll.guildId, settings.roll.channelId]);
  const usable = status?.enabled && !status.error;
  // The lists are made for one person: they need his Discord account, which the bot asks about
  const ready = usable && status?.linked;

  useEffect(() => {
    let alive = true;
    api<DiscordStatus>('GET', '/api/discord').then(
      (s) => alive && setStatus(s),
      (e) => alive && fail(e),
    );
    return () => {
      alive = false;
    };
  }, []);

  const loadGuilds = useCallback(async (refresh = false) => {
    try {
      const r = await api<{ guilds: NamedId[] }>('GET', `/api/discord/guilds${refresh ? '?refresh=1' : ''}`);
      setGuilds(r.guilds);
    } catch (e) {
      setGuilds([]);
      fail(e);
    }
  }, []);

  const loadChannels = useCallback(async (guildId: string, refresh = false) => {
    try {
      const r = await api<{ channels: NamedId[] }>('GET', `/api/discord/guilds/${guildId}/channels${refresh ? '?refresh=1' : ''}`);
      setChannels(r.channels);
    } catch (e) {
      setChannels([]);
      fail(e);
    }
  }, []);

  useEffect(() => {
    if (mode === 'discord' && ready && guilds === null) void loadGuilds();
  }, [mode, ready, guilds, loadGuilds]);

  useEffect(() => {
    if (mode === 'discord' && ready && guild) void loadChannels(guild);
    else setChannels(null);
  }, [mode, ready, guild, loadChannels]);

  /** A refusal because the settings were changed elsewhere loads the saved ones and says so; anything else is shown as it is. */
  async function failOrReload(e: unknown) {
    if (e instanceof ApiError && e.status === 409 && e.code === 'settings_changed') {
      await onConflict();
      setMessage({ ok: false, text: t('settings.changedElsewhere') });
    } else fail(e);
  }

  async function save(next: { mode: 'local' | 'discord'; guild: string; channel: string }) {
    setBusy(true);
    setMessage(null);
    try {
      const roll = next.guild && next.channel ? { mode: next.mode, guildId: next.guild, channelId: next.channel } : { mode: next.mode };
      const r = await api<{ settings: CardSettings; rev?: number }>('PUT', `/api/characters/${characterId}/settings`, { settings: { roll, logCampaign: settings.logCampaign, rules: settings.rules }, rev });
      onSaved(r.settings, r.rev);
      setMessage({ ok: true, text: t('settings.saved') });
    } catch (e) {
      await failOrReload(e);
    } finally {
      setBusy(false);
    }
  }

  async function saveRules(rules: CardSettings['rules']) {
    setBusy(true);
    setMessage(null);
    try {
      const r = await api<{ settings: CardSettings; rev?: number }>('PUT', `/api/characters/${characterId}/settings`, { settings: { roll: settings.roll, logCampaign: settings.logCampaign, rules }, rev });
      onSaved(r.settings, r.rev);
      setMessage({ ok: true, text: t('settings.saved') });
    } catch (e) {
      await failOrReload(e);
    } finally {
      setBusy(false);
    }
  }

  async function saveCampaign(logCampaign: string | null) {
    setBusy(true);
    setMessage(null);
    try {
      const r = await api<{ settings: CardSettings; rev?: number }>('PUT', `/api/characters/${characterId}/settings`, { settings: { roll: settings.roll, logCampaign, rules: settings.rules }, rev });
      onSaved(r.settings, r.rev);
      setMessage({ ok: true, text: t('settings.saved') });
    } catch (e) {
      await failOrReload(e);
    } finally {
      setBusy(false);
    }
  }

  function chooseMode(m: 'local' | 'discord') {
    setMode(m);
    // Discord needs a target; until one is chosen nothing is saved and the card keeps rolling locally.
    if (m === 'local' || (guild && channel)) void save({ mode: m, guild, channel });
  }

  async function sendTest() {
    setBusy(true);
    setMessage(null);
    try {
      const how = await api<HookNote>('POST', `/api/characters/${characterId}/discord-test`, { lang });
      const why = hookWhy(t, how ?? {});
      setMessage({ ok: true, text: why ? `${t('settings.testSent')} ${t('roll.asBot', { why })}` : t('settings.testSent') });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  const saved = settings.roll.mode === 'discord' && settings.roll.channelId === channel && mode === 'discord';

  return (
    <section className="sec sec-settings" aria-labelledby="settings-title">
      <h2 id="settings-title">{t('settings.title')}</h2>
      <fieldset className="settings-group">
        <legend>{t('settings.rolls')}</legend>
        <label className="radio">
          <input type="radio" name="roll-mode" checked={mode === 'local'} onChange={() => chooseMode('local')} />
          <span>{t('settings.mode.local')}</span>
        </label>
        <label className="radio">
          <input type="radio" name="roll-mode" checked={mode === 'discord'} onChange={() => chooseMode('discord')} />
          <span>{t('settings.mode.discord')}</span>
        </label>

        {mode === 'discord' && status && !status.enabled && <p className="msg warn">{t('settings.noBot')}</p>}
        {mode === 'discord' && status?.error && <p className="msg error">{err(status.error)}</p>}

        {mode === 'discord' && usable && !status?.linked && (
          <div className="stack">
            <p className="msg warn">{t('settings.linkNeeded')}</p>
            {status?.canLink ? (
              <a className="btn discord" href={`/api/account/discord/link?next=c:${characterId}`}>
                {t('settings.linkButton')}
              </a>
            ) : (
              <p className="muted small">{t('settings.linkNoLogin')}</p>
            )}
          </div>
        )}

        {mode === 'discord' && ready && (
          <div className="target">
            <label>
              <span>{t('settings.server')}</span>
              <select
                name="discord-guild"
                value={guilds?.some((g) => g.id === guild) ? guild : ''}
                disabled={busy || guilds === null}
                onChange={(e) => {
                  setGuild(e.target.value);
                  setChannel('');
                }}
              >
                <option value="">{t('settings.pick')}</option>
                {(guilds ?? []).map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{t('settings.channel')}</span>
              <select
                name="discord-channel"
                value={channels?.some((c) => c.id === channel) ? channel : ''}
                disabled={busy || !guild || channels === null}
                onChange={(e) => {
                  setChannel(e.target.value);
                  if (e.target.value) void save({ mode: 'discord', guild, channel: e.target.value });
                }}
              >
                <option value="">{t('settings.pick')}</option>
                {(channels ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    #{c.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="btn sm"
              disabled={busy}
              onClick={() => {
                void loadGuilds(true);
                if (guild) void loadChannels(guild, true);
              }}
            >
              {t('settings.refresh')}
            </button>
            <button type="button" className="btn sm" disabled={busy || !saved} onClick={() => void sendTest()}>
              {t('settings.test')}
            </button>
          </div>
        )}
        {mode === 'discord' && ready && <p className="muted small">{t('settings.asPlayer')}</p>}
        {mode === 'discord' && ready && guilds && guilds.length === 0 && <p className="muted small">{t('settings.noServers')}</p>}
        {mode === 'discord' && ready && guild && channels && channels.length === 0 && <p className="muted small">{t('settings.noChannels')}</p>}
        {mode === 'discord' && usable && status?.inviteUrl && (
          <p className="small">
            <a href={status.inviteUrl} target="_blank" rel="noopener noreferrer">
              {t('settings.invite')}
            </a>
            <span className="muted"> · {t('settings.inviteHint')}</span>
          </p>
        )}
        {message && (
          <p className={`msg ${message.ok ? 'ok' : 'error'}`} role={message.ok ? 'status' : 'alert'}>
            {message.text}
          </p>
        )}
      </fieldset>

      <fieldset className="settings-group">
        <legend>
          {t('settings.campaignLog')} <Hint text={[t('settings.campaignLog.hint1'), t('settings.campaignLog.hint2')]} />
        </legend>
        {campaigns.length === 0 ? (
          <p className="muted small">{t('settings.campaignLog.none')}</p>
        ) : (
          <label>
            <span>{t('settings.campaignLog.pick')}</span>
            <select name="log-campaign" value={campaigns.some((c) => c.id === settings.logCampaign) ? (settings.logCampaign ?? '') : ''} disabled={busy} onChange={(e) => void saveCampaign(e.target.value || null)}>
              <option value="">{t('settings.campaignLog.off')}</option>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </fieldset>

      {luckRule && (
        <fieldset className="settings-group">
          <legend>{t('settings.rules')}</legend>
          <label className="radio">
            <input
              type="checkbox"
              name="rule-spend-luck"
              checked={settings.rules.spendLuck}
              disabled={busy}
              onChange={(e) => void saveRules({ ...settings.rules, spendLuck: e.target.checked })}
            />
            <span>
              {t('settings.rule.luck')}
              <small className="muted block">{t('settings.rule.luckHint')}</small>
            </span>
          </label>
          <label className="select-row">
            <span>
              {t('settings.rule.maxDice')}
              <small className="muted block">{t('settings.rule.maxDiceHint')}</small>
            </span>
            <select
              name="rule-max-dice"
              value={settings.rules.maxDice}
              disabled={busy}
              onChange={(e) => void saveRules({ ...settings.rules, maxDice: e.target.value === '2' ? 2 : 1 })}
            >
              <option value="1">1</option>
              <option value="2">2</option>
            </select>
          </label>
        </fieldset>
      )}
      {poolRules && (
        <fieldset className="settings-group">
          <legend>{t('settings.rules')}</legend>
          <label className="radio">
            <input
              type="checkbox"
              name="rule-explode-tens"
              checked={settings.rules.explodeTens}
              disabled={busy}
              onChange={(e) => void saveRules({ ...settings.rules, explodeTens: e.target.checked })}
            />
            <span>
              {t('settings.rule.explode')}
              <small className="muted block">{t('settings.rule.explodeHint')}</small>
            </span>
          </label>
        </fieldset>
      )}
      <p className="muted small">{t('avatar.hint')}</p>
    </section>
  );
}
