import { useState, type ReactNode } from 'react';
import { api, ApiError, type CampaignItem, type Member, type PersonRole } from './api';
import { useI18n } from './i18n';
import { personName } from './social';
import type { MenuAction } from './people';

/**
 * What the owner of a campaign does with one of its accounts: the role (a game master reads the sheets of the players and writes
 * announcements), taking them out, and handing the campaign over. The actions go into the menu of the person's row; `status` is what the
 * row shows under itself (an offer that waits, the question before one is sent, an error). A hand-over is an offer: it moves only when
 * the other person accepts.
 */
export function useMemberActions(props: { campaign: CampaignItem; member: Member; onRemove(m: Member): void | Promise<void>; onChanged(): void }): { actions: MenuAction[]; status: ReactNode } {
  const { t, err } = useI18n();
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const c = props.campaign;
  const m = props.member;
  const name = personName(m.name, t);
  const offered = c.transferTo === m.id;

  async function act(run: () => Promise<unknown>) {
    setError(null);
    setBusy(true);
    try {
      await run();
      setAsking(false);
      props.onChanged();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    } finally {
      setBusy(false);
    }
  }

  const setRole = (role: PersonRole) => act(() => api('PUT', `/api/campaigns/${c.id}/members/${m.id}/role`, { role }));
  const offer = () => act(() => api('POST', `/api/campaigns/${c.id}/transfer`, { memberId: m.id }));
  const withdraw = () => act(() => api('DELETE', `/api/campaigns/${c.id}/transfer`));

  const to: PersonRole = m.role === 'gm' ? 'player' : 'gm';
  const actions: MenuAction[] = [{ id: `role-${to}`, label: m.role === 'gm' ? t('sessionCards.makePlayer') : t('sessionCards.makeGm'), onSelect: () => setRole(to) }];
  if (!offered) actions.push({ id: 'transfer', label: t('transfer.offer'), onSelect: () => setAsking(true) });
  actions.push({ id: 'remove', label: t('campaign.removeMember'), confirm: t('common.confirm'), danger: true, onSelect: () => props.onRemove(m) });

  const status = (
    <>
      {offered && (
        <span className="transfer-note">
          <span className="badge gm">{t('transfer.pending', { name })}</span>
          <button type="button" className="btn ghost sm" disabled={busy} onClick={() => void withdraw()}>
            {t('transfer.withdraw')}
          </button>
        </span>
      )}
      {!offered && asking && (
        <span className="transfer-note">
          <span>{t('transfer.ask', { name })}</span>
          <button type="button" className="btn primary sm" disabled={busy} onClick={() => void offer()}>
            {t('transfer.send')}
          </button>
          <button type="button" className="btn ghost sm" onClick={() => setAsking(false)}>
            {t('common.cancel')}
          </button>
        </span>
      )}
      {error && (
        <span className="msg error" role="alert">
          {error}
        </span>
      )}
    </>
  );
  return { actions, status: offered || asking || error ? status : null };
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
