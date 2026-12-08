// Import scripts (design doc §6, rows 2.32–2.34). No test uses the network: the EDGAR client gets a fake
// fetch that serves files from tests/fixtures/edgar (EDGAR's format, invented figures). The import itself
// runs against TEST_DATABASE_URL only, and is skipped without it.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EdgarClient, normalizeTicker } from '../../scripts/src/clients/EdgarClient';
import { FundamentalsImporter, nearestQuarter } from '../../scripts/src/import/FundamentalsImporter';
import { installInventedMarket } from '../fixtures/inventedMarket';
import { TestDatabase, testDatabaseUrl } from '../fixtures/testDatabase';

const FIXTURES = fileURLToPath(new URL('../fixtures/edgar/', import.meta.url));
const UA = 'Wolfiehood Tests tests@example.com';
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
    for (const ua of ['', '   ', 'Wolfiehood']) expect(() => new EdgarClient(ua)).toThrow(/EDGAR_USER_AGENT/);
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

describe('Import Stock Universe (2.32) and Import Prices (2.33)', () => {
  it.todo('universe: recorded symbol files give the right counts per index; a second run updates without duplicates; a failed download changes nothing');
  it.todo('prices: fake Massive client; a holiday is marked finished; a 429 waits and retries; an interrupted run resumes; snapshots rebuilt');
});
