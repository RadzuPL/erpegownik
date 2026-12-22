import { randomBytes } from 'node:crypto';
import type { FalloutDamageResult, FalloutDamageRollRequest, FalloutResult, FalloutRollRequest, IronAngelsResult, IronAngelsRollRequest, KeplerResult, KeplerRollRequest, PercentileRequest, PercentileResult, YearZeroResult, YearZeroRollRequest } from '@chronomancer/engine';

interface HeldBase {
  userId: string;
  cardId: string;
  at: number;
}
export type Held =
  | (HeldBase & { kind: 'percentile'; request: PercentileRequest; result: PercentileResult })
  | (HeldBase & { kind: 'yearzero'; request: YearZeroRollRequest; result: YearZeroResult })
  | (HeldBase & { kind: 'kepler'; request: KeplerRollRequest; result: KeplerResult })
  | (HeldBase & { kind: 'ironangels'; request: IronAngelsRollRequest; result: IronAngelsResult })
  | (HeldBase & { kind: 'fallout'; request: FalloutRollRequest | FalloutDamageRollRequest; result: FalloutResult | FalloutDamageResult });

/**
 * The percentile rolls that the server made and that can still be pushed or changed with Luck (a failure, a regular or a hard success). The server
 * keeps them so that what it posts next ("pushed", "Luck spent") follows from a roll it really made, and not from
 * whatever the browser says. They are kept for a couple of hours and in memory only: after a restart the buttons of
 * old rolls answer "expired".
 */
export class RollBook {
  private readonly held = new Map<string, Held>();

  constructor(
    private readonly ttlMs = 2 * 60 * 60 * 1000,
    private readonly max = 2000,
  ) {}

  add(userId: string, cardId: string, request: PercentileRequest, result: PercentileResult): string {
    return this.hold({ kind: 'percentile', userId, cardId, request, result, at: Date.now() });
  }

  /** A Year Zero roll stays until it is of no use (a push, Luck and the three automatic successes can follow in any order, see `update`). */
  addYearZero(userId: string, cardId: string, request: YearZeroRollRequest, result: YearZeroResult): string {
    return this.hold({ kind: 'yearzero', userId, cardId, request, result, at: Date.now() });
  }

  /** A Kepler roll stays while a die can still be rerolled or a success bought. */
  addKepler(userId: string, cardId: string, request: KeplerRollRequest, result: KeplerResult): string {
    return this.hold({ kind: 'kepler', userId, cardId, request, result, at: Date.now() });
  }

  /** An Iron Angels roll stays while it can still be pushed. */
  addIronAngels(userId: string, cardId: string, request: IronAngelsRollRequest, result: IronAngelsResult): string {
    return this.hold({ kind: 'ironangels', userId, cardId, request, result, at: Date.now() });
  }

  /** A Fallout test or a roll of its damage stays while one of its dice can still be rerolled. */
  addFallout(userId: string, cardId: string, request: FalloutRollRequest | FalloutDamageRollRequest, result: FalloutResult | FalloutDamageResult): string {
    return this.hold({ kind: 'fallout', userId, cardId, request, result, at: Date.now() });
  }

  /** The same roll after something was done to it (a Year Zero, a Kepler, an Iron Angels or a Fallout follow-up). Its time starts again. */
  update(id: string, result: YearZeroResult | KeplerResult | IronAngelsResult | FalloutResult | FalloutDamageResult): void {
    const h = this.held.get(id);
    if (h?.kind === 'yearzero' && result.kind === 'yearzero') this.held.set(id, { ...h, result, at: Date.now() });
    else if (h?.kind === 'kepler' && result.kind === 'kepler') this.held.set(id, { ...h, result, at: Date.now() });
    else if (h?.kind === 'ironangels' && result.kind === 'ironangels') this.held.set(id, { ...h, result, at: Date.now() });
    else if (h?.kind === 'fallout' && (result.kind === 'fallout' || result.kind === 'falloutdamage')) this.held.set(id, { ...h, result, at: Date.now() });
  }

  private hold(entry: Held): string {
    const id = randomBytes(12).toString('base64url');
    this.held.set(id, entry);
    // Map keeps insertion order: the oldest go first.
    while (this.held.size > this.max) this.held.delete(this.held.keys().next().value as string);
    return id;
  }

  /** The roll, if it is this user's roll of this card and has not expired. It stays until `drop`. */
  peek(id: string, userId: string, cardId: string): Held | undefined {
    const h = this.held.get(id);
    if (!h) return undefined;
    if (Date.now() - h.at > this.ttlMs) {
      this.held.delete(id);
      return undefined;
    }
    return h.userId === userId && h.cardId === cardId ? h : undefined;
  }

  /** A roll can be acted on once: a push, or Luck, never both and never twice (p. 110). */
  drop(id: string): void {
    this.held.delete(id);
  }
}
