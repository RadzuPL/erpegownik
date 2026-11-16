import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, type CampaignCardMember, type CharacterSummary } from './api';
import { useI18n } from './i18n';
import { Link } from './router';
import { avatarUrl } from './sheet/avatar';

/**
 * Who plays what in a campaign: every member with the card they put in, and a picker for one's own card.
 * What a member sees of someone else's card (name, player, picture) and who opens the whole of it is decided by the server;
 * the panel hides itself for anyone who is not a member (an administrator, for example), since the server answers 404 there.
 */
export function CampaignCards({ campaignId }: { campaignId: string }) {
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
  const me = members?.find((m) => m.you);

  return (
    <section className="panel-box stack" aria-labelledby="h-camp-cards">
      <h2 id="h-camp-cards">{t('campaign.cardsTitle')}</h2>
      <p className="muted small">{t('campaign.gmSees')}</p>
      {error && (
        <p className="msg error" role="alert">
          {error}
        </p>
      )}
      {members === null && !error && <p className="muted">{t('common.loading')}</p>}
      {me && (
        <label className="form-field">
          <span>{t('campaign.myCharacter')}</span>
          {mine.length === 0 ? (
            <span className="muted">{t('campaign.noCards')}</span>
          ) : (
            <select name="my-character" value={me.character?.id ?? ''} onChange={(e) => void pick(e.target.value)}>
              <option value="">{t('campaign.pick')}</option>
              {mine.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name || t('cards.unnamed')}
                </option>
              ))}
            </select>
          )}
        </label>
      )}
      {members && members.length > 0 && (
        <table className="grid-table members">
          <thead>
            <tr>
              <th>{t('campaign.player')}</th>
              <th>{t('campaign.character')}</th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.memberId} data-member={m.userId}>
                <td>
                  <strong>{m.playerName || t('campaign.noName')}</strong> {m.you && <span className="muted">{t('campaign.you')}</span>}
                  <span className={`badge ${m.role}`}>{m.role === 'gm' ? t('campaign.role.gm') : t('campaign.role.player')}</span>
                </td>
                <td>
                  {m.character ? (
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
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
