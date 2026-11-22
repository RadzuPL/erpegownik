import { parseSettings } from '@chronomancer/engine';
import { hasPublicSection } from '../access';
import type { App } from '../context';
import { all, one, run } from '../db';
import { HttpError, type Ctx, type Router } from '../http';
import { requireUser } from '../session';
import { pinnedCampaigns } from './roll-log';

interface MemberCard {
  member_id: number;
  user_id: string;
  role: 'player' | 'gm';
  name: string;
  display_name: string | null;
  character_id: string | null;
  char_name: string | null;
  template_id: string | null;
  data: string | null;
  avatar_at: string | null;
  account_avatar: string | null;
}

/**
 * The cards in a campaign. Each member puts one of their own cards in (or takes it out). What the others see of it is decided
 * in `access.ts` (`accessTo`): the members see the name of the character, the name of the player and the picture; the whole card
 * is opened by its owner, a GM of the campaign and an administrator. Someone who is not a member gets 404, as for the rest of
 * a campaign.
 */
export function registerCampaignCardRoutes(r: Router, app: App) {
  /** The viewer's own row in the campaign, or 404. */
  const membership = (ctx: Ctx) => {
    const user = requireUser(app, ctx);
    const campaignId = ctx.params['id'] ?? '';
    const mine = one<{ role: 'player' | 'gm' }>(app.db, 'SELECT role FROM campaign_members WHERE campaign_id = ? AND user_id = ?', campaignId, user.id);
    if (!mine) throw new HttpError(404, 'not_found');
    return { user, campaignId, role: mine.role };
  };

  /** Sets the card's `logCampaign` to `to` when it is empty (`only` null) or when it is `only`; a changed block of settings counts as a change (`settings_rev`). */
  const retarget = (cardId: string, to: string | null, only: string | null) => {
    const row = one<{ settings: string }>(app.db, 'SELECT settings FROM characters WHERE id = ?', cardId);
    if (!row) return;
    const settings = parseSettings(JSON.parse(row.settings) as unknown);
    if (only === null ? settings.logCampaign !== null : settings.logCampaign !== only) return;
    run(app.db, 'UPDATE characters SET settings = ?, settings_rev = settings_rev + 1 WHERE id = ?', JSON.stringify({ ...settings, logCampaign: to }), cardId);
  };

  r.add('GET', '/api/campaigns/:id/cards', (ctx) => {
    const { user, campaignId, role } = membership(ctx);
    const rows = all<MemberCard>(
      app.db,
      `SELECT m.id AS member_id, m.user_id, m.role, m.name, u.display_name, u.avatar_at AS account_avatar, m.character_id,
              ch.name AS char_name, ch.template_id, ch.data,
              (SELECT updated_at FROM character_avatars a WHERE a.character_id = ch.id) AS avatar_at
       FROM campaign_members m
       LEFT JOIN users u ON u.id = m.user_id
       LEFT JOIN characters ch ON ch.id = m.character_id AND ch.owner_id = m.user_id
       WHERE m.campaign_id = ? AND m.user_id IS NOT NULL
       ORDER BY (m.role = 'gm') DESC, m.id`,
      campaignId,
    );
    ctx.json(200, {
      myRole: role,
      members: rows.map((m) => {
        // the player's own wording on the card, else the name they chose; never an e-mail address
        let typed = '';
        if (m.data) {
          try {
            const v = (JSON.parse(m.data) as Record<string, unknown>)['player'];
            if (typeof v === 'string') typed = v.trim();
          } catch {
            /* a card that does not read shows the account name */
          }
        }
        const chosen = m.display_name || m.name;
        return {
          memberId: m.member_id,
          userId: m.user_id,
          role: m.role,
          you: m.user_id === user.id,
          playerName: typed || chosen,
          accountAvatar: m.account_avatar,
          character:
            m.character_id && m.char_name !== null
              ? {
                  id: m.character_id,
                  name: m.char_name,
                  templateId: m.template_id,
                  avatarVersion: m.avatar_at,
                  // the whole card: its owner, a GM of this campaign or an administrator; the others read the basics when the template has any
                  canOpen: m.user_id === user.id || role === 'gm' || user.role === 'admin' || (m.template_id !== null && hasPublicSection(app, m.template_id)),
                }
              : null,
        };
      }),
    });
  });

  /** A member puts one of their own cards into the campaign, or takes it out with null. */
  r.add('PUT', '/api/campaigns/:id/character', (ctx) => {
    const { user, campaignId } = membership(ctx);
    const id = ctx.object()['characterId'];
    if (id !== null && typeof id !== 'string') throw new HttpError(400, 'invalid_body');
    if (id !== null && !one(app.db, 'SELECT 1 FROM characters WHERE id = ? AND owner_id = ?', id, user.id)) throw new HttpError(404, 'not_found');
    const before = one<{ character_id: string | null }>(app.db, 'SELECT character_id FROM campaign_members WHERE campaign_id = ? AND user_id = ?', campaignId, user.id)?.character_id ?? null;
    run(app.db, 'UPDATE campaign_members SET character_id = ? WHERE campaign_id = ? AND user_id = ?', id, campaignId, user.id);
    // the card's rolls go to the log of the campaign the card is put in, when it is put in only this one and has no other target yet
    if (id !== null && pinnedCampaigns(app, user.id, id).length === 1) retarget(id, campaignId, null);
    // a card taken out of a campaign is no longer logged there
    if (before !== null && before !== id) retarget(before, null, campaignId);
    ctx.json(200, { ok: true });
  });
}
