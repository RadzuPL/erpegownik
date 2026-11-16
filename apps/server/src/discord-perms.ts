/**
 * Who may do what in a Discord channel: the computation Discord documents ("Permission Overwrites"), done with the roles
 * of the server and the overwrites of the channel that the bot can read. Pure functions: nothing here talks to Discord.
 *
 * Order, as Discord defines it: the base permissions of the member (@everyone plus every role he has; the owner and an
 * Administrator may do everything), then the channel's overwrite for @everyone, then the overwrites of his roles (all
 * denies first, then all allows), then the overwrite made for him personally.
 */

export const PERM = {
  ADMINISTRATOR: 1n << 3n,
  VIEW_CHANNEL: 1n << 10n,
  SEND_MESSAGES: 1n << 11n,
  EMBED_LINKS: 1n << 14n,
} as const;

const ALL = (1n << 64n) - 1n;

export interface RoleInfo {
  id: string;
  permissions: bigint;
}

export interface GuildInfo {
  /** The server's id is also the id of its @everyone role. */
  id: string;
  ownerId: string;
  roles: RoleInfo[];
}

export interface MemberInfo {
  id: string;
  /** Role ids, without @everyone. */
  roles: string[];
  /** A member who is timed out may read but not write, whatever his roles say. */
  timedOut: boolean;
}

/** `type` 0 is a role, 1 a member. */
export interface OverwriteInfo {
  id: string;
  type: 0 | 1;
  allow: bigint;
  deny: bigint;
}

/** Discord sends permission masks as decimal strings; anything else counts as "nothing". */
export function parseMask(value: unknown): bigint {
  if (typeof value !== 'string' || !/^\d{1,20}$/.test(value)) return 0n;
  return BigInt(value);
}

function basePermissions(guild: GuildInfo, member: MemberInfo): bigint {
  if (member.id === guild.ownerId) return ALL;
  const everyone = guild.roles.find((r) => r.id === guild.id)?.permissions ?? 0n;
  let perms = everyone;
  for (const role of guild.roles) if (role.id !== guild.id && member.roles.includes(role.id)) perms |= role.permissions;
  return perms & PERM.ADMINISTRATOR ? ALL : perms;
}

/** What `member` may do in a channel with these overwrites. */
export function channelPermissions(guild: GuildInfo, member: MemberInfo, overwrites: OverwriteInfo[]): bigint {
  let perms = basePermissions(guild, member);
  if (perms === ALL) return perms;

  const everyone = overwrites.find((o) => o.type === 0 && o.id === guild.id);
  if (everyone) perms = (perms & ~everyone.deny) | everyone.allow;

  let allow = 0n;
  let deny = 0n;
  for (const o of overwrites) {
    if (o.type === 0 && o.id !== guild.id && member.roles.includes(o.id)) {
      allow |= o.allow;
      deny |= o.deny;
    }
  }
  perms = (perms & ~deny) | allow;

  const own = overwrites.find((o) => o.type === 1 && o.id === member.id);
  if (own) perms = (perms & ~own.deny) | own.allow;
  return perms;
}

const has = (perms: bigint, bits: bigint): boolean => (perms & bits) === bits;

/** A person may write in a channel when they can see it, may send messages there, and are not timed out. */
export function mayWrite(guild: GuildInfo, member: MemberInfo, overwrites: OverwriteInfo[]): boolean {
  if (member.timedOut && member.id !== guild.ownerId) return false;
  return has(channelPermissions(guild, member, overwrites), PERM.VIEW_CHANNEL | PERM.SEND_MESSAGES);
}

/** The bot also needs Embed Links, or its message arrives as an empty one. */
export function botMayPost(guild: GuildInfo, bot: MemberInfo, overwrites: OverwriteInfo[]): boolean {
  return has(channelPermissions(guild, bot, overwrites), PERM.VIEW_CHANNEL | PERM.SEND_MESSAGES | PERM.EMBED_LINKS);
}
