// Import scripts (design doc §6, rows 2.32–2.34). No test uses the network: every client gets a fake fetch
// serving files from tests/fixtures (the real formats, invented contents), or is itself a fake. The imports
// run against TEST_DATABASE_URL only, and are skipped without it; the universe and price imports run inside
// a transaction that is rolled back, so the invented market other tests use is left exactly as it was.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EdgarClient, normalizeTicker } from '../../scripts/src/clients/EdgarClient';
import { MassiveClient, MassiveRefusedError, type Bar } from '../../scripts/src/clients/MassiveClient';
import { NasdaqTraderClient } from '../../scripts/src/clients/NasdaqTraderClient';
import type { RateLimiter } from '../../scripts/src/clients/RateLimiter';
import { Sp500CsvClient } from '../../scripts/src/clients/Sp500CsvClient';
import { FundamentalsImporter, nearestQuarter } from '../../scripts/src/import/FundamentalsImporter';
import { PriceImporter } from '../../scripts/src/import/PriceImporter';
import { UniverseImporter } from '../../scripts/src/import/UniverseImporter';
import { installInventedMarket } from '../fixtures/inventedMarket';
import { TestDatabase, testDatabaseUrl } from '../fixtures/testDatabase';

const FIXTURES = fileURLToPath(new URL('../fixtures/edgar/', import.meta.url));
const UA = 'PaperTrade Tests tests@example.com';
const TODAY = new Date('2026-12-08T12:00:00Z');
const quiet = { log: () => {}, warn: () => {} };
const noWait = async () => {};

/** A fetch that answers EDGAR URLs from the fixture files (404 when there is none), recording every request. */
function fakeSec(overrides: Record<string, () => Response> = {}) {
  const calls: { url: string; userAgent: string | null }[] = [];
  const http = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, userAgent: new Headers(init?.headers).get('User-Agent') });
    for (const [part, respond] of Object.entries(overrides)) if (url.includes(part)) return respond();
    const frame = /\/frames\/([^/]+)\/([^/]+)\/([^/]+)\/([^/]+)\.json$/.exec(url);
    const file = frame ? `${frame.slice(1).join('_')}.json` : url.endsWith('/company_tickers.json') ? 'company_tickers.json' : null;
    if (file && existsSync(FIXTURES + file)) return new Response(readFileSync(FIXTURES + file, 'utf8'), { status: 200 });
    return new Response('Not Found', { status: 404 });
  }) as typeof fetch;
  return { http, calls };
}

describe('EdgarClient', () => {
  it('refuses to run without a User-Agent naming someone, and sends it on every request', async () => {
    for (const ua of ['', '   ', 'PaperTrade']) expect(() => new EdgarClient(ua)).toThrow(/EDGAR_USER_AGENT/);
    const { http, calls } = fakeSec();
    const edgar = new EdgarClient(UA, http, noWait);
    await edgar.frame('us-gaap', 'Revenues', 'USD', 'CY2025');
    await edgar.tickerMap();
    expect(calls).toHaveLength(2);
    expect(calls.every((c) => c.userAgent === UA)).toBe(true);
  });

  it('treats a missing frame as empty, retries a 429, and gives up on a 403 with a clear message', async () => {
    expect(await new EdgarClient(UA, fakeSec().http, noWait).frame('us-gaap', 'Revenues', 'USD', 'CY1999')).toEqual([]);

    let tries = 0;
    const flaky = fakeSec({ 'CY2025': () => (++tries < 3 ? new Response('slow down', { status: 429 }) : new Response('{"data":[]}')) });
    expect(await new EdgarClient(UA, flaky.http, noWait).frame('us-gaap', 'Revenues', 'USD', 'CY2025')).toEqual([]);
    expect(tries).toBe(3);

    const refused = fakeSec({ 'CY2025': () => new Response('Undeclared Automated Tool', { status: 403 }) });
    await expect(new EdgarClient(UA, refused.http, noWait).frame('us-gaap', 'Revenues', 'USD', 'CY2025')).rejects.toThrow(/HTTP 403.*EDGAR_USER_AGENT/);
  });

  it('matches tickers however the class share is written', () => {
    expect(['BRK.B', 'brk/b', 'BRK-B'].map(normalizeTicker)).toEqual(['BRK-B', 'BRK-B', 'BRK-B']);
  });

  it('puts a balance-sheet date in the nearest calendar quarter', () => {
    expect(nearestQuarter('2025-12-31')).toBe('CY2025Q4I');
    expect(nearestQuarter('2025-12-27')).toBe('CY2025Q4I'); // 52-53 week years
    expect(nearestQuarter('2026-01-02')).toBe('CY2025Q4I');
    expect(nearestQuarter('2026-09-26')).toBe('CY2026Q3I');
    expect(nearestQuarter('2026-06-30')).toBe('CY2026Q2I');
  });
});

const url = testDatabaseUrl();

describe.skipIf(!url)('Import Fundamentals (2.34) on the TEST database', () => {
  let db: TestDatabase;
  const rows = async () => {
    const r = await db.query(`
      SELECT s.symbol, f.fiscal_period_end, f.revenue, f.net_income, f.eps_diluted, f.total_assets, f.total_liabilities,
             f.stockholders_equity, f.shares_outstanding
        FROM fundamentals f JOIN securities s ON s.id = f.security_id ORDER BY s.symbol`);
    return Object.fromEntries(r.rows.map(({ symbol, ...f }) => [symbol, f]));
  };
  const run = (http = fakeSec().http) => new FundamentalsImporter(db, new EdgarClient(UA, http, noWait), { today: TODAY }, quiet).run();

  beforeAll(async () => {
    db = new TestDatabase(url);
    await installInventedMarket(db.pool);
    // As the universe import leaves it: S&P members have a CIK from the S&P file, others do not.
    await db.query("UPDATE securities SET cik = CASE symbol WHEN 'AAPL' THEN 320193 WHEN 'MSFT' THEN 789019 WHEN 'KO' THEN 21344 END");
    await db.query('DELETE FROM fundamentals');
  }, 60_000);
  afterAll(async () => {
    if (!db) return;
    await db.query('DELETE FROM fundamentals'); // the invented market has no fundamentals
    await db.query('UPDATE securities SET cik = NULL');
    await db.close();
  });

  it('imports the newest annual figures, with fallbacks, and no row for a company with none', async () => {
    const { http, calls } = fakeSec();
    const stats = await run(http);
    const f = await rows();

    expect(Object.keys(f)).toEqual(['AAPL', 'AMD', 'KO', 'MSFT', 'PEP']); // NVDA reports nothing; NOPX is unknown; QQQ is an ETF
    expect(stats['without figures (no row)']).toBe(1); // NVDA

    // AAPL: revenue only under the fallback concept; fiscal year ends in September.
    expect(f.AAPL).toEqual({
      fiscal_period_end: '2026-09-26', revenue: 410e9, net_income: 105e9, eps_diluted: 7.0612,
      total_assets: 365e9, total_liabilities: 300e9, stockholders_equity: 65e9, shares_outstanding: 14_870_000_000,
    });
    // MSFT: three June fiscal years on file; the newest wins.
    expect(f.MSFT).toMatchObject({ fiscal_period_end: '2026-06-30', revenue: 301e9, net_income: 110e9 });
    // KO: the main revenue concept wins over the fallback; basic EPS when diluted is missing; liabilities
    // from total assets minus total equity (including minority interests), since none were reported.
    expect(f.KO).toMatchObject({
      fiscal_period_end: '2025-12-31', revenue: 47.1e9, eps_diluted: 2.81,
      total_liabilities: 100e9 - 27.5e9, stockholders_equity: 26e9,
    });
    // PEP: found through the SEC ticker file (no CIK yet), 52-53 week year, newest year's revenue.
    expect(f.PEP).toMatchObject({ fiscal_period_end: '2025-12-27', revenue: 92e9, eps_diluted: 6.95, total_liabilities: 82e9 });
    expect((await db.query("SELECT cik FROM securities WHERE symbol = 'PEP'")).rows[0].cik).toBe(77476);
    // AMD: a twelve-month net income from a quarterly report (Sep 2026) is not a fiscal year; the December
    // 2025 annual report, with revenue and EPS, is used instead.
    expect(f.AMD).toMatchObject({ fiscal_period_end: '2025-12-27', revenue: 34e9, net_income: 2.5e9, eps_diluted: 1.55, total_liabilities: 15e9 });

    expect(calls.every((c) => c.userAgent === UA)).toBe(true);
    expect(calls.length).toBeLessThan(120); // a few requests, not one per company
  });

  it('a second run replaces rather than duplicates', async () => {
    await run();
    const again = await rows();
    await run();
    expect(await rows()).toEqual(again);
    const [{ n }] = (await db.query('SELECT count(*)::int AS n FROM fundamentals')).rows;
    expect(n).toBe(5);
  });

  it('a failed download leaves the existing figures alone', async () => {
    const before = await rows();
    const broken = fakeSec({ 'NetIncomeLoss/USD/CY2025': () => new Response('bad gateway', { status: 502 }) });
    await expect(run(broken.http)).rejects.toThrow(/502/);
    expect(await rows()).toEqual(before);

    const empty = fakeSec({ '/frames/': () => new Response('{"data":[]}') });
    await expect(run(empty.http)).rejects.toThrow(/no figures/);
    expect(await rows()).toEqual(before);
  });
});

/**
 * One TEST-database connection inside a transaction that is rolled back at the end, so these imports can
 * empty and refill the market tables without disturbing the invented market other tests use. Each
 * importer transaction becomes a savepoint, which keeps its all-or-nothing behaviour.
 */
class RolledBack {
  private constructor(private readonly client: pg.PoolClient) {}

  static async open(pool: pg.Pool): Promise<RolledBack> {
    const client = await pool.connect();
    await client.query('BEGIN');
    return new RolledBack(client);
  }

  query<R extends pg.QueryResultRow = any>(text: string, params?: unknown[]) {
    return this.client.query<R>(text, params);
  }

  async transaction<T>(fn: (tx: pg.PoolClient) => Promise<T>): Promise<T> {
    await this.client.query('SAVEPOINT import_step');
    try {
      const result = await fn(this.client);
      await this.client.query('RELEASE SAVEPOINT import_step');
      return result;
    } catch (err) {
      await this.client.query('ROLLBACK TO SAVEPOINT import_step');
      throw err;
    }
  }

  async close(): Promise<void> {
    await this.client.query('ROLLBACK').catch(() => {});
    this.client.release();
  }
}

const FIXTURE_ROOT = fileURLToPath(new URL('../fixtures/', import.meta.url));
/** The invented filler symbols' three letters, as the fixture files were generated (0 → AAA, 27 → ABB). */
const code = (i: number) => String.fromCharCode(65 + (Math.floor(i / 676) % 26), 65 + (Math.floor(i / 26) % 26), 65 + (i % 26));
const SYMBOL_FILES: Record<string, string> = {
  '/nasdaqlisted.txt': 'nasdaqtrader/nasdaqlisted.txt',
  '/otherlisted.txt': 'nasdaqtrader/otherlisted.txt',
  '/constituents.csv': 'sp500/constituents.csv',
};

/** A fetch serving the recorded symbol files; `edit` can change or replace one (a later or broken download). */
function fakeSymbolSite(edit: (file: string, text: string) => string | Response = (_f, t) => t) {
  return (async (input: string | URL | Request) => {
    const url = String(input);
    const file = Object.entries(SYMBOL_FILES).find(([suffix]) => url.endsWith(suffix))?.[1];
    if (!file) return new Response('Not Found', { status: 404 });
    const out = edit(file, readFileSync(FIXTURE_ROOT + file, 'utf8'));
    return out instanceof Response ? out : new Response(out, { status: 200 });
  }) as typeof fetch;
}

describe.skipIf(!url)('Import Stock Universe (2.32) on the TEST database, rolled back', () => {
  let pool: pg.Pool;
  let db: RolledBack;
  const importer = (http = fakeSymbolSite()) =>
    new UniverseImporter(db, new NasdaqTraderClient(http), new Sp500CsvClient(http));
  const all = async () => (await db.query('SELECT symbol, name, exchange, type, sector, in_sp500, in_dow30, in_nasdaq, cik FROM securities ORDER BY symbol')).rows;
  const warn = console.warn;

  beforeAll(async () => {
    pool = new TestDatabase(url).pool;
    db = await RolledBack.open(pool);
    await db.query('TRUNCATE securities CASCADE'); // undone by the rollback
    console.warn = () => {}; // the importer warns about GONE, which is expected
  });
  afterAll(async () => {
    console.warn = warn;
    await db?.close();
    await pool?.end();
  });

  it('the recorded files give the right counts per index, with test issues dropped', async () => {
    const stats = await importer().run();
    expect(stats).toMatchObject({
      securities: 1328, inserted: 1328, updated: 0, 'S&P 500': 432, 'Dow 30': 30, 'NASDAQ (stocks)': 1051, ETFs: 51,
    });
    const rows = await all();
    expect(rows).toHaveLength(1328);
    const by = Object.fromEntries(rows.map((r) => [r.symbol, r]));
    const testFillers = [650, 750, 850, 950, 1050].map((i) => `NQ${code(i)}`);
    for (const test of ['ZXZZT', 'ZWZZT', 'NTEST', ...testFillers]) expect(by[test], test).toBeUndefined();
    expect(by[`NQ${code(609)}`]).toMatchObject({ type: 'etf', in_nasdaq: false });
    expect(by.SPY).toBeUndefined(); // listed elsewhere and in no index: not part of the universe
    expect(by.NXAAA).toBeUndefined();

    expect(by.AAPL).toMatchObject({ name: 'Apple Inc.', exchange: 'NASDAQ', type: 'stock', in_sp500: true, in_dow30: true, in_nasdaq: true, sector: 'Information Technology' });
    expect(by.KO).toMatchObject({ exchange: 'NYSE', in_sp500: true, in_dow30: true, in_nasdaq: false });
    expect(by['BRK.B']).toMatchObject({ exchange: 'NYSE', in_sp500: true, in_dow30: false, cik: 1_000_031 });
    expect(by.QQQ).toMatchObject({ type: 'etf', in_nasdaq: false, in_sp500: false });
    expect(by.GONE).toMatchObject({ exchange: 'UNKNOWN', in_sp500: true }); // in the S&P file but neither directory
    expect(by.NQAAH.name).toBe('Nasdaq Filler 7'); // the S&P name wins over "… - Class A Common Stock"
    expect(by[`NQ${code(600)}`].name).toBe('Nasdaq Filler 600 Inc.'); // not in the S&P: "… - Common Stock" cleaned
    expect(rows.filter((r) => r.in_sp500).every((r) => r.sector && r.cik)).toBe(true);
  });

  it('a second run updates the rows without duplicates; a member that leaves loses its flag but keeps its row', async () => {
    const again = await importer().run();
    expect(again).toMatchObject({ securities: 1328, inserted: 0, updated: 1328, 'dropped from indexes': 0 });
    expect(await all()).toHaveLength(1328);

    const withoutNYAAA = fakeSymbolSite((file, text) => (file.endsWith('.csv') ? text.replace(/^NYAAA,.*\r?\n/m, '') : text));
    const later = await importer(withoutNYAAA).run();
    expect(later).toMatchObject({ 'S&P 500': 431, 'dropped from indexes': 1 });
    const rows = await all();
    expect(rows).toHaveLength(1328);
    expect(rows.find((r) => r.symbol === 'NYAAA')).toMatchObject({ in_sp500: false });
  });

  it('a failed or truncated download exits with an error and leaves the rows unchanged', async () => {
    const before = await all();
    const down = fakeSymbolSite((file, text) => (file.endsWith('.csv') ? new Response('Service Unavailable', { status: 503 }) : text));
    await expect(importer(down).run()).rejects.toThrow(/HTTP 503/);
    const cut = fakeSymbolSite((file, text) => (file.endsWith('nasdaqlisted.txt') ? text.split('\r\n').slice(0, 50).join('\r\n') : text));
    await expect(importer(cut).run()).rejects.toThrow(/refusing to import/);
    expect(await all()).toEqual(before);
  });
});

describe('MassiveClient', () => {
  const body = (results: object[]) => new Response(JSON.stringify({ status: 'OK', resultsCount: results.length, results }), { status: 200 });
  const noLimit = { acquire: async () => {} } as unknown as RateLimiter;

  it('waits a minute after a 429 and retries; keeps the key out of the URL; drops incomplete bars', async () => {
    const seen: { url: string; auth: string | null }[] = [];
    const waits: number[] = [];
    let n = 0;
    const http = (async (input: string | URL | Request, init?: RequestInit) => {
      seen.push({ url: String(input), auth: new Headers(init?.headers).get('Authorization') });
      return ++n === 1
        ? new Response('{"status":"ERROR","error":"rate limited"}', { status: 429 })
        : body([{ T: 'AAPL', o: 1, h: 2, l: 0.5, c: 1.5, v: 1234.6 }, { T: 'BAD', o: 1, h: 2, l: 0.5 }]);
    }) as typeof fetch;
    const massive = new MassiveClient('secret-key', noLimit, http, async (ms) => { waits.push(ms); });
    const bars = await massive.grouped('2026-12-04');

    expect(waits).toEqual([60_000]);
    expect(seen).toHaveLength(2);
    expect(seen.every((s) => !s.url.includes('secret-key') && s.auth === 'Bearer secret-key')).toBe(true);
    expect(bars).toEqual([{ symbol: 'AAPL', open: 1, high: 2, low: 0.5, close: 1.5, volume: 1235 }]);
  });

  it('refuses to start without a key, and explains a refused key', async () => {
    expect(() => new MassiveClient('')).toThrow(/MASSIVE_API_KEY/);
    const denied = (async () => new Response('{"status":"NOT_AUTHORIZED","message":"Your plan does not include this data."}', { status: 403 })) as unknown as typeof fetch;
    const err = await new MassiveClient('k', noLimit, denied, async () => {}).grouped('2026-12-04').catch((e) => e);
    expect(err).toBeInstanceOf(MassiveRefusedError);
    expect(err.message).toBe("Massive refused 2026-12-04 (HTTP 403): Your plan does not include this data. Check MASSIVE_API_KEY, and that the date is within your plan's history.");
  });
});

describe.skipIf(!url)('Import Prices (2.33) on the TEST database, rolled back', () => {
  const TODAY = '2026-12-08'; // a Tuesday: the window below is Tue 1 … Tue 8 December
  let pool: pg.Pool;
  let db: RolledBack;
  const quietLog = { log: () => {}, warn: () => {} };

  /** A fake Massive client with invented prices: AAPL and KO trade, ZZZZ is not in the universe. */
  function fakeMassive(opts: { holidays?: string[]; unpublished?: string[]; failOn?: string } = {}) {
    const asked: string[] = [];
    return {
      asked,
      async grouped(date: string): Promise<Bar[]> {
        asked.push(date);
        if (date === opts.failOn) throw new Error('connection reset (the laptop went to sleep)');
        if (opts.holidays?.includes(date) || opts.unpublished?.includes(date)) return [];
        const day = Number(date.slice(8));
        return [
          { symbol: 'AAPL', open: 100 + day, high: 102 + day, low: 99 + day, close: 101 + day, volume: 1_000_000 + day },
          { symbol: 'KO', open: 60, high: 61, low: 59, close: 60 + day / 10, volume: 500_000 },
          { symbol: 'ZZZZ', open: 1, high: 1, low: 1, close: 1, volume: 1 },
        ];
      },
    };
  }
  const importer = (massive: Pick<MassiveClient, 'grouped'>) =>
    new PriceImporter(db, massive, { days: 7, today: () => TODAY, log: quietLog });
  const finished = async () =>
    (await db.query<{ trade_date: string; row_count: number }>('SELECT trade_date, row_count FROM import_dates ORDER BY trade_date DESC')).rows;

  beforeAll(async () => {
    pool = new TestDatabase(url).pool;
    db = await RolledBack.open(pool);
    await installInventedMarket(pool); // AAPL and KO exist (no-op when already there)
    await db.query('TRUNCATE daily_prices, import_dates, security_snapshots'); // undone by the rollback
  });
  afterAll(async () => {
    await db?.close();
    await pool?.end();
  });

  it('an interrupted run keeps the dates it finished; a holiday is finished with no rows; today is retried later', async () => {
    const first = fakeMassive({ holidays: ['2026-12-03'], unpublished: [TODAY], failOn: '2026-12-02' });
    await expect(importer(first).run()).rejects.toThrow(/connection reset/);
    expect(first.asked).toEqual(['2026-12-08', '2026-12-07', '2026-12-04', '2026-12-03', '2026-12-02']);
    expect(await finished()).toEqual([
      { trade_date: '2026-12-07', row_count: 2 }, // ZZZZ is not in the universe
      { trade_date: '2026-12-04', row_count: 2 },
      { trade_date: '2026-12-03', row_count: 0 }, // holiday
    ]);
    // Nothing of the failed date was written.
    expect((await db.query("SELECT count(*)::int AS n FROM daily_prices WHERE trade_date = '2026-12-02'")).rows[0].n).toBe(0);

    const second = fakeMassive({ holidays: ['2026-12-03'] });
    await importer(second).run();
    expect(second.asked).toEqual(['2026-12-08', '2026-12-02', '2026-12-01']); // resumes; skips finished dates
    expect((await finished()).map((d) => d.trade_date)).toEqual(['2026-12-08', '2026-12-07', '2026-12-04', '2026-12-02', '2026-12-01', '2026-12-03'].sort().reverse());

    const third = fakeMassive();
    await importer(third).run();
    expect(third.asked).toEqual([]); // up to date
  });

  it('snapshots are rebuilt afterward from the imported prices', async () => {
    const { rows } = await db.query(`
      SELECT s.symbol, ss.as_of, ss.close, ss.prev_close, ss.volume
        FROM security_snapshots ss JOIN securities s ON s.id = ss.security_id ORDER BY s.symbol`);
    expect(rows).toEqual([
      { symbol: 'AAPL', as_of: '2026-12-08', close: 109, prev_close: 108, volume: 1_000_008 },
      { symbol: 'KO', as_of: '2026-12-08', close: 60.8, prev_close: 60.7, volume: 500_000 },
    ]);
  });

  it("the free plan refusing today (not published yet) skips today and goes on; refusing a past date is an error", async () => {
    const reopen = async (...dates: string[]) => {
      await db.query('DELETE FROM import_dates WHERE trade_date = ANY($1::date[])', [dates]);
      await db.query('DELETE FROM daily_prices WHERE trade_date = ANY($1::date[])', [dates]);
    };
    const refusing = (refused: string) => {
      const fake = fakeMassive();
      return {
        asked: fake.asked,
        async grouped(date: string) {
          if (date === refused) {
            fake.asked.push(date);
            throw new MassiveRefusedError(date, 403, '{"status":"NOT_AUTHORIZED","message":"Attempted to request today\'s data before end of day."}');
          }
          return fake.grouped(date);
        },
      };
    };

    await reopen(TODAY, '2026-12-07');
    const early = refusing(TODAY);
    await importer(early).run();
    expect(early.asked).toEqual([TODAY, '2026-12-07']);
    const done = (await finished()).map((d) => d.trade_date);
    expect(done).toContain('2026-12-07');
    expect(done).not.toContain(TODAY); // retried next run

    await reopen('2026-12-07');
    await expect(importer(refusing('2026-12-07')).run()).rejects.toThrow(/Massive refused 2026-12-07 \(HTTP 403\)/);
  });
});
