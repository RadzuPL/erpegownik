import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, type CampaignCardMember, type CampaignItem, type CharacterSummary, type Member } from './api';
import { useI18n } from './i18n';
import { Link } from './router';
import { avatarUrl } from './sheet/avatar';
import { accountAvatarUrl, CharacterTag, PersonRow } from './people';
import { useMemberActions } from './transfer';
import { Hint, useFetch } from './ui';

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
        <ul className="people-list">
          {members.map((m) => {
            const account = adminOf.get(m.memberId);
            return <CampaignPerson key={m.memberId} campaignId={campaignId} m={m} account={account} admin={props.admin} mine={mine} onPick={pick} />;
          })}
        </ul>
      )}
    </section>
  );
}

/**
 * What a player does first in a campaign: a sheet of their own in it. With none chosen it says so and offers the two ways (a new sheet,
 * which goes into the campaign by itself, or one they have); with one chosen it is the short way to that sheet.
 */
export function MyCharacterPanel({ campaignId }: { campaignId: string }) {
  const { t, err } = useI18n();
  const cards = useFetch<{ members: CampaignCardMember[] }>(`/api/campaigns/${campaignId}/cards`);
  const mine = useFetch<{ characters: CharacterSummary[] }>('/api/characters');
  const [error, setError] = useState<string | null>(null);
  const me = cards.data?.members.find((m) => m.you);
  if (!me || !mine.data) return null;

  async function pick(characterId: string) {
    setError(null);
    try {
      await api('PUT', `/api/campaigns/${campaignId}/character`, { characterId });
      cards.reload();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  const make = `/cards/new?campaign=${encodeURIComponent(campaignId)}`;
  return (
    <section className="panel-box stack" data-tour="my-character" aria-labelledby="h-my-character">
      <h2 id="h-my-character">{t('campaign.mine.title')}</h2>
      {me.character ? (
        <>
          <p>
            <strong>{me.character.name || t('cards.unnamed')}</strong>
          </p>
          <div className="btn-row inline">
            <Link to={`/c/${me.character.id}`} className="btn primary">
              {t('campaign.mine.open')}
            </Link>
          </div>
        </>
      ) : (
        <>
          <p>{t(mine.data.characters.length > 0 ? 'campaign.mine.noneHave' : 'campaign.mine.none')}</p>
          <div className="btn-row inline">
            <Link to={make} className="btn primary">
              {t('campaign.mine.make')}
            </Link>
            {mine.data.characters.length > 0 && (
              <select name="first-character" aria-label={t('campaign.myCharacter')} value="" onChange={(e) => e.target.value && void pick(e.target.value)}>
                <option value="">{t('campaign.mine.pick')}</option>
                {mine.data.characters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name || t('cards.unnamed')}
                  </option>
                ))}
              </select>
            )}
          </div>
        </>
      )}
      {error && (
        <p className="msg error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function CampaignPerson(props: {
  campaignId: string;
  m: CampaignCardMember;
  account: Member | undefined;
  admin: { campaign: CampaignItem; members: Member[]; onRemove(m: Member): void | Promise<void>; onChanged(): void } | undefined;
  mine: CharacterSummary[];
  onPick(characterId: string): void | Promise<void>;
}) {
  const { t } = useI18n();
  const { m, account, admin, mine } = props;
  // A hook may not be called conditionally, so a row without an account of its own gets a stand-in that is never used.
  const own = useMemberActions({
    campaign: admin?.campaign ?? ({} as CampaignItem),
    member: account ?? ({ id: 0, name: '', role: 'player' } as unknown as Member),
    onRemove: admin?.onRemove ?? (() => undefined),
    onChanged: admin?.onChanged ?? (() => undefined),
  });
  const managed = Boolean(admin && account);
  // the owner's page reloads the campaign after a change, the cards of the people are loaded apart: the role the owner just set wins
  const role = account?.role ?? m.role;
  const characterName = m.character ? m.character.name || t('cards.unnamed') : '';
  // the second line is the same for everybody: the character as a link to its sheet, or that none is chosen; one's own row also has the picker
  const link = m.character ? <Link to={`/c/${m.character.id}`} title={t('campaign.open')}>{characterName}</Link> : undefined;
  let sub;
  let aside;
  if (m.character) sub = <CharacterTag name={characterName} link={m.character.canOpen ? link : undefined} />;
  else if (m.you && role !== 'gm' && mine.length === 0) sub = <Link to={`/cards/new?campaign=${encodeURIComponent(props.campaignId)}`}>{t('campaign.mine.make')}</Link>;
  else sub = <span className="muted">{t('campaign.noCharacter')}</span>;
  if (m.you && mine.length > 0) {
    aside = (
      <select className="inline-select" name="my-character" aria-label={t('campaign.myCharacter')} value={m.character?.id ?? ''} onChange={(e) => void props.onPick(e.target.value)}>
        <option value="">{t('campaign.pick')}</option>
        {mine.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name || t('cards.unnamed')}
          </option>
        ))}
      </select>
    );
  }
  return (
    <PersonRow
      name={m.playerName || t('campaign.noName')}
      avatarName={m.playerName}
      accountSrc={accountAvatarUrl(m.userId, m.accountAvatar)}
      attrs={{ 'data-member': m.userId, 'data-member-name': m.playerName }}
      badges={
        <>
          {m.you && <span className="muted">{t('campaign.you')}</span>}
          <span className={`badge ${role}`}>{role === 'gm' ? t('campaign.role.gm') : t('campaign.role.player')}</span>
        </>
      }
      characterSrc={m.character ? avatarUrl(m.character.id, m.character.avatarVersion) : null}
      sub={sub}
      aside={aside}
      actions={managed ? own.actions : undefined}
      below={managed ? own.status : undefined}
    />
  );
}
