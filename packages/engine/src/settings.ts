import { z } from 'zod';

/**
 * Settings of one card, kept next to the values (never inside them): where its rolls go, and later house rules and
 * optional rules. Everything is checked on the way in, like the values are.
 */

const snowflake = z.string().regex(/^\d{15,22}$/);
/** Names are only a cache for display, so that the sheet need not ask Discord to show what was chosen. */
const shownName = z.string().trim().max(100);

export const rollSettingsSchema = z
  .object({
    mode: z.enum(['local', 'discord']).default('local'),
    guildId: snowflake.optional(),
    guildName: shownName.optional(),
    channelId: snowflake.optional(),
    channelName: shownName.optional(),
  })
  .transform((r) => {
    // A target is both a server and a channel, or neither; names mean nothing without ids.
    if (!r.guildId || !r.channelId) return { mode: r.mode };
    return { mode: r.mode, guildId: r.guildId, guildName: r.guildName, channelId: r.channelId, channelName: r.channelName };
  });

/**
 * Optional rules and house rules of this card. Spending Luck is an optional rule of the Keeper's Book (p. 110): the
 * Keeper decides whether the group plays with it. It is on by default.
 */
export const rulesSchema = z.object({
  spendLuck: z.boolean().default(true),
  /**
   * Bonus or penalty dice on one percentile roll (Keeper's Book p. 102: "usually one", a second one when the conditions
   * are very good or very bad). The table plays with one unless the card says two.
   */
  maxDice: z.union([z.literal(1), z.literal(2)]).default(1),
  /**
   * Mage: a die that shows 10 is followed by one more die, and so on until it is not a 10 ("do oporu"). The handbook gives this
   * to a specialty (pp. 88, 120); for every die it is a rule of this table, so it is off unless the card says so.
   */
  explodeTens: z.boolean().default(false),
});
export type RulesSettings = z.output<typeof rulesSchema>;

export const cardSettingsSchema = z.object({
  roll: rollSettingsSchema.default({ mode: 'local' }),
  rules: rulesSchema.default({ spendLuck: true, maxDice: 1, explodeTens: false }),
});

export type CardSettings = z.output<typeof cardSettingsSchema>;
export type RollSettings = z.output<typeof rollSettingsSchema>;

export const DEFAULT_SETTINGS: CardSettings = { roll: { mode: 'local' }, rules: { spendLuck: true, maxDice: 1, explodeTens: false } };

/** Never throws: anything that is not understood falls back to the default (stored settings may be old). */
export function parseSettings(raw: unknown): CardSettings {
  const r = cardSettingsSchema.safeParse(raw);
  return r.success ? r.data : { ...DEFAULT_SETTINGS };
}
