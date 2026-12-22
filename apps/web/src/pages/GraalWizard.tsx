import { useState } from 'react';
import { createRng, graalCreation, graalHasItems, graalProblems, graalValues, type GraalChoice } from '@chronomancer/engine';
import type { LoadedTemplate } from '../api';
import { useI18n } from '../i18n';
import { Counter, listed, type SummaryRow } from './CreationWizard';
import { PointsLeft, WizardFrame } from './WizardFrame';

type Step = 'hero' | 'dice' | 'taint' | 'gear';
const rng = createRng();
const OWN = 'own';
const NONE = 'none';

/**
 * The creation wizard of Mroczny Graal (extended edition, printed pp. 14-18, 25) and its fan sheets: six dice over the Archetypes, a Taint, and an item for
 * every die. A sheet without a Taint or without lists of equipment has fewer steps. The numbers come from the template (`creation`, kind `graal`) and the
 * arithmetic from the engine (`graalcreation.ts`).
 */
export function GraalWizard({ loaded, onCancel }: { loaded: LoadedTemplate; onCancel(): void }) {
  const { t, lang } = useI18n();
  const template = loaded.template;
  const c = graalCreation(template)!;
  const labels = loaded.labels[lang] ?? {};
  const L = (key: string) => labels[key] ?? key;

  const [step, setStep] = useState<Step>('hero');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [names, setNames] = useState<Record<string, string>>({});
  const [dice, setDice] = useState<Record<string, number>>({});
  const [taint, setTaint] = useState('');
  const [ownTaint, setOwnTaint] = useState('');
  const [items, setItems] = useState<Record<string, string[]>>({});

  const gear = graalHasItems(c);
  const order: Step[] = ['hero', 'dice', ...(c.fields.taint ? (['taint'] as const) : []), ...(gear ? (['gear'] as const) : [])];
  const at = order.indexOf(step);
  const choice: GraalChoice = { dice, items };
  const problems = graalProblems(template, choice);
  const left = c.dice - c.archetypes.reduce((n, a) => n + (dice[a.id] ?? 0), 0);
  const nameOf = (id: string) => names[id]?.trim() || L(`group.${id}`);
  const taintText = taint === OWN ? ownTaint.trim() : taint === NONE || taint === '' ? '' : L(`creation.taint.${taint}`);

  const ready: Record<Step, boolean> = {
    hero: name.trim() !== '',
    dice: !problems.includes('dice_range') && !problems.includes('dice_total'),
    taint: taint === NONE || taintText !== '',
    gear: problems.length === 0,
  };

  function setDie(id: string, n: number) {
    setDice({ ...dice, [id]: n });
    // fewer dice of an Archetype: fewer items of it
    if ((items[id]?.length ?? 0) > n) setItems({ ...items, [id]: items[id]!.slice(0, n) });
  }
  const toggle = (id: string, item: string) => {
    const now = items[id] ?? [];
    setItems({ ...items, [id]: now.includes(item) ? now.filter((x) => x !== item) : [...now, item] });
  };

  const summary: SummaryRow[] = [];
  if (at >= 1) summary.push({ label: L(c.fields.name), value: name.trim() });
  if (at >= 2) summary.push({ label: t('gr.step.dice'), value: listed(c.archetypes.filter((a) => (dice[a.id] ?? 0) > 0).map((a) => [nameOf(a.id), dice[a.id]!])) });
  if (at >= 3) summary.push({ label: t('gr.step.taint'), value: taintText || t('gr.taint.none') });

  return (
    <WizardFrame<Step>
      loaded={loaded}
      steps={order.map((id) => ({ id, label: t(`gr.step.${id}` as const) }))}
      step={step}
      ready={ready[step]}
      summary={summary}
      values={() => graalValues(template, choice, { name, description, taint: taintText, names, itemText: (id) => L(`creation.item.${id}`) })}
      onStep={setStep}
      onCancel={onCancel}
    >
      {step === 'hero' && (
        <>
          <label className="form-field">
            <span>{L(c.fields.name)}</span>
            <input type="text" name="wiz-name" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="form-field">
            <span>{L(c.fields.description)}</span>
            <textarea name="wiz-description" rows={4} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <p className="muted small">{t('gr.hero.hint', { page: c.page + 3 })}</p>
        </>
      )}

      {step === 'dice' && (
        <>
          <p className="muted small">{t('gr.dice.hint', { n: c.dice, max: c.perArchetype, page: c.page })}</p>
          <ul className="wiz-rows">
            {c.archetypes.map((a) => (
              <li key={a.id} data-archetype={a.id}>
                {a.name ? (
                  <input type="text" name={`wiz-${a.name}`} maxLength={200} aria-label={L(`group.${a.id}`)} placeholder={L(`group.${a.id}`)} value={names[a.id] ?? ''} onChange={(e) => setNames({ ...names, [a.id]: e.target.value })} />
                ) : (
                  <span className="wiz-name">{L(`group.${a.id}`)}</span>
                )}
                <Counter name={nameOf(a.id)} value={dice[a.id] ?? 0} min={0} max={c.perArchetype} canRaise={left > 0} onChange={(n) => setDie(a.id, n)} />
              </li>
            ))}
          </ul>
          <PointsLeft left={left} />
        </>
      )}

      {step === 'taint' && (
        <>
          <p className="muted small">{t('gr.taint.hint', { page: c.page + 2 })}</p>
          {c.taints && (
            <button type="button" className="btn sm" name="wiz-taint-roll" onClick={() => setTaint(c.taints![rng.int(1, c.taints!.length) - 1]!)}>
              🎲 {t('gr.taint.roll')}
            </button>
          )}
          <fieldset className="wiz-items">
            <legend>{t('gr.step.taint')}</legend>
            {[...(c.taints ?? []), OWN, NONE].map((id) => (
              <label key={id} className="wiz-radio" data-taint={id}>
                <input type="radio" name="wiz-taint" checked={taint === id} onChange={() => setTaint(id)} />
                <span>
                  {id === OWN ? t('gr.taint.own') : id === NONE ? t('gr.taint.none') : L(`creation.taint.${id}`)}
                  {id === NONE && <small className="wiz-desc">{t('gr.taint.noneHint', { page: c.page + 11 })}</small>}
                </span>
              </label>
            ))}
            {taint === OWN && <input type="text" name="wiz-taint-own" maxLength={200} aria-label={t('gr.taint.own')} value={ownTaint} onChange={(e) => setOwnTaint(e.target.value)} />}
          </fieldset>
        </>
      )}

      {step === 'gear' && (
        <>
          <p className="muted small">{t('gr.gear.hint', { page: c.page + 4 })}</p>
          {c.archetypes
            .filter((a) => a.items && (dice[a.id] ?? 0) > 0)
            .map((a) => {
              const picked = items[a.id] ?? [];
              const max = dice[a.id]!;
              return (
                <fieldset key={a.id} className="wiz-items" data-gear={a.id}>
                  <legend>
                    {L(`group.${a.id}`)} · {t('gr.gear.count', { n: picked.length, max })}
                  </legend>
                  {a.items!.map((it) => (
                    <label key={it} className="wiz-radio">
                      <input type="checkbox" name={`wiz-item-${it}`} checked={picked.includes(it)} disabled={!picked.includes(it) && picked.length >= max} onChange={() => toggle(a.id, it)} />
                      {L(`creation.item.${it}`)}
                    </label>
                  ))}
                </fieldset>
              );
            })}
        </>
      )}
    </WizardFrame>
  );
}
