import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, type CampaignCardMember, type CampaignItem, type CharacterSummary, type Member } from './api';
import { useI18n } from './i18n';
import { Link } from './router';
import { avatarUrl } from './sheet/avatar';
import { MemberActions } from './transfer';
import { Hint } from './ui';

/**
 * The accounts of a campaign in one table: who they are, the card they put in (a picker in one's own row), and, for the owner, what to do
 * with each of them (`admin`: the role, taking out, handing the campaign over).
 * What a member sees of someone else's card (name, player, picture) and who opens the whole of it is decided by the server;
 * the panel hides itself for anyone who is not a member (an administrator, for example), since the server answers 404 there.
 */
export function CampaignCards(props: { campaignId: string; admin?: { campaign: CampaignItem; members: Member[]; onRemove(m: Member): void | Promise<void>; onChanged(): void } }) {
  const campaignId = props.campaignId;
  const { t, err } = useI18n();
  const [members, setMembers] = useState<CampaignCardMember[] | null>(null);
  const [mine, setMine] = useState<CharacterSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api<{ members: CampaignCardMember[] }>('GET', `/api/campaigns/${campaignId}/cards`);
      setMembers(r.members);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setHidden(true);
      else setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }, [campaignId, err]);

  useEffect(() => {
    void load();
    api<{ characters: CharacterSummary[] }>('GET', '/api/characters').then((r) => setMine(r.characters), () => undefined);
  }, [load]);

  async function pick(characterId: string) {
    setError(null);
    try {
      await api('PUT', `/api/campaigns/${campaignId}/character`, { characterId: characterId || null });
      await load();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  if (hidden) return null;
  const adminOf = new Map((props.admin?.members ?? []).map((m) => [m.id, m]));
  const hint = [t('campaign.membersHint'), t('campaign.gmSees'), ...(props.admin && adminOf.size > 0 ? [t('campaign.gmHint'), t('transfer.hint')] : [])];

  return (
    <section className="panel-box stack" aria-labelledby="h-camp-cards">
      <h2 id="h-camp-cards">
        {t('campaign.membersTitle')}
        <Hint text={hint} />
      </h2>
      {error && (
        <p className="msg error" role="alert">
          {error}
        </p>
      )}
      {members === null && !error && <p className="muted">{t('common.loading')}</p>}
      {members && members.length > 0 && (
        <table className={`grid-table members${props.admin ? ' member-admin' : ''}`}>
          <thead>
            <tr>
              <th>{t('campaign.player')}</th>
              <th>{t('campaign.character')}</th>
              {props.admin && <th />}
            </tr>
          </thead>
          <tbody>
            {members.map((m) => {
              const account = adminOf.get(m.memberId);
              return (
                <tr key={m.memberId} data-member={m.userId} data-member-name={m.playerName}>
                  <td>
                    <strong>{m.playerName || t('campaign.noName')}</strong> {m.you && <span className="muted">{t('campaign.you')}</span>}
                    {!account && <span className={`badge ${m.role}`}>{m.role === 'gm' ? t('campaign.role.gm') : t('campaign.role.player')}</span>}
                  </td>
                  <td>
                    {m.you ? (
                      mine.length === 0 ? (
                        <span className="muted">{t('campaign.noCards')}</span>
                      ) : (
                        <select name="my-character" aria-label={t('campaign.myCharacter')} value={m.character?.id ?? ''} onChange={(e) => void pick(e.target.value)}>
                          <option value="">{t('campaign.pick')}</option>
                          {mine.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name || t('cards.unnamed')}
                            </option>
                          ))}
                        </select>
                      )
                    ) : m.character ? (
                      <span className="member-card">
                        {m.character.avatarVersion && <img className="member-avatar" src={avatarUrl(m.character.id, m.character.avatarVersion)!} alt="" />}
                        {m.character.canOpen ? (
                          <Link to={`/c/${m.character.id}`} title={t('campaign.open')}>
                            {m.character.name || t('cards.unnamed')}
                          </Link>
                        ) : (
                          <strong>{m.character.name || t('cards.unnamed')}</strong>
                        )}
                      </span>
                    ) : (
                      <span className="muted">{t('campaign.noCharacter')}</span>
                    )}
                  </td>
                  {props.admin && (
                    <td className="actions">
                      {account && <MemberActions campaign={props.admin.campaign} member={account} onRemove={props.admin.onRemove} onChanged={props.admin.onChanged} />}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
