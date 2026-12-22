import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, type CharacterSummary, type SessionCardMember } from './api';
import { useI18n } from './i18n';
import { Link } from './router';
import { avatarUrl } from './sheet/avatar';
import { accountAvatarUrl, CharacterTag, PersonRow, type MenuAction } from './people';
import { Hint } from './ui';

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
  const isOrganiser = members?.some((m) => m.canSetRole) ?? false;

  function actionsOf(m: SessionCardMember): MenuAction[] {
    const list: MenuAction[] = [];
    if (m.canSetRole && m.rowId !== null) {
      const to = m.role === 'gm' ? 'player' : 'gm';
      list.push({ id: `role-${to}`, label: m.role === 'gm' ? t('sessionCards.makePlayer') : t('sessionCards.makeGm'), onSelect: () => call('PUT', `/api/sessions/${sessionId}/participants/${m.rowId}/role`, { role: to }) });
    }
    if (m.canMarkAbsent && (m.inCampaign || m.absent || m.you)) {
      list.push({
        id: m.absent ? 'present' : 'absent',
        label: m.absent ? (m.you ? t('sessionCards.imPresent') : t('sessionCards.markPresent')) : m.you ? t('sessionCards.imAbsent') : t('sessionCards.markAbsent'),
        onSelect: () => call('PUT', `/api/sessions/${sessionId}/absence`, { userId: m.userId, absent: !m.absent }),
      });
    }
    if (m.canRemove && m.rowId !== null && !m.inCampaign) {
      list.push({ id: 'remove', label: t('sessionCards.remove'), confirm: t('common.confirm'), danger: true, onSelect: () => call('DELETE', `/api/sessions/${sessionId}/participants/${m.rowId}`) });
    }
    return list;
  }

  /** One's own row: the picker sits at the right edge of the row, where the actions are. */
  function pickerOf(m: SessionCardMember) {
    if (!m.canPick || mine.length === 0) return null;
    return (
      <select
        className="inline-select"
        name="session-character"
        aria-label={t('sessionCards.myCharacter')}
        value={m.character && !m.character.fromCampaign ? m.character.id : ''}
        onChange={(e) => void call('PUT', `/api/sessions/${sessionId}/character`, { characterId: e.target.value || null })}
      >
        <option value="">{m.character?.fromCampaign ? `${m.character.name || t('cards.unnamed')} (${t('sessionCards.fromCampaign')})` : t('campaign.pick')}</option>
        {mine.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name || t('cards.unnamed')}
          </option>
        ))}
      </select>
    );
  }

  function characterOf(m: SessionCardMember) {
    if (m.canPick && !m.character && mine.length === 0) return <Link to={`/cards/new${campaignId ? `?campaign=${encodeURIComponent(campaignId)}` : ''}`}>{t('campaign.mine.make')}</Link>;
    if (!m.character) {
      return (
        <span className="muted">
          {t('campaign.noCharacter')}
          {m.you && campaignId && (
            <>
              {' · '}
              <Link to={`/campaigns/${campaignId}`}>{t('sessionCards.toCampaign')}</Link>
            </>
          )}
        </span>
      );
    }
    const name = m.character.name || t('cards.unnamed');
    return (
      <CharacterTag
        name={name}
        link={m.character.canOpen ? <Link to={`/c/${m.character.id}`} title={t('campaign.open')}>{name}</Link> : undefined}
        note={
          <>
            {m.character.fromCampaign && <span className="muted"> ({t('sessionCards.fromCampaign')})</span>}
            {m.you && campaignId && !m.canPick && (
              <>
                {' · '}
                <Link to={`/campaigns/${campaignId}`}>{t('sessionCards.toCampaign')}</Link>
              </>
            )}
          </>
        }
      />
    );
  }

  return (
    <section className="panel-box" aria-labelledby="h-sess-cards">
      <h2 id="h-sess-cards">
        {t('sessionCards.title')}
        <Hint text={[t('sessionCards.hint'), ...(isOrganiser ? [t('sessionCards.roleHint')] : []), ...(isOrganiser && campaignId ? [t('sessionCards.viaCampaignHint')] : [])]} />
      </h2>
      {error && (
        <p className="msg error" role="alert">
          {error}
        </p>
      )}
      {members === null && !error && <p className="muted">{t('common.loading')}</p>}
      {members && members.length > 0 && (
        <ul className="people-list">
          {members.map((m) => (
            <PersonRow
              key={m.userId}
              name={m.playerName || t('campaign.noName')}
              avatarName={m.playerName}
              accountSrc={accountAvatarUrl(m.userId, m.accountAvatar)}
              absent={m.absent}
              attrs={{ 'data-member': m.userId, 'data-absent': m.absent ? '1' : undefined }}
              badges={
                <>
                  {m.you && <span className="muted">{t('campaign.you')}</span>}
                  <span className={`badge ${m.role}`}>{m.role === 'gm' ? t('campaign.role.gm') : t('campaign.role.player')}</span>
                  {m.inCampaign && !m.organiser && <span className="muted small">{t('sessionCards.viaCampaign')}</span>}
                  {m.absent && <span className="badge absent">{t('sessionCards.absent')}</span>}
                </>
              }
              characterSrc={m.character ? avatarUrl(m.character.id, m.character.avatarVersion) : null}
              sub={characterOf(m)}
              aside={pickerOf(m)}
              actions={actionsOf(m)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
