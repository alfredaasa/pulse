/**
 * A small token bucket: `capacity` actions, refilled continuously over
 * `windowMs`. One instance per socket keeps a client from flooding a room.
 */
export class TokenBucket {
  private tokens: number;
  private updatedAt: number;

  constructor(
    private readonly capacity: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {
    this.tokens = capacity;
    this.updatedAt = now();
  }

  tryTake(): boolean {
    const current = this.now();
    const refill = ((current - this.updatedAt) / this.windowMs) * this.capacity;
    this.tokens = Math.min(this.capacity, this.tokens + refill);
    this.updatedAt = current;

    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}
