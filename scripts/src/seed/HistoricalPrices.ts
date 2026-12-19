// HistoricalPrices — tradingDays(from, to), close(secId, day). The real imported closes the sample trades
// fill at (spec 2.35), held in memory so the simulation never queries the database per trade.
import type { Queryable } from '@papertrade/server/db/Database';

export class HistoricalPrices {
  /** Every date with prices, oldest first. A "day" below is an index into this array. */
  readonly days: readonly string[];
  private readonly closes: Map<number, Float64Array>;

  constructor(days: readonly string[], closes: Map<number, Float64Array>) {
    this.days = days;
    this.closes = closes;
  }

  /** Builds the table from (securityId, date, close) rows; a missing price is NaN. */
  static fromRows(rows: readonly { securityId: number; date: string; close: number }[]): HistoricalPrices {
    const days = [...new Set(rows.map((r) => r.date))].sort();
    const index = new Map(days.map((d, i) => [d, i]));
    const closes = new Map<number, Float64Array>();
    for (const r of rows) {
      let series = closes.get(r.securityId);
      if (!series) {
        series = new Float64Array(days.length).fill(NaN);
        closes.set(r.securityId, series);
      }
      series[index.get(r.date)!] = r.close;
    }
    return new HistoricalPrices(days, closes);
  }

  static async load(db: Queryable, securityIds: readonly number[]): Promise<HistoricalPrices> {
    const { rows } = await db.query<{ securityId: number; date: string; close: number }>(
      `SELECT security_id AS "securityId", trade_date AS date, close
       FROM daily_prices WHERE security_id = ANY($1::int[])
       ORDER BY trade_date, security_id`,
      [securityIds],
    );
    return HistoricalPrices.fromRows(rows);
  }

  /** The dates with prices between from and to (inclusive), oldest first. */
  tradingDays(from = '0000-01-01', to = '9999-12-31'): string[] {
    return this.days.filter((d) => d >= from && d <= to);
  }

  /** The close on day `day` (an index into days), or null if the security has no price that day. */
  close(securityId: number, day: number): number | null {
    const v = this.closes.get(securityId)?.[day];
    return v === undefined || Number.isNaN(v) ? null : v;
  }

  /** Index of the last trading day on or before the date, or -1 if it is before the first one. */
  dayOnOrBefore(isoDate: string): number {
    let lo = 0;
    let hi = this.days.length - 1;
    let found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (this.days[mid] <= isoDate) {
        found = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return found;
  }

  /** The most recent close on or before the date, looking back past days the security had no price. */
  closeOnOrBefore(securityId: number, isoDate: string): number | null {
    for (let d = this.dayOnOrBefore(isoDate); d >= 0; d--) {
      const c = this.close(securityId, d);
      if (c !== null) return c;
    }
    return null;
  }
}
