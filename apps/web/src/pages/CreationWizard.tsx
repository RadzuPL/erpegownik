import { useMemo, useState } from 'react';
import { attributeBudget, creationLayout, creationProblems, creationValues, skillCap, yearZeroCreation, type CreationChoice } from '@chronomancer/engine';
import { api, ApiError, type LoadedTemplate } from '../api';
import { useI18n } from '../i18n';
import { openNewCard } from '../new-card';

type Step = 'type' | 'attributes' | 'skills' | 'story';
const STEPS: Step[] = ['type', 'attributes', 'skills', 'story'];

/**
 * The creation wizard of the Year Zero sheets (Tajemnice Pętli, Tajemnice Powodzi): a Type, the age and the Attributes, the skills, then the
 * short texts. Every number comes from the sheet's template (`creation`) and the arithmetic from the engine (`creation.ts`), so the book's
 * rules are checked once, in tests. It makes a blank card and saves the chosen values into it; the sheet itself is unchanged.
 */
export function CreationWizard({ loaded, onCancel }: { loaded: LoadedTemplate; onCancel(): void }) {
  const { t, err, lang } = useI18n();
  const template = loaded.template;
  const c = yearZeroCreation(template)!;
  const labels = loaded.labels[lang] ?? {};
  const L = (key: string) => labels[key] ?? key;
  const layout = useMemo(() => creationLayout(template), [template]);

  const [step, setStep] = useState<Step>('type');
  const [type, setType] = useState('');
  const [age, setAge] = useState(c.age.min);
  const [attributes, setAttributes] = useState<Record<string, number>>(() => Object.fromEntries(layout.attributes.map((id) => [id, c.attributeMin])));
  const [skills, setSkills] = useState<Record<string, number>>({});
  const [name, setName] = useState('');
  const [item, setItem] = useState('');
  const [ownItem, setOwnItem] = useState(false);
  const [text, setText] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const choice: CreationChoice = { type, age, attributes, skills };
  const problems = creationProblems(template, choice);
  const picked = c.types.find((x) => x.id === type);
  const attrSpent = layout.attributes.reduce((n, id) => n + (attributes[id] ?? 0), 0);
  const attrLeft = attributeBudget(template, age) - attrSpent;
  const skillSpent = layout.skills.reduce((n, s) => n + (skills[s.id] ?? 0), 0);
  const skillLeft = c.skillPoints - skillSpent;

  const ready: Record<Step, boolean> = {
    type: Boolean(picked),
    attributes: !problems.some((p) => p === 'age' || p === 'attribute_range' || p === 'attribute_points'),
    skills: !problems.some((p) => p === 'skill_range' || p === 'skill_points'),
    story: problems.length === 0,
  };
  const at = STEPS.indexOf(step);

  function pickType(id: string) {
    setType(id);
    setSkills({}); // the key skills (and so the caps) belong to the Type
    setItem('');
    setOwnItem(false);
  }

  function setAgeTo(n: number) {
    setAge(n);
  }

  async function create() {
    if (problems.length > 0 || busy) return;
    setBusy(true);
    setError(null);
    let id: string | null = null;
    try {
      const r = await api<{ character: { id: string } }>('POST', '/api/characters', { templateId: template.id });
      id = r.character.id;
      const values = creationValues(template, choice, { name, typeLabel: L(`creation.type.${type}`), item, text });
      await api('PUT', `/api/characters/${id}`, { values });
      await openNewCard(id);
    } catch (e) {
      // no half-made card is left behind
      if (id) await api('DELETE', `/api/characters/${id}`).catch(() => undefined);
      setError(err(e instanceof ApiError ? e.code : 'default'));
      setBusy(false);
    }
  }

  const stepLabel = (s: Step) => t(`wiz.step.${s}` as const);

  // what the steps before the open one chose
  const summary: SummaryRow[] = [];
  if (picked) summary.push({ label: stepLabel('type'), value: L(`creation.type.${picked.id}`) });
  if (at >= 2) {
    summary.push({ label: L(c.fields.age), value: String(age) });
    summary.push({ label: t('wiz.sum.attributes'), value: listed(layout.attributes.map((id) => [L(id), attributes[id] ?? c.attributeMin])) });
  }
  if (at >= 3) {
    const given = layout.skills.filter((s) => (skills[s.id] ?? 0) > 0);
    summary.push({ label: t('wiz.sum.skills'), value: given.length > 0 ? listed(given.map((s) => [L(s.id), skills[s.id]!])) : t('wiz.sum.none') });
  }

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

      {step === 'type' && (
        <div data-step="type">
          <p className="muted small">{t('wiz.type.hint', { page: c.page })}</p>
          <ul className="wiz-types">
            {c.types.map((ty) => (
              <li key={ty.id}>
                <button type="button" className={`wiz-type${ty.id === type ? ' on' : ''}`} data-type={ty.id} aria-pressed={ty.id === type} onClick={() => pickType(ty.id)}>
                  <strong>{L(`creation.type.${ty.id}`)}</strong>
                  <small>{t('wiz.type.keys', { skills: ty.keySkills.map((k) => L(k)).join(', ') })}</small>
                  <small className="muted">{t('wiz.type.page', { page: ty.page })}</small>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {step === 'attributes' && (
        <div data-step="attributes">
          <label className="form-field inline">
            <span>{L(c.fields.age)}</span>
            <select name="wiz-age" value={age} onChange={(e) => setAgeTo(Number(e.target.value))}>
              {Array.from({ length: c.age.max - c.age.min + 1 }, (_, i) => c.age.min + i).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <p className="muted small">
            {c.attributePoints === 'age'
              ? t('wiz.attr.hintAge', { min: c.attributeMin, max: c.attributeMax, page: c.page })
              : t('wiz.attr.hintFixed', { n: c.attributePoints, min: c.attributeMin, max: c.attributeMax, page: c.page })}
          </p>
          <ul className="wiz-rows">
            {layout.attributes.map((id) => (
              <li key={id}>
                <span className="wiz-name">{L(id)}</span>
                <Counter
                  name={L(id)}
                  value={attributes[id] ?? c.attributeMin}
                  min={c.attributeMin}
                  max={c.attributeMax}
                  canRaise={attrLeft > 0}
                  onChange={(n) => setAttributes({ ...attributes, [id]: n })}
                />
              </li>
            ))}
          </ul>
          <p className={`wiz-left${attrLeft === 0 ? ' ok' : ''}`} data-left={attrLeft} role="status">
            {attrLeft >= 0 ? t('wiz.left', { n: attrLeft }) : t('wiz.over', { n: -attrLeft })}
          </p>
        </div>
      )}

      {step === 'skills' && (
        <div data-step="skills">
          <p className="muted small">{t('wiz.skills.hint', { n: c.skillPoints, key: c.keySkillMax, other: c.otherSkillMax, page: c.page })}</p>
          {layout.attributes.map((a) => (
            <div key={a} className="wiz-group">
              <h3>{L(a)}</h3>
              <ul className="wiz-rows">
                {layout.skills
                  .filter((s) => s.attribute === a)
                  .map((s) => {
                    const cap = skillCap(template, type, s.id);
                    const key = picked?.keySkills.includes(s.id) ?? false;
                    return (
                      <li key={s.id} data-skill={s.id}>
                        <span className="wiz-name">
                          {L(s.id)} {key && <small className="wiz-key">★ {t('wiz.key')}</small>}
                        </span>
                        <Counter name={L(s.id)} value={skills[s.id] ?? 0} min={0} max={cap} canRaise={skillLeft > 0} onChange={(n) => setSkills({ ...skills, [s.id]: n })} />
                      </li>
                    );
                  })}
              </ul>
            </div>
          ))}
          <p className={`wiz-left${skillLeft === 0 ? ' ok' : ''}`} data-left={skillLeft} role="status">
            {skillLeft >= 0 ? t('wiz.left', { n: skillLeft }) : t('wiz.over', { n: -skillLeft })}
          </p>
        </div>
      )}

      {step === 'story' && picked && (
        <div data-step="story">
          <p className="muted small">{t('wiz.story.hint', { page: picked.page })}</p>
          <label className="form-field">
            <span>{L(c.fields.name)}</span>
            <input type="text" name="wiz-name" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <fieldset className="wiz-items">
            <legend>{L(c.fields.item)}</legend>
            {picked.items.map((it) => (
              <label key={it} className="wiz-radio">
                <input
                  type="radio"
                  name="wiz-item"
                  checked={!ownItem && item === L(`creation.item.${it}`)}
                  onChange={() => {
                    setOwnItem(false);
                    setItem(L(`creation.item.${it}`));
                  }}
                />
                {L(`creation.item.${it}`)}
              </label>
            ))}
            <label className="wiz-radio">
              <input type="radio" name="wiz-item" checked={ownItem} onChange={() => (setOwnItem(true), setItem(''))} />
              {t('wiz.item.own')}
            </label>
            {ownItem && <input type="text" name="wiz-item-own" maxLength={200} aria-label={t('wiz.item.own')} value={item} onChange={(e) => setItem(e.target.value)} />}
          </fieldset>
          {c.text.map((id) => {
            const field = template.sections.flatMap((s) => s.fields).find((f) => f.id === id);
            return (
              <label key={id} className="form-field">
                <span>{L(id)}</span>
                {field?.type === 'textarea' ? (
                  <textarea name={`wiz-${id}`} rows={2} maxLength={5000} value={text[id] ?? ''} onChange={(e) => setText({ ...text, [id]: e.target.value })} />
                ) : (
                  <input type="text" name={`wiz-${id}`} maxLength={500} value={text[id] ?? ''} onChange={(e) => setText({ ...text, [id]: e.target.value })} />
                )}
              </label>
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
          <button type="button" className="btn primary" name="wiz-create" disabled={!ready.story || busy} onClick={() => void create()}>
            {t('wiz.create')}
          </button>
        )}
      </div>
    </section>
  );
}

/** One line of the summary of the earlier steps. */
export interface SummaryRow {
  label: string;
  value: string;
}

/** The names of the things that have a number, as `Name 3 · Name 2` (what the earlier steps of a wizard chose). */
export const listed = (items: Array<[string, number]>): string => items.map(([name, n]) => `${name} ${n}`).join(' · ');

/** A short summary of what the earlier steps chose, above the step that is open: the person does not have to go back to check it. */
export function WizardSummary({ rows }: { rows: SummaryRow[] }) {
  const { t } = useI18n();
  if (rows.length === 0) return null;
  return (
    <dl className="wiz-summary" data-wiz-summary aria-label={t('wiz.sum')}>
      {rows.map((r) => (
        <div key={r.label}>
          <dt>{r.label}</dt>
          <dd>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A number with − and + buttons, kept between `min` and `max`; the plus is off when there are no points left to give. */
export function Counter({ name, value, min, max, canRaise, onChange }: { name: string; value: number; min: number; max: number; canRaise: boolean; onChange(n: number): void }) {
  const { t } = useI18n();
  return (
    <span className="stepper">
      <button type="button" className="btn sm" aria-label={t('wiz.less', { name })} disabled={value <= min} onClick={() => onChange(value - 1)}>
        −
      </button>
      <output className="stepper-value" aria-live="polite">
        {value}
      </output>
      <button type="button" className="btn sm" aria-label={t('wiz.more', { name })} disabled={value >= max || !canRaise} onClick={() => onChange(value + 1)}>
        +
      </button>
    </span>
  );
}
