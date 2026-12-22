import { useMemo, useState } from 'react';
import {
  mageAboveArete,
  mageBackgroundsLeft,
  mageBase,
  mageCap,
  mageCreation,
  mageFreebieCost,
  mageFreebiesLeft,
  mageGroupLeft,
  mageLayout,
  mageProblems,
  mageQuintessence,
  mageRating,
  mageSpheresLeft,
  mageValues,
  type MageChoice,
} from '@chronomancer/engine';
import type { LoadedTemplate } from '../api';
import { useI18n } from '../i18n';
import { Counter, listed, type SummaryRow } from './CreationWizard';
import { PointsLeft, WizardFrame } from './WizardFrame';

type Step = 'concept' | 'attributes' | 'abilities' | 'backgrounds' | 'spheres' | 'freebies';
const STEPS: Step[] = ['concept', 'attributes', 'abilities', 'backgrounds', 'spheres', 'freebies'];

/**
 * The creation wizard of Mage: The Ascension (Polish 2nd-edition handbook, pp. 86-87, 138-139): the concept and the Tradition, Attributes and Abilities by
 * priorities, Backgrounds, Spheres and freebie points. The numbers come from the template (`creation`, kind `mage`) and the arithmetic from the engine
 * (`magecreation.ts`).
 */
export function MageWizard({ loaded, onCancel }: { loaded: LoadedTemplate; onCancel(): void }) {
  const { t, lang } = useI18n();
  const template = loaded.template;
  const c = mageCreation(template)!;
  const labels = loaded.labels[lang] ?? {};
  const L = (key: string) => labels[key] ?? key;
  const layout = useMemo(() => mageLayout(template), [template]);
  const backgrounds = template.suggestions?.[c.backgroundList] ?? [];
  const archetypes = template.suggestions?.['archetypes'] ?? [];

  const [step, setStep] = useState<Step>('concept');
  /** The id of a Tradition of the list, or 'other' for one typed in. */
  const [tradition, setTradition] = useState('');
  const [text, setText] = useState<Record<string, string>>({});
  const [foci, setFoci] = useState<Record<string, string>>({});
  const [choice, setChoice] = useState<MageChoice>(() => ({
    attributeOrder: layout.attributes.map((g) => g.id),
    abilityOrder: layout.abilities.map((g) => g.id),
    dots: {},
    backgrounds: {},
    affinity: '',
    bought: {},
    boughtBackgrounds: {},
    boughtQuintessence: 0,
  }));
  const set = (patch: Partial<MageChoice>) => setChoice({ ...choice, ...patch });

  const problems = mageProblems(template, choice);
  const freebies = mageFreebiesLeft(template, choice);
  const above = mageAboveArete(template, choice);
  const at = STEPS.indexOf(step);
  const ready: Record<Step, boolean> = {
    concept: (text[c.fields.name] ?? '').trim() !== '' && !problems.includes('affinity'),
    attributes: !problems.includes('attributes'),
    abilities: !problems.includes('abilities'),
    backgrounds: !problems.includes('backgrounds'),
    spheres: !problems.includes('spheres'),
    freebies: problems.length === 0,
  };

  /** Gives a group another place in the order; the group that had it takes the old place. The dots of both are cleared, their budgets have changed. */
  function rank(kind: 'attributes' | 'abilities', group: string, place: number) {
    const key = kind === 'attributes' ? 'attributeOrder' : 'abilityOrder';
    const order = [...choice[key]];
    const from = order.indexOf(group);
    const other = order[place]!;
    if (from === place) return;
    order[from] = other;
    order[place] = group;
    const dots = { ...choice.dots };
    for (const g of layout[kind]) if (g.id === group || g.id === other) for (const id of g.fields) delete dots[id];
    set({ [key]: order, dots });
  }

  /** Another Tradition's Sphere moves the free dot, so the dots of all Spheres start over. */
  function pickAffinity(affinity: string) {
    const others = (r: Record<string, number>) => Object.fromEntries(Object.entries(r).filter(([id]) => !layout.spheres.includes(id)));
    set({ affinity, dots: others(choice.dots), bought: others(choice.bought) });
  }

  const known = c.traditions.find((x) => x.id === tradition);
  function pickTradition(id: string) {
    setTradition(id);
    const next = c.traditions.find((x) => x.id === id);
    setText({ ...text, [c.fields.tradition]: next ? L(`creation.tradition.${id}`) : '' });
    // the Hollow Ones and the ones outside the list choose the Sphere themselves
    if ((next?.sphere ?? '') !== choice.affinity) pickAffinity(next?.sphere ?? '');
  }

  const field = (id: string, list?: string) => (
    <label key={id} className="form-field">
      <span>{L(id)}</span>
      <input type="text" name={`wiz-${id}`} maxLength={200} list={list} value={text[id] ?? ''} onChange={(e) => setText({ ...text, [id]: e.target.value })} />
    </label>
  );

  const given = (ids: string[]): string => {
    const list = ids.filter((id) => mageBase(template, choice, id) > 0);
    return list.length > 0 ? listed(list.map((id) => [L(id), mageBase(template, choice, id)])) : t('wiz.sum.none');
  };
  const summary: SummaryRow[] = [];
  if (at >= 1) {
    summary.push({ label: L(c.fields.name), value: (text[c.fields.name] ?? '').trim() });
    summary.push({ label: L(c.fields.affinity), value: L(`${c.fields.affinity}.${choice.affinity}`) });
  }
  if (at >= 2) summary.push({ label: t('mg.step.attributes'), value: given(layout.attributes.flatMap((g) => g.fields)) });
  if (at >= 3) summary.push({ label: t('mg.step.abilities'), value: given(layout.abilities.flatMap((g) => g.fields)) });
  if (at >= 4) summary.push({ label: t('mg.step.backgrounds'), value: listed(backgrounds.filter((b) => (choice.backgrounds[b] ?? 0) > 0).map((b) => [L(`suggest.${c.backgroundList}.${b}`), choice.backgrounds[b]!])) });
  if (at >= 5) summary.push({ label: t('mg.step.spheres'), value: given(layout.spheres) });

  const groups = (kind: 'attributes' | 'abilities') => {
    const order = kind === 'attributes' ? choice.attributeOrder : choice.abilityOrder;
    const points = kind === 'attributes' ? c.attributePoints : c.abilityPoints;
    return layout[kind].map((g) => {
      const left = mageGroupLeft(template, choice, kind, g.id);
      return (
        <div key={g.id} className="wiz-group" data-group={g.id}>
          <h3>{L(`group.${g.id}`)}</h3>
          <label className="form-field inline">
            <span>{t('mg.rank')}</span>
            <select name={`wiz-rank-${g.id}`} value={order.indexOf(g.id)} onChange={(e) => rank(kind, g.id, Number(e.target.value))}>
              {points.map((p, i) => (
                <option key={i} value={i}>
                  {t('mg.rank.option', { place: i + 1, n: p })}
                </option>
              ))}
            </select>
          </label>
          <ul className="wiz-rows">
            {g.fields.map((id) => {
              const base = mageBase(template, choice, id) - (choice.dots[id] ?? 0);
              return (
                <li key={id} data-trait={id}>
                  <span className="wiz-name">{L(id)}</span>
                  <Counter
                    name={L(id)}
                    value={base + (choice.dots[id] ?? 0)}
                    min={base}
                    max={Math.min(kind === 'abilities' ? c.abilityMax : mageCap(template, id), mageCap(template, id) - (choice.bought[id] ?? 0))}
                    canRaise={left > 0}
                    onChange={(n) => set({ dots: { ...choice.dots, [id]: n - base } })}
                  />
                </li>
              );
            })}
          </ul>
          <PointsLeft left={left} />
        </div>
      );
    });
  };

  /** A row of the last step: a trait with the dots it has and the ones bought on top. */
  const buy = (id: string) => {
    const base = mageBase(template, choice, id);
    const cost = mageFreebieCost(template, id);
    return (
      <li key={id} data-buy={id}>
        <span className="wiz-name">{L(id)}</span>
        <Counter name={L(id)} value={mageRating(template, choice, id)} min={base} max={mageCap(template, id)} canRaise={freebies >= cost} onChange={(n) => set({ bought: { ...choice.bought, [id]: n - base } })} />
      </li>
    );
  };

  return (
    <WizardFrame<Step>
      loaded={loaded}
      steps={STEPS.map((id) => ({ id, label: t(`mg.step.${id}` as const) }))}
      step={step}
      ready={ready[step]}
      summary={summary}
      values={() =>
        mageValues(template, choice, {
          name: text[c.fields.name],
          nature: text[c.fields.nature],
          demeanor: text[c.fields.demeanor],
          essence: text[c.fields.essence],
          tradition: text[c.fields.tradition],
          text,
          foci,
          backgroundText: (id) => L(`suggest.${c.backgroundList}.${id}`),
        })
      }
      onStep={setStep}
      onCancel={onCancel}
    >
      {step === 'concept' && (
        <>
          <p className="muted small">{t('mg.concept.hint', { page: c.page + 1 })}</p>
          <datalist id="wiz-archetypes">
            {archetypes.map((a) => (
              <option key={a} value={L(`suggest.archetypes.${a}`)} />
            ))}
          </datalist>
          {field(c.fields.name)}
          {field(c.fields.nature, 'wiz-archetypes')}
          {field(c.fields.demeanor, 'wiz-archetypes')}
          <datalist id="wiz-essences">
            {c.essences.map((e) => (
              <option key={e} value={L(`creation.essence.${e}`)} />
            ))}
          </datalist>
          {field(c.fields.essence, 'wiz-essences')}
          <label className="form-field">
            <span>{L(c.fields.tradition)}</span>
            <select name="wiz-tradition-pick" value={tradition} onChange={(e) => pickTradition(e.target.value)}>
              <option value="">{t('mg.affinity.pick')}</option>
              {c.traditions.map((x) => (
                <option key={x.id} value={x.id}>
                  {L(`creation.tradition.${x.id}`)}
                </option>
              ))}
              <option value="other">{t('mg.tradition.other')}</option>
            </select>
          </label>
          {tradition === 'other' && (
            <label className="form-field">
              <span>{t('mg.tradition.name')}</span>
              <input type="text" name={`wiz-${c.fields.tradition}`} maxLength={200} value={text[c.fields.tradition] ?? ''} onChange={(e) => setText({ ...text, [c.fields.tradition]: e.target.value })} />
            </label>
          )}
          {known?.sphere && <p className="muted small">{t('mg.tradition.hint', { sphere: L(c.spherePrefix + known.sphere), page: c.page })}</p>}
          {tradition !== '' && !known?.sphere && (
          <>
          <label className="form-field">
            <span>{L(c.fields.affinity)}</span>
            <select name="wiz-affinity" value={choice.affinity} onChange={(e) => pickAffinity(e.target.value)}>
              <option value="">{t('mg.affinity.pick')}</option>
              {layout.spheres.map((id) => (
                <option key={id} value={id.slice(c.spherePrefix.length)}>
                  {L(id)}
                </option>
              ))}
            </select>
          </label>
          <p className="muted small">{t('mg.affinity.hint', { page: c.areteAdvised.page })}</p>
          </>
          )}
          {c.text.map((id) => field(id))}
        </>
      )}

      {step === 'attributes' && (
        <>
          <p className="muted small">{t('mg.attributes.hint', { a: c.attributePoints[0]!, b: c.attributePoints[1]!, c: c.attributePoints[2]!, page: c.page })}</p>
          {groups('attributes')}
        </>
      )}

      {step === 'abilities' && (
        <>
          <p className="muted small">{t('mg.abilities.hint', { a: c.abilityPoints[0]!, b: c.abilityPoints[1]!, c: c.abilityPoints[2]!, max: c.abilityMax, page: c.page })}</p>
          {groups('abilities')}
        </>
      )}

      {step === 'backgrounds' && (
        <>
          <p className="muted small">{t('mg.backgrounds.hint', { n: c.backgroundPoints, page: c.page })}</p>
          <ul className="wiz-rows">
            {backgrounds.map((b) => {
              const label = L(`suggest.${c.backgroundList}.${b}`);
              return (
                <li key={b} data-background={b}>
                  <span className="wiz-name">{label}</span>
                  <Counter name={label} value={choice.backgrounds[b] ?? 0} min={0} max={5 - (choice.boughtBackgrounds[b] ?? 0)} canRaise={mageBackgroundsLeft(template, choice) > 0} onChange={(n) => set({ backgrounds: { ...choice.backgrounds, [b]: n } })} />
                </li>
              );
            })}
          </ul>
          <PointsLeft left={mageBackgroundsLeft(template, choice)} />
        </>
      )}

      {step === 'spheres' && (
        <>
          <p className="muted small">{t('mg.spheres.hint', { n: c.spherePoints, max: c.sphereMax, page: c.page })}</p>
          <ul className="wiz-rows">
            {layout.spheres.map((id) => {
              const base = mageBase(template, choice, id) - (choice.dots[id] ?? 0);
              return (
                <li key={id} data-sphere={id}>
                  <span className="wiz-name">
                    {L(id)} {base > 0 && <small className="wiz-key">★ {t('mg.affinity.mark')}</small>}
                  </span>
                  <Counter name={L(id)} value={mageBase(template, choice, id)} min={base} max={c.sphereMax - (choice.bought[id] ?? 0)} canRaise={mageSpheresLeft(template, choice) > 0} onChange={(n) => set({ dots: { ...choice.dots, [id]: n - base } })} />
                </li>
              );
            })}
          </ul>
          <PointsLeft left={mageSpheresLeft(template, choice)} />
          {above.length > 0 && (
            <p className="muted small" data-above>
              {t('mg.spheres.above', { n: Math.max(...above.map((id) => mageRating(template, choice, id))), cost: c.freebies.arete })}
            </p>
          )}
          <h3>{t('mg.foci')}</h3>
          <p className="muted small">{t('mg.foci.hint')}</p>
          {layout.spheres
            .filter((id) => mageRating(template, choice, id) > 0)
            .map((id) => (
              <label key={id} className="form-field">
                <span>{L(id)}</span>
                <input type="text" name={`wiz-focus-${id}`} maxLength={200} value={foci[id] ?? ''} onChange={(e) => setFoci({ ...foci, [id]: e.target.value })} />
              </label>
            ))}
        </>
      )}

      {step === 'freebies' && (
        <>
          <p className="muted small">{t('mg.freebies.hint', { n: c.freebies.points, page: c.page + 1 })}</p>
          <PointsLeft left={freebies} optional />
          {above.length > 0 && (
            <p className="msg error" role="alert" data-above>
              {t('mg.freebies.above', { list: above.map((id) => L(id)).join(', ') })}
            </p>
          )}
          <div className="wiz-group">
            <h3>{t('mg.freebies.power')}</h3>
            <ul className="wiz-rows">
              {[c.fields.arete, c.fields.willpower].map(buy)}
              <li data-buy="quintessence">
                <span className="wiz-name">{L(c.fields.quintessence)}</span>
                <Counter
                  name={L(c.fields.quintessence)}
                  value={mageQuintessence(template, choice)}
                  min={mageQuintessence(template, { ...choice, boughtQuintessence: 0 })}
                  max={20 - c.freebies.quintessence + 1}
                  canRaise={freebies >= 1}
                  onChange={(n) => set({ boughtQuintessence: Math.max(0, choice.boughtQuintessence + (n > mageQuintessence(template, choice) ? 1 : -1)) })}
                />
              </li>
            </ul>
            <p className="muted small">{t('mg.freebies.powerCost', { arete: c.freebies.arete, will: c.freebies.willpower, q: c.freebies.quintessence })}</p>
            {mageRating(template, choice, c.fields.arete) > c.areteAdvised.max && <p className="muted small">{t('mg.arete.hint', { max: c.areteAdvised.max, page: c.areteAdvised.page })}</p>}
          </div>
          {(
            [
              [t('mg.step.spheres'), c.freebies.sphere, layout.spheres],
              [t('mg.step.attributes'), c.freebies.attribute, layout.attributes.flatMap((g) => g.fields)],
              [t('mg.step.abilities'), c.freebies.ability, layout.abilities.flatMap((g) => g.fields)],
            ] as const
          ).map(([title, cost, ids]) => (
            <details key={title} className="wiz-group">
              <summary>
                {title} · {t('mg.freebies.cost', { n: cost })}
              </summary>
              <ul className="wiz-rows">{ids.map(buy)}</ul>
            </details>
          ))}
          <details className="wiz-group">
            <summary>
              {t('mg.step.backgrounds')} · {t('mg.freebies.cost', { n: c.freebies.background })}
            </summary>
            <ul className="wiz-rows">
              {backgrounds.map((b) => {
                const label = L(`suggest.${c.backgroundList}.${b}`);
                const base = choice.backgrounds[b] ?? 0;
                return (
                  <li key={b} data-buy-background={b}>
                    <span className="wiz-name">{label}</span>
                    <Counter name={label} value={base + (choice.boughtBackgrounds[b] ?? 0)} min={base} max={5} canRaise={freebies >= c.freebies.background} onChange={(n) => set({ boughtBackgrounds: { ...choice.boughtBackgrounds, [b]: n - base } })} />
                  </li>
                );
              })}
            </ul>
          </details>
        </>
      )}
    </WizardFrame>
  );
}
