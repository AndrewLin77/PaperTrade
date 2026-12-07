// RateLimiter — at most `perMinute` acquisitions in any rolling 60 s window.
// The clock and sleep are injectable so tests can use a fake clock.
export class RateLimiter {
  private stamps: number[] = [];

  constructor(
    private readonly perMinute = 5,
    private readonly now: () => number = Date.now,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  async acquire(): Promise<void> {
    for (;;) {
      const t = this.now();
      this.stamps = this.stamps.filter((s) => t - s < 60_000);
      if (this.stamps.length < this.perMinute) {
        this.stamps.push(t);
        return;
      }
      await this.sleep(60_000 - (t - this.stamps[0]) + 50);
    }
  }
}
