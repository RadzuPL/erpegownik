import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, type CharacterSummary, type SessionCardMember } from './api';
import { useI18n } from './i18n';
import { Link } from './router';
import { avatarUrl } from './sheet/avatar';
import { DangerButton } from './ui';

/**
 * Who plays what in one session: every account that is in it with the card they bring, a picker for one's own card, a link to the
 * whole card for whoever may open it (its owner and the game masters of the session), and, for the organiser, a button that makes
 * somebody a game master of the session. What each person may see is decided by the server (`routes/session-cards.ts`); the panel
 * hides itself when the server answers 404.
 */
export function SessionCards({ sessionId }: { sessionId: string }) {
  const { t, err } = useI18n();
  const [members, setMembers] = useState<SessionCardMember[] | null>(null);
  const [campaignId, setCampaignId] = useState<string | null>(null);
  const [mine, setMine] = useState<CharacterSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api<{ campaignId: string | null; members: SessionCardMember[] }>('GET', `/api/sessions/${sessionId}/cards`);
      setMembers(r.members);
      setCampaignId(r.campaignId);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setHidden(true);
      else setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }, [sessionId, err]);

  useEffect(() => {
    void load();
    api<{ characters: CharacterSummary[] }>('GET', '/api/characters').then((r) => setMine(r.characters), () => undefined);
  }, [load]);

  async function call(method: 'PUT' | 'DELETE', path: string, body?: unknown) {
    setError(null);
    try {
      await api(method, path, body);
      await load();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  if (hidden) return null;
  const me = members?.find((m) => m.you);
  const isOrganiser = members?.some((m) => m.canSetRole) ?? false;

  return (
    <section className="panel-box stack" aria-labelledby="h-sess-cards">
      <h2 id="h-sess-cards">{t('sessionCards.title')}</h2>
      <p className="muted small">{t('sessionCards.hint')}</p>
      {error && (
        <p className="msg error" role="alert">
          {error}
        </p>
      )}
      {members === null && !error && <p className="muted">{t('common.loading')}</p>}
      {me && me.canPick && (
        <label className="form-field">
          <span>{t('sessionCards.myCharacter')}</span>
          {mine.length === 0 ? (
            <span className="muted">{t('campaign.noCards')}</span>
          ) : (
            <select
              name="session-character"
              value={me.character && !me.character.fromCampaign ? me.character.id : ''}
              onChange={(e) => void call('PUT', `/api/sessions/${sessionId}/character`, { characterId: e.target.value || null })}
            >
              <option value="">{me.character?.fromCampaign ? `${me.character.name || t('cards.unnamed')} (${t('sessionCards.fromCampaign')})` : t('campaign.pick')}</option>
              {mine.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name || t('cards.unnamed')}
                </option>
              ))}
            </select>
          )}
        </label>
      )}
      {me && !me.canPick && campaignId && (
        <p className="muted small">
          {t('sessionCards.pickInCampaign')} <Link to={`/campaigns/${campaignId}`}>{t('sessionCards.toCampaign')}</Link>
        </p>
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
              <tr key={m.userId} data-member={m.userId} data-absent={m.absent ? '1' : undefined} className={m.absent ? 'is-absent' : undefined}>
                <td>
                  <strong>{m.playerName || t('campaign.noName')}</strong> {m.you && <span className="muted">{t('campaign.you')}</span>}
                  <span className={`badge ${m.role}`}>{m.role === 'gm' ? t('campaign.role.gm') : t('campaign.role.player')}</span>
                  {m.canSetRole && m.rowId !== null && (
                    <button
                      type="button"
                      className="btn ghost sm"
                      data-set-role={m.role === 'gm' ? 'player' : 'gm'}
                      onClick={() => void call('PUT', `/api/sessions/${sessionId}/participants/${m.rowId}/role`, { role: m.role === 'gm' ? 'player' : 'gm' })}
                    >
                      {m.role === 'gm' ? t('sessionCards.makePlayer') : t('sessionCards.makeGm')}
                    </button>
                  )}
                  {m.inCampaign && !m.organiser && <span className="muted small"> {t('sessionCards.viaCampaign')}</span>}
                  {m.absent && <span className="badge absent">{t('sessionCards.absent')}</span>}
                  {m.canMarkAbsent && (m.inCampaign || m.absent || m.you) && (
                    <button
                      type="button"
                      className="btn ghost sm"
                      data-absent-toggle={m.absent ? 'back' : 'away'}
                      title={m.absent ? t('sessionCards.presentHint') : t('sessionCards.absentHint')}
                      onClick={() => void call('PUT', `/api/sessions/${sessionId}/absence`, { userId: m.userId, absent: !m.absent })}
                    >
                      {m.absent ? (m.you ? t('sessionCards.imPresent') : t('sessionCards.markPresent')) : m.you ? t('sessionCards.imAbsent') : t('sessionCards.markAbsent')}
                    </button>
                  )}
                  {m.canRemove && m.rowId !== null && !m.inCampaign && (
                    <DangerButton small label={t('sessionCards.remove')} onConfirm={() => call('DELETE', `/api/sessions/${sessionId}/participants/${m.rowId}`)} />
                  )}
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
                      {m.character.fromCampaign && <span className="muted small"> ({t('sessionCards.fromCampaign')})</span>}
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
      {isOrganiser && <p className="muted small">{t('sessionCards.roleHint')}</p>}
      {isOrganiser && campaignId && <p className="muted small">{t('sessionCards.viaCampaignHint')}</p>}
    </section>
  );
}
