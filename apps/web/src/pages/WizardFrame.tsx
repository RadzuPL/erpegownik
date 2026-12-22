import { useState, type ReactNode } from 'react';
import type { Values } from '@chronomancer/engine';
import { api, ApiError, type LoadedTemplate } from '../api';
import { useI18n } from '../i18n';
import { navigate } from '../router';
import { WizardSummary, type SummaryRow } from './CreationWizard';

/**
 * The frame of a creation wizard: the list of steps, the summary of the earlier ones, Back / Next and the last button, which makes a blank card, saves the
 * values into it and opens it. A wizard gives its steps and draws the open one.
 */
export function WizardFrame<S extends string>({
  loaded,
  steps,
  step,
  ready,
  summary,
  values,
  onStep,
  onCancel,
  children,
}: {
  loaded: LoadedTemplate;
  steps: Array<{ id: S; label: string }>;
  step: S;
  /** Whether the open step is filled in well enough to go on (on the last one: to make the character). */
  ready: boolean;
  summary: SummaryRow[];
  values(): Values;
  onStep(step: S): void;
  onCancel(): void;
  children: ReactNode;
}) {
  const { t, err } = useI18n();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const at = steps.findIndex((s) => s.id === step);

  async function create() {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    let id: string | null = null;
    try {
      const r = await api<{ character: { id: string } }>('POST', '/api/characters', { templateId: loaded.template.id });
      id = r.character.id;
      await api('PUT', `/api/characters/${id}`, { values: values() });
      navigate(`/c/${id}`, true);
    } catch (e) {
      // no half-made card is left behind
      if (id) await api('DELETE', `/api/characters/${id}`).catch(() => undefined);
      setError(err(e instanceof ApiError ? e.code : 'default'));
      setBusy(false);
    }
  }

  return (
    <section className="panel form wizard" aria-label={t('wiz.title')}>
      <h2>{t('wiz.title')}</h2>
      <ol className="wiz-steps" aria-label={t('wiz.steps')}>
        {steps.map((s, i) => (
          <li key={s.id} className={i === at ? 'on' : i < at ? 'done' : ''} aria-current={i === at ? 'step' : undefined}>
            {i + 1}. {s.label}
          </li>
        ))}
      </ol>
      {at > 0 && <WizardSummary rows={summary} />}
      <div data-step={step}>{children}</div>
      {error && (
        <p className="msg error" role="alert">
          {error}
        </p>
      )}
      <div className="btn-row">
        <button type="button" className="btn ghost" onClick={at === 0 ? onCancel : () => onStep(steps[at - 1]!.id)}>
          {at === 0 ? t('wiz.cancel') : t('wiz.back')}
        </button>
        {at < steps.length - 1 ? (
          <button type="button" className="btn primary" name="wiz-next" disabled={!ready} onClick={() => onStep(steps[at + 1]!.id)}>
            {t('wiz.next')}
          </button>
        ) : (
          <button type="button" className="btn primary" name="wiz-create" disabled={!ready || busy} onClick={() => void create()}>
            {t('wiz.create')}
          </button>
        )}
      </div>
    </section>
  );
}

/** How many points are left, green at zero. */
export function PointsLeft({ left, optional = false }: { left: number; optional?: boolean }) {
  const { t } = useI18n();
  return (
    <p className={`wiz-left${left === 0 || (optional && left > 0) ? ' ok' : ''}`} data-left={left} role="status">
      {left >= 0 ? t('wiz.left', { n: left }) : t('wiz.over', { n: -left })}
    </p>
  );
}
