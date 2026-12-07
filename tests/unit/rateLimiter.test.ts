import { describe, expect, it } from 'vitest';
import { RateLimiter } from '../../scripts/src/clients/RateLimiter';

describe('RateLimiter', () => {
  it('never allows more than 5 calls in any 60 s window (fake clock)', async () => {
    let now = 0;
    const limiter = new RateLimiter(5, () => now, async (ms) => { now += ms; });
    const calls: number[] = [];
    for (let i = 0; i < 17; i++) { await limiter.acquire(); calls.push(now); }
    for (let i = 5; i < calls.length; i++) expect(calls[i] - calls[i - 5]).toBeGreaterThanOrEqual(60_000);
  });
});
