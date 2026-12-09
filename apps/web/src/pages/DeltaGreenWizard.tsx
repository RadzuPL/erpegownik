import { Fragment, useState } from 'react';
import {
  deltaGreenBonusPool,
  deltaGreenBonuses,
  deltaGreenCreation,
  deltaGreenLevels,
  deltaGreenProblems,
  deltaGreenSanity,
  deltaGreenSkills,
  deltaGreenStats,
  deltaGreenValues,
  emptyDeltaGreenChoice,
  type DeltaGreenChoice,
  type DeltaGreenProblem,
  type DeltaGreenSkill,
  type DeltaGreenSkillEntry,
} from '@chronomancer/engine';
import { api, ApiError, type LoadedTemplate } from '../api';
import { useI18n } from '../i18n';
import { navigate } from '../router';
import { Hint } from '../ui';
import { WizardSummary, type SummaryRow } from './CreationWizard';

type Step = 'agent' | 'stats' | 'skills' | 'bonus' | 'bonds' | 'past';
const STEPS: Step[] = ['agent', 'stats', 'skills', 'bonus', 'bonds', 'past'];

/** The problems that keep each step from going on. */
const BLOCKS: Record<Step, DeltaGreenProblem[]> = {
  agent: ['profession'],
  stats: ['stats'],
  skills: ['alt', 'spec', 'options'],
  bonus: ['bonus_left', 'bonus_cap'],
  bonds: ['bonds'],
  past: ['trauma', 'trauma_skills', 'trauma_bond'],
};

const rowId = (): string => {
  const a = new Uint32Array(2);
  crypto.getRandomValues(a);
  return Array.from(a, (n) => n.toString(36)).join('').slice(0, 12);
};

/**
 * The creation wizard of Delta Green (Polish starter *Dostęp ograniczony*, printed pp. 16-19): the profession, an array of statistics, the profession's
 * skills, eight bonuses of +20%, the Bonds and motivations, and the past of a veteran. The numbers come from the template (`creation`, kind
 * `deltagreen`) and the arithmetic from the engine (`deltagreen.ts`). It makes a blank card and saves the chosen values into it.
 */
export function DeltaGreenWizard({ loaded, onCancel }: { loaded: LoadedTemplate; onCancel(): void }) {
  const { t, err, lang } = useI18n();
  const template = loaded.template;
  const c = deltaGreenCreation(template)!;
  const labels = loaded.labels[lang] ?? {};
  const L = (key: string) => labels[key] ?? key;
  /** A label with the number of its box on the paper sheet in front, when the sheet numbers it. */
  const N = (role: string, text: string) => (c.numbers?.[role] ? `${c.numbers[role]}. ${text}` : text);
  const tip = (key: string | undefined) => (key && labels[`${key}.desc`] ? <Hint text={labels[`${key}.desc`]!} /> : null);

  const [step, setStep] = useState<Step>('agent');
  const [choice, setChoice] = useState<DeltaGreenChoice>(emptyDeltaGreenChoice);
  const [text, setText] = useState({ name: '', employer: '', nationality: '', sex: '', age: '', motivations: '' });
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [newKind, setNewKind] = useState(c.languageKind);
  const [newName, setNewName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (patch: Partial<DeltaGreenChoice>) => setChoice((ch) => ({ ...ch, ...patch }));
  const profession = c.professions.find((p) => p.id === choice.profession);
  const problems = deltaGreenProblems(template, choice);
  const at = STEPS.indexOf(step);
  const ready = (s: Step) => (s === 'agent' ? text.name.trim() !== '' && !!profession : !problems.some((p) => BLOCKS[s].includes(p)));

  const skills = deltaGreenSkills(template, choice);
  const bonus = deltaGreenBonuses(template, choice);
  const levels = deltaGreenLevels(template, choice);
  const kindLabel = (kind: string) => L(`${c.fields.extraSkills}.prefix.${kind}`);
  const specText = (s: { id?: string; text?: string } | undefined) => (s?.id ? L(`creation.spec.${s.id}`) : (s?.text ?? ''));
  const skillName = (s: DeltaGreenSkill) => {
    const base = s.field ? L(s.field) : kindLabel(s.kind!);
    const spec = specText(s.spec);
    return spec ? `${base} (${spec})` : base;
  };
  const entryName = (e: DeltaGreenSkillEntry, typed?: string) => {
    const base = e.skill === c.languageKind ? kindLabel(c.languageKind) : L(e.skill);
    const spec = e.spec ? L(`creation.spec.${e.spec}`) : typed?.trim();
    return spec ? `${base} (${spec})` : base;
  };
  const sorted = [...skills].sort((a, b) => skillName(a).localeCompare(skillName(b), lang));

  function pickProfession(id: string) {
    // the profession decides the skills, the options and the number of Bonds: what was chosen for another one goes
    const p = c.professions.find((x) => x.id === id)!;
    setChoice((ch) => ({ ...ch, profession: id, alts: {}, specs: {}, options: [], bonuses: [], traumaSkills: [], dropBond: undefined, bonds: Array.from({ length: p.bonds }, (_, i) => ch.bonds[i] ?? '') }));
  }

  function pickArray(i: number) {
    set({ array: i, stats: {} });
  }

  /** The values of the array not given to a statistic yet, as many times as they are in it. */
  const arr = c.arrays[choice.array] ?? [];
  const freeFor = (stat: string): number[] => {
    const left = [...arr];
    for (const s of c.statistics) {
      if (s === stat || choice.stats[s] === undefined) continue;
      const i = left.indexOf(choice.stats[s]!);
      if (i >= 0) left.splice(i, 1);
    }
    return [...new Set(left)].sort((a, b) => b - a);
  };

  async function create() {
    if (problems.length > 0 || busy) return;
    setBusy(true);
    setError(null);
    let id: string | null = null;
    try {
      const r = await api<{ character: { id: string } }>('POST', '/api/characters', { templateId: template.id });
      id = r.character.id;
      const values = deltaGreenValues(template, choice, {
        ...text,
        professionName: profession ? L(`creation.profession.${profession.id}`) : '',
        specText: (s) => L(`creation.spec.${s}`),
        disorderText: L('creation.disorder'),
        rowId,
        notes,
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
  // each row is named like the step it comes from
  const stepLabel = (s: Step) => `${STEPS.indexOf(s) + 1}. ${t(`dgw.step.${s}` as const)}`;
  if (at >= 1 && profession) summary.push({ label: stepLabel('agent'), value: `${text.name.trim()} · ${L(`creation.profession.${profession.id}`)}` });
  if (at >= 2) summary.push({ label: stepLabel('stats'), value: c.statistics.map((s) => `${L(s)} ${choice.stats[s] ?? '–'}`).join(' · ') });
  if (at >= 3 && profession) {
    // what was chosen in the skills step: the alternatives, the named specialisations and the options
    const picked: string[] = [];
    profession.skills.forEach((e, i) => {
      if (e.alt) {
        const a = e.alt[choice.alts[i] ?? -1];
        if (a) picked.push(`${entryName(a)} ${e.value}%`);
      } else if (e.pick) picked.push(`${entryName(e, choice.specs[`p${i}`])} ${e.value}%`);
    });
    for (const i of choice.options) {
      const o = profession.options[i];
      if (o) picked.push(`${entryName(o, choice.specs[`o${i}`])} ${o.value}%`);
    }
    if (picked.length > 0) summary.push({ label: stepLabel('skills'), value: picked.join(' · ') });
  }
  if (at >= 4) {
    const raised = Object.entries(bonus.added).map(([k, n]) => `${skillName(skills.find((s) => s.key === k)!)} +${n}`);
    summary.push({ label: stepLabel('bonus'), value: raised.join(' · ') });
  }
  if (at >= 5) summary.push({ label: stepLabel('bonds'), value: choice.bonds.map((b) => b.trim()).join(' · ') });

  const sb = deltaGreenSanity(template, choice);
  const statsNow = deltaGreenStats(template, choice);
  const trauma = c.traumas.find((x) => x.id === choice.trauma);

  return (
    <section className="panel form wizard" aria-label={t('wiz.title')}>
      <h2>{t('wiz.title')}</h2>
      <ol className="wiz-steps" aria-label={t('wiz.steps')}>
        {STEPS.map((s, i) => (
          <li key={s} className={s === step ? 'on' : i < at ? 'done' : ''} aria-current={s === step ? 'step' : undefined}>
            {i + 1}. {t(`dgw.step.${s}` as const)}
          </li>
        ))}
      </ol>

      {at > 0 && <WizardSummary rows={summary} />}

      {step === 'agent' && (
        <div data-step="agent">
          <p className="muted small">{t('dgw.agent.hint', { page: c.page })}</p>
          <label className="form-field">
            <span>{N('name', L(c.fields.name))}</span>
            <input type="text" name="wiz-name" maxLength={200} value={text.name} onChange={(e) => setText({ ...text, name: e.target.value })} />
          </label>
          <h3 className="wiz-group-title">{N('profession', t('dgw.profession'))}</h3>
          <ul className="wiz-types">
            {c.professions.map((p) => (
              <li key={p.id}>
                <button type="button" className={`wiz-type${p.id === choice.profession ? ' on' : ''}`} data-type={p.id} aria-pressed={p.id === choice.profession} onClick={() => pickProfession(p.id)}>
                  <strong>{L(`creation.profession.${p.id}`)}</strong>
                  <small className="muted">{t('dgw.profession.bonds', { n: p.bonds })}</small>
                </button>
              </li>
            ))}
          </ul>
          {(['employer', 'nationality', 'sex', 'age'] as const).map((k) => (
            <label key={k} className="form-field">
              <span>{N(k, L(c.fields[k]))}</span>
              <input type="text" name={`wiz-${k}`} maxLength={200} value={text[k]} onChange={(e) => setText({ ...text, [k]: e.target.value })} />
            </label>
          ))}
        </div>
      )}

      {step === 'stats' && (
        <div data-step="stats">
          <p className="muted small">{t('dgw.stats.hint', { page: c.page })}</p>
          <fieldset className="wiz-items">
            <legend>{N('statistics', t('dgw.stats.array'))}</legend>
            {c.arrays.map((a, i) => (
              <label key={i} className="wiz-radio">
                <input type="radio" name="wiz-array" value={i} checked={choice.array === i} onChange={() => pickArray(i)} />
                <span>{a.join(' · ')}</span>
              </label>
            ))}
          </fieldset>
          <ul className="wiz-rows">
            {c.statistics.map((s) => {
              const v = choice.stats[s];
              return (
                <li key={s} data-stat={s}>
                  <span className="wiz-name">
                    {L(`${s}.full`)} ({L(s)})
                    {v !== undefined && <small className="muted"> · ×5 = {v * 5}%</small>}
                  </span>
                  <select
                    name={`wiz-stat-${s}`}
                    aria-label={L(`${s}.full`)}
                    value={v ?? ''}
                    onChange={(e) => {
                      const next = { ...choice.stats };
                      if (e.target.value === '') delete next[s];
                      else next[s] = Number(e.target.value);
                      set({ stats: next });
                    }}
                  >
                    <option value="">–</option>
                    {freeFor(s).map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                  {v !== undefined && (v < 9 || v > 12) && (
                    <input type="text" name={`wiz-note-${s}`} maxLength={200} aria-label={t('dgw.stats.note', { stat: L(`${s}.full`) })} placeholder={t('dgw.stats.notePh')} value={notes[`${s}_note`] ?? ''} onChange={(e) => setNotes({ ...notes, [`${s}_note`]: e.target.value })} />
                  )}
                </li>
              );
            })}
          </ul>
          {choice.stats[c.fields.pow] !== undefined && choice.stats.str !== undefined && choice.stats.con !== undefined && (
            <p className="wiz-left ok" role="status" data-derived>
              {c.numbers?.derived ? `${c.numbers.derived}. ` : ''}
              {t('dgw.stats.derived', {
                hp: Math.ceil((choice.stats.str + choice.stats.con) / 2),
                wp: choice.stats[c.fields.pow]!,
                san: choice.stats[c.fields.pow]! * 5,
                bp: choice.stats[c.fields.pow]! * 4,
              })}
            </p>
          )}
        </div>
      )}

      {step === 'skills' && profession && (
        <div data-step="skills">
          <p className="muted small">{t('dgw.skills.hint', { page: c.page + 1 })}</p>
          <ul className="wiz-rows">
            {profession.skills.map((e, i) =>
              e.alt ? (
                <li key={i} data-entry={i}>
                  <span className="wiz-name">
                    {e.alt.map((a, j) => (
                      <Fragment key={j}>
                        <label className="wiz-radio inline">
                          <input type="radio" name={`wiz-alt-${i}`} checked={(choice.alts[i] ?? -1) === j} onChange={() => set({ alts: { ...choice.alts, [i]: j } })} />
                          <span>{entryName(a)}</span>
                        </label>
                        {tip(a.skill)}
                      </Fragment>
                    ))}
                  </span>
                  <b>{e.value}%</b>
                </li>
              ) : (
                <li key={i} data-entry={i}>
                  <span className="wiz-name">
                    {entryName(e)}
                    {tip(e.skill)}
                  </span>
                  {e.pick && <input type="text" name={`wiz-spec-p${i}`} maxLength={60} aria-label={t('dgw.skills.spec', { skill: entryName(e) })} placeholder={t('dgw.skills.specPh')} value={choice.specs[`p${i}`] ?? ''} onChange={(ev) => set({ specs: { ...choice.specs, [`p${i}`]: ev.target.value } })} />}
                  <b>{e.value}%</b>
                </li>
              ),
            )}
          </ul>
          {profession.choose > 0 && (
            <fieldset className="wiz-items" data-options>
              <legend>{t('dgw.skills.choose', { n: profession.choose })}</legend>
              <ul className="wiz-rows">
                {profession.options.map((o, i) => {
                  const on = choice.options.includes(i);
                  return (
                    <li key={i} data-option={i}>
                      <span className="wiz-name">
                        <label className="wiz-radio inline tight">
                          <input
                            type="checkbox"
                            name={`wiz-opt-${i}`}
                            checked={on}
                            disabled={!on && choice.options.length >= profession.choose}
                            onChange={() => set({ options: on ? choice.options.filter((x) => x !== i) : [...choice.options, i], bonuses: [] })}
                          />
                          <span>{entryName(o)}</span>
                        </label>
                        {tip(o.skill)}
                      </span>
                      {o.pick && on && <input type="text" name={`wiz-spec-o${i}`} maxLength={60} aria-label={t('dgw.skills.spec', { skill: entryName(o) })} placeholder={t('dgw.skills.specPh')} value={choice.specs[`o${i}`] ?? ''} onChange={(ev) => set({ specs: { ...choice.specs, [`o${i}`]: ev.target.value } })} />}
                      <b>{o.value}%</b>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          )}
          {problems.includes('options') && choice.options.length === profession.choose && <p className="msg error small">{t('dgw.skills.dup')}</p>}
        </div>
      )}

      {step === 'bonus' && (
        <div data-step="bonus">
          <p className="muted small">{t('dgw.bonus.hint', { n: c.bonus.count, points: c.bonus.points, cap: c.bonus.cap, page: c.page + 2 })}</p>
          <p className={`wiz-left${bonus.left === 0 ? ' ok' : ''}`} role="status" data-left={bonus.left}>
            {t('dgw.bonus.left', { n: bonus.left, of: deltaGreenBonusPool(c) })}
          </p>
          <div className="btn-row inline">
            <button type="button" className="btn sm" name="wiz-bonus-undo" disabled={choice.bonuses.length === 0} onClick={() => set({ bonuses: choice.bonuses.slice(0, -1) })}>
              {t('dgw.bonus.undo')}
            </button>
          </div>
          <ul className="wiz-rows wiz-bonus">
            {sorted.map((s) => {
              const now = bonus.levels[s.key] ?? s.value;
              const add = Math.min(c.bonus.points, bonus.left, c.bonus.cap - now);
              return (
                <li key={s.key} data-skill={s.key}>
                  <span className="wiz-name">
                    {skillName(s)}
                    {tip(s.field)}
                    {bonus.added[s.key] && <small className="wiz-key"> +{bonus.added[s.key]}</small>}
                  </span>
                  <b>{now}%</b>
                  <button type="button" className="btn sm" name={`wiz-bonus-${s.key}`} disabled={add <= 0} aria-label={t('dgw.bonus.add', { skill: skillName(s), n: Math.max(0, add) })} onClick={() => set({ bonuses: [...choice.bonuses, s.key] })}>
                    +{Math.max(0, add)}
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="wiz-own" data-add-skill>
            <select name="wiz-new-kind" aria-label={L(`${c.fields.extraSkills}.prefix`)} value={newKind} onChange={(e) => setNewKind(e.target.value)}>
              {[c.languageKind, ...Object.values(c.kinds)].map((k) => (
                <option key={k} value={k}>
                  {kindLabel(k)}
                </option>
              ))}
            </select>
            <input type="text" name="wiz-new-name" maxLength={60} aria-label={t('dgw.bonus.newName')} placeholder={t('dgw.bonus.newName')} value={newName} onChange={(e) => setNewName(e.target.value)} />
            <button
              type="button"
              className="btn sm"
              name="wiz-new-add"
              disabled={newName.trim() === ''}
              onClick={() => {
                set({ added: [...choice.added, { kind: newKind, name: newName.trim() }] });
                setNewName('');
              }}
            >
              {t('dgw.bonus.newAdd')}
            </button>
          </div>
        </div>
      )}

      {step === 'bonds' && profession && (
        <div data-step="bonds">
          <p className="muted small">{t('dgw.bonds.hint', { n: profession.bonds, cha: choice.stats[c.fields.cha] ?? '–', page: c.page + 1 })}</p>
          {choice.bonds.map((b, i) => (
            <label key={i} className="form-field">
              <span>{i === 0 ? N('bonds', t('dgw.bonds.one', { n: i + 1 })) : t('dgw.bonds.one', { n: i + 1 })}</span>
              <input type="text" name={`wiz-bond-${i}`} maxLength={200} value={b} onChange={(e) => set({ bonds: choice.bonds.map((x, j) => (j === i ? e.target.value : x)) })} />
            </label>
          ))}
          <label className="form-field">
            <span>{N('motivations', L(c.fields.motivations))}</span>
            <textarea name="wiz-motivations" rows={5} maxLength={5000} placeholder={t('dgw.bonds.motivPh')} value={text.motivations} onChange={(e) => setText({ ...text, motivations: e.target.value })} />
          </label>
        </div>
      )}

      {step === 'past' && (
        <div data-step="past">
          <p className="muted small">{t('dgw.past.hint', { page: c.page + 3 })}</p>
          <fieldset className="wiz-items">
            <legend>{t('dgw.past.legend')}</legend>
            <label className="wiz-radio">
              <input type="radio" name="wiz-trauma" value="" checked={choice.trauma === ''} onChange={() => set({ trauma: '', traumaSkills: [], dropBond: undefined })} />
              <span>{t('dgw.past.rookie')}</span>
            </label>
            {c.traumas.map((tr) => (
              <label key={tr.id} className="wiz-radio">
                <input type="radio" name="wiz-trauma" value={tr.id} checked={choice.trauma === tr.id} onChange={() => set({ trauma: tr.id, traumaSkills: [], dropBond: undefined })} />
                <span>
                  {L(`creation.trauma.${tr.id}`)}
                  <small className="wiz-desc">{L(`creation.trauma.${tr.id}.desc`)}</small>
                </span>
              </label>
            ))}
          </fieldset>
          {trauma?.skills ? (
            <div className="wiz-group" data-trauma-skills>
              <h3>{t('dgw.past.skills', { n: trauma.skills, bonus: trauma.skillBonus ?? 0 })}</h3>
              <ul className="wiz-rows">
                {Array.from({ length: trauma.skills }, (_, i) => (
                  <li key={i}>
                    <select
                      name={`wiz-tskill-${i}`}
                      aria-label={t('dgw.past.skillN', { n: i + 1 })}
                      value={choice.traumaSkills[i] ?? ''}
                      onChange={(e) => {
                        const next = [...choice.traumaSkills];
                        next[i] = e.target.value;
                        set({ traumaSkills: next.filter((x) => x !== undefined) });
                      }}
                    >
                      <option value="">–</option>
                      {sorted
                        .filter((s) => s.key !== c.fields.unnatural && (s.key === choice.traumaSkills[i] || !choice.traumaSkills.includes(s.key)))
                        .map((s) => (
                          <option key={s.key} value={s.key}>
                            {skillName(s)}
                          </option>
                        ))}
                    </select>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {trauma?.dropBond && (
            <label className="form-field">
              <span>{t('dgw.past.dropBond')}</span>
              <select name="wiz-drop-bond" value={choice.dropBond ?? ''} onChange={(e) => set({ dropBond: e.target.value === '' ? undefined : Number(e.target.value) })}>
                <option value="">–</option>
                {choice.bonds.map((b, i) => (
                  <option key={i} value={i}>
                    {b}
                  </option>
                ))}
              </select>
            </label>
          )}
          {sb && (
            <p className="wiz-left ok" role="status" data-sanity>
              {t('dgw.past.result', { san: sb.san, bp: sb.bp, pow: statsNow[c.fields.pow] ?? '–', cha: statsNow[c.fields.cha] ?? '–', occult: levels[c.fields.occult] ?? 0 })}
            </p>
          )}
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
          <button type="button" className="btn primary" name="wiz-next" disabled={!ready(step)} onClick={() => setStep(STEPS[at + 1]!)}>
            {t('wiz.next')}
          </button>
        ) : (
          <button type="button" className="btn primary" name="wiz-create" disabled={problems.length > 0 || busy} onClick={() => void create()}>
            {t('wiz.create')}
          </button>
        )}
      </div>
    </section>
  );
}
