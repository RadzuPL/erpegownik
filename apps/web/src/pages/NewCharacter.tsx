import { useEffect, useState } from 'react';
import { sameSystem } from '@chronomancer/engine';
import { api, ApiError, type CampaignItem, type LoadedTemplate } from '../api';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { openNewCard } from '../new-card';
import { Link, useQuery } from '../router';
import { useFetch } from '../ui';
import { ArchetypeWizard } from './ArchetypeWizard';
import { CocWizard } from './CocWizard';
import { CreationWizard } from './CreationWizard';
import { DeltaGreenWizard } from './DeltaGreenWizard';
import { FalloutWizard } from './FalloutWizard';
import { GraalWizard } from './GraalWizard';
import { IronAngelsVehicleWizard } from './IronAngelsVehicleWizard';
import { IronAngelsWizard } from './IronAngelsWizard';
import { KeplerWizard } from './KeplerWizard';
import { MageWizard } from './MageWizard';
import { ObscureWizard } from './ObscureWizard';

export function NewCharacter() {
  const { t, err, lang } = useI18n();
  const { catalog: systems } = useAuth();
  const [systemId, setSystemId] = useState('');
  const [variantId, setVariantId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState<LoadedTemplate | null>(null);
  const [wizard, setWizard] = useState(false);

  // started from a campaign: its game is picked already and the sheet goes into it (openNewCard)
  const campaignId = useQuery().get('campaign');
  const campaign = useFetch<{ campaign: CampaignItem }>(campaignId ? `/api/campaigns/${encodeURIComponent(campaignId)}` : null);
  const target = campaign.data?.campaign;
  const waiting = Boolean(campaignId) && !campaign.data && !campaign.error;

  useEffect(() => {
    if (systemId || !systems[0] || waiting) return;
    const wanted = target?.systemName ? systems.find((s) => sameSystem(target.systemName!, Object.values(s.name))) : undefined;
    const first = wanted ?? systems[0];
    setSystemId(first.id);
    setVariantId(first.variants[0]?.id ?? '');
  }, [systems, systemId, waiting, target]);

  const system = systems.find((s) => s.id === systemId);
  const variant = system?.variants.find((v) => v.id === variantId) ?? system?.variants[0];

  // The template of the picked version: it says whether there is a creation wizard for it
  const templateId = variant?.templateId;
  useEffect(() => {
    setLoaded(null);
    setWizard(false);
    if (!templateId) return;
    let alive = true;
    api<LoadedTemplate>('GET', `/api/templates/${templateId}`).then(
      (l) => alive && setLoaded(l),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [templateId]);
  const hasWizard = Boolean(loaded?.template.creation);

  function pickSystem(id: string) {
    setSystemId(id);
    setVariantId(systems.find((s) => s.id === id)?.variants[0]?.id ?? '');
  }

  async function createBlank() {
    if (!variant) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ character: { id: string } }>('POST', '/api/characters', { templateId: variant.templateId });
      await openNewCard(r.character.id);
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
      setBusy(false);
    }
  }

  return (
    <div className="page narrow">
      <div className="page-head">
        <h1>{t('new.title')}</h1>
      </div>
      {target && <p className="muted">{t('new.forCampaign', { campaign: target.name })}</p>}
      {wizard && loaded?.template.creation ? (
        loaded.template.creation.kind === 'archetype' ? (
          <ArchetypeWizard loaded={loaded} onCancel={() => setWizard(false)} />
        ) : loaded.template.creation.kind === 'obscure' ? (
          <ObscureWizard loaded={loaded} onCancel={() => setWizard(false)} />
        ) : loaded.template.creation.kind === 'ironangels' ? (
          <IronAngelsWizard loaded={loaded} onCancel={() => setWizard(false)} />
        ) : loaded.template.creation.kind === 'ironangels-vehicle' ? (
          <IronAngelsVehicleWizard loaded={loaded} onCancel={() => setWizard(false)} />
        ) : loaded.template.creation.kind === 'kepler' ? (
          <KeplerWizard loaded={loaded} onCancel={() => setWizard(false)} />
        ) : loaded.template.creation.kind === 'deltagreen' ? (
          <DeltaGreenWizard loaded={loaded} onCancel={() => setWizard(false)} />
        ) : loaded.template.creation.kind === 'graal' ? (
          <GraalWizard loaded={loaded} onCancel={() => setWizard(false)} />
        ) : loaded.template.creation.kind === 'coc7' ? (
          <CocWizard loaded={loaded} onCancel={() => setWizard(false)} />
        ) : loaded.template.creation.kind === 'fallout' ? (
          <FalloutWizard loaded={loaded} onCancel={() => setWizard(false)} />
        ) : loaded.template.creation.kind === 'mage' ? (
          <MageWizard loaded={loaded} onCancel={() => setWizard(false)} />
        ) : (
          <CreationWizard loaded={loaded} onCancel={() => setWizard(false)} />
        )
      ) : (
      <section className="panel form">
        <label className="form-field">
          <span>{t('new.system')}</span>
          <select name="system" value={systemId} onChange={(e) => pickSystem(e.target.value)}>
            {systems.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name[lang] ?? s.id}
              </option>
            ))}
          </select>
        </label>
        <label className="form-field">
          <span>{t('new.version')}</span>
          <select name="variant" value={variant?.id ?? ''} onChange={(e) => setVariantId(e.target.value)}>
            {system?.variants.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name[lang] ?? v.id}
              </option>
            ))}
          </select>
        </label>
        {error && <p className="msg error" role="alert">{error}</p>}
        <div className="btn-row">
          <button type="button" className="btn" name="wizard" disabled={!hasWizard} title={hasWizard ? undefined : t('new.wizardSoon')} onClick={() => setWizard(true)}>
            {t('new.wizard')} {!hasWizard && <small>({t('new.wizardSoon')})</small>}
          </button>
          <button type="button" className="btn primary" disabled={!variant || busy} onClick={() => void createBlank()}>
            {t('new.blank')}
          </button>
        </div>
      </section>
      )}
      <p>
        <Link to={target ? `/campaigns/${target.id}` : '/cards'}>← {t('common.back')}</Link>
      </p>
    </div>
  );
}
