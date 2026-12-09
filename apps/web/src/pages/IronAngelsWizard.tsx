import { useState } from 'react';
import {
  createRng,
  creationLayout,
  iaAttributeCap,
  iaGearPortMax,
  iaGearPortUsed,
  iaProblems,
  iaRoleAttribute,
  iaSkillRange,
  iaSkills,
  iaValues,
  ironAngelsCreation,
  type IaChoice,
} from '@chronomancer/engine';
import { api, ApiError, type LoadedTemplate } from '../api';
import { useI18n } from '../i18n';
import { navigate } from '../router';
import { Hint } from '../ui';
import { Counter, WizardSummary, type SummaryRow } from './CreationWizard';

type Step = 'identity' | 'archetype' | 'spec' | 'role' | 'story' | 'attributes' | 'skills' | 'armor' | 'details';
// the order of the book's creation path (p. 26): the texts (15-17) come before the weapons and the squad's name (18-19)
const STEPS: Step[] = ['identity', 'archetype', 'spec', 'role', 'story', 'attributes', 'skills', 'details', 'armor'];

/**
 * The creation wizard of Iron Angels (handbook pp. 16-27, the Auron-7 pp. 32-34, weapons pp. 48-53): the steps follow the book's order. The numbers come
 * from the template (`creation`, kind `ironangels`) and the arithmetic and the limits from the engine (`creation.ts`). It makes a blank sheet and saves the
 * chosen values into it; the sheet itself is unchanged, and everything can be changed there afterwards.
 */
export function IronAngelsWizard({ loaded, onCancel }: { loaded: LoadedTemplate; onCancel(): void }) {
  const { t, err, lang } = useI18n();
  const template = loaded.template;
  const c = ironAngelsCreation(template)!;
  const labels = loaded.labels[lang] ?? {};
  const L = (key: string) => labels[key] ?? key;
  const has = (key: string) => labels[key] !== undefined;
  const tip = (key: string) => (has(`${key}.desc`) ? <Hint text={labels[`${key}.desc`]!} /> : null);
  const layout = creationLayout(template);
  const powerAttrs = Object.keys(template.ironangels?.power ?? {});
  // the name of a Power Die option (k8, k10) as the sheet's own select shows it
  const die = (o: string) => {
    const field = Object.values(template.ironangels?.power ?? {})[0];
    return field && has(`${field}.${o}`) ? L(`${field}.${o}`) : o;
  };

  const [step, setStep] = useState<Step>('identity');
  const [name, setName] = useState('');
  const [squad, setSquad] = useState('');
  const [pr, setPr] = useState(1);
  const [age, setAge] = useState(25);
  const [service, setService] = useState(2);
  const [archetype, setArchetype] = useState('');
  const [flaw, setFlaw] = useState('');
  const [spec, setSpec] = useState('');
  const [talent, setTalent] = useState('');
  const [role, setRole] = useState('');
  const [ownRole, setOwnRole] = useState(false);
  const [ownName, setOwnName] = useState('');
  const [ownSkill, setOwnSkill] = useState('');
  const [ownAttr, setOwnAttr] = useState(layout.attributes[0] ?? '');
  const [turning, setTurning] = useState('');
  const [ownTurning, setOwnTurning] = useState('');
  const [goal, setGoal] = useState('');
  const [relations, setRelations] = useState<Record<string, string>>({});
  const [power, setPower] = useState<Record<string, string>>({});
  const [attributes, setAttributes] = useState<Record<string, number>>(() => Object.fromEntries(layout.attributes.map((a) => [a, c.attributeMin])));
  const [skills, setSkills] = useState<Record<string, number>>({});
  const [upgrades, setUpgrades] = useState<Record<string, number>>({});
  const [weapons, setWeapons] = useState<Record<string, number>>(c.freeWeapon ? { [c.freeWeapon]: 1 } : {});
  const [gear, setGear] = useState<Record<string, number>>({});
  const [text, setText] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const choice: IaChoice = {
    pr,
    age,
    service,
    archetype,
    flaw,
    spec,
    talent,
    role: ownRole ? '' : role,
    ...(ownRole ? { ownRole: { name: ownName, skill: ownSkill, attribute: ownAttr } } : {}),
    power,
    attributes,
    skills,
    upgrades,
    weapons,
    gear,
  };
  const problems = iaProblems(template, choice);
  const no = (...p: string[]) => !p.some((x) => problems.includes(x as (typeof problems)[number]));
  const bookRole = c.roles.find((r) => r.id === role);
  // the roles of the book are listed for ranks 1-2 (p. 25); above that the player makes up a role (an open question, see docs)
  const roleAllowed = (r: { maxPr: number }) => pr <= r.maxPr;
  const ready: Record<Step, boolean> = {
    identity: name.trim() !== '' && no('pr', 'age', 'service'),
    archetype: no('archetype', 'flaw'),
    spec: no('spec', 'talent'),
    role: no('role') && (ownRole || (bookRole !== undefined && roleAllowed(bookRole))),
    story: true,
    attributes: no('power', 'attribute_range', 'attribute_points'),
    skills: no('skill_range', 'skill_points', 'professional'),
    details: true,
    armor: problems.length === 0,
  };
  const at = STEPS.indexOf(step);
  const stepLabel = (s: Step) => t(`ia.step.${s}` as const);

  const specOf = c.specializations.find((s) => s.id === spec);
  const roleAttr = iaRoleAttribute(template, choice);
  const profLevel = roleAttr ? c.profSlots[roleAttr]?.level : undefined;
  const profName = bookRole && !ownRole ? L(`creation.prof.${bookRole.skill}`) : ownSkill.trim();
  const skillName = (id: string) => (id === profLevel ? `${profName || L(id)} (${t('ia.skills.prof')})` : L(id));
  const attrSum = layout.attributes.reduce((a, id) => a + (attributes[id] ?? 0), 0);
  const attrLeft = c.attributePoints - attrSum;
  const allSkills = iaSkills(template);
  const skillSum = allSkills.reduce((a, s) => a + (skills[s.id] ?? 0), 0);
  const skillLeft = c.skillPoints - skillSum;
  const upgradeSum = Object.values(upgrades).reduce((a, b) => a + b, 0);
  const gpMax = iaGearPortMax(template, upgrades);
  const gpUsed = iaGearPortUsed(template, choice);
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : String(n).replace('.', L('creation.decimal')));

  // a skill that its new range no longer allows is brought back inside it (another specialisation or role)
  const clampSkills = (next: Pick<IaChoice, 'spec' | 'role' | 'ownRole'>) =>
    setSkills((old) => {
      const out: Record<string, number> = {};
      for (const s of allSkills) {
        const r = iaSkillRange(template, next, s.id);
        const n = Math.min(r.max, old[s.id] ?? 0);
        if (n > 0) out[s.id] = n;
      }
      return out;
    });
  const clampAttributes = (nextSpec: string) =>
    setAttributes((old) => Object.fromEntries(layout.attributes.map((a) => [a, Math.min(iaAttributeCap(template, nextSpec, a), old[a] ?? c.attributeMin)])));

  function pickSpec(id: string) {
    if (id === spec) return;
    setSpec(id);
    setTalent('');
    clampAttributes(id);
    clampSkills({ ...choice, spec: id });
  }
  function pickRole(id: string) {
    setOwnRole(false);
    setRole(id);
    clampSkills({ spec, role: id });
  }
  function pickOwnRole() {
    setOwnRole(true);
    setRole('');
    clampSkills({ spec, role: '', ownRole: { name: ownName, skill: ownSkill, attribute: ownAttr } });
  }
  // the flaw can be rolled or picked (p. 20)
  function rollFlaw() {
    const flaws = c.archetypes.find((a) => a.id === archetype)?.flaws ?? [];
    if (flaws.length > 0) setFlaw(flaws[createRng().int(0, flaws.length - 1)]!);
  }
  function flipCoins() {
    const rng = createRng();
    setPower(Object.fromEntries(powerAttrs.map((a) => [a, rng.int(0, 1) === 0 ? c.coin.heads : c.coin.tails])));
  }
  // the professional skill starts at its lowest when the role is picked (it has to have at least that)
  const enterSkills = () => {
    if (profLevel && (skills[profLevel] ?? 0) === 0) setSkills({ ...skills, [profLevel]: iaSkillRange(template, choice, profLevel).min });
  };

  async function create() {
    if (problems.length > 0 || busy) return;
    setBusy(true);
    setError(null);
    let id: string | null = null;
    try {
      const r = await api<{ character: { id: string } }>('POST', '/api/characters', { templateId: template.id });
      id = r.character.id;
      const values = iaValues(template, choice, {
        name,
        squad,
        label: L,
        turningPoint: turning === '' ? ownTurning : L(`creation.turning.${turning}`),
        goal,
        relations,
        text,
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
    summary.push({ label: L(c.fields.pr), value: `${pr} (${L(`creation.rank.${Math.min(6, pr)}`)})` });
  }
  if (at >= 2) summary.push({ label: L(c.fields.archetype), value: `${L(`creation.archetype.${archetype}`)} · ${L(`creation.flaw.${flaw}`)}` });
  if (at >= 3) summary.push({ label: L(c.fields.specialization), value: `${L(`creation.spec.${spec}`)} · ${L(`creation.talent.${talent}`)}` });
  if (at >= 4) summary.push({ label: L(c.fields.role), value: ownRole ? `${ownName} (${ownSkill})` : L(`creation.role.${role}`) });
  if (at >= 6) {
    summary.push({ label: t('wiz.sum.attributes'), value: layout.attributes.map((a) => `${L(a)} ${attributes[a]}${power[a] ? ` (${die(power[a]!)})` : ''}`).join(' · ') });
  }
  if (at >= 7) {
    const raised = allSkills.filter((s) => (skills[s.id] ?? 0) > 0).map((s) => `${skillName(s.id)} ${skills[s.id]}`);
    summary.push({ label: t('wiz.sum.skills'), value: raised.join(' · ') || t('wiz.sum.none') });
  }

  const attrDots = (id: string) => {
    const cap = iaAttributeCap(template, spec, id);
    const v = attributes[id] ?? c.attributeMin;
    return (
      <li key={id} data-attribute={id} data-level={v}>
        <span className="wiz-name">
          {L(id)} {tip(id)}
          {specOf?.main === id && <small className="wiz-key">★ {t('ia.attr.main', { max: c.mainMax })}</small>}
        </span>
        <Counter name={L(id)} value={v} min={c.attributeMin} max={cap} canRaise={attrLeft > 0} onChange={(n) => setAttributes({ ...attributes, [id]: n })} />
      </li>
    );
  };

  const skillRow = (id: string) => {
    const r = iaSkillRange(template, choice, id);
    const v = skills[id] ?? 0;
    return (
      <li key={id} data-skill={id} data-level={v}>
        <span className="wiz-name">
          {skillName(id)} {id !== profLevel && tip(id)}
          {specOf?.skills.includes(id) && <small className="wiz-key">★ {t('ia.skills.spec', { max: c.specSkillMax })}</small>}
        </span>
        <Counter name={skillName(id)} value={v} min={r.min} max={r.max} canRaise={skillLeft > 0} onChange={(n) => setSkills({ ...skills, [id]: n })} />
      </li>
    );
  };

  const itemRow = (kind: 'weapon' | 'gear', item: { id: string; gearPort?: number | undefined; only?: string | undefined; damage?: number | undefined; mod: number }) => {
    const store = kind === 'weapon' ? weapons : gear;
    const set = kind === 'weapon' ? setWeapons : setGear;
    const n = store[item.id] ?? 0;
    const lockedOut = item.only !== undefined && item.only !== spec;
    const fits = item.gearPort === undefined || gpUsed + item.gearPort <= gpMax;
    const key = `creation.${kind}.${item.id}`;
    const facts = [
      item.damage !== undefined ? t('ia.gear.damage', { n: item.damage }) : '',
      kind === 'weapon' ? t('ia.gear.mod', { n: item.mod >= 0 ? `+${item.mod}` : String(item.mod) }) : '',
      item.gearPort !== undefined ? t('ia.gear.gp', { n: fmt(item.gearPort) }) : t('ia.gear.free'),
    ].filter(Boolean);
    return (
      <li key={item.id} data-item={item.id} data-count={n}>
        <span className="wiz-name">
          {L(key)} {tip(key)}
          <small className="muted wiz-sub">{facts.join(' · ')}</small>
          {has(`${key}.traits`) && !['', '–', '-'].includes(L(`${key}.traits`).trim()) && <small className="muted wiz-sub">{L(`${key}.traits`)}</small>}
          {lockedOut && <small className="muted wiz-sub">{t('ia.gear.only', { spec: L(`creation.spec.${item.only}`) })}</small>}
        </span>
        <Counter name={L(key)} value={n} min={0} max={lockedOut ? 0 : 20} canRaise={fits && !lockedOut} onChange={(k) => set({ ...store, [item.id]: k })} />
      </li>
    );
  };

  const textField = (id: string, long = false) => (
    <label key={id} className="form-field">
      <span>
        {L(id)} {tip(id)}
      </span>
      {long ? (
        <textarea name={`wiz-${id}`} rows={3} maxLength={5000} value={text[id] ?? ''} onChange={(e) => setText({ ...text, [id]: e.target.value })} />
      ) : (
        <input type="text" name={`wiz-${id}`} maxLength={200} value={text[id] ?? ''} onChange={(e) => setText({ ...text, [id]: e.target.value })} />
      )}
    </label>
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

      {step === 'identity' && (
        <div data-step="identity">
          <p className="muted small">{t('ia.identity.hint', { page: c.page })}</p>
          <label className="form-field">
            <span>{L(c.fields.name)}</span>
            <input type="text" name="wiz-name" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <ul className="wiz-rows">
            <li data-field="pr">
              <span className="wiz-name">
                {L(c.fields.pr)} {tip(c.fields.pr)}
                <small className="muted wiz-sub">{t('ia.identity.rank', { rank: L(`creation.rank.${Math.min(6, pr)}`) })}</small>
              </span>
              <Counter name={L(c.fields.pr)} value={pr} min={c.pr.min} max={c.pr.max} canRaise onChange={setPr} />
            </li>
            <li data-field="age">
              <span className="wiz-name">{L(c.fields.age)}</span>
              <input type="number" name="wiz-age" min={1} max={150} value={age} onChange={(e) => setAge(Math.round(Number(e.target.value)) || 0)} onWheel={(e) => e.currentTarget.blur()} />
            </li>
            <li data-field="service">
              <span className="wiz-name">
                {L(c.fields.service)}
                <small className="muted wiz-sub">{t('ia.identity.service', { max: c.serviceMax })}</small>
              </span>
              <Counter name={L(c.fields.service)} value={service} min={0} max={c.serviceMax} canRaise onChange={setService} />
            </li>
          </ul>
          <p className="muted small">{t('ia.identity.prHint', { n: pr })}</p>
        </div>
      )}

      {step === 'archetype' && (
        <div data-step="archetype">
          <p className="muted small">{t('ia.arch.hint')}</p>
          <ul className="wiz-types">
            {c.archetypes.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  className={`wiz-type${a.id === archetype ? ' on' : ''}`}
                  data-type={a.id}
                  aria-pressed={a.id === archetype}
                  onClick={() => {
                    if (a.id !== archetype) setFlaw('');
                    setArchetype(a.id);
                  }}
                >
                  <strong>{L(`creation.archetype.${a.id}`)}</strong>
                  <small>{L(`creation.archetype.${a.id}.desc`)}</small>
                  <small>{t('ia.arch.flaws', { list: a.flaws.map((f) => L(`creation.flaw.${f}`)).join(', ') })}</small>
                </button>
              </li>
            ))}
          </ul>
          {archetype && (
            <fieldset className="wiz-group" data-flaws>
              <legend>{L(c.fields.flaw)}</legend>
              <button type="button" className="btn sm" name="wiz-flaw-roll" onClick={rollFlaw}>
                {t('ia.arch.rollFlaw')}
              </button>
              {c.archetypes
                .find((a) => a.id === archetype)!
                .flaws.map((f) => (
                  <label key={f} className="wiz-radio">
                    <input type="radio" name="wiz-flaw" value={f} checked={flaw === f} onChange={() => setFlaw(f)} />
                    <span>
                      <strong>{L(`creation.flaw.${f}`)}</strong>
                      {has(`creation.flaw.${f}.desc`) && <small className="wiz-desc">{L(`creation.flaw.${f}.desc`)}</small>}
                    </span>
                  </label>
                ))}
            </fieldset>
          )}
        </div>
      )}

      {step === 'spec' && (
        <div data-step="spec">
          <p className="muted small">{t('ia.spec.hint')}</p>
          <ul className="wiz-types">
            {c.specializations.map((s) => (
              <li key={s.id}>
                <button type="button" className={`wiz-type${s.id === spec ? ' on' : ''}`} data-type={s.id} aria-pressed={s.id === spec} onClick={() => pickSpec(s.id)}>
                  <strong>{L(`creation.spec.${s.id}`)}</strong>
                  <small>{L(`creation.spec.${s.id}.desc`)}</small>
                  <small>{t('ia.spec.main', { attr: L(s.main) })}</small>
                  <small>{t('ia.spec.skills', { list: s.skills.map((x) => L(x)).join(', ') })}</small>
                </button>
              </li>
            ))}
          </ul>
          {specOf && (
            <fieldset className="wiz-group" data-talents>
              <legend>{t('ia.spec.talent')}</legend>
              {specOf.talents.map((id) => (
                <label key={id} className="wiz-radio">
                  <input type="radio" name="wiz-talent" value={id} checked={talent === id} onChange={() => setTalent(id)} />
                  <span>
                    <strong>{L(`creation.talent.${id}`)}</strong>
                    {has(`creation.talent.${id}.desc`) && <small className="wiz-desc">{L(`creation.talent.${id}.desc`)}</small>}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
        </div>
      )}

      {step === 'role' && (
        <div data-step="role">
          <p className="muted small">{t('ia.role.hint')}</p>
          <ul className="wiz-types">
            {c.roles.map((r) => {
              const allowed = roleAllowed(r);
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    className={`wiz-type${!ownRole && r.id === role ? ' on' : ''}`}
                    data-type={r.id}
                    aria-pressed={!ownRole && r.id === role}
                    disabled={!allowed}
                    title={allowed ? undefined : t('ia.role.maxPr', { n: r.maxPr })}
                    onClick={() => pickRole(r.id)}
                  >
                    <strong>{L(`creation.role.${r.id}`)}</strong>
                    {has(`creation.role.${r.id}.desc`) && <small>{L(`creation.role.${r.id}.desc`)}</small>}
                    <small>{t('ia.role.skill', { skill: L(`creation.prof.${r.skill}`), attr: L(r.attribute) })}</small>
                    {!allowed && <small>{t('ia.role.maxPr', { n: r.maxPr })}</small>}
                  </button>
                </li>
              );
            })}
            <li>
              <button type="button" className={`wiz-type${ownRole ? ' on' : ''}`} data-type="own" aria-pressed={ownRole} onClick={pickOwnRole}>
                <strong>{t('ia.role.own')}</strong>
                <small>{t('ia.role.ownHint')}</small>
              </button>
            </li>
          </ul>
          {ownRole && (
            <div className="wiz-group" data-own-role>
              <label className="form-field">
                <span>{t('ia.role.ownName')}</span>
                <input type="text" name="wiz-role-name" maxLength={200} value={ownName} onChange={(e) => setOwnName(e.target.value)} />
              </label>
              <label className="form-field">
                <span>{t('ia.role.ownSkill')}</span>
                <input type="text" name="wiz-role-skill" maxLength={200} value={ownSkill} onChange={(e) => setOwnSkill(e.target.value)} />
              </label>
              <label className="form-field">
                <span>{t('ia.role.ownAttr')}</span>
                <select
                  name="wiz-role-attr"
                  value={ownAttr}
                  onChange={(e) => {
                    setOwnAttr(e.target.value);
                    clampSkills({ spec, role: '', ownRole: { name: ownName, skill: ownSkill, attribute: e.target.value } });
                  }}
                >
                  {layout.attributes.map((a) => (
                    <option key={a} value={a}>
                      {L(a)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </div>
      )}

      {step === 'story' && (
        <div data-step="story">
          <p className="muted small">{t('ia.story.hint')}</p>
          <fieldset className="wiz-group" data-turning>
            <legend>{L(c.fields.turningPoint)}</legend>
            <label className="form-field">
              <select name="wiz-turning" aria-label={L(c.fields.turningPoint)} value={turning} onChange={(e) => setTurning(e.target.value)}>
                <option value="">{t('ia.story.ownTurning')}</option>
                {c.turningPoints.map((id) => (
                  <option key={id} value={id}>
                    {L(`creation.turning.${id}`)}
                  </option>
                ))}
              </select>
            </label>
            {turning === '' && <input type="text" name="wiz-turning-own" maxLength={200} aria-label={t('ia.story.ownTurning')} value={ownTurning} onChange={(e) => setOwnTurning(e.target.value)} />}
          </fieldset>
          <label className="form-field">
            <span>{L(c.fields.goal)}</span>
            <input type="text" name="wiz-goal" maxLength={200} value={goal} onChange={(e) => setGoal(e.target.value)} />
          </label>
          <fieldset className="wiz-group" data-relations>
            <legend>{t('ia.story.relations')}</legend>
            <p className="muted small">{t('ia.story.relationsHint')}</p>
            {c.relations.map((r) => (
              <label key={r} className="form-field">
                <span>{L(`creation.relation.${r}`)}</span>
                <input type="text" name={`wiz-rel-${r}`} maxLength={200} value={relations[r] ?? ''} onChange={(e) => setRelations({ ...relations, [r]: e.target.value })} />
              </label>
            ))}
          </fieldset>
        </div>
      )}

      {step === 'attributes' && (
        <div data-step="attributes">
          <fieldset className="wiz-group" data-power>
            <legend>{t('ia.power.title')}</legend>
            <p className="muted small">{t('ia.power.hint', { heads: die(c.coin.heads), tails: die(c.coin.tails) })}</p>
            <ul className="wiz-rows">
              {powerAttrs.map((a) => (
                <li key={a} data-power={a}>
                  <span className="wiz-name">{L(a)}</span>
                  <select name={`wiz-power-${a}`} aria-label={t('ia.power.of', { attr: L(a) })} value={power[a] ?? ''} onChange={(e) => setPower({ ...power, [a]: e.target.value })}>
                    <option value="">—</option>
                    {[c.coin.heads, c.coin.tails].map((o) => (
                      <option key={o} value={o}>
                        {o === c.coin.heads ? t('ia.power.heads', { die: die(o) }) : t('ia.power.tails', { die: die(o) })}
                      </option>
                    ))}
                  </select>
                </li>
              ))}
            </ul>
            <button type="button" className="btn sm" name="wiz-coin" onClick={flipCoins}>
              {t('ia.power.flip')}
            </button>
          </fieldset>
          <p className="muted small">{t('ia.attr.hint', { n: c.attributePoints, min: c.attributeMin, max: c.attributeMax, main: c.mainMax })}</p>
          <p className={`wiz-left${attrLeft === 0 ? ' ok' : ''}`} data-left={attrLeft} role="status">
            {attrLeft >= 0 ? t('wiz.left', { n: attrLeft }) : t('wiz.over', { n: -attrLeft })}
          </p>
          <ul className="wiz-rows">{layout.attributes.map(attrDots)}</ul>
        </div>
      )}

      {step === 'skills' && (
        <div data-step="skills">
          <p className="muted small">{t('ia.skills.hint', { n: c.skillPoints, spec: c.specSkillMax, other: c.otherSkillMax, prof: c.professionalMin, profMax: c.professionalMax })}</p>
          <p className={`wiz-left${skillLeft === 0 ? ' ok' : ''}`} data-left={skillLeft} role="status">
            {skillLeft >= 0 ? t('wiz.left', { n: skillLeft }) : t('wiz.over', { n: -skillLeft })}
          </p>
          {layout.attributes.map((a) => {
            const ids = allSkills.filter((s) => s.attribute === a && (!s.professional || s.id === profLevel)).map((s) => s.id);
            return ids.length === 0 ? null : (
              <div key={a} className="wiz-group">
                <h3>{L(a)}</h3>
                <ul className="wiz-rows">{ids.map(skillRow)}</ul>
              </div>
            );
          })}
        </div>
      )}

      {step === 'armor' && (
        <div data-step="armor">
          <p className="muted small">{t('ia.armor.hint', { n: pr })}</p>
          <p className={`wiz-left${upgradeSum <= pr ? ' ok' : ''}`} data-left={pr - upgradeSum} role="status">
            {t('ia.armor.upgrades', { n: upgradeSum, max: pr })}
          </p>
          <ul className="wiz-rows">
            {c.upgrades.map((u) => {
              const n = upgrades[u.id] ?? 0;
              return (
                <li key={u.id} data-upgrade={u.id} data-count={n}>
                  <span className="wiz-name">
                    {L(`creation.upgrade.${u.id}`)}
                    {has(`creation.upgrade.${u.id}.desc`) && <small className="muted wiz-sub">{L(`creation.upgrade.${u.id}.desc`)}</small>}
                  </span>
                  <Counter
                    name={L(`creation.upgrade.${u.id}`)}
                    value={n}
                    min={0}
                    max={u.max}
                    // taking Cargo away must not leave more gear than the armour holds
                    canRaise={upgradeSum < pr}
                    onChange={(k) => setUpgrades({ ...upgrades, [u.id]: k })}
                  />
                </li>
              );
            })}
          </ul>
          <p className={`wiz-left${gpUsed <= gpMax ? ' ok' : ''}`} data-gearport={`${gpUsed}/${gpMax}`} role="status">
            {t('ia.gear.port', { used: fmt(gpUsed), max: gpMax })}
          </p>
          <p className="muted small">{t('ia.gear.hint')}</p>
          <div className="wiz-group">
            <h3>{t('ia.gear.weapons')}</h3>
            <ul className="wiz-rows">{c.weapons.map((w) => itemRow('weapon', w))}</ul>
          </div>
          <div className="wiz-group">
            <h3>{t('ia.gear.gear')}</h3>
            <ul className="wiz-rows">{c.gear.map((g) => itemRow('gear', g))}</ul>
          </div>
          <label className="form-field">
            <span>{L(c.fields.squad)}</span>
            <input type="text" name="wiz-squad" maxLength={200} value={squad} onChange={(e) => setSquad(e.target.value)} />
          </label>
          <p className="muted small">{t('ia.squad.hint')}</p>
        </div>
      )}

      {step === 'details' && (
        <div data-step="details">
          <p className="muted small">{t('ia.details.hint')}</p>
          {c.text.map((id) => textField(id, id === 'look' || id === 'gadget'))}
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
          <button
            type="button"
            className="btn primary"
            name="wiz-next"
            disabled={!ready[step]}
            onClick={() => {
              const next = STEPS[at + 1]!;
              if (next === 'skills') enterSkills();
              setStep(next);
            }}
          >
            {t('wiz.next')}
          </button>
        ) : (
          <button type="button" className="btn primary" name="wiz-create" disabled={!ready.armor || busy} onClick={() => void create()}>
            {t('wiz.create')}
          </button>
        )}
      </div>
    </section>
  );
}
