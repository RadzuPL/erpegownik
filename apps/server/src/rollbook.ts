import { randomBytes } from 'node:crypto';
import type { PercentileRequest, PercentileResult } from '@chronomancer/engine';

interface Held {
  userId: string;
  cardId: string;
  request: PercentileRequest;
  result: PercentileResult;
  at: number;
}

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
    const id = randomBytes(12).toString('base64url');
    this.held.set(id, { userId, cardId, request, result, at: Date.now() });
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
