import { useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { Link, navigate } from '../router';

export function NewCharacter() {
  const { t, err, lang } = useI18n();
  const { catalog: systems } = useAuth();
  const [systemId, setSystemId] = useState('');
  const [variantId, setVariantId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!systemId && systems[0]) {
      setSystemId(systems[0].id);
      setVariantId(systems[0].variants[0]?.id ?? '');
    }
  }, [systems, systemId]);

  const system = systems.find((s) => s.id === systemId);
  const variant = system?.variants.find((v) => v.id === variantId) ?? system?.variants[0];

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
      navigate(`/c/${r.character.id}`);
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
          <button type="button" className="btn" disabled title={t('new.wizardSoon')}>
            {t('new.wizard')} <small>({t('new.wizardSoon')})</small>
          </button>
          <button type="button" className="btn primary" disabled={!variant || busy} onClick={() => void createBlank()}>
            {t('new.blank')}
          </button>
        </div>
      </section>
      <p>
        <Link to="/cards">← {t('common.back')}</Link>
      </p>
    </div>
  );
}
