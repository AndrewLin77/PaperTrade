// MarketDataClient — abstract Adapter. Subclasses turn one provider's format into our records.
export type Fetch = typeof fetch;

export class HttpError extends Error {
  constructor(readonly url: string, readonly status: number, readonly body: string) {
    super(`HTTP ${status} from ${url}${body ? `: ${body.slice(0, 200)}` : ''}`);
  }
}

export abstract class MarketDataClient {
  constructor(
    protected readonly http: Fetch = fetch,
    protected readonly userAgent = 'Wolfiehood/0.1 (CSE316 student project)',
    protected readonly timeoutMs = 60_000,
  ) {}

  protected async getText(url: string, headers: Record<string, string> = {}): Promise<string> {
    const res = await this.http(url, {
      headers: { 'User-Agent': this.userAgent, ...headers },
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    const text = await res.text();
    if (!res.ok) throw new HttpError(url, res.status, text);
    return text;
  }

  protected async getJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
    return JSON.parse(await this.getText(url, headers)) as T;
  }
}
