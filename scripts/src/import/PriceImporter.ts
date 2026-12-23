// PriceImporter (spec 2.33) — one date per request, newest first. Each date is saved together with its
// import_dates row in one transaction, so a run that is killed (or a laptop that sleeps) resumes where it stopped.
import type { Database } from '@papertrade/server/db/Database';
import { rebuildSnapshots } from '@papertrade/server/db/snapshots';
import { MassiveRefusedError, type Bar, type MassiveClient } from '../clients/MassiveClient';
import { addDays, todayInNewYork, weekdaysDesc } from './dates';

export interface PriceImporterOptions {
  days?: number;                 // how far back to go (calendar days)
  today?: () => string;          // injectable for tests
  log?: Pick<Console, 'log' | 'warn'>;
}

export class PriceImporter {
  private readonly days: number;
  private readonly today: () => string;
  private readonly log: Pick<Console, 'log' | 'warn'>;

  constructor(private readonly db: Pick<Database, 'query' | 'transaction'>, private readonly massive: Pick<MassiveClient, 'grouped'>, opts: PriceImporterOptions = {}) {
    this.days = opts.days ?? 380; // a year plus margin, for 52-week high/low and 1Y return
    this.today = opts.today ?? (() => todayInNewYork());
    this.log = opts.log ?? console;
  }

  async run(): Promise<void> {
    const pending = await this.pendingDates();
    if (pending.length === 0) {
      this.log.log('Prices are up to date.');
    } else {
      this.log.log(`${pending.length} date(s) to import (${pending.at(-1)} … ${pending[0]}), about ${Math.ceil(pending.length / 5)} min at 5 requests/min.`);
    }
    await this.importDates(pending);
  }

  /**
   * Imports the given dates in order, then rebuilds the snapshots. run() passes every pending date; the
   * load-prices Lambda passes the one date whose file just arrived in S3.
   */
  async importDates(dates: readonly string[]): Promise<void> {
    const universe = await this.universe();
    if (universe.size === 0) throw new Error('No securities in the database. Run `npm run import:universe` first.');

    let done = 0;
    for (const date of dates) {
      const rows = await this.importDate(date, universe);
      done++;
      const what = rows === null ? 'not published yet, will retry next run' : rows === 0 ? 'no trading (holiday)' : `${rows} prices`;
      this.log.log(`  [${done}/${dates.length}] ${date}: ${what}`);
    }

    this.log.log('Rebuilding snapshots…');
    const n = await this.db.transaction(async (tx) => {
      // One rebuild at a time: several dates' files can arrive together, each starting its own loader.
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('papertrade:rebuild-snapshots'))");
      return rebuildSnapshots(tx);
    });
    this.log.log(`Done. ${n} security snapshots.`);
  }

  /** Weekdays in the window that have no import_dates row yet, newest first. */
  async pendingDates(): Promise<string[]> {
    const to = this.today();
    const from = addDays(to, -this.days);
    const { rows } = await this.db.query<{ trade_date: string }>(
      'SELECT trade_date FROM import_dates WHERE trade_date BETWEEN $1 AND $2', [from, to]);
    const finished = new Set(rows.map((r) => r.trade_date));
    return weekdaysDesc(from, to).filter((d) => !finished.has(d));
  }

  /** Returns rows saved, or null when today's data isn't out yet (so the date is not marked finished). */
  async importDate(date: string, universe: Map<string, number>): Promise<number | null> {
    let bars: Bar[];
    try {
      bars = await this.massive.grouped(date);
    } catch (err) {
      // Before today's prices are published, the free plan refuses today rather than returning nothing.
      // Leave the date unfinished and retry it next run; a refused past date is still an error.
      if (err instanceof MassiveRefusedError && date >= this.today()) return null;
      throw err;
    }
    if (bars.length === 0 && date >= this.today()) return null;

    const kept = bars.filter((b) => universe.has(b.symbol));
    await this.db.transaction(async (tx) => {
      if (kept.length > 0) {
        await tx.query(
          `INSERT INTO daily_prices (security_id, trade_date, open, high, low, close, volume)
           SELECT u.id, $1::date, u.o, u.h, u.l, u.c, u.v
           FROM unnest($2::int[], $3::numeric[], $4::numeric[], $5::numeric[], $6::numeric[], $7::bigint[]) AS u(id, o, h, l, c, v)
           ON CONFLICT (security_id, trade_date) DO UPDATE SET
             open = EXCLUDED.open, high = EXCLUDED.high, low = EXCLUDED.low,
             close = EXCLUDED.close, volume = EXCLUDED.volume`,
          [date, kept.map((b) => universe.get(b.symbol)), kept.map((b) => b.open), kept.map((b) => b.high),
           kept.map((b) => b.low), kept.map((b) => b.close), kept.map((b) => b.volume)],
        );
      }
      await tx.query(
        `INSERT INTO import_dates (trade_date, row_count) VALUES ($1, $2)
         ON CONFLICT (trade_date) DO UPDATE SET row_count = EXCLUDED.row_count, finished_at = now()`,
        [date, kept.length],
      );
    });
    return kept.length;
  }

  private async universe(): Promise<Map<string, number>> {
    const { rows } = await this.db.query<{ id: number; symbol: string }>('SELECT id, symbol FROM securities');
    return new Map(rows.map((r) => [r.symbol, r.id]));
  }
}
