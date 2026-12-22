import { useState } from 'react';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { rememberNext } from '../next';
import { Link, navigate, useLocation } from '../router';
import { Hint, useFetch } from '../ui';

interface Preview {
  signedIn: boolean;
  campaign: { id?: string; name: string; systemName: string | null; ownerName: string };
  alreadyMember: boolean;
  claimable: { id: number; name: string; role: string }[];
  needsName: boolean;
}

/** Where an invitation link leads: who invites, to what, and "this is me" for a name the organiser typed in. */
export function Join({ token }: { token: string }) {
  const { t, err } = useI18n();
  const { config, refresh } = useAuth();
  const here = useLocation();
  const preview = useFetch<Preview>(`/api/invites/${encodeURIComponent(token)}`);
  const [claim, setClaim] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (preview.error) {
    return (
      <div className="page narrow">
        <h1>{t('join.title')}</h1>
        <p className="msg error" role="alert">{t('join.invalid')}</p>
      </div>
    );
  }
  const p = preview.data;
  if (!p) return <div className="center muted">{t('common.loading')}</div>;

  const goSign = (to: '/login' | '/register') => {
    rememberNext(here);
    navigate(to);
  };

  async function accept() {
    setError(null);
    setBusy(true);
    try {
      const r = await api<{ campaignId: string }>('POST', `/api/invites/${encodeURIComponent(token)}/accept`, { claim, name });
      // joining may have given the account its name: the greeting and the menu show it at once
      await refresh();
      navigate(`/campaigns/${r.campaignId}`, true);
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
      setBusy(false);
    }
  }

  return (
    <div className="page narrow">
      <h1>{t('join.title')}</h1>
      <p>{p.campaign.ownerName ? t('join.from', { owner: p.campaign.ownerName, campaign: p.campaign.name }) : t('join.noOwner', { campaign: p.campaign.name })}</p>
      {p.campaign.systemName && <p className="muted">{t('join.system', { system: p.campaign.systemName })}</p>}
      {!p.signedIn ? (
        <>
          <p>{t('join.needAccount')}</p>
          <div className="btn-row inline">
            {config.registrationEnabled && (
              <button type="button" className="btn primary" onClick={() => goSign('/register')}>
                {t('auth.register')}
              </button>
            )}
            <button type="button" className={`btn${config.registrationEnabled ? '' : ' primary'}`} onClick={() => goSign('/login')}>
              {t('join.signIn')}
            </button>
          </div>
        </>
      ) : p.alreadyMember ? (
        <>
          <p className="msg ok">{t('join.already')}</p>
          <Link to={`/campaigns/${p.campaign.id}`} className="btn primary">
            {t('join.open')}
          </Link>
        </>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void accept();
          }}
        >
          {p.claimable.length > 0 && (
            <fieldset className="form-field choice">
              <legend>
                {t('join.claimTitle')}
                <Hint text={t('join.claimHint')} />
              </legend>
              {p.claimable.map((c) => (
                <label key={c.id} className="choice-row">
                  <input type="radio" name="claim" checked={claim === c.id} onChange={() => setClaim(c.id)} />
                  <span>{c.name}</span>
                </label>
              ))}
              <label className="choice-row">
                <input type="radio" name="claim" checked={claim === null} onChange={() => setClaim(null)} />
                <span>{t('join.claimNone')}</span>
              </label>
            </fieldset>
          )}
          <label className="form-field">
            <span>
              {t('join.name')}
              <Hint text={t('join.nameHint')} />
            </span>
            <input type="text" name="name" maxLength={40} required={p.needsName && claim === null} placeholder={p.claimable.find((c) => c.id === claim)?.name} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          {error && <p className="msg error" role="alert">{error}</p>}
          <div className="btn-row">
            <button type="submit" className="btn primary" disabled={busy}>
              {t('join.accept')}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
