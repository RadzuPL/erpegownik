import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { botMayPost, channelPermissions, mayWrite, parseMask, PERM, type GuildInfo, type MemberInfo, type OverwriteInfo } from '../src/discord-perms';

const G = '1';
const guild = (everyone: bigint, roles: Array<[string, bigint]> = [], ownerId = '99'): GuildInfo => ({
  id: G,
  ownerId,
  roles: [{ id: G, permissions: everyone }, ...roles.map(([id, permissions]) => ({ id, permissions }))],
});
const member = (id: string, roles: string[] = [], timedOut = false): MemberInfo => ({ id, roles, timedOut });
const ow = (id: string, type: 0 | 1, allow: bigint, deny: bigint): OverwriteInfo => ({ id, type, allow, deny });
const SEE_AND_WRITE = PERM.VIEW_CHANNEL | PERM.SEND_MESSAGES;

describe('permissions in a channel (the computation Discord documents)', () => {
  it('starts from @everyone and adds every role', () => {
    const g = guild(PERM.VIEW_CHANNEL, [['10', PERM.SEND_MESSAGES]]);
    assert.equal(mayWrite(g, member('5'), []), false);
    assert.equal(mayWrite(g, member('5', ['10']), []), true);
  });

  it('lets the owner and an Administrator do everything, overwrites or not', () => {
    const g = guild(0n, [['10', PERM.ADMINISTRATOR]], '7');
    const closed = [ow(G, 0, 0n, SEE_AND_WRITE)];
    assert.equal(mayWrite(g, member('7'), closed), true);
    assert.equal(mayWrite(g, member('5', ['10']), closed), true);
    assert.equal(mayWrite(g, member('5'), closed), false);
  });

  it('applies @everyone, then all roles together (denies first, then allows), then the person', () => {
    const g = guild(SEE_AND_WRITE, [['10', 0n], ['11', 0n]]);
    // @everyone is shut out, role 10 opens it: open
    assert.equal(mayWrite(g, member('5', ['10']), [ow(G, 0, 0n, SEE_AND_WRITE), ow('10', 0, PERM.VIEW_CHANNEL | PERM.SEND_MESSAGES, 0n)]), true);
    // one role denies, another allows: the allow wins (the denies are taken off first, then the allows put back)
    assert.equal(mayWrite(g, member('5', ['10', '11']), [ow('10', 0, 0n, PERM.SEND_MESSAGES), ow('11', 0, PERM.SEND_MESSAGES, 0n)]), true);
    // the person's own overwrite beats the roles
    assert.equal(mayWrite(g, member('5', ['10']), [ow('10', 0, PERM.SEND_MESSAGES, 0n), ow('5', 1, 0n, PERM.SEND_MESSAGES)]), false);
    assert.equal(mayWrite(g, member('5'), [ow(G, 0, 0n, PERM.SEND_MESSAGES), ow('5', 1, PERM.SEND_MESSAGES, 0n)]), true);
    // an overwrite of a role the person does not have, or of another person, changes nothing
    assert.equal(mayWrite(g, member('5'), [ow('10', 0, 0n, SEE_AND_WRITE), ow('6', 1, 0n, SEE_AND_WRITE)]), true);
  });

  it('wants both seeing and sending, and refuses someone who is timed out', () => {
    assert.equal(mayWrite(guild(PERM.VIEW_CHANNEL), member('5'), []), false);
    assert.equal(mayWrite(guild(PERM.SEND_MESSAGES), member('5'), []), false);
    assert.equal(mayWrite(guild(SEE_AND_WRITE), member('5', [], true), []), false);
  });

  it('asks the bot for Embed Links as well', () => {
    assert.equal(botMayPost(guild(SEE_AND_WRITE), member('5'), []), false);
    assert.equal(botMayPost(guild(SEE_AND_WRITE | PERM.EMBED_LINKS), member('5'), []), true);
    assert.equal(channelPermissions(guild(0n), member('5'), []), 0n);
  });

  it('reads masks as Discord sends them, and anything else as nothing', () => {
    assert.equal(parseMask('2048'), 2048n);
    assert.equal(parseMask('1099511627776'), 1099511627776n);
    for (const bad of [2048, null, undefined, '-1', '0x10', 'abc', '9'.repeat(30)]) assert.equal(parseMask(bad), 0n);
  });
});
