import { api } from './api';
import { navigate } from './router';

/**
 * Opens a sheet that was just made. A sheet started from a campaign (`/cards/new?campaign=<id>`) is put into it first, so that a new player
 * does not have to find the picker; when that fails (they left meanwhile) the sheet is still theirs and can be put in by hand. Every way of
 * making a sheet ends here, wizards included.
 */
export async function openNewCard(id: string): Promise<void> {
  const campaign = new URLSearchParams(window.location.search).get('campaign');
  if (campaign) await api('PUT', `/api/campaigns/${encodeURIComponent(campaign)}/character`, { characterId: id }).catch(() => undefined);
  navigate(`/c/${id}`, true);
}
