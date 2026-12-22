import { useState } from 'react';
import { createRng, obscureCreation, obscureEnergy, obscureEquipmentGroups, obscureEquipmentRoll, obscureProblems, obscureSupplyDice, obscureValues, rollSupply, type ObscureChoice } from '@chronomancer/engine';
import { api, ApiError, type LoadedTemplate } from '../api';
import { useI18n } from '../i18n';
import { openNewCard } from '../new-card';
import { Hint } from '../ui';
import { WizardSummary, type SummaryRow } from './CreationWizard';

type Step = 'story' | 'energy' | 'gear';
const STEPS: Step[] = ['story', 'energy', 'gear'];

const rng = createRng();

/**
 * The creation wizard of OBSCURE (Polish edition, printed pp. 15-16): the name, the occupation, a Phobia and an agenda; the dice for the Energy
 * Points and for the flashbacks of a session; the equipment. The numbers come from the template (`creation`, kind `obscure`) and the arithmetic
 * from the engine (`creation.ts`). It makes a blank card and saves the chosen values into it; the sheet itself is unchanged.
 */
export function ObscureWizard({ loaded, onCancel }: { loaded: LoadedTemplate; onCancel(): void }) {
  const { t, err, lang } = useI18n();
  const template = loaded.template;
  const c = obscureCreation(template)!;
  const labels = loaded.labels[lang] ?? {};
  const L = (key: string) => labels[key] ?? key;

  const [step, setStep] = useState<Step>('story');
  const [name, setName] = useState('');
  const [occupation, setOccupation] = useState('');
  const [age, setAge] = useState('');
  const [phobia, setPhobia] = useState('');
  const [text, setText] = useState<Record<string, string>>({});
  // the dice are kept as text so that a die rolled on the table can be typed in
  const [energyDie, setEnergyDie] = useState('');
  const [flashbackDie, setFlashbackDie] = useState('');
  const [items, setItems] = useState<ObscureChoice['items']>([]);
  const [own, setOwn] = useState<Record<string, { name: string; mod: string }>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const num = (v: string): number => (v.trim() === '' ? NaN : Number(v));
  const choice: ObscureChoice = { energyDie: num(energyDie), flashbackDie: num(flashbackDie), items };
  const problems = obscureProblems(template, choice);
  const energyOk = !problems.includes('energy_die') && !problems.includes('flashback_die');
  const ready: Record<Step, boolean> = { story: name.trim() !== '', energy: energyOk, gear: problems.length === 0 };
  const at = STEPS.indexOf(step);
  const stepLabel = (s: Step) => t(`ob.step.${s}` as const);

  function roll(sides: number, set: (v: string) => void) {
    set(String(rng.int(1, sides)));
  }

  /** A suggested item of a category with a supply (a battery, the shots of a camera, the flares) gets it rolled at once; a typed one is rolled on request. */
  const built = (category: string, itemName: string, mod?: number, itemId?: string): ObscureChoice['items'][number] => {
    const dice = itemId ? obscureSupplyDice(template, category, itemId) : undefined;
    return { category, name: itemName.trim(), ...(mod !== undefined ? { mod } : {}), ...(dice ? { supply: rollSupply(dice, rng), supplyDice: dice } : {}) };
  };
  const addItem = (category: string, itemName: string, mod?: number, itemId?: string) => {
    if (items.length >= c.startItems || itemName.trim() === '') return;
    setItems([...items, built(category, itemName, mod, itemId)]);
  };
  /** The book lets the player roll for the equipment: a die for the left column of each table and one for the right (p. 16), so two items per table. */
  const groups = obscureEquipmentGroups(template);
  const rollGroup = (group: string) => {
    if (items.length + 2 > c.startItems) return;
    const got = obscureEquipmentRoll(template, group, rng.int(1, 6), rng.int(1, 6));
    setItems([...items, ...got.map((g) => built(g.category, L(`creation.eq.${g.itemId}`), g.mod, g.itemId))]);
  };
  const setSupply = (index: number, supply: number | undefined, supplyDice?: string) =>
    setItems(
      items.map((it, j) => {
        if (j !== index) return it;
        const { supply: _s, supplyDice: _d, ...rest } = it;
        return supply === undefined ? rest : { ...rest, supply, ...(supplyDice ? { supplyDice } : {}) };
      }),
    );

  async function create() {
    if (problems.length > 0 || busy) return;
    setBusy(true);
    setError(null);
    let id: string | null = null;
    try {
      const r = await api<{ character: { id: string } }>('POST', '/api/characters', { templateId: template.id });
      id = r.character.id;
      const values = obscureValues(template, choice, { name, occupation, age: age.trim() === '' ? undefined : Number(age), phobia, text });
      await api('PUT', `/api/characters/${id}`, { values });
      await openNewCard(id);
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
    if (occupation.trim()) summary.push({ label: L(c.fields.occupation), value: occupation.trim() });
    if (phobia.trim()) summary.push({ label: L(c.fields.phobia), value: phobia.trim() });
  }
  if (at >= 2) {
    summary.push({ label: t('ob.sum.energy'), value: t('ob.energy.result', { pe: obscureEnergy(template, choice.energyDie), fb: choice.flashbackDie }) });
  }

  const dieField = (sides: number, value: string, set: (v: string) => void, name: string, label: string) => (
    <div className="wiz-die">
      <label className="form-field inline">
        <span>{label}</span>
        <input type="number" name={name} min={1} max={sides} inputMode="numeric" value={value} onChange={(e) => set(e.target.value)} />
      </label>
      <button type="button" className="btn sm" name={`${name}-roll`} onClick={() => roll(sides, set)}>
        🎲 {t('ob.energy.roll')}
      </button>
    </div>
  );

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

      {step === 'story' && (
        <div data-step="story">
          <p className="muted small">{t('ob.story.hint', { page: c.page })}</p>
          <label className="form-field">
            <span>{L(c.fields.name)}</span>
            <input type="text" name="wiz-name" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="form-field">
            <span>{L(c.fields.occupation)}</span>
            <input type="text" name="wiz-occupation" maxLength={200} value={occupation} onChange={(e) => setOccupation(e.target.value)} />
          </label>
          <label className="form-field">
            <span>{L(c.fields.age)}</span>
            <input type="number" name="wiz-age" min={0} max={120} inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value)} />
          </label>
          <label className="form-field">
            <span>
              {L(c.fields.phobia)} <Hint text={t('ob.phobia.tip')} />
            </span>
            <input type="text" name="wiz-phobia" maxLength={200} value={phobia} onChange={(e) => setPhobia(e.target.value)} />
          </label>
          {c.text.map((id) => (
            <label key={id} className="form-field">
              <span>{L(id)}</span>
              <textarea name={`wiz-${id}`} rows={2} maxLength={5000} value={text[id] ?? ''} onChange={(e) => setText({ ...text, [id]: e.target.value })} />
            </label>
          ))}
        </div>
      )}

      {step === 'energy' && (
        <div data-step="energy">
          <p className="muted small">{t('ob.energy.hint', { base: c.energy.base, die: c.energy.die, fb: c.flashbacks.die, page: c.page })}</p>
          {dieField(c.energy.die, energyDie, setEnergyDie, 'wiz-energy', t('ob.energy.die', { sides: c.energy.die, base: c.energy.base }))}
          {dieField(c.flashbacks.die, flashbackDie, setFlashbackDie, 'wiz-flashbacks', t('ob.flashbacks.die', { sides: c.flashbacks.die }))}
          {energyOk && (
            <p className="wiz-left ok" role="status" data-energy-result>
              {t('ob.energy.result', { pe: obscureEnergy(template, choice.energyDie), fb: choice.flashbackDie })}
            </p>
          )}
        </div>
      )}

      {step === 'gear' && (
        <div data-step="gear">
          <p className="muted small">{t('ob.gear.hint', { n: c.startItems, page: c.page + 1 })}</p>
          <p className={`wiz-left${items.length === c.startItems ? ' ok' : ''}`} data-left={c.startItems - items.length} role="status">
            {t('ob.gear.count', { n: items.length, max: c.startItems })}
          </p>
          {items.length > 0 && (
            <ul className="wiz-rows wiz-picked" aria-label={t('ob.gear.picked')}>
              {items.map((it, i) => (
                <li key={`${it.category}-${it.name}-${i}`} data-picked={it.name}>
                  <span className="wiz-name">
                    {it.name}
                    {it.mod !== undefined && <small className="wiz-key"> {it.mod > 0 ? `+${it.mod}` : it.mod}</small>}
                    <small className="muted"> · {L(`section.${it.category}`)}</small>
                  </span>
                  {c.equipment.find((e) => e.id === it.category)?.supply && (it.supply !== undefined || it.supplyDice !== undefined || obscureSupplyDice(template, it.category) !== undefined) && (
                    <span className="wiz-supply">
                      <input
                        type="number"
                        name={`wiz-supply-${i}`}
                        aria-label={t('ob.gear.supply', { name: it.name })}
                        min={1}
                        max={12}
                        value={it.supply ?? ''}
                        onChange={(e) => setSupply(i, e.target.value === '' ? undefined : Math.max(1, Math.min(12, Math.round(Number(e.target.value)))), it.supplyDice)}
                      />
                      {obscureSupplyDice(template, it.category, undefined) !== undefined || it.supplyDice ? (
                        <button
                          type="button"
                          className="rollbtn"
                          name={`wiz-supply-roll-${i}`}
                          title={t('ob.gear.supplyRoll', { dice: it.supplyDice ?? obscureSupplyDice(template, it.category, undefined)! })}
                          aria-label={t('ob.gear.supplyRoll', { dice: it.supplyDice ?? obscureSupplyDice(template, it.category, undefined)! })}
                          onClick={() => {
                            const dice = it.supplyDice ?? obscureSupplyDice(template, it.category, undefined)!;
                            setSupply(i, rollSupply(dice, rng), dice);
                          }}
                        >
                          🎲
                        </button>
                      ) : null}
                    </span>
                  )}
                  <button type="button" className="btn sm" aria-label={t('ob.gear.remove', { name: it.name })} onClick={() => setItems(items.filter((_, j) => j !== i))}>
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="wiz-group" data-rolls>
            <h3>{t('ob.gear.rollTitle')}</h3>
            <div className="wiz-chips">
              {groups.map((g) => (
                <button key={g} type="button" className="chip" name={`wiz-roll-${g}`} disabled={items.length + 2 > c.startItems} title={t('ob.gear.rollGroup', { group: L(`creation.group.${g}`) })} onClick={() => rollGroup(g)}>
                  🎲 {L(`creation.group.${g}`)}
                </button>
              ))}
            </div>
            {groups.map((g) => (labels[`creation.group.${g}.note`] ? <small key={g} className="muted">{L(`creation.group.${g}.note`)}</small> : null))}
          </div>
          {c.equipment.map((cat) => {
            const typed = own[cat.id] ?? { name: '', mod: '' };
            return (
              <div key={cat.id} className="wiz-group" data-category={cat.id}>
                <h3>{L(`section.${cat.id}`)}</h3>
                <div className="wiz-chips">
                  {cat.items.map((it) => {
                    const itemName = L(`creation.eq.${it.id}`);
                    return (
                      <button key={it.id} type="button" className="chip" data-item={it.id} disabled={items.length >= c.startItems} onClick={() => addItem(cat.id, itemName, it.mod, it.id)}>
                        + {itemName}
                        {it.mod !== undefined && ` ${it.mod > 0 ? `+${it.mod}` : it.mod}`}
                        {it.supply !== undefined && ` (${it.supply})`}
                      </button>
                    );
                  })}
                </div>
                <div className="wiz-own">
                  <input
                    type="text"
                    name={`wiz-own-${cat.id}`}
                    aria-label={t('ob.gear.own')}
                    placeholder={t('ob.gear.own')}
                    maxLength={200}
                    value={typed.name}
                    onChange={(e) => setOwn({ ...own, [cat.id]: { ...typed, name: e.target.value } })}
                  />
                  {cat.mod && (
                    <input
                      type="number"
                      name={`wiz-own-mod-${cat.id}`}
                      aria-label={t('ob.gear.modifier')}
                      placeholder={t('ob.gear.modifier')}
                      min={-5}
                      max={5}
                      value={typed.mod}
                      onChange={(e) => setOwn({ ...own, [cat.id]: { ...typed, mod: e.target.value } })}
                    />
                  )}
                  <button
                    type="button"
                    className="btn sm"
                    name={`wiz-own-add-${cat.id}`}
                    disabled={typed.name.trim() === '' || items.length >= c.startItems}
                    onClick={() => {
                      addItem(cat.id, typed.name, cat.mod && typed.mod.trim() !== '' ? Math.max(-5, Math.min(5, Math.round(Number(typed.mod)))) : undefined);
                      setOwn({ ...own, [cat.id]: { name: '', mod: '' } });
                    }}
                  >
                    {t('ob.gear.add')}
                  </button>
                </div>
              </div>
            );
          })}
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
