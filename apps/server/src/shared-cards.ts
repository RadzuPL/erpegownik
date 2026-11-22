import type { App } from './context';
import { run } from './db';

/**
 * The shared cards of a campaign (`campaign_shared_cards`, migration 27) are put there by a game master with their own card, and the
 * campaign relies on that person for it: the card is theirs, they may delete it, and they are the one who answers for it staying there.
 * So whenever that person stops being a game master of the campaign (they leave, are removed, are made a player, hand the campaign over)
 * the card is taken out of it. The card is not touched and stays with its owner; the new game master puts their own in, or a copy of
 * the old one (a card can be sent to them). Nothing is told to the members: the panel of the campaign shows an empty place again.
 */
export function dropSharedOf(app: App, campaignId: string, userId: string): void {
  run(app.db, 'DELETE FROM campaign_shared_cards WHERE campaign_id = ? AND character_id IN (SELECT id FROM characters WHERE owner_id = ?)', campaignId, userId);
}
