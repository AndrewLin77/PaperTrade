// INVENTED prices for tests only (spec 2.36). They go into the TEST database, never the development one,
// so they can never reach the running application. Real symbols are used so tests read naturally, but
// every number here is made up by a seeded random walk.
import type { Queryable } from '../../server/src/db/Database';
import { rebuildSnapshots } from '../../server/src/db/snapshots';
import { weekdaysDesc } from '../../scripts/src/import/dates';
import { HistoricalPrices } from '../../scripts/src/seed/HistoricalPrices';
import type { MarketData } from '../../scripts/src/seed/SampleDataGenerator';
import { SeededRandom } from '../../scripts/src/seed/SeededRandom';

export const LAST_PRICE_DATE = '2026-10-30';
const FIRST_PRICE_DATE = '2026-04-01';

interface FixtureSecurity {
  symbol: string; name: string; exchange: string; type: 'stock' | 'etf'; sector: string | null;
  sp500: boolean; dow30: boolean; nasdaq: boolean;
  /** Starting price and typical daily volume; null start = never priced. */
  start: number | null; volume: number;
}

const s = (symbol: string, name: string, sector: string, start: number, volume: number, flags: { dow?: boolean; nasdaq?: boolean } = {}): FixtureSecurity => ({
  symbol, name, exchange: flags.nasdaq ? 'NASDAQ' : 'NYSE', type: 'stock', sector, sp500: true,
  dow30: !!flags.dow, nasdaq: !!flags.nasdaq, start, volume,
});

export const FIXTURE_SECURITIES: FixtureSecurity[] = [
  s('NVDA', 'NVIDIA Corp', 'Information Technology', 120, 250e6, { nasdaq: true, dow: true }),
  s('TSLA', 'Tesla Inc', 'Consumer Discretionary', 240, 90e6, { nasdaq: true }),
  s('AAPL', 'Apple Inc', 'Information Technology', 190, 55e6, { nasdaq: true, dow: true }),
  s('MSFT', 'Microsoft Corp', 'Information Technology', 410, 22e6, { nasdaq: true, dow: true }),
  s('AMZN', 'Amazon.com Inc', 'Consumer Discretionary', 180, 40e6, { nasdaq: true, dow: true }),
  s('META', 'Meta Platforms Inc', 'Communication Services', 500, 14e6, { nasdaq: true }),
  s('AMD', 'Advanced Micro Devices Inc', 'Information Technology', 150, 45e6, { nasdaq: true }),
  s('GOOGL', 'Alphabet Inc Class A', 'Communication Services', 170, 25e6, { nasdaq: true }),
  s('JPM', 'JPMorgan Chase & Co', 'Financials', 200, 9e6, { dow: true }),
  s('NFLX', 'Netflix Inc', 'Communication Services', 650, 4e6, { nasdaq: true }),
  s('V', 'Visa Inc', 'Financials', 270, 7e6, { dow: true }),
  s('WMT', 'Walmart Inc', 'Consumer Staples', 68, 15e6, { dow: true }),
  s('XOM', 'Exxon Mobil Corp', 'Energy', 115, 16e6),
  s('INTC', 'Intel Corp', 'Information Technology', 32, 40e6, { nasdaq: true }),
  s('KO', 'Coca-Cola Co', 'Consumer Staples', 64, 14e6, { dow: true }),
  s('PEP', 'PepsiCo Inc', 'Consumer Staples', 170, 6e6, { nasdaq: true }),
  s('DIS', 'Walt Disney Co', 'Communication Services', 100, 9e6, { dow: true }),
  s('BA', 'Boeing Co', 'Industrials', 180, 7e6, { dow: true }),
  s('CVX', 'Chevron Corp', 'Energy', 155, 8e6, { dow: true }),
  s('PFE', 'Pfizer Inc', 'Health Care', 28, 35e6),
  s('MRK', 'Merck & Co Inc', 'Health Care', 125, 8e6, { dow: true }),
  s('HD', 'Home Depot Inc', 'Consumer Discretionary', 350, 3.5e6, { dow: true }),
  s('MCD', "McDonald's Corp", 'Consumer Discretionary', 270, 3e6, { dow: true }),
  s('NKE', 'Nike Inc', 'Consumer Discretionary', 90, 9e6, { dow: true }),
  s('CAT', 'Caterpillar Inc', 'Industrials', 340, 2.5e6, { dow: true }),
  s('IBM', 'International Business Machines', 'Information Technology', 185, 4e6, { dow: true }),
  s('ORCL', 'Oracle Corp', 'Information Technology', 125, 8e6),
  s('CSCO', 'Cisco Systems Inc', 'Information Technology', 50, 18e6, { nasdaq: true, dow: true }),
  s('T', 'AT&T Inc', 'Communication Services', 18, 35e6),
  s('VZ', 'Verizon Communications Inc', 'Communication Services', 40, 18e6, { dow: true }),
  { symbol: 'QQQ', name: 'Invesco QQQ Trust', exchange: 'NASDAQ', type: 'etf', sector: null, sp500: false, dow30: false, nasdaq: true, start: 440, volume: 35e6 },
  { symbol: 'NOPX', name: 'Never Priced Corp', exchange: 'NYSE', type: 'stock', sector: null, sp500: false, dow30: false, nasdaq: false, start: null, volume: 0 },
];

export interface PriceBar { symbol: string; date: string; open: number; high: number; low: number; close: number; volume: number }

const r2 = (x: number) => Math.round(x * 100) / 100;

/** Seeded random-walk bars for every priced fixture security, oldest first. Always the same. */
export function inventedBars(): PriceBar[] {
  const days = weekdaysDesc(FIRST_PRICE_DATE, LAST_PRICE_DATE).reverse();
  const root = new SeededRandom(2026);
  const bars: PriceBar[] = [];
  for (const sec of FIXTURE_SECURITIES) {
    if (sec.start === null) continue;
    const r = root.fork(sec.symbol);
    let close = sec.start;
    for (const date of days) {
      const open = r2(close * (1 + 0.004 * r.normal()));
      close = r2(Math.max(1, close * (1 + 0.0004 + 0.018 * r.normal())));
      const high = r2(Math.max(open, close) * (1 + 0.006 * r.next()));
      const low = r2(Math.min(open, close) * (1 - 0.006 * r.next()));
      bars.push({ symbol: sec.symbol, date, open, high, low, close, volume: Math.round(sec.volume * Math.exp(0.3 * r.normal())) });
    }
  }
  return bars;
}

/** The same market, in memory, with ids 1..n in FIXTURE_SECURITIES order: for tests that need no database. */
export function inventedMarketData(): MarketData {
  const ids = new Map(FIXTURE_SECURITIES.map((sec, i) => [sec.symbol, i + 1]));
  const bars = inventedBars();
  const last = new Map(bars.map((b) => [b.symbol, b]));
  const stocks = FIXTURE_SECURITIES
    .filter((sec) => sec.type === 'stock' && sec.sp500 && sec.start !== null)
    .map((sec) => ({ id: ids.get(sec.symbol)!, symbol: sec.symbol, close: last.get(sec.symbol)!.close, dv: last.get(sec.symbol)!.close * sec.volume }))
    .sort((a, b) => b.dv - a.dv || a.symbol.localeCompare(b.symbol))
    .map(({ id, symbol, close }) => ({ id, symbol, close }));
  return { stocks, prices: HistoricalPrices.fromRows(bars.map((b) => ({ securityId: ids.get(b.symbol)!, date: b.date, close: b.close }))) };
}

/** Installs the invented market into an EMPTY securities table and rebuilds snapshots. Returns false if there already is one. */
export async function installInventedMarket(db: Queryable): Promise<boolean> {
  const { rows } = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM securities');
  if (rows[0].n > 0) return false;
  const secs = FIXTURE_SECURITIES;
  const { rows: inserted } = await db.query<{ id: number; symbol: string }>(
    `INSERT INTO securities (symbol, name, exchange, type, sector, in_sp500, in_dow30, in_nasdaq)
     SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::security_type[], $5::text[], $6::bool[], $7::bool[], $8::bool[])
     RETURNING id, symbol`,
    [secs.map((x) => x.symbol), secs.map((x) => x.name), secs.map((x) => x.exchange), secs.map((x) => x.type),
      secs.map((x) => x.sector), secs.map((x) => x.sp500), secs.map((x) => x.dow30), secs.map((x) => x.nasdaq)],
  );
  const id = new Map(inserted.map((x) => [x.symbol, x.id]));
  const bars = inventedBars();
  await db.query(
    `INSERT INTO daily_prices (security_id, trade_date, open, high, low, close, volume)
     SELECT * FROM unnest($1::int[], $2::date[], $3::numeric[], $4::numeric[], $5::numeric[], $6::numeric[], $7::int8[])`,
    [bars.map((b) => id.get(b.symbol)), bars.map((b) => b.date), bars.map((b) => b.open), bars.map((b) => b.high),
      bars.map((b) => b.low), bars.map((b) => b.close), bars.map((b) => b.volume)],
  );
  await rebuildSnapshots(db);
  return true;
}
