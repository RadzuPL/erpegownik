import { useEffect, useMemo, useRef, useState } from 'react';
import {
  combatDie,
  describeRoll,
  FO_MAX_COMBAT_DICE,
  FO_MAX_D20,
  FO_MAX_DIFFICULTY,
  FO_MAX_TARGET,
  falloutDiceCost,
  falloutRerollMax,
  type CardEvaluator,
  type FalloutDamageRollResult,
  type FalloutRollResult,
  type FalloutSheet,
  type Labels,
} from '@chronomancer/engine';
import { useI18n } from '../i18n';
import type { RollCtl } from './rolls';

export interface FoWeapon {
  key: string;
  /** Its row in the table: the dice button there picks it here (`attack:<row>`). */
  row: number;
  name: string;
  skill?: string;
  dice: number;
  effects: string;
  type?: 'physical' | 'energy' | 'radiation' | 'poison';
  /** How many extra shots may go into the damage (p. 29); none: up to three Action Points. */
  rate?: number;
}

/** What a Fallout 2D20 sheet gives the roll bar (built in `Sheet.tsx` from the template's `fallout` block). */
export interface FoCtl {
  cfg: FalloutSheet;
  attributes: string[];
  tagged(skill: string): boolean;
  overload: number;
  melee: number;
  weapons: FoWeapon[];
  luckPoints: number;
  /** Takes one Luck point off the sheet. */
  spendLuck(): void;
}

/** Extra Combat Dice that Action Points can buy in close combat and for thrown weapons (p. 29). */
const MAX_AP_DICE = 3;

function Stepper({ id, label, value, text, min, max, onChange }: { id: string; label: string; value: number; text?: string; min: number; max: number; onChange(n: number): void }) {
  const { t } = useI18n();
  return (
    <span className="yz-bonus">
      <span id={`${id}-label`}>{label}</span>
      <span className="stepper" role="group" aria-labelledby={`${id}-label`}>
        <button type="button" className="btn sm" name={`${id}-less`} aria-label={t('roll.yz.less')} disabled={value <= min} onClick={() => onChange(value - 1)}>
          −
        </button>
        <output className="stepper-value" aria-live="polite" data-stepper={id}>
          {text ?? value}
        </output>
        <button type="button" className="btn sm" name={`${id}-more`} aria-label={t('roll.yz.more')} disabled={value >= max} onClick={() => onChange(value + 1)}>
          +
        </button>
      </span>
    </span>
  );
}

/** The roll bar of Fallout 2D20: attribute + skill against a difficulty with two to five d20 (pp. 13-18), and the Combat Dice of a weapon (p. 29). */
export function FalloutBar({ ev, labels, rolls, fo }: { ev: CardEvaluator; labels: Labels; rolls: RollCtl; fo: FoCtl }) {
  const { t, lang } = useI18n();
  const L = (id: string) => labels[id] ?? id;
  const skills = useMemo(() => fo.cfg.skills.slice().sort((a, b) => L(a.skill).localeCompare(L(b.skill), lang)), [fo.cfg, labels, lang]);
  const [attr, setAttr] = useState(fo.attributes[0] ?? '');
  const [skill, setSkill] = useState('');
  const [weaponKey, setWeaponKey] = useState('');
  const [dice, setDice] = useState(2);
  const [difficulty, setDifficulty] = useState(1);
  const [complication, setComplication] = useState(1);
  const [byLuck, setByLuck] = useState(false);
  const [extra, setExtra] = useState(0);
  const [locate, setLocate] = useState(true);
  const form = useRef<HTMLFormElement>(null);

  const takeSkill = (id: string) => {
    setSkill(id);
    const own = fo.cfg.skills.find((k) => k.skill === id)?.attribute;
    if (own) setAttr(own);
  };
  const takeWeapon = (w: FoWeapon | undefined) => {
    setWeaponKey(w?.key ?? '');
    setExtra(0);
    if (w?.skill) takeSkill(w.skill);
  };

  // A click on a name on the sheet picks it here: a skill brings its attribute, a weapon its skill
  useEffect(() => {
    const p = rolls.pick;
    if (!p) return;
    if (p.action?.startsWith('attack:')) takeWeapon(fo.weapons.find((w) => `attack:${w.row}` === p.action));
    else if (p.ability) {
      takeSkill(p.ability);
      setWeaponKey('');
    } else if (p.attribute) setAttr(p.attribute); // the skill stays: an unusual attribute with it is the game master's call (p. 13)
    form.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    // only a new click counts
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rolls.pick?.n]);

  const num = (id: string): number => {
    const v = id ? ev.value(id) : 0;
    return typeof v === 'number' ? v : 0;
  };
  const weapon = fo.weapons.find((w) => w.key === weaponKey);
  const lucky = byLuck && fo.luckPoints > 0;
  const used = lucky ? fo.cfg.luck : attr;
  const target = Math.min(FO_MAX_TARGET, Math.max(0, num(used) + num(skill)));
  const focus = skill && fo.tagged(skill) ? Math.max(1, num(skill)) : 1;
  const burden = fo.overload > 0 && fo.cfg.overload?.attributes.includes(used) ? fo.overload : 0;
  const against = Math.min(FO_MAX_DIFFICULTY, difficulty + burden);
  const cost = falloutDiceCost(dice);

  const meleeDice = weapon?.skill && fo.cfg.melee.skills.includes(weapon.skill) ? fo.melee : 0;
  const maxExtra = weapon?.rate ?? MAX_AP_DICE;
  const damageDice = weapon ? Math.min(FO_MAX_COMBAT_DICE, weapon.dice + meleeDice + extra) : 0;

  function submit() {
    if (!used) return;
    const base = skill ? `${L(skill)} (${L(used)})` : L(used);
    void rolls.roll({
      kind: 'fallout',
      label: `${weapon && weapon.skill === skill ? `${weapon.name}: ` : ''}${base}`,
      target,
      focus,
      dice,
      difficulty: against,
      complication,
      ...(lucky ? { luck: true } : {}),
    });
    if (lucky) fo.spendLuck();
    setDice(2);
    setDifficulty(1);
    setComplication(1);
    setByLuck(false);
  }

  function damage() {
    if (!weapon || damageDice < 1) return;
    void rolls.roll({
      kind: 'falloutdamage',
      label: weapon.name,
      dice: damageDice,
      ...(locate ? { location: fo.cfg.locations } : {}),
      ...(weapon.type ? { damageType: weapon.type } : {}),
      ...(weapon.effects ? { effects: weapon.effects.slice(0, 120) } : {}),
    });
    setExtra(0);
  }

  return (
    <form
      className="pool yz fo"
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label>
        <span>{t('roll.fo.attribute')}</span>
        <select name="fo-attribute" value={attr} onChange={(e) => setAttr(e.target.value)}>
          {fo.attributes.map((id) => (
            <option key={id} value={id}>
              {L(id)} ({num(id)})
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>{t('roll.yz.skill')}</span>
        <select name="fo-skill" value={skill} onChange={(e) => takeSkill(e.target.value)}>
          <option value="">{t('roll.fo.bare')}</option>
          {skills.map((k) => (
            <option key={k.skill} value={k.skill}>
              {L(k.skill)} ({num(k.skill)})
            </option>
          ))}
        </select>
      </label>
      <Stepper id="fo-dice" label={t('roll.fo.dice')} value={dice} min={1} max={FO_MAX_D20} onChange={setDice} />
      <Stepper id="fo-difficulty" label={t('roll.fo.difficulty')} value={difficulty} min={0} max={5} onChange={setDifficulty} />
      <Stepper id="fo-complication" label={t('roll.fo.complication')} value={complication} text={complication === 1 ? '20' : `${21 - complication}-20`} min={1} max={5} onChange={setComplication} />
      <span className="pool-extras fo-chips">
        <button type="button" className={`chip toggle${lucky ? ' on' : ''}`} name="fo-luck" aria-pressed={lucky} disabled={fo.luckPoints < 1} title={t('roll.fo.luckTitle')} onClick={() => setByLuck(!byLuck)}>
          {t('roll.fo.luck', { n: fo.luckPoints })}
        </button>
      </span>
      <small className="muted ia-pool" data-fo-target={target} data-fo-focus={focus} data-fo-against={against}>
        {t('roll.fo.target', { n: target })}
        {focus > 1 ? ` · ${t('roll.fo.focus', { n: focus })}` : ''}
        {cost > 0 ? ` · ${t('roll.fo.cost', { n: cost })}` : ''}
        {dice === 1 ? ` · ${t('roll.fo.assist')}` : ''}
        {burden > 0 ? ` · ${t('roll.fo.overload', { n: burden })}` : ''}
      </small>
      <span className="btn-row inline">
        <button type="submit" className="btn primary" name="fo-roll" disabled={rolls.busy || !used}>
          {t('roll.roll')} ({dice}
          {t('roll.diceLetter').toLowerCase()}20)
        </button>
      </span>
      {fo.weapons.length > 0 && (
        <div className="fo-damage">
          <label>
            <span>{t('roll.fo.weapon')}</span>
            <select name="fo-weapon" value={weaponKey} onChange={(e) => takeWeapon(fo.weapons.find((w) => w.key === e.target.value))}>
              <option value="">—</option>
              {fo.weapons.map((w) => (
                <option key={w.key} value={w.key}>
                  {w.name} ({t('roll.fo.cd', { n: w.dice })})
                </option>
              ))}
            </select>
          </label>
          {weapon && (
            <>
              <Stepper id="fo-extra" label={t(weapon.rate !== undefined ? 'roll.fo.extraShots' : 'roll.fo.extraAp')} value={extra} text={`+${extra}`} min={0} max={maxExtra} onChange={setExtra} />
              <span className="pool-extras fo-chips">
                <button type="button" className={`chip toggle${locate ? ' on' : ''}`} name="fo-locate" aria-pressed={locate} title={t('roll.fo.locateTitle')} onClick={() => setLocate(!locate)}>
                  {t('roll.fo.locate')}
                </button>
              </span>
              <small className="muted ia-pool">
                {[t('roll.fo.cd', { n: weapon.dice }), meleeDice > 0 ? t('roll.fo.strength', { n: meleeDice }) : '', weapon.effects].filter(Boolean).join(' · ')}
              </small>
              <span className="btn-row inline">
                <button type="button" className="btn" name="fo-damage" disabled={rolls.busy || damageDice < 1} onClick={damage}>
                  {t('roll.fo.damage')} ({t('roll.fo.cd', { n: damageDice })})
                </button>
              </span>
            </>
          )}
        </div>
      )}
      {rolls.log.length === 0 && <p className="muted small">{t('roll.fo.hint')}</p>}
    </form>
  );
}

type AnyRoll = FalloutRollResult | FalloutDamageRollResult;

/**
 * A Fallout roll in the log: the dice as tiles and the successes (or the damage) big. While `reroll` is given, a die that was not rerolled yet is a button:
 * picked ones are rolled again for a point of Luck or for free, when a perk says so (one d20, up to three Combat Dice; p. 21).
 */
export function FalloutBody({ r, reroll }: { r: AnyRoll; reroll?: { luck: number; busy: boolean; go(indices: number[], pay: boolean): void } }) {
  const { t, lang } = useI18n();
  const [picked, setPicked] = useState<number[]>([]);
  const text = describeRoll(r, lang);
  const max = falloutRerollMax(r);
  const toggle = (i: number) => setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i].slice(-max)));
  const tile = (d: number, i: number) => {
    let cls: string;
    let shown: string = String(d);
    if (r.kind === 'fallout') cls = (r.each[i] ?? 0) >= 2 ? ' hi' : (r.each[i] ?? 0) === 1 ? '' : d > 20 - r.complication ? ' complication bad' : ' cancelled';
    else {
      const w = combatDie(d);
      cls = w.effect ? ' hi' : w.damage === 0 ? ' cancelled' : '';
      shown = w.effect ? '1✹' : w.damage === 0 ? '–' : String(w.damage);
    }
    const at = r.rerolled.indexOf(i);
    const title = at >= 0 ? t('roll.kepler.was', { n: r.was[at]! }) : undefined;
    return reroll && at < 0 ? (
      <button key={i} type="button" className={`td-val rerollable${cls}${picked.includes(i) ? ' picked' : ''}`} data-fo-die={d} aria-pressed={picked.includes(i)} title={t('roll.fo.pickDie')} aria-label={t('roll.kepler.reroll', { n: d })} onClick={() => toggle(i)}>
        {shown}
      </button>
    ) : (
      <span key={i} className={`td-val${cls}${at >= 0 ? ' rerolled' : ''}`} data-fo-die={d} title={title}>
        {shown}
      </span>
    );
  };
  const big = r.kind === 'fallout' ? r.successes : r.damage;
  return (
    <div className="roll-yz roll-kepler roll-fo" data-fo-result={big}>
      <div className="td-roll-body">
        <div className="td-groups">
          <span className="td-group">{r.dice.map(tile)}</span>
        </div>
        <div className={`td-result tone-${text.tone}`}>
          <div className="td-total">{big}</div>
          {/* the number is drawn big above: the line under it says only the word */}
          <div className="td-outcome">{text.headline.replace(/^\d+\s*/, '')}</div>
        </div>
      </div>
      <small className="roll-detail">
        {text.detail
          .split(' · ')
          .filter((x) => !x.includes('['))
          .join(' · ')}
      </small>
      {reroll && picked.length > 0 && (
        <span className="roll-actions">
          <button
            type="button"
            className="btn sm"
            data-fo-reroll="luck"
            disabled={reroll.busy || reroll.luck < 1}
            onClick={() => reroll.go(picked, true)}
          >
            {t('roll.fo.rerollLuck', { n: reroll.luck })}
          </button>
          <button type="button" className="btn sm" data-fo-reroll="free" disabled={reroll.busy} title={t('roll.fo.rerollFreeTitle')} onClick={() => reroll.go(picked, false)}>
            {t('roll.fo.rerollFree')}
          </button>
        </span>
      )}
    </div>
  );
}
