import { useMemo, useState } from 'react';
import {
  cocAge,
  cocBases,
  cocCreation,
  cocEduBase,
  cocExtraKind,
  cocInterestLeft,
  cocInterestPoints,
  cocNeedsName,
  cocOccupation,
  cocOccupationLeft,
  cocOccupationPoints,
  cocOccupationSkills,
  cocPickOptions,
  cocProblems,
  cocReduceLeft,
  cocRollEdu,
  cocRollLuck,
  cocRollStat,
  cocSkillPoints,
  cocSkills,
  cocStats,
  cocValues,
  createRng,
  type CocChoice,
  type EduCheck,
} from '@chronomancer/engine';
import type { LoadedTemplate } from '../api';
import { useI18n } from '../i18n';
import { listed, type SummaryRow } from './CreationWizard';
import { PointsLeft, WizardFrame } from './WizardFrame';

type Step = 'stats' | 'age' | 'occupation' | 'skills' | 'story';
const STEPS: Step[] = ['stats', 'age', 'occupation', 'skills', 'story'];
const rng = createRng();

/** A whole number typed in; an empty box is null. */
function NumberBox({ name, label, value, max, onChange }: { name: string; label: string; value: number | null; max: number; onChange(n: number | null): void }) {
  return (
    <input
      type="number"
      name={name}
      aria-label={label}
      inputMode="numeric"
      min={0}
      max={max}
      value={value ?? ''}
      onWheel={(e) => e.currentTarget.blur()}
      onChange={(e) => {
        const n = Math.floor(Number(e.target.value));
        onChange(e.target.value === '' || !Number.isFinite(n) ? null : Math.min(max, Math.max(0, n)));
      }}
    />
  );
}

/**
 * The creation wizard of Call of Cthulhu (7th edition, Polish Keeper's Book, pp. 34-50): the characteristics (rolled here or typed in from the table), the
 * age, the occupation, the skill points and the backstory. The numbers come from the template (`creation`, kind `coc7`) and the arithmetic from the engine
 * (`coccreation.ts`).
 */
export function CocWizard({ loaded, onCancel }: { loaded: LoadedTemplate; onCancel(): void }) {
  const { t, lang } = useI18n();
  const template = loaded.template;
  const c = cocCreation(template)!;
  const labels = loaded.labels[lang] ?? {};
  const L = (key: string) => labels[key] ?? key;
  const full = (id: string) => labels[`${id}.full`] ?? L(id);
  const statIds = c.rolls.flatMap((r) => r.stats);

  const [step, setStep] = useState<Step>('stats');
  const [name, setName] = useState('');
  const [ownOccupation, setOwnOccupation] = useState('');
  const [text, setText] = useState<Record<string, string>>({});
  const [key, setKey] = useState('');
  const [checks, setChecks] = useState<EduCheck[] | null>(null);
  const [luckRolls, setLuckRolls] = useState<number[] | null>(null);
  const [choice, setChoice] = useState<CocChoice>({
    stats: {},
    age: null,
    reduce: {},
    eduGain: null,
    luck: null,
    occupation: '',
    formula: 0,
    picks: [],
    extras: [],
    names: {},
    occupationPoints: {},
    interestPoints: {},
  });
  const set = (patch: Partial<CocChoice>) => setChoice((now) => ({ ...now, ...patch }));

  const age = cocAge(c, choice.age);
  const stats = cocStats(c, choice);
  const occupation = cocOccupation(c, choice);
  const problems = cocProblems(template, choice);
  const has = (...ids: string[]) => problems.some((p) => ids.includes(p));
  const base = useMemo(() => cocBases(template, choice), [template, choice]);
  const occupationSkills = cocOccupationSkills(c, choice);
  const at = STEPS.indexOf(step);
  const ready: Record<Step, boolean> = {
    stats: name.trim() !== '' && !has('stats'),
    age: !has('age', 'reduce', 'edu', 'luck'),
    occupation: !has('occupation', 'picks') && (!occupation?.own || ownOccupation.trim() !== ''),
    skills: problems.length === 0,
    story: problems.length === 0,
  };

  const skillName = (id: string): string => {
    const kind = cocExtraKind(id);
    const label = kind ? L(`${c.fields.extraSkills.table}.${c.fields.extraSkills.kind}.${kind}`) : L(id);
    const about = (choice.names[id] ?? '').trim();
    return about ? `${label} (${about})` : label;
  };
  const occupationName = occupation?.own ? ownOccupation.trim() : occupation ? L(`creation.occupation.${occupation.id}`) : '';

  /** Another EDU makes the old checks worthless. */
  function setStats(next: Record<string, number>) {
    const eduChanged = next[c.fields.edu] !== choice.stats[c.fields.edu];
    set({ stats: next, ...(eduChanged ? { eduGain: null } : {}) });
    if (eduChanged) setChecks(null);
  }

  function setAge(n: number | null) {
    const next = cocAge(c, n);
    if (next === age) return set({ age: n });
    set({ age: n, reduce: {}, eduGain: null, ...(next?.luckRolls !== age?.luckRolls ? { luck: null } : {}) });
    setChecks(null);
    if (next?.luckRolls !== age?.luckRolls) setLuckRolls(null);
  }

  /** Another occupation starts its picks and points over; the interests stay, but for the skills that only the old one had. */
  function pickOccupation(id: string) {
    const next = c.occupations.find((o) => o.id === id);
    const names = Object.fromEntries(Object.entries(choice.names).filter(([k]) => choice.extras.includes(k)));
    for (const s of next?.skills ?? []) if (s.about) names[s.skill] = L(`creation.about.${s.about}`);
    set({
      occupation: id,
      formula: 0,
      picks: [],
      names,
      occupationPoints: {},
      interestPoints: Object.fromEntries(Object.entries(choice.interestPoints).filter(([k]) => !k.endsWith('#occ'))),
    });
  }

  function pick(index: number, place: number, id: string) {
    const picks = (occupation?.picks ?? []).map((_, i) => [...(choice.picks[i] ?? [])]);
    const old = picks[index]![place];
    picks[index]![place] = id;
    const occupationPoints = { ...choice.occupationPoints };
    if (old) delete occupationPoints[old];
    set({ picks: picks.map((p) => Array.from(p, (x) => x ?? '')), occupationPoints });
  }

  function addExtra(kind: string) {
    let n = 1;
    while (choice.extras.includes(`+${kind}#${n}`)) n++;
    set({ extras: [...choice.extras, `+${kind}#${n}`] });
  }
  function dropExtra(id: string) {
    const without = (r: Record<string, number>) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== id));
    set({ extras: choice.extras.filter((x) => x !== id), picks: choice.picks.map((p) => p.map((x) => (x === id ? '' : x))), occupationPoints: without(choice.occupationPoints), interestPoints: without(choice.interestPoints) });
  }

  const points = (kind: 'occupationPoints' | 'interestPoints', id: string, label: string) => (
    <NumberBox name={`wiz-${kind === 'occupationPoints' ? 'occ' : 'int'}-${id}`} label={`${skillName(id)}: ${label}`} value={choice[kind][id] || null} max={999} onChange={(n) => set({ [kind]: { ...choice[kind], [id]: n ?? 0 } })} />
  );

  /** A skill with its base value, the points of the occupation (when it gives them), of the interests, and the sum. */
  const skillRow = (id: string, given: boolean) => {
    const total = base(id) + cocSkillPoints(choice, id);
    const named = cocNeedsName(template, id);
    const kind = cocExtraKind(id);
    return (
      <li key={id} data-skill={id} className={given ? 'coc-skill' : 'coc-skill coc-one'}>
        <span className="wiz-name">
          {kind ? L(`${c.fields.extraSkills.table}.${c.fields.extraSkills.kind}.${kind}`) : L(id)} <small className="muted">{base(id)}%</small>
          {named && (
            <input
              type="text"
              name={`wiz-about-${id}`}
              aria-label={t('coc.about', { name: skillName(id) })}
              placeholder={t('coc.about.short')}
              maxLength={80}
              value={choice.names[id] ?? ''}
              onChange={(e) => set({ names: { ...choice.names, [id]: e.target.value } })}
            />
          )}
        </span>
        {given ? points('occupationPoints', id, t('coc.points.occupation')) : <span className="coc-none" />}
        {points('interestPoints', id, t('coc.points.interest'))}
        <b className={total > c.skillMax ? 'over' : ''}>{total}%</b>
      </li>
    );
  };
  const head = (given: boolean) => (
    <li className={given ? 'coc-skill coc-head' : 'coc-skill coc-head coc-one'} aria-hidden="true">
      <span className="wiz-name">{t('coc.skill')}</span>
      <span>{given && t('coc.points.occupation')}</span>
      <span>{t('coc.points.interestShort')}</span>
      <span>{t('coc.sum')}</span>
    </li>
  );

  const summary: SummaryRow[] = [];
  if (at >= 1) {
    summary.push({ label: L(c.fields.name), value: name.trim() });
    summary.push({ label: t('coc.step.stats'), value: listed(statIds.map((id) => [L(id), (at >= 2 ? stats : choice.stats)[id] ?? 0])) });
  }
  if (at >= 2) summary.push({ label: L(c.fields.age), value: `${choice.age} · ${L(c.fields.luck)} ${choice.luck}` });
  if (at >= 3) summary.push({ label: L(c.fields.occupation), value: occupationName });
  if (at >= 4) summary.push({ label: t('coc.step.skills'), value: listed([c.fields.credit, ...cocSkills(template), ...occupationSkills.filter((k) => cocExtraKind(k)), ...choice.extras].filter((k, i, all) => all.indexOf(k) === i && cocSkillPoints(choice, k) > 0).map((k) => [skillName(k), base(k) + cocSkillPoints(choice, k)])) });

  const formulaText = (f: Record<string, number>) => Object.entries(f).map(([id, n]) => `${L(id)} × ${n}`).join(' + ');
  const interests = cocSkills(template).filter((id) => !occupationSkills.includes(id));

  return (
    <WizardFrame<Step>
      loaded={loaded}
      steps={STEPS.map((id) => ({ id, label: t(`coc.step.${id}` as const) }))}
      step={step}
      ready={ready[step]}
      summary={summary}
      values={() => cocValues(template, choice, { name, occupation: occupationName, text, key })}
      onStep={setStep}
      onCancel={onCancel}
    >
      {step === 'stats' && (
        <>
          <label className="form-field">
            <span>{L(c.fields.name)}</span>
            <input type="text" name={`wiz-${c.fields.name}`} maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <p className="muted small">{t('coc.stats.hint', { page: c.page })}</p>
          <button type="button" className="btn" name="wiz-roll-stats" onClick={() => setStats(Object.fromEntries(statIds.map((id) => [id, cocRollStat(c, id, rng)])))}>
            🎲 {t('coc.stats.roll')}
          </button>
          <ul className="wiz-rows coc-stats">
            {statIds.map((id) => (
              <li key={id} data-stat={id}>
                <span className="wiz-name">
                  {full(id)} <small className="muted">{t(c.rolls.find((r) => r.stats.includes(id))!.plus > 0 ? 'coc.stats.high' : 'coc.stats.low')}</small>
                </span>
                <NumberBox
                  name={`wiz-${id}`}
                  label={full(id)}
                  value={choice.stats[id] ?? null}
                  max={c.statMax}
                  onChange={(n) => {
                    const next = { ...choice.stats };
                    if (n === null) delete next[id];
                    else next[id] = n;
                    setStats(next);
                  }}
                />
              </li>
            ))}
          </ul>
        </>
      )}

      {step === 'age' && (
        <>
          <p className="muted small">{t('coc.age.hint', { from: c.ages[0]!.from, to: c.ages[c.ages.length - 1]!.to, page: c.page + 2 })}</p>
          <div className="wiz-own">
            <label className="form-field inline">
              <span>{L(c.fields.age)}</span>
              <NumberBox name="wiz-age" label={L(c.fields.age)} value={choice.age} max={150} onChange={setAge} />
            </label>
          </div>
          {age && (
            <>
              {age.points > 0 && (
                <div className="wiz-group" data-age-share>
                  <h3>{t('coc.age.share', { n: age.points })}</h3>
                  <ul className="wiz-rows coc-stats">
                    {age.share.map((id) => (
                      <li key={id} data-share={id}>
                        <span className="wiz-name">
                          {full(id)} <small className="muted">{t('coc.age.now', { from: choice.stats[id] ?? 0, to: stats[id] ?? 0 })}</small>
                        </span>
                        <NumberBox name={`wiz-share-${id}`} label={t('coc.age.take', { name: full(id) })} value={choice.reduce[id] || null} max={age.points} onChange={(n) => set({ reduce: { ...choice.reduce, [id]: n ?? 0 } })} />
                      </li>
                    ))}
                  </ul>
                  <PointsLeft left={cocReduceLeft(c, choice)} />
                  {age.share.some((id) => (stats[id] ?? 0) < 1) && <p className="msg error">{t('coc.age.low')}</p>}
                </div>
              )}
              {age.app > 0 && <p data-app>{t('coc.age.off', { name: full(c.fields.app), n: age.app, to: stats[c.fields.app] ?? 0 })}</p>}
              {age.edu > 0 && <p data-edu>{t('coc.age.off', { name: full(c.fields.edu), n: age.edu, to: stats[c.fields.edu] ?? 0 })}</p>}
              {age.eduChecks > 0 && (
                <div className="wiz-group" data-edu-checks>
                  <h3>{t('coc.edu', { n: age.eduChecks })}</h3>
                  <p className="muted small">{t('coc.edu.hint')}</p>
                  <div className="wiz-die">
                    <button
                      type="button"
                      className="btn"
                      name="wiz-roll-edu"
                      onClick={() => {
                        const r = cocRollEdu(c, choice, rng);
                        setChecks(r);
                        set({ eduGain: r.reduce((n, x) => n + x.gain, 0) });
                      }}
                    >
                      🎲 {t('coc.edu.roll')}
                    </button>
                    <label className="form-field inline">
                      <span>{t('coc.edu.gain')}</span>
                      <NumberBox
                        name="wiz-edu-gain"
                        label={t('coc.edu.gain')}
                        value={choice.eduGain}
                        max={age.eduChecks * 10}
                        onChange={(n) => {
                          setChecks(null);
                          set({ eduGain: n });
                        }}
                      />
                    </label>
                  </div>
                  {checks && <p className="small">{checks.map((x) => (x.gain > 0 ? `${x.roll} → +${x.gain}` : `${x.roll} → –`)).join(' · ')}</p>}
                  {choice.eduGain !== null && <p>{t('coc.edu.now', { from: cocEduBase(c, choice), to: stats[c.fields.edu] ?? 0 })}</p>}
                </div>
              )}
              <div className="wiz-group">
                <h3>{L(c.fields.luck)}</h3>
                <p className="muted small">{t(age.luckRolls > 1 ? 'coc.luck.two' : 'coc.luck.one')}</p>
                <div className="wiz-die">
                  <button
                    type="button"
                    className="btn"
                    name="wiz-roll-luck"
                    onClick={() => {
                      const r = cocRollLuck(c, age, rng);
                      setLuckRolls(r);
                      set({ luck: Math.max(...r) });
                    }}
                  >
                    🎲 {t('coc.luck.roll')}
                  </button>
                  <NumberBox
                    name="wiz-luck"
                    label={L(c.fields.luck)}
                    value={choice.luck}
                    max={99}
                    onChange={(n) => {
                      setLuckRolls(null);
                      set({ luck: n });
                    }}
                  />
                </div>
                {luckRolls && luckRolls.length > 1 && <p className="small">{luckRolls.join(' · ')}</p>}
              </div>
            </>
          )}
        </>
      )}

      {step === 'occupation' && (
        <>
          <p className="muted small">{t('coc.occupation.hint', { page: c.page + 10 })}</p>
          <label className="form-field">
            <span>{L(c.fields.occupation)}</span>
            <select name="wiz-occupation" value={choice.occupation} onChange={(e) => pickOccupation(e.target.value)}>
              <option value="">{t('mg.affinity.pick')}</option>
              {[...c.occupations]
                .sort((a, b) => Number(a.own ?? false) - Number(b.own ?? false) || L(`creation.occupation.${a.id}`).localeCompare(L(`creation.occupation.${b.id}`), lang))
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {L(`creation.occupation.${o.id}`)}
                  </option>
                ))}
            </select>
          </label>
          {occupation && (
            <>
              {occupation.own && (
                <>
                  <label className="form-field">
                    <span>{t('coc.occupation.name')}</span>
                    <input type="text" name="wiz-own-occupation" maxLength={200} value={ownOccupation} onChange={(e) => setOwnOccupation(e.target.value)} />
                  </label>
                  <p className="muted small">{t('coc.occupation.own')}</p>
                </>
              )}
              <p>
                {t('coc.occupation.credit')}: <b>{occupation.credit.join('–')}</b>
              </p>
              {occupation.points.length > 1 ? (
                <fieldset className="wiz-items">
                  <legend>{t('coc.occupation.points')}</legend>
                  {occupation.points.map((f, i) => (
                    <label key={i} className="wiz-radio">
                      <input type="radio" name="wiz-formula" value={i} checked={choice.formula === i} onChange={() => set({ formula: i })} />
                      <span>
                        {formulaText(f)} = {cocOccupationPoints(c, { ...choice, formula: i })}
                      </span>
                    </label>
                  ))}
                </fieldset>
              ) : (
                <p>
                  {t('coc.occupation.points')}: {formulaText(occupation.points[0]!)} = <b>{cocOccupationPoints(c, choice)}</b>
                </p>
              )}
              {occupation.skills.length > 0 && (
                <p data-fixed>
                  {t('coc.occupation.skills')}: {occupation.skills.map((s) => skillName(s.skill)).join(', ')}
                </p>
              )}
              {occupation.picks.map((p, i) => {
                const options = cocPickOptions(template, choice, i);
                return (
                  <fieldset key={i} className="wiz-items" data-pick={i}>
                    <legend>{t(p.from ? 'coc.pick.from' : 'coc.pick.any', { n: p.count })}</legend>
                    {Array.from({ length: p.count }, (_, place) => {
                      const mine = choice.picks[i]?.[place] ?? '';
                      return (
                        <label key={place} className="form-field">
                          <select name={`wiz-pick-${i}-${place}`} aria-label={t('coc.pick.one', { n: place + 1 })} value={mine} onChange={(e) => pick(i, place, e.target.value)}>
                            <option value="">{t('mg.affinity.pick')}</option>
                            {options
                              .filter((id) => id === mine || !(choice.picks[i] ?? []).includes(id))
                              .map((id) => (
                                <option key={id} value={id}>
                                  {skillName(id)}
                                </option>
                              ))}
                          </select>
                        </label>
                      );
                    })}
                  </fieldset>
                );
              })}
              {occupation.picks.some((p) => !p.from) && extrasBox()}
            </>
          )}
        </>
      )}

      {step === 'skills' && occupation && (
        <>
          <p className="muted small">{t('coc.skills.hint', { page: c.page + 6 })}</p>
          <div className="wiz-group">
            <h3>{t('coc.skills.occupation')}</h3>
            <ul className="wiz-rows">
              {head(true)}
              {skillRow(c.fields.credit, true)}
              {occupationSkills.map((id) => skillRow(id, true))}
            </ul>
            <p className={has('credit') ? 'msg error' : 'muted small'} data-credit>
              {t('coc.skills.credit', { from: occupation.credit[0], to: occupation.credit[1] })}
            </p>
          </div>
          <details className="wiz-group" open={interests.some((id) => (choice.interestPoints[id] ?? 0) > 0) || undefined}>
            <summary>{t('coc.skills.other')}</summary>
            <ul className="wiz-rows">
              {head(false)}
              {interests.map((id) => skillRow(id, false))}
              {choice.extras.filter((id) => !occupationSkills.includes(id)).map((id) => skillRow(id, false))}
            </ul>
            {extrasBox()}
          </details>
          {has('names') && <p className="msg error">{t('coc.skills.names')}</p>}
          {has('range') && <p className="msg error">{t('coc.skills.max', { max: c.skillMax })}</p>}
          <div className="coc-left">
            <div data-points="occupation">
              {t('coc.points.occupation')} ({cocOccupationPoints(c, choice)})
              <PointsLeft left={cocOccupationLeft(c, choice)} optional />
            </div>
            <div data-points="interest">
              {t('coc.points.interest')} ({cocInterestPoints(c, choice)})
              <PointsLeft left={cocInterestLeft(c, choice)} optional />
            </div>
          </div>
        </>
      )}

      {step === 'story' && (
        <>
          <p className="muted small">{t('coc.story.hint', { page: c.page + 9 })}</p>
          {c.text.map((id) => (
            <label key={id} className="form-field">
              <span>{L(id)}</span>
              <input type="text" name={`wiz-${id}`} maxLength={200} value={text[id] ?? ''} onChange={(e) => setText({ ...text, [id]: e.target.value })} />
            </label>
          ))}
          {c.backstory.map((id) => (
            <label key={id} className="form-field">
              <span>{L(id)}</span>
              <textarea name={`wiz-${id}`} rows={2} maxLength={4000} value={text[id] ?? ''} onChange={(e) => setText({ ...text, [id]: e.target.value })} />
            </label>
          ))}
          <label className="form-field">
            <span>{t('coc.story.key')}</span>
            <select name="wiz-key" value={key} onChange={(e) => setKey(e.target.value)}>
              <option value="">{t('coc.story.later')}</option>
              {c.backstory
                .filter((id) => (text[id] ?? '').trim() !== '')
                .map((id) => (
                  <option key={id} value={id}>
                    {L(id)}
                  </option>
                ))}
            </select>
          </label>
          <p className="muted small">{t('coc.story.keyHint', { page: c.page + 14 })}</p>
        </>
      )}
    </WizardFrame>
  );

  /** A broad skill taken once more, about something else. */
  function extrasBox() {
    const { table, kind } = c.fields.extraSkills;
    return (
      <div className="wiz-group" data-extras>
        <p className="muted small">{t('coc.extras.hint')}</p>
        <div className="wiz-chips">
          {Object.keys(c.extras).map((k) => (
            <button key={k} type="button" className="btn sm" name={`wiz-extra-${k}`} onClick={() => addExtra(k)}>
              + {L(`${table}.${kind}.${k}`)}
            </button>
          ))}
        </div>
        {choice.extras.map((id) => (
          <div key={id} className="wiz-own" data-extra={id}>
            <span>{L(`${table}.${kind}.${cocExtraKind(id)}`)}</span>
            <input type="text" name={`wiz-extra-name-${id}`} aria-label={t('coc.about', { name: skillName(id) })} placeholder={t('coc.about.short')} maxLength={80} value={choice.names[id] ?? ''} onChange={(e) => set({ names: { ...choice.names, [id]: e.target.value } })} />
            <button type="button" className="btn sm ghost" aria-label={t('coc.extras.drop', { name: skillName(id) })} onClick={() => dropExtra(id)}>
              ✕
            </button>
          </div>
        ))}
      </div>
    );
  }
}
