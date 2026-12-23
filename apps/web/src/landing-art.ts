import campaigns from './landing-art/campaigns.webp';
import diary from './landing-art/diary.webp';
import discord from './landing-art/discord.webp';
import friends from './landing-art/friends.webp';
import plan from './landing-art/plan.webp';
import rolls from './landing-art/rolls.webp';
import sheets from './landing-art/sheets.webp';
import signups from './landing-art/signups.webp';
import stats from './landing-art/stats.webp';
import teamdice from './landing-art/teamdice.webp';

/**
 * The pictures of the start page, 1100 by 500 pixels, in the style of the logo and on a stage of their own that is the same in both themes.
 * They are decoration: the text next to them says it all, so they have an empty alt.
 */
export const ART = { plan, diary, signups, stats, teamdice, sheets, rolls, discord, campaigns, friends };
export type ArtId = keyof typeof ART;
