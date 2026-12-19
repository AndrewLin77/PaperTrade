// EdgarClient — SEC EDGAR XBRL "frames" API (spec 2.34, 2.38): one request returns one figure for every
// company for one period, e.g. us-gaap/Revenues/USD/CY2025. Free and keyless, but the SEC requires a
// User-Agent naming who is asking (EDGAR_USER_AGENT in .env) and at most 10 requests a second.
import { HttpError, MarketDataClient, type Fetch } from './MarketDataClient';

/** One company's value for one concept and period. Annual figures have a start; balance-sheet ones don't. */
export interface EdgarFact {
  cik: number;
  start?: string;
  end: string;
  val: number;
}

interface FrameResponse {
  data?: { cik: number; start?: string; end: string; val: number }[];
}

interface TickerEntry {
  cik_str: number;
  ticker: string;
}

/** EDGAR writes class shares with a dash (BRK-B); the symbol files may use a dot or slash. */
export const normalizeTicker = (symbol: string) => symbol.trim().toUpperCase().replace(/[./ ]/g, '-');

export class EdgarClient extends MarketDataClient {
  private next = Promise.resolve();
  requests = 0;

  constructor(
    userAgent: string,
    http: Fetch = fetch,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
    private readonly gapMs = 110, // just under 10 requests a second
    private readonly maxAttempts = 4,
  ) {
    super(http, userAgent.trim());
    if (!/\S+@\S+/.test(userAgent)) {
      throw new Error('EDGAR_USER_AGENT is not set in .env. The SEC requires a name and contact email, e.g. "PaperTrade Team you@example.com".');
    }
  }

  /** Every company's fact for one frame. A frame the SEC doesn't have (yet) is simply empty. */
  async frame(taxonomy: string, concept: string, unit: string, period: string): Promise<EdgarFact[]> {
    const url = `https://data.sec.gov/api/xbrl/frames/${taxonomy}/${concept}/${unit}/${period}.json`;
    const body = await this.get<FrameResponse>(url);
    if (!body) return [];
    return (body.data ?? [])
      .filter((d) => Number.isInteger(d.cik) && typeof d.end === 'string' && Number.isFinite(d.val))
      .map((d) => ({ cik: d.cik, start: d.start, end: d.end, val: d.val }));
  }

  /** Ticker → CIK for every company that files with the SEC (for securities the S&P file gave no CIK). */
  async tickerMap(): Promise<Map<string, number>> {
    const body = await this.get<Record<string, TickerEntry>>('https://www.sec.gov/files/company_tickers.json');
    if (!body) throw new Error('The SEC ticker file (company_tickers.json) was not found.');
    const map = new Map<string, number>();
    for (const e of Object.values(body)) if (e?.ticker && Number.isInteger(e.cik_str)) map.set(normalizeTicker(e.ticker), e.cik_str);
    return map;
  }

  /** GET with the SEC's pace, retries on 429/5xx/network errors, and null for 404. */
  private async get<T>(url: string): Promise<T | null> {
    for (let attempt = 1; ; attempt++) {
      await this.slot();
      this.requests++;
      try {
        return await this.getJson<T>(url);
      } catch (err) {
        const status = err instanceof HttpError ? err.status : 0;
        if (status === 404) return null;
        const retryable = status === 0 || status === 429 || status >= 500;
        if (!retryable || attempt >= this.maxAttempts) {
          if (status === 403) throw new Error(`The SEC refused ${url} (HTTP 403). Check that EDGAR_USER_AGENT names you and gives an email.`);
          throw err;
        }
        const waitMs = 2_000 * attempt;
        console.warn(`  ${url.split('/').slice(-4).join('/')}: ${status ? `HTTP ${status}` : (err as Error).message}; retrying in ${waitMs / 1000}s`);
        await this.sleep(waitMs);
      }
    }
  }

  /** Spaces request starts gapMs apart, so parallel requests still stay under the SEC's limit. */
  private slot(): Promise<void> {
    const mine = this.next;
    this.next = mine.then(() => this.sleep(this.gapMs));
    return mine;
  }
}
