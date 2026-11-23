import { useState } from 'react';
import { keplerArchetypeExtras, keplerCreation, keplerLevels, keplerPrintedSkills, keplerProblems, keplerSlotBase, keplerSpent, keplerValues, type KeplerChoice } from '@chronomancer/engine';
import { api, ApiError, type LoadedTemplate } from '../api';
import { useI18n } from '../i18n';
import { navigate } from '../router';
import { Hint } from '../ui';
import { WizardSummary, type SummaryRow } from './CreationWizard';

type Step = 'archetype' | 'traits' | 'points' | 'gear';
const STEPS: Step[] = ['archetype', 'traits', 'points', 'gear'];

/** The first place (0-based) that is not taken, or -1. */
const freeSlot = (taken: number[], count: number): number => {
  for (let i = 0; i < count; i++) if (!taken.includes(i)) return i;
  return -1;
};

/**
 * The creation wizard of Kepler (the author's creation text, no book): an archetype, the traits, the free points, the equipment. The numbers come from
 * the template (`creation`, kind `kepler`) and the arithmetic from the engine (`creation.ts`). It makes a blank sheet and saves the chosen values into it;
 * the sheet itself is unchanged.
 */
/** The dots drawn in a row: as many as the sheet has. */
const SKILL_DOTS = 6;

export function KeplerWizard({ loaded, onCancel }: { loaded: LoadedTemplate; onCancel(): void }) {
  const { t, err, lang } = useI18n();
  const template = loaded.template;
  const c = keplerCreation(template)!;
  const labels = loaded.labels[lang] ?? {};
  const L = (key: string) => labels[key] ?? key;
  const tip = (id: string) => (labels[`${id}.desc`] ? <Hint text={labels[`${id}.desc`]!} /> : null);

  const [step, setStep] = useState<Step>('archetype');
  const [name, setName] = useState('');
  const [archetype, setArchetype] = useState('');
  const [traits, setTraits] = useState<string[]>([]);
  const [points, setPoints] = useState<Record<string, number>>({});
  const [bought, setBought] = useState<string[]>([]);
  const [slots, setSlots] = useState<Record<string, number>>({});
  const [firearm, setFirearm] = useState(c.firearms[0]!);
  const [kitFrom, setKitFrom] = useState('');
  const [kit, setKit] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const choice: KeplerChoice = { archetype, traits, bought, points, slots };
  const problems = keplerProblems(template, choice);
  const levels = archetype ? keplerLevels(template, choice) : {};
  const spent = keplerSpent(template, choice);
  const left = c.freePoints - spent;
  const at = STEPS.indexOf(step);
  const stepLabel = (s: Step) => t(`kp.step.${s}` as const);
  const skillName = (id: string) => (c.extraSkills.includes(id) ? L(`creation.extra.${id}`) : L(id));
  const archetypeExtras = archetype ? keplerArchetypeExtras(template, archetype) : [];
  const inPlay = [...archetypeExtras, ...bought];
  const ready: Record<Step, boolean> = {
    archetype: name.trim() !== '' && archetype !== '' && !problems.includes('slots'),
    traits: !problems.includes('traits') && !problems.includes('excluded'),
    points: !problems.includes('points') && !problems.includes('level') && !problems.includes('slots'),
    gear: problems.length === 0,
  };

  function pickArchetype(id: string) {
    if (id === archetype) return;
    setArchetype(id);
    setPoints({});
    setBought([]);
    setKit(null);
    setKitFrom('');
    const own = keplerArchetypeExtras(template, id);
    const next: Record<string, number> = {};
    own.forEach((s, i) => (next[s] = i));
    setSlots(next);
  }

  /** A trait that is picked again is taken back; one that excludes another one picked is not offered. */
  const groupOf = (id: string) => c.traits.find((x) => x.id === id)?.group;
  const excludedBy = (id: string): string | undefined => {
    const g = groupOf(id);
    return g ? traits.find((o) => o !== id && groupOf(o) === g) : undefined;
  };
  const toggleTrait = (id: string) => {
    if (traits.includes(id)) setTraits(traits.filter((x) => x !== id));
    else if (traits.length < c.traitsAtStart && !excludedBy(id)) setTraits([...traits, id]);
  };

  const setPointsOf = (id: string, n: number) => setPoints({ ...points, [id]: n });
  const addExtra = (id: string) => {
    if (id === '' || bought.includes(id)) return;
    const place = freeSlot(
      inPlay.map((s) => slots[s]!),
      c.slots.length,
    );
    if (place < 0) return;
    setBought([...bought, id]);
    setSlots({ ...slots, [id]: place });
  };
  const removeExtra = (id: string) => {
    setBought(bought.filter((x) => x !== id));
    const { [id]: _s, ...restSlots } = slots;
    const { [id]: _p, ...restPoints } = points;
    setSlots(restSlots);
    setPoints(restPoints);
  };

  const defaultKit = (): string => {
    const lines = [L('creation.kit.base')];
    const kitOf = archetype === 'hustler' && kitFrom ? kitFrom : archetype;
    if (archetype) lines.push(L(`creation.archetype.${kitOf}.kit`));
    return lines.join('\n');
  };
  const kitText = kit ?? defaultKit();

  async function create() {
    if (problems.length > 0 || busy) return;
    setBusy(true);
    setError(null);
    let id: string | null = null;
    try {
      const r = await api<{ character: { id: string } }>('POST', '/api/characters', { templateId: template.id });
      id = r.character.id;
      const skillNames = Object.fromEntries(c.extraSkills.map((s) => [s, L(`creation.extra.${s}`)]));
      const traitText = Object.fromEntries(c.traits.map((x) => [x.id, { name: L(`creation.trait.${x.id}`), effect: L(`creation.trait.${x.id}.desc`) }]));
      const values = keplerValues(template, choice, {
        name,
        archetypeName: L(`creation.archetype.${archetype}`),
        skillNames,
        traitText,
        equipment: kitText,
        weapons: [{ name: L('creation.base.knife') }, { name: L(`creation.firearm.${firearm}`), info: L('creation.firearm.note') }],
      });
      await api('PUT', `/api/characters/${id}`, { values });
      navigate(`/c/${id}`, true);
    } catch (e) {
      // no half-made card is left behind
      if (id) await api('DELETE', `/api/characters/${id}`).catch(() => undefined);
      setError(err(e instanceof ApiError ? e.code : 'default'));
      setBusy(false);
    }
  }

  // what the steps before the open one chose
  const summary: SummaryRow[] = [];
  if (at >= 1) {
    summary.push({ label: L(c.fields.name), value: name.trim() });
    summary.push({ label: L(c.fields.archetype), value: L(`creation.archetype.${archetype}`) });
  }
  if (at >= 2) summary.push({ label: L(c.fields.traits), value: traits.length > 0 ? traits.map((x) => L(`creation.trait.${x}`)).join(', ') : t('kp.none') });
  if (at >= 3) {
    const raised = Object.entries(points)
      .filter(([, n]) => n > 0)
      .map(([id, n]) => `${skillName(id)} +${n}`);
    summary.push({ label: t('kp.sum.points'), value: [...raised, ...bought.map((id) => `${skillName(id)} (${t('kp.points.new')})`)].join(', ') || t('kp.none') });
  }

  // the skills of the sheet, grouped as the sheet groups them
  const printed = new Set(keplerPrintedSkills(template));
  const groups = template.sections
    .map((s) => ({ id: s.id, ids: s.fields.filter((f) => printed.has(f.id)).map((f) => f.id) }))
    .filter((g) => g.ids.length > 0);

  const slotSelect = (id: string) => (
    <select
      name={`wiz-slot-${id}`}
      aria-label={t('kp.points.slot', { name: skillName(id) })}
      value={slots[id] ?? ''}
      onChange={(e) => setSlots({ ...slots, [id]: Number(e.target.value) })}
    >
      {c.slots.map((_, i) => {
        const takenBy = inPlay.find((s) => s !== id && slots[s] === i);
        return (
          <option key={i} value={i} disabled={takenBy !== undefined}>
            {t('kp.points.slotOption', { n: i + 1, base: keplerSlotBase(template, i) })}
          </option>
        );
      })}
    </select>
  );

  const skillRow = (id: string, extra: boolean) => {
    const own = points[id] ?? 0;
    const level = levels[id] ?? 0;
    // the printed level and the archetype's raise are fixed: only the free points can be taken back
    const locked = level - own;
    const setLevel = (k: number) => {
      if (k <= locked) return;
      const next = k === level ? k - locked - 1 : k - locked;
      if (next > own && next - own > left) return;
      setPointsOf(id, Math.max(0, next));
    };
    const name = skillName(id);
    return (
      <li key={id} data-skill={id} data-level={level}>
        <span className="wiz-name">
          {name} {!extra && tip(id)}
          {(c.archetypes.find((a) => a.id === archetype)?.skills ?? []).includes(id) && <small className="wiz-key">★ {t('kp.arch.raised')}</small>}
        </span>
        {extra && slotSelect(id)}
        <span className="dots" role="group" aria-label={name}>
          {Array.from({ length: SKILL_DOTS }, (_, i) => i + 1).map((k) => (
            <button
              key={k}
              type="button"
              className={`dot${k <= level ? ' on' : ''}${k <= locked ? ' locked' : ''}`}
              aria-pressed={k <= level}
              aria-label={`${name}: ${k}`}
              data-locked={k <= locked ? 'true' : undefined}
              disabled={k > c.skillMax || (k > level && k - level > left)}
              onClick={() => setLevel(k)}
            />
          ))}
        </span>
        {extra && bought.includes(id) && (
          <button type="button" className="btn sm" aria-label={t('kp.points.remove', { name })} onClick={() => removeExtra(id)}>
            ×
          </button>
        )}
      </li>
    );
  };

  return (
    <section className="panel form wizard" aria-label={t('wiz.title')}>
      <h2>{t('wiz.title')}</h2>
      <ol className="wiz-steps" aria-label={t('wiz.steps')}>
        {STEPS.map((s, i) => (
          <li key={s} className={s === step ? 'on' : i < at ? 'done' : ''} aria-current={s === step ? 'step' : undefined}>
            {i + 1}. {stepLabel(s)}
          </li>
        ))}
      </ol>

      {at > 0 && <WizardSummary rows={summary} />}

      {step === 'archetype' && (
        <div data-step="archetype">
          <p className="muted small">{t('kp.arch.hint')}</p>
          <label className="form-field">
            <span>{L(c.fields.name)}</span>
            <input type="text" name="wiz-name" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <ul className="wiz-types">
            {c.archetypes.map((a) => (
              <li key={a.id}>
                <button type="button" className={`wiz-type${a.id === archetype ? ' on' : ''}`} data-type={a.id} aria-pressed={a.id === archetype} onClick={() => pickArchetype(a.id)}>
                  <strong>{L(`creation.archetype.${a.id}`)}</strong>
                  <small>{L(`creation.archetype.${a.id}.desc`)}</small>
                  <small>{t('kp.arch.skills', { list: a.skills.map(skillName).join(', ') })}</small>
                  <small>{t('kp.arch.kit', { kit: L(`creation.archetype.${a.id}.kit`) })}</small>
                </button>
              </li>
            ))}
          </ul>
          {archetypeExtras.length > 0 && (
            <div className="wiz-group" data-extra-places>
              <h3>{t('kp.arch.places')}</h3>
              <p className="muted small">{t('kp.arch.placesHint')}</p>
              <ul className="wiz-rows">
                {archetypeExtras.map((id) => (
                  <li key={id} data-skill={id}>
                    <span className="wiz-name">{skillName(id)}</span>
                    {slotSelect(id)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {step === 'traits' && (
        <div data-step="traits">
          <p className="muted small">{t('kp.traits.hint', { n: c.traitsAtStart })}</p>
          <p className={`wiz-left${traits.length === c.traitsAtStart ? ' ok' : ''}`} data-left={c.traitsAtStart - traits.length} role="status">
            {t('kp.traits.count', { n: traits.length, max: c.traitsAtStart })}
          </p>
          <ul className="wiz-types">
            {c.traits.map((x) => {
              const on = traits.includes(x.id);
              const blocker = excludedBy(x.id);
              const disabled = !on && (traits.length >= c.traitsAtStart || blocker !== undefined);
              return (
                <li key={x.id}>
                  <button
                    type="button"
                    className={`wiz-type${on ? ' on' : ''}`}
                    data-trait={x.id}
                    aria-pressed={on}
                    disabled={disabled}
                    title={blocker ? t('kp.traits.excluded', { name: L(`creation.trait.${blocker}`) }) : undefined}
                    onClick={() => toggleTrait(x.id)}
                  >
                    <strong>{L(`creation.trait.${x.id}`)}</strong>
                    <small>{L(`creation.trait.${x.id}.desc`)}</small>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {step === 'points' && (
        <div data-step="points">
          <p className="muted small">{t('kp.points.hint', { n: c.freePoints, max: c.skillMax, cost: c.extraCost })}</p>
          <p className={`wiz-left${left === 0 ? ' ok' : ''}`} data-left={left} role="status">
            {left >= 0 ? t('wiz.left', { n: left }) : t('wiz.over', { n: -left })}
          </p>
          {groups.map((g) => (
            <div key={g.id} className="wiz-group">
              <h3>{L(`section.${g.id}`)}</h3>
              <ul className="wiz-rows">{g.ids.map((id) => skillRow(id, false))}</ul>
            </div>
          ))}
          <div className="wiz-group" data-extras>
            <h3>{L('section.extra_skills')}</h3>
            {inPlay.length > 0 && <ul className="wiz-rows">{inPlay.map((id) => skillRow(id, true))}</ul>}
            <label className="form-field inline">
              <span>{t('kp.points.add')}</span>
              <select
                name="wiz-extra-add"
                value=""
                disabled={inPlay.length >= c.slots.length}
                onChange={(e) => {
                  addExtra(e.target.value);
                }}
              >
                <option value="">{t('kp.points.addPick')}</option>
                {c.extraSkills
                  .filter((id) => !inPlay.includes(id))
                  .map((id) => (
                    <option key={id} value={id}>
                      {L(`creation.extra.${id}`)}
                    </option>
                  ))}
              </select>
            </label>
          </div>
        </div>
      )}

      {step === 'gear' && (
        <div data-step="gear">
          <p className="muted small">{t('kp.gear.hint', { credits: c.startCredits })}</p>
          <label className="form-field inline">
            <span>{t('kp.gear.firearm')}</span>
            <select name="wiz-firearm" value={firearm} onChange={(e) => setFirearm(e.target.value)}>
              {c.firearms.map((f) => (
                <option key={f} value={f}>
                  {L(`creation.firearm.${f}`)}
                </option>
              ))}
            </select>
          </label>
          <small className="muted">{L('creation.firearm.note')}</small>
          {archetype === 'hustler' && (
            <label className="form-field inline">
              <span>{t('kp.gear.kitFrom')}</span>
              <select
                name="wiz-kit-from"
                value={kitFrom}
                onChange={(e) => {
                  setKitFrom(e.target.value);
                  setKit(null);
                }}
              >
                <option value="">{t('kp.gear.kitAny')}</option>
                {c.archetypes
                  .filter((a) => a.id !== 'hustler')
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {L(`creation.archetype.${a.id}`)}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <label className="form-field">
            <span>{L(c.fields.equipment)}</span>
            <textarea name="wiz-kit" rows={4} maxLength={5000} value={kitText} onChange={(e) => setKit(e.target.value)} />
          </label>
        </div>
      )}

      {error && (
        <p className="msg error" role="alert">
          {error}
        </p>
      )}
      <div className="btn-row">
        <button type="button" className="btn ghost" onClick={at === 0 ? onCancel : () => setStep(STEPS[at - 1]!)}>
          {at === 0 ? t('wiz.cancel') : t('wiz.back')}
        </button>
        {at < STEPS.length - 1 ? (
          <button type="button" className="btn primary" name="wiz-next" disabled={!ready[step]} onClick={() => setStep(STEPS[at + 1]!)}>
            {t('wiz.next')}
          </button>
        ) : (
          <button type="button" className="btn primary" name="wiz-create" disabled={!ready.gear || busy} onClick={() => void create()}>
            {t('wiz.create')}
          </button>
        )}
      </div>
    </section>
  );
}
