// FetchPrices — the fetch-prices Lambda's job: save Massive's daily bars for recent trading days to the
// raw archive. It looks back a week, not just at today, so a day missed (Massive down, a failed run) is
// fetched by the next run, and it skips dates already archived, so a normal run makes one request.
import { MassiveRefusedError, type Bar, type MassiveClient } from '@papertrade/scripts/clients/MassiveClient';
import { addDays, todayInNewYork, weekdaysDesc } from '@papertrade/scripts/import/dates';
import type { ObjectStore } from '@papertrade/server/adapters/ObjectStore';
import { rawKey, type RawPricesFile } from './rawPrices';

export interface FetchPricesOptions {
  /** Calendar days to look back, today included. */
  days?: number;
  today?: () => string;
  now?: () => Date;
  log?: Pick<Console, 'log'>;
}

export interface FetchPricesResult {
  /** Saved to the archive by this run (each one starts a load). */
  saved: string[];
  /** Already in the archive. */
  archived: string[];
  /** Today, before Massive publishes it: the next run tries again. */
  notYetPublished: string[];
}

export class FetchPrices {
  private readonly days: number;
  private readonly today: () => string;
  private readonly now: () => Date;
  private readonly log: Pick<Console, 'log'>;

  constructor(
    private readonly massive: Pick<MassiveClient, 'grouped'>,
    private readonly store: Pick<ObjectStore, 'head' | 'put'>,
    opts: FetchPricesOptions = {},
  ) {
    this.days = opts.days ?? 7;
    this.today = opts.today ?? (() => todayInNewYork());
    this.now = opts.now ?? (() => new Date());
    this.log = opts.log ?? console;
  }

  async run(): Promise<FetchPricesResult> {
    const today = this.today();
    const result: FetchPricesResult = { saved: [], archived: [], notYetPublished: [] };
    // Oldest first, so the loader sees the days in order.
    for (const date of weekdaysDesc(addDays(today, -(this.days - 1)), today).reverse()) {
      if (await this.store.head(rawKey(date))) {
        result.archived.push(date);
        continue;
      }
      const bars = await this.fetch(date, today);
      if (bars === null) {
        result.notYetPublished.push(date);
        continue;
      }
      const file: RawPricesFile = { date, source: 'massive', fetchedAt: this.now().toISOString(), bars };
      await this.store.put(rawKey(date), JSON.stringify(file), { contentType: 'application/json' });
      result.saved.push(date);
      this.log.log(`${date}: saved ${bars.length === 0 ? 'no bars (market holiday)' : `${bars.length} bars`}`);
    }
    return result;
  }

  /** The day's bars, or null when it is today and Massive has not published it yet. */
  private async fetch(date: string, today: string): Promise<Bar[] | null> {
    try {
      const bars = await this.massive.grouped(date);
      // Today with no bars is "not yet", not a holiday: archiving it would mark the day as done.
      return bars.length === 0 && date >= today ? null : bars;
    } catch (err) {
      // The free plan refuses today until the end of the day. A refused past date is a real error.
      if (err instanceof MassiveRefusedError && date >= today) return null;
      throw err;
    }
  }
}
