// MassiveClient — Massive (formerly Polygon) grouped daily bars: one request = every US stock for one date.
import { HttpError, MarketDataClient, type Fetch } from './MarketDataClient';
import { RateLimiter } from './RateLimiter';

export interface Bar {
  symbol: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface GroupedResponse {
  status: string;
  resultsCount?: number;
  results?: { T: string; o?: number; h?: number; l?: number; c?: number; v?: number }[];
  error?: string;
  message?: string;
}

/**
 * Massive refused a date (HTTP 401/403): a bad key, a date beyond the plan's history, or (on the free
 * plan) today's date before its prices are published. The importer decides which, by the date.
 */
export class MassiveRefusedError extends Error {
  constructor(readonly date: string, readonly status: number, body: string) {
    let reason = '';
    try {
      const j = JSON.parse(body) as { message?: string; error?: string };
      reason = (j.message ?? j.error ?? '').slice(0, 300).trim().replace(/\.+$/, '');
    } catch { /* not JSON */ }
    super(
      `Massive refused ${date} (HTTP ${status})${reason ? `: ${reason}` : ''}. ` +
      `Check MASSIVE_API_KEY, and that the date is within your plan's history.`,
    );
  }
}

export class MassiveClient extends MarketDataClient {
  constructor(
    private readonly apiKey: string,
    private readonly limiter = new RateLimiter(5),
    http: Fetch = fetch,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
    private readonly maxAttempts = 6,
  ) {
    super(http);
    if (!apiKey) throw new Error('MASSIVE_API_KEY is not set in .env (free key from https://massive.com).');
  }

  /** All bars for one date (YYYY-MM-DD). An empty array means no trading that day. */
  async grouped(date: string): Promise<Bar[]> {
    const url = `https://api.massive.com/v2/aggs/grouped/locale/us/market/stocks/${date}?adjusted=true`;
    for (let attempt = 1; ; attempt++) {
      await this.limiter.acquire();
      try {
        // Key goes in a header, never the URL, so it can't leak into logs or error messages.
        const body = await this.getJson<GroupedResponse>(url, { Authorization: `Bearer ${this.apiKey}` });
        if (body.status === 'ERROR') throw new Error(`Massive error for ${date}: ${body.error ?? body.message}`);
        return (body.results ?? [])
          .filter((r) => r.T && r.o != null && r.h != null && r.l != null && r.c != null)
          .map((r) => ({
            symbol: r.T,
            open: r.o!,
            high: r.h!,
            low: r.l!,
            close: r.c!,
            volume: Math.round(r.v ?? 0), // Massive reports fractional volume
          }));
      } catch (err) {
        const status = err instanceof HttpError ? err.status : 0; // 0 = network error / timeout
        const retryable = status === 0 || status === 429 || status >= 500;
        if (!retryable || attempt >= this.maxAttempts) {
          if (status === 401 || status === 403) throw new MassiveRefusedError(date, status, (err as HttpError).body);
          throw err;
        }
        const waitMs = status === 429 ? 60_000 : 15_000 * attempt;
        console.warn(`  ${date}: ${status === 429 ? 'rate limited (429)' : `request failed (${(err as Error).message})`}; retrying in ${waitMs / 1000}s`);
        await this.sleep(waitMs);
      }
    }
  }
}
