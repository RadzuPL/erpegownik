import { useState } from 'react';
import { iavFits, iavPoints, iavProblems, iavValues, iaVehicleCreation, type IavChoice } from '@chronomancer/engine';
import { api, ApiError, type LoadedTemplate } from '../api';
import { useI18n } from '../i18n';
import { navigate } from '../router';
import { Counter, WizardSummary, type SummaryRow } from './CreationWizard';

type Step = 'model' | 'weapons';
const STEPS: Step[] = ['model', 'weapons'];
const KINDS = ['ironwing', 'transporter', 'other'] as const;

/**
 * The creation wizard of an Iron Angels vehicle (handbook pp. 54-59): a model from the table of p. 58, then the weapon configuration of p. 58 (any weapons
 * the model takes, p. 59, whose cost together is not above its Hull points) and the SQUAD. The numbers come from the template (`creation`, kind
 * `ironangels-vehicle`), the sums and the limits from the engine (`iavehicle.ts`). Everything can be changed on the sheet afterwards: the weapons are
 * configured again before every mission (p. 59).
 */
export function IronAngelsVehicleWizard({ loaded, onCancel }: { loaded: LoadedTemplate; onCancel(): void }) {
  const { t, err, lang } = useI18n();
  const template = loaded.template;
  const c = iaVehicleCreation(template)!;
  const labels = loaded.labels[lang] ?? {};
  const L = (key: string) => labels[key] ?? key;
  const decimal = labels['creation.decimal'] ?? '.';
  const num = (n: number) => String(n).replace('.', decimal);

  const [step, setStep] = useState<Step>('model');
  const [model, setModel] = useState('');
  const [weapons, setWeapons] = useState<Record<string, number>>({});
  const [squad, setSquad] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const at = STEPS.indexOf(step);
  const picked = c.models.find((m) => m.id === model);
  const choice: IavChoice = { model, weapons, squad };
  const problems = iavProblems(c, choice);
  const used = iavPoints(c, weapons);
  const max = picked?.hull ?? 0;
  const fits = picked ? iavFits(c, picked.id) : [];

  function pickModel(id: string) {
    if (id === model) return;
    setModel(id);
    // another model takes other weapons and has another Hull: the configuration starts again
    setWeapons({});
  }

  async function create() {
    if (problems.length > 0 || busy) return;
    setBusy(true);
    setError(null);
    let id: string | null = null;
    try {
      const r = await api<{ character: { id: string } }>('POST', '/api/characters', { templateId: template.id });
      id = r.character.id;
      await api('PUT', `/api/characters/${id}`, { values: iavValues(c, choice, { label: L, decimal }) });
      navigate(`/c/${id}`, true);
    } catch (e) {
      // no half-made card is left behind
      if (id) await api('DELETE', `/api/characters/${id}`).catch(() => undefined);
      setError(err(e instanceof ApiError ? e.code : 'default'));
      setBusy(false);
    }
  }

  const facts = (m: (typeof c.models)[number]) =>
    [
      t('iav.model.crew', { n: m.crew }),
      t('iav.model.hull', { n: m.hull }),
      m.armor !== undefined ? t('iav.model.armor', { n: m.armor }) : '',
      t('iav.model.ai', { x: m.ai[0], y: m.ai[1] }),
      m.powerCore !== undefined ? t('iav.model.core', { n: m.powerCore }) : '',
    ]
      .filter(Boolean)
      .join(' · ');

  const summary: SummaryRow[] = [];
  if (at >= 1 && picked) summary.push({ label: L(c.fields.model), value: `${L(`creation.model.${picked.id}`)} · ${facts(picked)}` });

  return (
    <section className="panel form wizard" aria-label={t('wiz.title')}>
      <h2>{t('wiz.title')}</h2>
      <ol className="wiz-steps" aria-label={t('wiz.steps')}>
        {STEPS.map((s, i) => (
          <li key={s} className={s === step ? 'on' : i < at ? 'done' : ''} aria-current={s === step ? 'step' : undefined}>
            {i + 1}. {t(s === 'model' ? 'iav.step.model' : 'iav.step.weapons')}
          </li>
        ))}
      </ol>

      {at > 0 && <WizardSummary rows={summary} />}

      {step === 'model' && (
        <div data-step="model">
          <p className="muted small">{t('iav.model.hint', { page: c.page })}</p>
          {KINDS.map((kind) => {
            const models = c.models.filter((m) => m.kind === kind);
            if (models.length === 0) return null;
            return (
              <div key={kind} className="wiz-group">
                <h3>{L(`creation.kind.${kind}`)}</h3>
                <ul className="wiz-types">
                  {models.map((m) => (
                    <li key={m.id}>
                      <button type="button" className={`wiz-type${m.id === model ? ' on' : ''}`} data-type={m.id} aria-pressed={m.id === model} onClick={() => pickModel(m.id)}>
                        <strong>
                          {L(`creation.model.${m.id}`)}
                          {m.starter ? ' ★' : ''}
                        </strong>
                        <small>{facts(m)}</small>
                        <small>{t('iav.model.size', { mass: num(m.mass), length: num(m.length), speed: L(`creation.model.${m.id}.speed`) })}</small>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          <p className="muted small">{t('iav.model.starter')}</p>
        </div>
      )}

      {step === 'weapons' && picked && (
        <div data-step="weapons">
          <p className="muted small">{t('iav.weapons.hint')}</p>
          {fits.length === 0 ? (
            <p className="muted" data-iav-none>
              {t('iav.weapons.none')}
            </p>
          ) : (
            <ul className="wiz-rows">
              {fits.map((w) => {
                const n = weapons[w.id] ?? 0;
                const key = `creation.vweapon.${w.id}`;
                return (
                  <li key={w.id} data-item={w.id} data-count={n}>
                    <span className="wiz-name">
                      {L(key)}
                      <small className="muted wiz-sub">
                        {[
                          t('ia.gear.damage', { n: w.dmg }),
                          t('ia.gear.mod', { n: w.mod >= 0 ? `+${w.mod}` : String(w.mod) }),
                          L(`creation.range.${w.range}`),
                          t(w.rocket ? 'iav.weapons.costEach' : 'iav.weapons.cost', { n: w.cost }),
                        ].join(' · ')}
                      </small>
                      <small className="muted wiz-sub">{L(`${key}.traits`)}</small>
                    </span>
                    <Counter name={L(key)} value={n} min={0} max={20} canRaise={used + w.cost <= max} onChange={(k) => setWeapons({ ...weapons, [w.id]: k })} />
                  </li>
                );
              })}
            </ul>
          )}
          <p className={`wiz-left${used <= max ? ' ok' : ''}`} data-points={`${used}/${max}`} role="status">
            {t('iav.weapons.points', { used, max })}
          </p>
          <label className="form-field">
            <span>{L(c.fields.squad)}</span>
            <input type="text" name="wiz-squad" maxLength={200} value={squad} onChange={(e) => setSquad(e.target.value)} />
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
        {step === 'model' ? (
          <button type="button" className="btn primary" name="wiz-next" disabled={!picked} onClick={() => setStep('weapons')}>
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
