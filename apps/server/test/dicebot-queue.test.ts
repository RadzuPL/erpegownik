import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createDiceBot, DiceBotError } from '../src/dicebot';

const TOKEN = 'MTIzNDU2.secret-token-value';
const embed = (n: number) => ({ title: `m${n}`, description: 'd', color: 1, footer: { text: 'f' } });
const answer = (status: number, body: unknown = {}, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

describe('sending to Discord when Discord limits the rate', () => {
  it('waits out a 429 and sends the message after all', async () => {
    let calls = 0;
    const d = createDiceBot(TOKEN, (async () => (++calls <= 2 ? answer(429, { retry_after: 0.05 }) : answer(200, {}))) as unknown as typeof fetch);
    const t = Date.now();
    await d.send('1', embed(1));
    assert.equal(calls, 3);
    assert.ok(Date.now() - t >= 90, 'it waited for the two retry_after periods');
  });

  it('a burst arrives complete and in order, even when the channel allows five per window', async () => {
    const order: string[] = [];
    let sentInWindow = 0;
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      const title = JSON.parse(init.body as string).embeds[0].title as string;
      if (sentInWindow >= 5) {
        // the 6th message of the window is refused, as Discord does it
        return answer(429, { retry_after: 0.15 });
      }
      sentInWindow++;
      order.push(title);
      const remaining = String(5 - sentInWindow);
      if (sentInWindow === 5) setTimeout(() => (sentInWindow = 0), 150).unref();
      return answer(200, {}, { 'x-ratelimit-remaining': remaining, 'x-ratelimit-reset-after': '0.15' });
    }) as unknown as typeof fetch;
    const d = createDiceBot(TOKEN, fetchImpl);
    await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map((n) => d.send('1', embed(n))));
    assert.deepEqual(order, ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8']);
  });

  it('uses the headers: after "remaining 0" the next message does not even try before the window opens', async () => {
    const times: number[] = [];
    const d = createDiceBot(TOKEN, (async () => {
      times.push(Date.now());
      return answer(200, {}, times.length === 1 ? { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset-after': '0.2' } : {});
    }) as unknown as typeof fetch);
    await d.send('1', embed(1));
    await d.send('1', embed(2));
    assert.equal(times.length, 2, 'no wasted attempt');
    assert.ok(times[1]! - times[0]! >= 190, `waited ${times[1]! - times[0]!} ms`);
  });

  it('channels do not hold each other up', async () => {
    const times = new Map<string, number>();
    const d = createDiceBot(TOKEN, (async (url: string) => {
      times.set(url, Date.now());
      return answer(200, {}, url.includes('/channels/slow/') ? { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset-after': '0.3' } : {});
    }) as unknown as typeof fetch);
    await d.send('slow', embed(1));
    const t = Date.now();
    await d.send('other', embed(2));
    assert.ok(Date.now() - t < 100);
  });

  it('gives up after a few tries with the rate-limit error, and the token is nowhere in it', async () => {
    let calls = 0;
    const d = createDiceBot(TOKEN, (async () => {
      calls++;
      return answer(429, { retry_after: 0.02 });
    }) as unknown as typeof fetch);
    await assert.rejects(d.send('1', embed(1)), (e: unknown) => {
      assert.ok(e instanceof DiceBotError && e.code === 'discord_rate_limited');
      assert.ok(!JSON.stringify(e).includes(TOKEN) && !String(e.stack).includes(TOKEN));
      return true;
    });
    assert.equal(calls, 5);
  });

  it('one refused message does not block the ones behind it', async () => {
    let n = 0;
    const d = createDiceBot(TOKEN, (async () => (++n === 1 ? answer(403) : answer(200, {}))) as unknown as typeof fetch);
    const results = await Promise.allSettled([d.send('1', embed(1)), d.send('1', embed(2))]);
    assert.equal(results[0]!.status, 'rejected');
    assert.equal(results[1]!.status, 'fulfilled');
  });

  it('reading a list asks again once after a short 429, and does not wait for a long one', async () => {
    let calls = 0;
    const short = createDiceBot(TOKEN, (async () => (++calls === 1 ? answer(429, { retry_after: 0.03 }) : answer(200, [{ id: '1', name: 'A' }]))) as unknown as typeof fetch);
    assert.deepEqual(await short.guilds(true), [{ id: '1', name: 'A' }]);
    assert.equal(calls, 2);
    let longCalls = 0;
    const long = createDiceBot(TOKEN, (async () => {
      longCalls++;
      return answer(429, { retry_after: 30 });
    }) as unknown as typeof fetch);
    await assert.rejects(long.guilds(true), (e: unknown) => e instanceof DiceBotError && e.code === 'discord_rate_limited' && e.retryAfterSec === 30);
    assert.equal(longCalls, 1);
  });
});
