import { useMemo, useState } from 'react';
import {
  archetypeAttributeBudget,
  archetypeAttributeCap,
  archetypeCreation,
  archetypeProblems,
  archetypeSkillBudget,
  archetypeSkillCap,
  archetypeValues,
  creationLayout,
  type ArchetypeChoice,
} from '@chronomancer/engine';
import { api, ApiError, type LoadedTemplate } from '../api';
import { useI18n } from '../i18n';
import { navigate } from '../router';
import { Hint } from '../ui';
import { Counter, listed, WizardSummary, type SummaryRow } from './CreationWizard';

type Step = 'archetype' | 'attributes' | 'skills' | 'story';
const STEPS: Step[] = ['archetype', 'attributes', 'skills', 'story'];

/**
 * The creation wizard of a sheet built on archetypes and age groups (Vaesen. Mityczne istoty, printed pp. 17-35): an archetype, the age group and
 * the Attributes, the skills together with the Resources, then the talent, the name and the short texts. The numbers come from the template
 * (`creation`, kind `archetype`) and the arithmetic from the engine (`creation.ts`), so the book's rules are checked once, in tests. It makes a
 * blank card and saves the chosen values into it; the sheet itself is unchanged.
 */
export function ArchetypeWizard({ loaded, onCancel }: { loaded: LoadedTemplate; onCancel(): void }) {
  const { t, err, lang } = useI18n();
  const template = loaded.template;
  const c = archetypeCreation(template)!;
  const labels = loaded.labels[lang] ?? {};
  const L = (key: string) => labels[key] ?? key;
  /** The explanation of a field of the sheet (the same text as its tooltip there), as a bubble next to the name. */
  const tip = (id: string) => (labels[`${id}.desc`] ? <Hint text={labels[`${id}.desc`]!} /> : null);
  const layout = useMemo(() => creationLayout(template), [template]);
  const fresh = () => Object.fromEntries(layout.attributes.map((id) => [id, c.attributeMin]));

  const [step, setStep] = useState<Step>('archetype');
  const [archetype, setArchetype] = useState('');
  const [age, setAge] = useState(c.ages[0]!.id);
  const [attributes, setAttributes] = useState<Record<string, number>>(fresh);
  const [skills, setSkills] = useState<Record<string, number>>({});
  const [resources, setResources] = useState(0);
  // the field's own label may lean on its section's title (Vaesen: "Value" under Resources); `<id>.alone` is its name standing alone
  const resName = L(`${c.fields.resources}.alone`) !== `${c.fields.resources}.alone` ? L(`${c.fields.resources}.alone`) : L(c.fields.resources);
  const [talent, setTalent] = useState('');
  const [name, setName] = useState('');
  const [text, setText] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const picked = c.archetypes.find((a) => a.id === archetype);
  const choice: ArchetypeChoice = { archetype, age, attributes, skills, resources };
  const problems = archetypeProblems(template, choice);
  const attrLeft = archetypeAttributeBudget(template, age) - layout.attributes.reduce((n, id) => n + (attributes[id] ?? 0), 0);
  const skillLeft = archetypeSkillBudget(template, age) - layout.skills.reduce((n, s) => n + (skills[s.id] ?? 0), 0) - (picked ? resources - picked.resources.min : 0);

  const ready: Record<Step, boolean> = {
    archetype: Boolean(picked),
    attributes: !problems.some((p) => p === 'age' || p === 'attribute_range' || p === 'attribute_points'),
    skills: !problems.some((p) => p === 'skill_range' || p === 'skill_points' || p === 'resources_range'),
    story: problems.length === 0 && talent !== '',
  };
  const at = STEPS.indexOf(step);

  function pickArchetype(id: string) {
    setArchetype(id);
    setAttributes(fresh());
    setSkills({}); // the best Attribute and the best skill (and so the caps) belong to the archetype
    setResources(c.archetypes.find((a) => a.id === id)?.resources.min ?? 0);
    setTalent('');
  }

  function pickAge(id: string) {
    setAge(id);
    setAttributes(fresh()); // the points to spread are not the same
    setSkills({});
    if (picked) setResources(picked.resources.min);
  }

  async function create() {
    if (problems.length > 0 || !talent || busy) return;
    setBusy(true);
    setError(null);
    let id: string | null = null;
    try {
      const r = await api<{ character: { id: string } }>('POST', '/api/characters', { templateId: template.id });
      id = r.character.id;
      const values = archetypeValues(template, choice, { name, archetypeLabel: L(`creation.archetype.${archetype}`), ageLabel: L(`creation.age.${age}`), talent: L(`creation.talent.${talent}`), talentDesc: L(`creation.talent.${talent}.desc`) !== `creation.talent.${talent}.desc` ? L(`creation.talent.${talent}.desc`) : undefined, text });
      await api('PUT', `/api/characters/${id}`, { values });
      navigate(`/c/${id}`, true);
    } catch (e) {
      // no half-made card is left behind
      if (id) await api('DELETE', `/api/characters/${id}`).catch(() => undefined);
      setError(err(e instanceof ApiError ? e.code : 'default'));
      setBusy(false);
    }
  }

  const stepLabel = (s: Step) => (s === 'archetype' ? t('wiz.step.archetype') : s === 'skills' ? t('wiz.step.skillsRes') : t(`wiz.step.${s}` as const));

  // what the steps before the open one chose
  const summary: SummaryRow[] = [];
  if (picked) summary.push({ label: t('wiz.step.archetype'), value: L(`creation.archetype.${picked.id}`) });
  if (at >= 2) {
    summary.push({ label: L(c.fields.age), value: L(`creation.age.${age}`) });
    summary.push({ label: t('wiz.sum.attributes'), value: listed(layout.attributes.map((id) => [L(id), attributes[id] ?? c.attributeMin])) });
  }
  if (at >= 3) {
    const given = layout.skills.filter((s) => (skills[s.id] ?? 0) > 0);
    summary.push({ label: t('wiz.sum.skills'), value: given.length > 0 ? listed(given.map((s) => [L(s.id), skills[s.id]!])) : t('wiz.sum.none') });
    summary.push({ label: resName, value: String(resources) });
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

      {step === 'archetype' && (
        <div data-step="archetype">
          <p className="muted small">{t('wiz.arch.hint')}</p>
          <ul className="wiz-types">
            {c.archetypes.map((a) => (
              <li key={a.id}>
                <button type="button" className={`wiz-type${a.id === archetype ? ' on' : ''}`} data-type={a.id} aria-pressed={a.id === archetype} onClick={() => pickArchetype(a.id)}>
                  <strong>{L(`creation.archetype.${a.id}`)}</strong>
                  <small>{t('wiz.arch.best', { attr: L(a.bestAttribute), skill: L(a.bestSkill) })}</small>
                  <small>{t('wiz.arch.res', { min: a.resources.min, max: a.resources.max })}</small>
                  <small>{t('wiz.arch.talents', { list: a.talents.map((id) => L(`creation.talent.${id}`)).join(', ') })}</small>
                  <small className="muted">{t('wiz.type.page', { page: a.page })}</small>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {step === 'attributes' && picked && (
        <div data-step="attributes">
          <label className="form-field inline">
            <span>
              {L(c.fields.age)} <Hint text={t('wiz.age.tip')} />
            </span>
            <select name="wiz-age" value={age} onChange={(e) => pickAge(e.target.value)}>
              {c.ages.map((a) => (
                <option key={a.id} value={a.id}>
                  {L(`creation.age.${a.id}`)}: {t('wiz.age.points', { a: a.attributePoints, s: a.skillPoints })}
                </option>
              ))}
            </select>
          </label>
          <p className="muted small">{t('wiz.attr2.hint', { n: archetypeAttributeBudget(template, age), min: c.attributeMin, max: c.attributeMax, best: c.bestAttributeMax, page: c.page })}</p>
          <ul className="wiz-rows">
            {layout.attributes.map((id) => (
              <li key={id} data-attribute={id}>
                <span className="wiz-name">
                  {L(id)} {tip(id)} {id === picked.bestAttribute && <small className="wiz-key">★ {t('wiz.best')}</small>}
                </span>
                <Counter
                  name={L(id)}
                  value={attributes[id] ?? c.attributeMin}
                  min={c.attributeMin}
                  max={archetypeAttributeCap(template, archetype, id)}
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

      {step === 'skills' && picked && (
        <div data-step="skills">
          <p className="muted small">
            {t('wiz.skills2.hint', { n: archetypeSkillBudget(template, age), max: c.skillMax, best: c.bestSkillMax, resMax: picked.resources.max })}
          </p>
          {layout.attributes.map((a) => (
            <div key={a} className="wiz-group">
              <h3>{L(a)}</h3>
              <ul className="wiz-rows">
                {layout.skills
                  .filter((s) => s.attribute === a)
                  .map((s) => (
                    <li key={s.id} data-skill={s.id}>
                      <span className="wiz-name">
                        {L(s.id)} {tip(s.id)} {s.id === picked.bestSkill && <small className="wiz-key">★ {t('wiz.best')}</small>}
                      </span>
                      <Counter name={L(s.id)} value={skills[s.id] ?? 0} min={0} max={archetypeSkillCap(template, archetype, s.id)} canRaise={skillLeft > 0} onChange={(n) => setSkills({ ...skills, [s.id]: n })} />
                    </li>
                  ))}
              </ul>
            </div>
          ))}
          <div className="wiz-group">
            <h3>
              {resName} {tip(c.fields.resources)}
            </h3>
            <ul className="wiz-rows">
              <li data-resources>
                <span className="wiz-name">{t('wiz.arch.res', { min: picked.resources.min, max: picked.resources.max })}</span>
                <Counter name={resName} value={resources} min={picked.resources.min} max={picked.resources.max} canRaise={skillLeft > 0} onChange={setResources} />
              </li>
            </ul>
          </div>
          <p className={`wiz-left${skillLeft === 0 ? ' ok' : ''}`} data-left={skillLeft} role="status">
            {skillLeft >= 0 ? t('wiz.left', { n: skillLeft }) : t('wiz.over', { n: -skillLeft })}
          </p>
        </div>
      )}

      {step === 'story' && picked && (
        <div data-step="story">
          <p className="muted small">{t('wiz.story2.hint', { page: picked.page })}</p>
          <label className="form-field">
            <span>{L(c.fields.name)}</span>
            <input type="text" name="wiz-name" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <fieldset className="wiz-items">
            <legend>
              {t('wiz.talent')} <Hint text={t('wiz.talent.tip')} />
            </legend>
            {picked.talents.map((id) => (
              <label key={id} className="wiz-radio">
                <input type="radio" name="wiz-talent" checked={talent === id} onChange={() => setTalent(id)} />
                <span>
                  <strong>{L(`creation.talent.${id}`)}</strong>
                  {L(`creation.talent.${id}.desc`) !== `creation.talent.${id}.desc` && <small className="wiz-desc">{L(`creation.talent.${id}.desc`)}</small>}
                </span>
              </label>
            ))}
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
