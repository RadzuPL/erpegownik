import { useState } from 'react';
import { api, ApiError, type CampaignItem } from '../api';
import { useI18n } from '../i18n';
import { navigate, useQuery } from '../router';
import { Hint, useFetch } from '../ui';

interface Option {
  date: string;
  time: string;
}

/** A new date poll: a title, the dates to choose from, and whether people without an account may vote. */
export function PollNew() {
  const { t, err } = useI18n();
  const q = useQuery();
  const campaigns = useFetch<{ campaigns: CampaignItem[] }>('/api/campaigns');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [campaignId, setCampaignId] = useState(q.get('campaign') ?? '');
  const [allowGuests, setAllowGuests] = useState(true);
  const [options, setOptions] = useState<Option[]>([
    { date: '', time: '' },
    { date: '', time: '' },
    { date: '', time: '' },
  ]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const mine = (campaigns.data?.campaigns ?? []).filter((c) => c.mine);
  const set = (i: number, patch: Partial<Option>) => setOptions(options.map((o, j) => (j === i ? { ...o, ...patch } : o)));

  async function create() {
    setError(null);
    const filled = options.filter((o) => o.date !== '');
    setBusy(true);
    try {
      const r = await api<{ poll: { token: string } }>('POST', '/api/polls', {
        title,
        description,
        campaignId: campaignId || null,
        allowGuests,
        options: filled.map((o) => ({ date: o.date, time: o.time || null })),
      });
      navigate(`/p/${r.poll.token}`, true);
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
      setBusy(false);
    }
  }

  return (
    <div className="page narrow">
      <div className="page-head">
        <h1>{t('pollNew.title')}</h1>
      </div>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <label className="form-field">
          <span>{t('pollNew.name')}</span>
          <input type="text" name="title" required maxLength={80} placeholder={t('pollNew.namePlaceholder')} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="form-field">
          <span>
            {t('pollNew.description')} <span className="muted small">({t('common.optional')})</span>
          </span>
          <textarea name="description" rows={3} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <label className="form-field">
          <span>{t('pollNew.campaign')}</span>
          <select name="campaign" value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
            <option value="">{t('pollNew.noCampaign')}</option>
            {mine.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="form-field choice">
          <legend>
            {t('pollNew.options')}
            <Hint text={t('pollNew.optionsHint')} />
          </legend>
          {options.map((o, i) => (
            <div className="option-row" key={i}>
              <input type="date" name={`date-${i}`} aria-label={t('pollNew.date')} value={o.date} onChange={(e) => set(i, { date: e.target.value })} />
              <input type="time" name={`time-${i}`} step={300} aria-label={t('pollNew.time')} value={o.time} onChange={(e) => set(i, { time: e.target.value })} />
              <button type="button" className="btn ghost sm" aria-label={t('common.remove')} disabled={options.length <= 2} onClick={() => setOptions(options.filter((_, j) => j !== i))}>
                ×
              </button>
            </div>
          ))}
          <div className="btn-row">
            <button type="button" className="btn sm" disabled={options.length >= 20} onClick={() => setOptions([...options, { date: '', time: options[options.length - 1]?.time ?? '' }])}>
              {t('pollNew.addOption')}
            </button>
          </div>
        </fieldset>
        <label className="choice-row">
          <input type="checkbox" name="allowGuests" checked={allowGuests} onChange={(e) => setAllowGuests(e.target.checked)} />
          <span>{t('pollNew.guests')}</span>
        </label>
        {error && <p className="msg error" role="alert">{error}</p>}
        <div className="btn-row">
          <button type="submit" className="btn primary" disabled={busy}>
            {t('pollNew.create')}
          </button>
        </div>
      </form>
    </div>
  );
}
