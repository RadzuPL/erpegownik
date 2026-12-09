import { useEffect, useMemo, useRef, useState } from 'react';
import { describeRoll, iaCriticalRow, iaPool, type CardEvaluator, type DotsField, type IronAngelsRollResult, type IronAngelsSheet, type Labels, type NumberField, type Template } from '@chronomancer/engine';
import { useI18n } from '../i18n';
import type { RollCtl } from './rolls';

/**
 * What an Iron Angels sheet gives the roll bar (built in `Sheet.tsx` from the template's `ironangels` block): the PR, the Power Die of an Attribute,
 * whether the Cortex is fitted, whether a talent allows a second push, the armour points, the weapons, the typed names of the professional skills,
 * whether the character is Overloaded or Broken down, and the way to tick the damage a push costs.
 */
export interface IaCtl {
  cfg: IronAngelsSheet;
  pr: number;
  cortex: boolean;
  power(attribute: string): string | undefined;
  armorPoints: number | null;
  weapons: Array<{ key: string; name: string; mod: number; damage?: number }>;
  /** Determination Points the sheet has now (null when it has no such field), and the way to spend one (p. 28). */
  determination: number | null;
  spendDetermination(): void;
  /** The name typed next to a professional skill, when there is one. */
  skillName(id: string): string | undefined;
  /** Physical damage has reached the Physical Resilience (Overload), mental damage the Mental Resilience (Breakdown), p. 45. */
  overloaded: boolean;
  brokenDown: boolean;
  /** The Critical Threshold of a side that is Overloaded or Broken down (pp. 45-46), null when it is not (or the sheet has no such field). */
  critical: { physical: number | null; mental: number | null };
  /** Ticks one box of physical or mental damage (what a push costs, p. 37). */
  strain(kind: 'physical' | 'mental'): void;
}

const MOD_MIN = -5;
const MOD_MAX = 10;

type PoolField = (DotsField | NumberField) & { pool: 'attribute' | 'ability' | 'single' };

/** The roll bar of Iron Angels: an Attribute, a skill, the modifier, a weapon, the armour; and the Defence Roll of the armour (pp. 36-37, 44). */
export function IronAngelsBar({ template, ev, labels, rolls, ia }: { template: Template; ev: CardEvaluator; labels: Labels; rolls: RollCtl; ia: IaCtl }) {
  const { t } = useI18n();
  const L = (id: string) => labels[id] ?? id;
  const fields = useMemo(() => template.sections.flatMap((s) => s.fields).filter((f): f is PoolField => (f.type === 'dots' || f.type === 'number') && f.pool !== undefined), [template]);
  const attributes = fields.filter((f) => f.pool === 'attribute');
  // a professional slot with no name typed is not a skill the character has
  const skills = fields.filter((f) => f.pool === 'ability' && (!/_prof$/.test(f.id) || ia.skillName(f.id)));
  const name = (id: string) => ia.skillName(id) ?? L(id);
  const [attr, setAttr] = useState(attributes[0]?.id ?? '');
  const [skill, setSkill] = useState('');
  const [mod, setMod] = useState(0);
  const [weaponKey, setWeaponKey] = useState('');
  const [inArmor, setInArmor] = useState(true);
  const [holoCom, setHoloCom] = useState(true);
  const [overheat, setOverheat] = useState(false);
  const [determined, setDetermined] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  // A click on a name on the sheet picks it here: a skill brings its Attribute, an Attribute alone is rolled bare
  useEffect(() => {
    const p = rolls.pick;
    if (!p) return;
    if (p.ability && skills.some((f) => f.id === p.ability)) {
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
  const weapon = ia.weapons.find((w) => w.key === weaponKey);
  const pool = iaPool(ia.cfg, {
    attribute: attr,
    ...(skill ? { skill } : {}),
    attributeValue: rating(attr),
    skillValue: rating(skill),
    modifier: mod + (weapon?.mod ?? 0),
    powerOption: ia.power(attr),
    inArmor,
    holoCom,
    overheat,
    cortex: ia.cortex,
    pr: ia.pr,
  });
  const canSpend = ia.determination !== null && ia.determination > 0;
  const dk = (n: number) => `${t('roll.diceLetter').toLowerCase()}${n}`;
  const shape = [pool.d6 > 0 ? `${pool.d6}${dk(6)}` : '', ...pool.power.map((p) => dk(p))].filter(Boolean).join(' + ') || '—';
  const armour = Math.max(0, (ia.armorPoints ?? 0) + mod);
  const armourShape = [armour > 0 ? `${armour}${dk(6)}` : '', dk(overheat ? 12 : 10)].filter(Boolean).join(' + ');

  function reset() {
    setMod(0);
    setWeaponKey('');
    setDetermined(false);
  }

  function submit() {
    if (!attr || pool.d6 + pool.power.length === 0) return;
    const base = skill ? `${name(skill)} (${L(attr)})` : L(attr);
    const spend = determined && canSpend;
    void rolls.roll({
      kind: 'ironangels',
      label: `${base}${weapon ? ` + ${weapon.name}` : ''}`,
      d6: pool.d6,
      power: pool.power,
      strain: pool.strain,
      maxPushes: pool.maxPushes,
      parts: pool.parts,
      ...(spend ? { auto: 1 } : {}),
      ...(weapon?.damage ? { damage: weapon.damage } : {}),
    });
    // the point is spent with the roll, as a push ticks its damage
    if (spend) ia.spendDetermination();
    reset();
  }

  function defence() {
    void rolls.roll({ kind: 'ironangels', label: t('roll.ia.defence'), d6: armour, power: [overheat ? 12 : 10], strain: 'none', maxPushes: 1 });
    reset();
  }

  return (
    <form
      className="pool yz ia"
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label>
        <span>{t('roll.ia.attribute')}</span>
        <select name="ia-attribute" value={attr} onChange={(e) => setAttr(e.target.value)}>
          {attributes.map((f) => (
            <option key={f.id} value={f.id}>
              {L(f.id)} ({rating(f.id)})
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>{t('roll.yz.skill')}</span>
        <select
          name="ia-skill"
          value={skill}
          onChange={(e) => {
            setSkill(e.target.value);
            const own = skills.find((f) => f.id === e.target.value)?.defaultAttribute;
            if (own) setAttr(own);
          }}
        >
          <option value="">{t('roll.ia.bare')}</option>
          {skills.map((f) => (
            <option key={f.id} value={f.id}>
              {name(f.id)} ({rating(f.id)})
            </option>
          ))}
        </select>
      </label>
      <span className="yz-bonus">
        <span id="ia-mod-label">{t('roll.ia.mod')}</span>
        <span className="stepper" role="group" aria-labelledby="ia-mod-label">
          <button type="button" className="btn sm" aria-label={t('roll.yz.less')} disabled={mod <= MOD_MIN} onClick={() => setMod(Math.max(MOD_MIN, mod - 1))}>
            −
          </button>
          <output className="stepper-value" aria-live="polite" data-ia-mod>
            {mod > 0 ? `+${mod}` : mod}
          </output>
          <button type="button" className="btn sm" aria-label={t('roll.yz.more')} disabled={mod >= MOD_MAX} onClick={() => setMod(Math.min(MOD_MAX, mod + 1))}>
            +
          </button>
        </span>
      </span>
      {ia.weapons.length > 0 && (
        <label>
          <span>{t('roll.ia.weapon')}</span>
          <select name="ia-weapon" value={weaponKey} onChange={(e) => setWeaponKey(e.target.value)}>
            <option value="">—</option>
            {ia.weapons.map((w) => (
              <option key={w.key} value={w.key}>
                {w.name} ({w.mod >= 0 ? `+${w.mod}` : w.mod})
              </option>
            ))}
          </select>
        </label>
      )}
      <span className="pool-extras ia-chips">
        <button type="button" className={`chip toggle${inArmor ? ' on' : ''}`} name="ia-armor" aria-pressed={inArmor} title={t('roll.ia.inArmorTitle')} onClick={() => setInArmor(!inArmor)}>
          {t('roll.ia.inArmor')}
        </button>
        <button type="button" className={`chip toggle${holoCom ? ' on' : ''}`} name="ia-holocom" aria-pressed={holoCom} title={t('roll.ia.holoComTitle')} onClick={() => setHoloCom(!holoCom)}>
          HoloCom
        </button>
        <button type="button" className={`chip toggle${overheat ? ' on' : ''}`} name="ia-overheat" aria-pressed={overheat} title={t('roll.ia.overheatTitle')} onClick={() => setOverheat(!overheat)}>
          {t('roll.ia.overheat')}
        </button>
        {ia.determination !== null && (
          <button
            type="button"
            className={`chip toggle${determined && canSpend ? ' on' : ''}`}
            name="ia-determination"
            aria-pressed={determined && canSpend}
            disabled={!canSpend}
            title={t('roll.ia.determinationTitle')}
            onClick={() => setDetermined(!determined)}
          >
            {t('roll.ia.determination', { n: ia.determination })}
          </button>
        )}
      </span>
      <small className="muted ia-pool" data-ia-pool={shape}>
        {t('roll.ia.pool', { dice: shape })}
        {pool.added.includes('power') ? ` · ${t('roll.ia.added.power')}` : ''}
        {pool.added.includes('armor') ? ` · ${t('roll.ia.added.armor')}` : ''}
        {pool.added.includes('recognition') ? ` · ${t('roll.ia.added.pr', { n: ia.pr })}` : ''}
        {determined && canSpend ? ` · ${t('roll.ia.added.determination')}` : ''}
        {weapon?.damage ? ` · ${t('roll.ia.added.damage', { n: weapon.damage })}` : ''}
      </small>
      {(ia.overloaded || ia.brokenDown) && (
        <small className="msg error" role="status">
          {ia.overloaded ? t('roll.ia.overloaded') : t('roll.ia.brokenDown')}
        </small>
      )}
      {ia.critical.physical !== null && (
        <small className="msg error" data-ia-critical="physical">
          {t('roll.ia.critWound', { n: ia.critical.physical, text: t(`roll.ia.crit.wound.${iaCriticalRow(ia.critical.physical)}` as 'roll.ia.crit.wound.0') })}
        </small>
      )}
      {ia.critical.mental !== null && (
        <small className="msg error" data-ia-critical="mental">
          {t('roll.ia.critTrauma', { n: ia.critical.mental, text: t(`roll.ia.crit.trauma.${iaCriticalRow(ia.critical.mental)}` as 'roll.ia.crit.trauma.0') })}
        </small>
      )}
      <span className="btn-row inline">
        <button type="submit" className="btn primary" disabled={rolls.busy || !attr || pool.d6 + pool.power.length === 0}>
          {t('roll.roll')} ({shape})
        </button>
        {(ia.critical.physical !== null || ia.critical.mental !== null) && (
          <button
            type="button"
            className="btn"
            name="ia-lucky"
            disabled={rolls.busy}
            title={t('roll.ia.luckyTitle')}
            onClick={() => void rolls.roll({ kind: 'dice', label: t('roll.ia.luckyLabel'), expr: '3K6', unit: 'lowest' })}
          >
            {t('roll.ia.lucky')}
          </button>
        )}
        <button type="button" className="btn" name="ia-defence" disabled={rolls.busy || ia.armorPoints === null} title={t('roll.ia.defenceTitle')} onClick={defence}>
          {t('roll.ia.defence')} ({armourShape})
        </button>
      </span>
      {rolls.log.length === 0 && <p className="muted small">{t('roll.ia.hint')}</p>}
    </form>
  );
}

/** An Iron Angels roll in the log: the dice as tiles (a Power Die marked with its sides, a die that gave successes lit), the successes big. */
export function IronAngelsBody({ r }: { r: IronAngelsRollResult }) {
  const { t, lang } = useI18n();
  const text = describeRoll(r, lang);
  const dk = (n: number) => `${t('roll.diceLetter').toLowerCase()}${n}`;
  return (
    <div className="roll-yz roll-ia" data-ia-successes={r.successes}>
      <div className="td-roll-body">
        <div className="td-groups">
          <span className="td-group">
            {r.dice.map((d, i) => {
              const worth = r.each[i] ?? 0;
              return (
                <span key={i} className={`td-val${worth >= 1 ? ' hi' : ''}${d.sides !== 6 ? ' power' : ''}`} data-ia-die={`${d.value}/${d.sides}`} title={d.sides !== 6 ? `${dk(d.sides)}: ${worth}` : undefined}>
                  {d.value}
                  {d.sides !== 6 && <sub>{dk(d.sides)}</sub>}
                </span>
              );
            })}
          </span>
          {r.complication !== undefined && (
            <span className="td-group">
              <span className={`td-val complication${r.complication <= 3 ? ' bad' : ''}`} data-iav-complication={r.complication} title={t('roll.iav.complication')}>
                {r.complication}
              </span>
            </span>
          )}
        </div>
        <div className={`td-result tone-${text.tone}`}>
          <div className="td-total">{r.successes}</div>
          {/* the number is drawn big above: the line under it says only the word */}
          <div className="td-outcome">{r.successes > 0 ? text.headline.replace(/^\d+\s*/, '') : text.headline}</div>
        </div>
      </div>
      <small className="roll-detail">{text.detail.split(' · ').filter((x) => !x.startsWith('[')).join(' · ')}</small>
    </div>
  );
}

/**
 * What an Iron Angels vehicle sheet gives the roll bar (built in `Sheet.tsx` from the template's `ironangelsVehicle` block): the dice of the AI in both
 * modes after the lost levels, the armour, the Hull and its damage, the weapons, the Hull points they take, and the way to note a critical error.
 */
export interface IavCtl {
  aiAuto: number;
  aiAssist: number;
  aiLoss: number;
  armor: number | null;
  hull: number | null;
  damage: number;
  /** `count`: the pieces left (rockets are limited to them, p. 59), when the table has a count column. */
  weapons: Array<{ key: string; name: string; mod: number; damage?: number; count?: number }>;
  /** The Hull points the weapons table takes (p. 58). */
  points: number;
  /** The altitude zone (p. 58), null when the sheet has none. */
  altitude: number | null;
  /** One more AI level lost (a critical error, complication die 2, p. 56). */
  loseLevel(): void;
  /** One piece of a weapon fired (a rocket, p. 59). */
  useOne(key: string): void;
  /** A field repair that worked: one Hull point back (p. 56). */
  fieldRepair(): void;
  /** A repair in a dock: no damage, the AI levels back. */
  fullRepair(): void;
}

/**
 * The roll bar of an Iron Angels vehicle (pp. 55-59): a test of the AI in autonomous mode (its first digit, plus a weapon's modifier), which can be pushed
 * with a complication die instead of damage, and the vehicle's defence (its armour as d6). A pilot in Assist or Manual mode rolls from their own sheet: the
 * bar says what to add there.
 */
export function IronAngelsVehicleBar({ rolls, iav }: { rolls: RollCtl; iav: IavCtl }) {
  const { t } = useI18n();
  const [mod, setMod] = useState(0);
  const [weaponKey, setWeaponKey] = useState('');
  const weapon = iav.weapons.find((w) => w.key === weaponKey);
  const d6 = Math.max(0, iav.aiAuto + mod + (weapon?.mod ?? 0));
  const armour = Math.max(0, (iav.armor ?? 0) + mod);
  const dk = (n: number) => `${n}${t('roll.diceLetter').toLowerCase()}6`;
  const wrecked = iav.hull !== null && iav.hull > 0 && iav.damage >= iav.hull;
  const over = iav.hull !== null && iav.points > iav.hull;

  function reset() {
    setMod(0);
    setWeaponKey('');
  }
  function test() {
    if (d6 === 0) return;
    void rolls.roll({ kind: 'ironangels', label: `${t('roll.iav.test')}${weapon ? ` + ${weapon.name}` : ''}`, d6, power: [], strain: 'ai', maxPushes: 1, ...(weapon?.damage ? { damage: weapon.damage } : {}) });
    reset();
  }
  function defence() {
    if (armour === 0) return;
    void rolls.roll({ kind: 'ironangels', label: t('roll.iav.defence'), d6: armour, power: [], strain: 'none', maxPushes: 1 });
    reset();
  }
  // a crash from the air (p. 58): d3 physical damage plus one for every zone fallen, for everyone on board
  function crash() {
    const zones = Math.max(0, iav.altitude ?? 0);
    void rolls.roll({ kind: 'dice', label: t('roll.iav.crash'), expr: zones > 0 ? `1K3+${zones}` : '1K3', unit: 'damage' });
  }

  return (
    <form
      className="pool yz ia iav"
      onSubmit={(e) => {
        e.preventDefault();
        test();
      }}
    >
      <span className="yz-bonus">
        <span id="iav-mod-label">{t('roll.ia.mod')}</span>
        <span className="stepper" role="group" aria-labelledby="iav-mod-label">
          <button type="button" className="btn sm" aria-label={t('roll.yz.less')} disabled={mod <= MOD_MIN} onClick={() => setMod(Math.max(MOD_MIN, mod - 1))}>
            −
          </button>
          <output className="stepper-value" aria-live="polite" data-ia-mod>
            {mod > 0 ? `+${mod}` : mod}
          </output>
          <button type="button" className="btn sm" aria-label={t('roll.yz.more')} disabled={mod >= MOD_MAX} onClick={() => setMod(Math.min(MOD_MAX, mod + 1))}>
            +
          </button>
        </span>
      </span>
      {iav.weapons.length > 0 && (
        <label>
          <span>{t('roll.ia.weapon')}</span>
          <select name="iav-weapon" value={weaponKey} onChange={(e) => setWeaponKey(e.target.value)}>
            <option value="">—</option>
            {iav.weapons.map((w) => (
              <option key={w.key} value={w.key}>
                {w.name} ({w.mod >= 0 ? `+${w.mod}` : w.mod}){w.count !== undefined ? ` · ${w.count} ${t('roll.iav.pieces')}` : ''}
              </option>
            ))}
          </select>
        </label>
      )}
      {weapon?.count !== undefined && (
        <button type="button" className="btn sm" name="iav-use" disabled={weapon.count <= 0} title={t('roll.iav.useTitle')} onClick={() => iav.useOne(weapon.key)}>
          {t('roll.iav.use', { n: weapon.count })}
        </button>
      )}
      <small className="muted ia-pool" data-iav-points={`${iav.points}/${iav.hull ?? 0}`}>
        {t('roll.iav.points', { used: iav.points, max: iav.hull ?? 0 })}
        {iav.aiLoss > 0 ? ` · ${t('roll.iav.lost', { n: iav.aiLoss })}` : ''}
      </small>
      {(wrecked || over) && (
        <small className="msg error" role="status" data-iav-warning>
          {wrecked ? t('roll.iav.wrecked') : t('roll.iav.over', { used: iav.points, max: iav.hull ?? 0 })}
        </small>
      )}
      <span className="btn-row inline">
        <button type="submit" className="btn primary" name="iav-test" disabled={rolls.busy || d6 === 0} title={t('roll.iav.testTitle')}>
          {t('roll.iav.test')} ({dk(d6)})
        </button>
        <button type="button" className="btn" name="iav-defence" disabled={rolls.busy || armour === 0} title={t('roll.iav.defenceTitle')} onClick={defence}>
          {t('roll.iav.defence')} ({dk(armour)})
        </button>
      </span>
      <span className="btn-row inline">
        {iav.altitude !== null && (
          <button type="button" className="btn sm" name="iav-crash" disabled={rolls.busy} title={t('roll.iav.crashTitle')} onClick={crash}>
            {t('roll.iav.crash')} (k3{(iav.altitude ?? 0) > 0 ? ` + ${iav.altitude}` : ''})
          </button>
        )}
        <button type="button" className="btn sm" name="iav-repair" disabled={iav.damage === 0} title={t('roll.iav.repairTitle', { h: iav.hull ?? 0 })} onClick={() => iav.fieldRepair()}>
          {t('roll.iav.repair')}
        </button>
        <button type="button" className="btn sm" name="iav-dock" disabled={iav.damage === 0 && iav.aiLoss === 0} title={t('roll.iav.dockTitle')} onClick={() => iav.fullRepair()}>
          {t('roll.iav.dock')}
        </button>
      </span>
      <p className="muted small" data-iav-assist>
        {t('roll.iav.assist', { n: iav.aiAssist })} {t('roll.iav.ap')}
      </p>
    </form>
  );
}
