import { useState } from 'react';
import {
  createRng,
  falloutCreation,
  falloutProblems,
  falloutValues,
  foAmounts,
  foAttribute,
  foAttributeMax,
  foAttributePointsLeft,
  foCaps,
  foChoices,
  foCount,
  foOrigin,
  foPerkCount,
  foPerkOpen,
  foRaises,
  foSkill,
  foSkillPointsLeft,
  foSpecCount,
  foThings,
  type FalloutChoice,
  type FalloutEntry,
  type FalloutProblem,
} from '@chronomancer/engine';
import type { LoadedTemplate } from '../api';
import { useI18n } from '../i18n';
import { Counter, listed, type SummaryRow } from './CreationWizard';
import { PointsLeft, WizardFrame } from './WizardFrame';

type Step = 'hero' | 'attributes' | 'skills' | 'perk' | 'gear';
const STEPS: Step[] = ['hero', 'attributes', 'skills', 'perk', 'gear'];
/** What each step has to have in order before the next one opens. */
const CHECKS: Record<Step, FalloutProblem[]> = {
  hero: ['origin', 'traits'],
  attributes: ['attribute_range', 'attribute_points', 'raised'],
  skills: ['specs', 'skill_range', 'skill_points'],
  perk: ['perks'],
  gear: ['kit', 'options', 'dice'],
};

const rng = createRng();

/**
 * The creation wizard of Fallout 2D20 (Polish edition, pp. 51-81), for both sheets: the origin with its traits, attributes by points or from a ready set,
 * specialised skills and skill points, a perk, and the starting equipment with its rolled amounts. A robot has one origin, so its first step only asks for
 * a name. The numbers come from the template (`creation`, kind `fallout`) and the arithmetic from the engine (`falloutcreation.ts`).
 */
export function FalloutWizard({ loaded, onCancel }: { loaded: LoadedTemplate; onCancel(): void }) {
  const { t, lang } = useI18n();
  const template = loaded.template;
  const c = falloutCreation(template)!;
  const labels = loaded.labels[lang] ?? {};
  const L = (key: string) => labels[key] ?? key;
  const skills = (template.fallout?.skills ?? []).slice().sort((a, b) => L(a.skill).localeCompare(L(b.skill), lang));
  const oneOrigin = c.origins.length === 1;

  const [step, setStep] = useState<Step>('hero');
  const [name, setName] = useState('');
  /** Which ready set of attributes is laid out; null: by points. */
  const [array, setArray] = useState<number | null>(null);
  const [choice, setChoice] = useState<FalloutChoice>(() => ({
    origin: oneOrigin ? c.origins[0]!.id : '',
    traits: [],
    attributes: {},
    raised: [],
    specs: [],
    skills: {},
    perks: [],
    kit: '',
    options: {},
    sides: {},
    dice: {},
    trinket: '',
  }));
  const set = (patch: Partial<FalloutChoice>) => setChoice({ ...choice, ...patch });

  const origin = foOrigin(c, choice);
  const problems = falloutProblems(template, choice);
  const fine = (s: Step) => !CHECKS[s].some((p) => problems.includes(p));
  const at = STEPS.indexOf(step);
  const ready = step === 'hero' ? name.trim() !== '' && fine('hero') : step === 'gear' ? problems.length === 0 : fine(step);
  const raises = foRaises(c, choice);
  const specCount = foSpecCount(c, choice);
  const perkCount = foPerkCount(c, choice);
  const locked = origin?.specs?.from?.length === 1 ? origin.specs.from[0] : undefined;

  function pickOrigin(id: string) {
    const only = c.origins.find((o) => o.id === id)?.specs?.from;
    // another origin has other limits, skills and kits: what depended on it starts over
    set({ origin: id, traits: [], raised: [], specs: only?.length === 1 ? [only[0]!] : [], skills: {}, perks: [], kit: '', options: {}, sides: {}, dice: {} });
  }

  function layOut(i: number | null) {
    setArray(i);
    set({ attributes: i === null ? {} : Object.fromEntries(c.attributes.map((id, k) => [id, c.arrays[i]![k]!])) });
  }

  /** In a ready set two attributes trade their values. */
  function trade(id: string, value: number) {
    const from = choice.attributes[id];
    const other = c.attributes.find((x) => x !== id && choice.attributes[x] === value);
    if (from === undefined || from === value || !other) return;
    set({ attributes: { ...choice.attributes, [id]: value, [other]: from } });
  }

  function toggleSpec(id: string) {
    const on = !choice.specs.includes(id);
    const spent = choice.skills[id] ?? 0;
    set({
      specs: on ? [...choice.specs, id] : choice.specs.filter((x) => x !== id),
      // a specialisation starts at 2, so fewer points fit under the limit
      skills: { ...choice.skills, [id]: Math.min(spent, c.skillMax - (on ? c.specLevel : 0)) },
      dice: {},
    });
  }

  const amounts = foAmounts(c, choice);
  const rolled = amounts.length > 0 && amounts.every((x) => choice.dice[x.key]?.length === x.dice);
  const rollAmounts = () => set({ dice: Object.fromEntries(amounts.map((x) => [x.key, Array.from({ length: x.dice }, () => rng.int(1, x.sides))])) });

  /** ammunition is only a calibre on the sheet, so the list says what it is */
  const thing = (id: string) => (c.items[id]?.ammo ? t('fo.ammoNamed', { name: L(`creation.item.${id}`) }) : L(`creation.item.${id}`));
  const amountText = (base: number, dice: number) => (dice > 0 ? t('fo.amount', { base, dice }) : base > 1 ? `${base} ×` : '');
  const entries = (list: FalloutEntry[]) =>
    list
      .map((e) => {
        const n = amountText(e.base ?? (e.dice ? 0 : 1), e.dice ?? 0);
        return `${n ? `${n} ` : ''}${'item' in e ? thing(e.item) : t('fo.ammoFor')}`;
      })
      .join(', ');

  const summary: SummaryRow[] = [];
  if (at >= 1) {
    summary.push({ label: L(c.fields.name), value: name.trim() });
    if (!oneOrigin) summary.push({ label: L(c.fields.origin), value: [L(`creation.origin.${choice.origin}`), ...choice.traits.map((x) => L(`creation.trait.${x}`))].join(' · ') });
  }
  if (at >= 2) summary.push({ label: L('section.attributes'), value: listed(c.attributes.map((id) => [L(id), foAttribute(c, choice, id)])) });
  if (at >= 3) summary.push({ label: L('section.skills'), value: listed(skills.filter((k) => foSkill(c, choice, k.skill) > 0).map((k) => [`${choice.specs.includes(k.skill) ? '★ ' : ''}${L(k.skill)}`, foSkill(c, choice, k.skill)])) });
  if (at >= 4) summary.push({ label: L('section.perks'), value: choice.perks.map((x) => L(`creation.perk.${x}`)).join(' · ') });

  const needs = (perk: (typeof c.perks)[number]) =>
    Object.entries(perk.needs ?? {})
      .map(([id, n]) => `${L(`${id}.short`)} ${n}`)
      .join(', ');
  const perkRow = (perk: (typeof c.perks)[number]) => {
    const on = choice.perks.includes(perk.id);
    const pick = () => set({ perks: perkCount === 1 ? [perk.id] : on ? choice.perks.filter((x) => x !== perk.id) : [...choice.perks, perk.id] });
    return (
      <label key={perk.id} className="wiz-radio" data-perk={perk.id}>
        <input type={perkCount === 1 ? 'radio' : 'checkbox'} name="wiz-perk" checked={on} disabled={!on && perkCount > 1 && choice.perks.length >= perkCount} onChange={pick} />
        <span>
          <span>
            {L(`creation.perk.${perk.id}`)} <small className="muted">{[needs(perk), t('fo.page', { page: perk.page })].filter(Boolean).join(' · ')}</small>
          </span>
          <small className="wiz-desc">{L(`creation.perk.${perk.id}.hint`)}</small>
        </span>
      </label>
    );
  };
  // a picked perk stays in sight even when its requirement is gone, so that it can be taken off
  const open = c.perks.filter((p) => choice.perks.includes(p.id) || foPerkOpen(c, choice, p.id));
  const shut = c.perks.filter((p) => !open.includes(p)).sort((a, b) => L(`creation.perk.${a.id}`).localeCompare(L(`creation.perk.${b.id}`), lang));
  open.sort((a, b) => L(`creation.perk.${a.id}`).localeCompare(L(`creation.perk.${b.id}`), lang));

  const things = foThings(c, choice);
  const kit = c.kits.find((k) => k.id === choice.kit);

  return (
    <WizardFrame<Step>
      loaded={loaded}
      steps={STEPS.map((id) => ({ id, label: id === 'hero' && !oneOrigin ? t('fo.step.origin') : t(`fo.step.${id}`) }))}
      step={step}
      ready={ready}
      summary={summary}
      values={() => falloutValues(template, choice, { name, text: (key) => labels[key] })}
      onStep={setStep}
      onCancel={onCancel}
    >
      {step === 'hero' && (
        <>
          <label className="form-field">
            <span>{L(c.fields.name)}</span>
            <input type="text" name="wiz-name" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          {oneOrigin ? (
            <p className="muted small">
              {L(`creation.origin.${choice.origin}.hint`)} ({t('fo.page', { page: c.origins[0]!.page })})
            </p>
          ) : (
            <fieldset className="wiz-items">
              <legend>{L(c.fields.origin)}</legend>
              {c.origins.map((o) => (
                <label key={o.id} className="wiz-radio" data-origin={o.id}>
                  <input type="radio" name="wiz-origin" checked={choice.origin === o.id} onChange={() => pickOrigin(o.id)} />
                  <span>
                    <span>
                      {L(`creation.origin.${o.id}`)} <small className="muted">{t('fo.page', { page: o.page })}</small>
                    </span>
                    <small className="wiz-desc">
                      {[
                        labels[`creation.origin.${o.id}.note`] ?? '',
                        L(`creation.origin.${o.id}.hint`),
                        o.add ? `${Object.entries(o.add).map(([id, n]) => `${L(id)} +${n}`).join(', ')}.` : '',
                        o.specs ? `${t('fo.origin.spec')}: ${(o.specs.from ?? []).map((id) => L(id)).join(` ${t('fo.or')} `) || t('fo.origin.anySpec')}.` : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    </small>
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {origin?.traits && (
            <fieldset className="wiz-items">
              <legend>{t('fo.traits')}</legend>
              {c.traits.map((x) => {
                const on = choice.traits.includes(x.id);
                return (
                  <label key={x.id} className="wiz-radio" data-trait={x.id}>
                    <input
                      type="checkbox"
                      name="wiz-trait"
                      checked={on}
                      disabled={!on && choice.traits.length >= 2}
                      onChange={() => set({ traits: on ? choice.traits.filter((y) => y !== x.id) : [...choice.traits, x.id], raised: [], specs: [], skills: {}, perks: [] })}
                    />
                    <span>
                      {L(`creation.trait.${x.id}`)}
                      <small className="wiz-desc">{L(`creation.trait.${x.id}.hint`)}</small>
                    </span>
                  </label>
                );
              })}
            </fieldset>
          )}
        </>
      )}

      {step === 'attributes' && (
        <>
          <p className="muted small">{t('fo.attributes.hint', { base: c.base, n: c.points, min: c.min, page: c.page + 8 })}</p>
          <span className="seg" role="group" aria-label={t('fo.attributes.way')}>
            <button type="button" className={array === null ? 'on' : ''} aria-pressed={array === null} name="wiz-by-points" onClick={() => layOut(null)}>
              {t('fo.attributes.points')}
            </button>
            {c.arrays.map((a, i) => (
              <button key={i} type="button" className={array === i ? 'on' : ''} aria-pressed={array === i} name={`wiz-array-${i}`} title={a.join(', ')} onClick={() => layOut(i)}>
                {L(`creation.array.${i}`)}
              </button>
            ))}
          </span>
          <ul className="wiz-rows">
            {c.attributes.map((id) => {
              const bought = choice.attributes[id] ?? c.base;
              const total = foAttribute(c, choice, id);
              const cap = foAttributeMax(c, choice, id);
              return (
                <li key={id} data-attribute={id}>
                  <span className="wiz-name">
                    {L(id)} {total !== bought && <small className="wiz-key">→ {total}</small>} {total > cap && <small className="msg error">{t('fo.attributes.over', { n: cap })}</small>}
                  </span>
                  {raises > 0 && (
                    <label className="wiz-radio inline">
                      <input
                        type="checkbox"
                        name={`wiz-raise-${id}`}
                        checked={choice.raised.includes(id)}
                        disabled={!choice.raised.includes(id) && (choice.raised.length >= raises || total >= cap)}
                        onChange={() => set({ raised: choice.raised.includes(id) ? choice.raised.filter((x) => x !== id) : [...choice.raised, id] })}
                      />
                      <span>+1</span>
                    </label>
                  )}
                  {array === null ? (
                    <Counter name={L(id)} value={bought} min={c.min} max={Math.min(c.max, cap - (total - bought))} canRaise={foAttributePointsLeft(c, choice) > 0} onChange={(n) => set({ attributes: { ...choice.attributes, [id]: n } })} />
                  ) : (
                    <select name={`wiz-${id}`} aria-label={L(id)} value={bought} onChange={(e) => trade(id, Number(e.target.value))}>
                      {[...new Set(c.arrays[array]!)].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  )}
                </li>
              );
            })}
          </ul>
          {array === null && <PointsLeft left={foAttributePointsLeft(c, choice)} />}
          {raises > 0 && (
            <p className={`wiz-left${choice.raised.length === raises ? ' ok' : ''}`} role="status">
              {t('fo.attributes.raise', { n: choice.raised.length, max: raises })}
            </p>
          )}
        </>
      )}

      {step === 'skills' && (
        <>
          <p className="muted small">{t('fo.skills.hint', { specs: specCount, level: c.specLevel, n: c.skillPoints + foAttribute(c, choice, c.skillAttribute), max: c.skillMax, page: c.page + 8 })}</p>
          {origin?.specs?.from && origin.specs.from.length > 1 && (
            <p className="muted small">
              {t('fo.skills.from')} {origin.specs.from.map((id) => L(id)).join(` ${t('fo.or')} `)}.
            </p>
          )}
          <ul className="wiz-rows fo-skills">
            {skills.map((k) => {
              const on = choice.specs.includes(k.skill);
              const base = on ? c.specLevel : 0;
              return (
                <li key={k.skill} data-skill={k.skill}>
                  <label className="wiz-name wiz-radio">
                    <input type="checkbox" name={`wiz-spec-${k.skill}`} checked={on} disabled={k.skill === locked ? on : !on && choice.specs.length >= specCount} onChange={() => toggleSpec(k.skill)} />
                    <span>
                      <span>
                        {L(k.skill)} <small className="muted">{L(`${k.attribute}.short`)}</small>
                      </span>
                    </span>
                  </label>
                  <small className="muted">{t('fo.skills.target', { n: foAttribute(c, choice, k.attribute) + foSkill(c, choice, k.skill) })}</small>
                  <Counter name={L(k.skill)} value={foSkill(c, choice, k.skill)} min={base} max={c.skillMax} canRaise={foSkillPointsLeft(c, choice) > 0} onChange={(n) => set({ skills: { ...choice.skills, [k.skill]: n - base } })} />
                </li>
              );
            })}
          </ul>
          <p className={`wiz-left${problems.includes('specs') ? '' : ' ok'}`} role="status" data-specs={choice.specs.length}>
            {t('fo.skills.specs', { n: choice.specs.length, max: specCount })}
          </p>
          <PointsLeft left={foSkillPointsLeft(c, choice)} />
        </>
      )}

      {step === 'perk' && (
        <>
          <p className="muted small">{t(perkCount === 1 ? 'fo.perk.hint' : 'fo.perk.hint2')}</p>
          <fieldset className="wiz-items">
            <legend>{L('section.perks')}</legend>
            {open.map(perkRow)}
          </fieldset>
          <details className="wiz-group">
            <summary>{t('fo.perk.shut', { n: shut.length })}</summary>
            {shut.map((p) => (
              <p key={p.id} className="muted small">
                {L(`creation.perk.${p.id}`)} ({needs(p)}): {L(`creation.perk.${p.id}.hint`)}
              </p>
            ))}
          </details>
        </>
      )}

      {step === 'gear' && (
        <>
          <fieldset className="wiz-items">
            <legend>{t('fo.gear.kit')}</legend>
            {c.kits
              .filter((k) => origin?.kits.includes(k.id))
              .map((k) => (
                <label key={k.id} className="wiz-radio" data-kit={k.id}>
                  <input type="radio" name="wiz-kit" checked={choice.kit === k.id} onChange={() => set({ kit: k.id, options: Object.fromEntries(Object.entries(choice.options).filter(([key]) => key.startsWith('spec:'))), sides: {}, dice: {} })} />
                  <span>
                    <span>
                      {L(`creation.kit.${k.id}`)} <small className="muted">{t('fo.page', { page: k.page })}</small>
                    </span>
                    <small className="wiz-desc">
                      {[entries(k.items), ...k.choices.map((x) => `${L(`creation.choice.${x.id}`)} (${t('fo.gear.pick')})`), k.trinket ? t('fo.gear.trinket') : '', k.caps > 0 ? t('fo.gear.caps', { n: k.caps }) : ''].filter(Boolean).join(', ')}
                    </small>
                  </span>
                </label>
              ))}
          </fieldset>
          {kit &&
            foChoices(c, choice).map((x) => (
              <fieldset key={x.key} className="wiz-items" data-choice={x.key}>
                <legend>{L(`creation.choice.${x.id}`)}</legend>
                {x.options.map((o, i) => (
                  <label key={i} className="wiz-radio">
                    <input type="radio" name={`wiz-${x.key}`} checked={choice.options[x.key] === i} onChange={() => set({ options: { ...choice.options, [x.key]: i }, dice: {} })} />
                    <span>{entries(o)}</span>
                  </label>
                ))}
              </fieldset>
            ))}
          {things.flatMap((x) => {
            const side = c.items[x.item]?.armor?.side;
            return side
              ? [
                  <fieldset key={x.key} className="wiz-items" data-side={x.item}>
                    <legend>{L(`creation.item.${x.item}`)}</legend>
                    {([1, 2] as const).map((n) => (
                      <label key={n} className="wiz-radio inline">
                        <input type="radio" name={`wiz-side-${x.item}`} checked={(choice.sides[x.item] ?? 1) === n} onChange={() => set({ sides: { ...choice.sides, [x.item]: n } })} />
                        <span>{L(`creation.place.${side}${n}`)}</span>
                      </label>
                    ))}
                  </fieldset>,
                ]
              : [];
          })}
          {kit?.trinket && (
            <div className="form-field">
              <label htmlFor="wiz-trinket">{t('fo.gear.trinketName')}</label>
              <span className="wiz-chips">
                <input id="wiz-trinket" type="text" name="wiz-trinket" maxLength={200} list="wiz-trinkets" value={choice.trinket} onChange={(e) => set({ trinket: e.target.value })} />
                <button type="button" className="btn sm" name="wiz-trinket-roll" onClick={() => set({ trinket: L(`creation.trinket.${c.trinkets[rng.int(1, c.trinkets.length) - 1]!}`) })}>
                  🎲 {t('fo.gear.rollTrinket')}
                </button>
              </span>
              <datalist id="wiz-trinkets">
                {c.trinkets.map((x) => (
                  <option key={x} value={L(`creation.trinket.${x}`)} />
                ))}
              </datalist>
            </div>
          )}
          {kit && things.length > 0 && (
            <div className="wiz-group">
              <h3>{t('fo.gear.all')}</h3>
              {amounts.length > 0 && (
                <>
                  <p className="muted small">{t('fo.gear.amounts')}</p>
                  <button type="button" className={`btn sm${rolled ? '' : ' primary'}`} name="wiz-amounts" disabled={problems.includes('options')} onClick={rollAmounts}>
                    🎲 {t(rolled ? 'fo.gear.rollAgain' : 'fo.gear.roll')}
                  </button>
                </>
              )}
              <ul className="wiz-rows" data-things>
                {things.map((x) => (
                  <li key={x.key} data-thing={x.item}>
                    <span className="wiz-name">{thing(x.item)}</span>
                    <span>
                      {x.dice > 0 && <small className="muted">{amountText(x.base, x.dice)} → </small>}
                      {x.dice > 0 && !choice.dice[x.key] ? '?' : foCount(x, choice)}
                    </span>
                  </li>
                ))}
                <li data-thing="caps">
                  <span className="wiz-name">{L(c.fields.caps)}</span>
                  <span>{foCaps(c, choice)}</span>
                </li>
              </ul>
            </div>
          )}
        </>
      )}
    </WizardFrame>
  );
}
