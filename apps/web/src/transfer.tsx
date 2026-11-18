import { useState } from 'react';
import { api, ApiError, type CampaignItem, type Member, type PersonRole } from './api';
import { useI18n } from './i18n';
import { personName } from './social';
import { DangerButton } from './ui';

/**
 * The accounts of a campaign, for its owner: the role of each (a game master reads the sheets of the players and writes announcements),
 * taking somebody out, and handing the campaign over. A hand-over is an offer: it moves only when the other person accepts.
 */
export function MemberAdmin(props: { campaign: CampaignItem; members: Member[]; onRemove(m: Member): void | Promise<void>; onChanged(): void }) {
  const { t, err } = useI18n();
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const c = props.campaign;

  async function act(run: () => Promise<unknown>) {
    setError(null);
    setBusy(true);
    try {
      await run();
      setAsking(null);
      props.onChanged();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    } finally {
      setBusy(false);
    }
  }

  const setRole = (m: Member, role: PersonRole) => act(() => api('PUT', `/api/campaigns/${c.id}/members/${m.id}/role`, { role }));
  const offer = (m: Member) => act(() => api('POST', `/api/campaigns/${c.id}/transfer`, { memberId: m.id }));
  const withdraw = () => act(() => api('DELETE', `/api/campaigns/${c.id}/transfer`));

  return (
    <>
      {error && <p className="msg error" role="alert">{error}</p>}
      <ul className="member-list member-admin">
        {props.members.map((m) => {
          const name = personName(m.name, t);
          const offered = c.transferTo === m.id;
          return (
            <li key={m.id} data-member={m.name}>
              <span className="member-name">{name}</span>
              <select
                className="role-select"
                name="memberRole"
                aria-label={t('campaign.memberRole', { name })}
                value={m.role}
                disabled={busy}
                onChange={(e) => void setRole(m, e.target.value as PersonRole)}
              >
                <option value="player">{t('role.player')}</option>
                <option value="gm">{t('role.gm')}</option>
              </select>
              <DangerButton label={t('campaign.removeMember')} onConfirm={() => props.onRemove(m)} small />
              {offered && (
                <span className="transfer-note">
                  <span className="badge gm">{t('transfer.pending', { name })}</span>
                  <button type="button" className="btn ghost sm" disabled={busy} onClick={() => void withdraw()}>
                    {t('transfer.withdraw')}
                  </button>
                </span>
              )}
              {!offered && asking !== m.id && (
                <button type="button" className="btn sm" disabled={busy} onClick={() => setAsking(m.id)}>
                  {t('transfer.offer')}
                </button>
              )}
              {!offered && asking === m.id && (
                <span className="transfer-note">
                  <span>{t('transfer.ask', { name })}</span>
                  <button type="button" className="btn primary sm" disabled={busy} onClick={() => void offer(m)}>
                    {t('transfer.send')}
                  </button>
                  <button type="button" className="btn ghost sm" onClick={() => setAsking(null)}>
                    {t('common.cancel')}
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** What a campaign that was offered to the viewer shows at the top: who offers it, and the two answers. */
export function TransferOffer(props: { campaign: CampaignItem; onAnswered(): void }) {
  const { t, err } = useI18n();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const c = props.campaign;
  const from = c.members.find((m) => m.owner);
  const name = from && from.name !== '' ? from.name : t('people.organiser');

  async function accept() {
    setError(null);
    setBusy(true);
    try {
      await api('POST', `/api/campaigns/${c.id}/transfer/accept`);
      props.onAnswered();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    } finally {
      setBusy(false);
    }
  }
  async function decline() {
    setError(null);
    setBusy(true);
    try {
      await api('DELETE', `/api/campaigns/${c.id}/transfer`);
      props.onAnswered();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel-box transfer-offer" aria-labelledby="h-offer">
      <h2 id="h-offer">{t('transferOffer.title')}</h2>
      <p>{t('transferOffer.text', { name })}</p>
      {error && <p className="msg error" role="alert">{error}</p>}
      <div className="btn-row inline">
        <button type="button" className="btn primary" disabled={busy} onClick={() => void accept()}>
          {t('transferOffer.accept')}
        </button>
        <button type="button" className="btn ghost" disabled={busy} onClick={() => void decline()}>
          {t('transferOffer.decline')}
        </button>
      </div>
    </section>
  );
}
