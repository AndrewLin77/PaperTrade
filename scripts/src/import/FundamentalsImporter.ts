// FundamentalsImporter — the latest annual figures for every company that reports them (spec 2.34),
// from the EDGAR frames API: one request per concept and period covers every company, so the whole
// import is about a hundred requests.
//
// Companies name the same figure differently, so each figure has fallback concepts, tried in order.
// Fiscal years end at different times: a company's figures all come from its newest annual period, and
// its balance sheet from the quarter frame nearest that period's end. A company with no figures gets no
// row. The table is replaced in one transaction, after everything has been downloaded.
import type { Database, Tx } from '@papertrade/server/db/Database';
import { normalizeTicker, type EdgarClient, type EdgarFact } from '../clients/EdgarClient';
import { ImportScript, type Stats } from './ImportScript';

export interface Concept {
  taxonomy: string;
  name: string;
  unit: string;
}
const gaap = (name: string, unit = 'USD'): Concept => ({ taxonomy: 'us-gaap', name, unit });

/** Figures for a whole fiscal year, each with its fallbacks: the first concept a company reports wins. */
export const ANNUAL = {
  revenue: [
    gaap('Revenues'),
    gaap('RevenueFromContractWithCustomerExcludingAssessedTax'),
    gaap('RevenueFromContractWithCustomerIncludingAssessedTax'),
    gaap('SalesRevenueNet'),
  ],
  netIncome: [gaap('NetIncomeLoss'), gaap('ProfitLoss')],
  epsDiluted: [gaap('EarningsPerShareDiluted', 'USD-per-shares'), gaap('EarningsPerShareBasic', 'USD-per-shares')],
  // The year's weighted diluted share count: the one EPS divides by, so market cap and P/E agree.
  sharesOutstanding: [gaap('WeightedAverageNumberOfDilutedSharesOutstanding', 'shares'), gaap('WeightedAverageNumberOfSharesOutstandingBasic', 'shares')],
} satisfies Record<string, Concept[]>;

/** Balance-sheet figures on the last day of that fiscal year. */
export const YEAR_END = {
  totalAssets: [gaap('Assets')],
  totalLiabilities: [gaap('Liabilities')],
  stockholdersEquity: [gaap('StockholdersEquity'), gaap('StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest')],
  // Total equity including minority interests: when Liabilities is missing it is Assets minus this.
  totalEquity: [gaap('StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest'), gaap('StockholdersEquity')],
} satisfies Record<string, Concept[]>;

export interface FundamentalsRecord {
  securityId: number;
  fiscalPeriodEnd: string;
  revenue: number | null;
  netIncome: number | null;
  epsDiluted: number | null;
  totalAssets: number | null;
  totalLiabilities: number | null;
  stockholdersEquity: number | null;
  sharesOutstanding: number | null;
}

interface SecurityRow {
  id: number;
  symbol: string;
  cik: number | null;
}

/** frame key ("Revenues|CY2025") → cik → fact. A frame has at most one fact per company. */
export type Frames = Map<string, Map<number, EdgarFact>>;

interface Raw {
  securities: SecurityRow[];
  tickers: Map<string, number>;
  years: string[];
  frames: Frames;
}

interface Records {
  rows: FundamentalsRecord[];
  /** CIKs found through the SEC ticker file, saved so the next run needs no lookup. */
  newCiks: { id: number; cik: number }[];
  withCik: number;
  stocks: number;
}

const DAY = 86_400_000;
const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY;
const frameKey = (c: Concept, period: string) => `${c.name}|${period}`;

/** The frames period for a balance sheet dated `end`: the calendar quarter whose last day is nearest. */
export function nearestQuarter(end: string): string {
  const y = Number(end.slice(0, 4));
  let best = { period: '', gap: Infinity };
  for (const year of [y - 1, y, y + 1]) {
    for (const [q, md] of [[1, '03-31'], [2, '06-30'], [3, '09-30'], [4, '12-31']] as const) {
      const gap = days(end, `${year}-${md}`);
      if (gap < best.gap) best = { period: `CY${year}Q${q}I`, gap };
    }
  }
  return best.period;
}

/**
 * The end of a company's newest fiscal year, or null if it reports none of the deciding figures.
 * An annual frame can also hold a trailing-twelve-month figure from a quarterly report (Amazon's 10-Qs
 * give twelve-month net income), so a period counts as a fiscal year only if it has net income and
 * revenue or EPS, as every annual report does. Failing that, the newest period with any figure.
 */
export function latestYearEnd(frames: Frames, cik: number, years: string[]): string | null {
  const found = new Map<string, Set<keyof typeof ANNUAL>>(); // period end → which figures it has
  for (const figure of ['revenue', 'netIncome', 'epsDiluted'] as const) {
    for (const c of ANNUAL[figure]) {
      for (const y of years) {
        const f = frames.get(frameKey(c, y))?.get(cik);
        if (f) found.set(f.end, (found.get(f.end) ?? new Set()).add(figure));
      }
    }
  }
  const ends = [...found.keys()].sort().reverse();
  const complete = ends.find((e) => {
    const has = found.get(e)!;
    return has.has('netIncome') && (has.has('revenue') || has.has('epsDiluted'));
  });
  return complete ?? ends[0] ?? null;
}

/** The first concept, in fallback order, with a value for the period ending at `end` (a week's leeway). */
export function pick(frames: Frames, cik: number, concepts: Concept[], periods: string[], end: string): number | null {
  for (const c of concepts) {
    for (const p of periods) {
      const f = frames.get(frameKey(c, p))?.get(cik);
      if (f && days(f.end, end) <= 7) return f.val;
    }
  }
  return null;
}

const money = (v: number | null) => (v !== null && Number.isFinite(v) && Math.abs(v) < 1e17 ? Math.round(v * 100) / 100 : null);
const perShare = (v: number | null) => (v !== null && Number.isFinite(v) && Math.abs(v) < 1e7 ? Math.round(v * 10_000) / 10_000 : null);
const shareCount = (v: number | null) => (v !== null && Number.isFinite(v) && v > 0 && v < 9e18 ? Math.round(v) : null);

/** One company's figures, or null when it has none. */
export function figuresFor(frames: Frames, cik: number, years: string[]): Omit<FundamentalsRecord, 'securityId'> | null {
  const end = latestYearEnd(frames, cik, years);
  if (!end) return null;
  const quarter = [nearestQuarter(end)];
  const annual = (concepts: Concept[]) => pick(frames, cik, concepts, years, end);
  const atYearEnd = (concepts: Concept[]) => pick(frames, cik, concepts, quarter, end);

  const totalAssets = money(atYearEnd(YEAR_END.totalAssets));
  const totalEquity = atYearEnd(YEAR_END.totalEquity);
  const reported = atYearEnd(YEAR_END.totalLiabilities);
  const totalLiabilities = money(reported ?? (totalAssets !== null && totalEquity !== null ? totalAssets - totalEquity : null));

  const out = {
    fiscalPeriodEnd: end,
    revenue: money(annual(ANNUAL.revenue)),
    netIncome: money(annual(ANNUAL.netIncome)),
    epsDiluted: perShare(annual(ANNUAL.epsDiluted)),
    totalAssets,
    totalLiabilities,
    stockholdersEquity: money(atYearEnd(YEAR_END.stockholdersEquity)),
    sharesOutstanding: shareCount(annual(ANNUAL.sharesOutstanding)),
  };
  const { fiscalPeriodEnd: _end, ...values } = out;
  return Object.values(values).some((v) => v !== null) ? out : null;
}

export interface FundamentalsOptions {
  /** Today, for which calendar years to ask for (this year and the two before). */
  today?: Date;
}

export class FundamentalsImporter extends ImportScript<Raw, Records> {
  constructor(
    db: Pick<Database, 'query' | 'transaction'>,
    private readonly edgar: EdgarClient,
    private readonly options: FundamentalsOptions = {},
    log: Pick<Console, 'log' | 'warn'> = console,
  ) {
    super(db, log);
  }

  protected async fetch(): Promise<Raw> {
    const securities = (await this.db.query<SecurityRow>(
      "SELECT id, symbol, cik FROM securities WHERE type = 'stock' ORDER BY id",
    )).rows;
    if (securities.length === 0) throw new Error('There are no stocks yet. Run npm run import:universe first.');

    const y = (this.options.today ?? new Date()).getUTCFullYear();
    const years = [y, y - 1, y - 2].map((n) => `CY${n}`);
    const frames: Frames = new Map();
    const load = (c: Concept, period: string) =>
      this.edgar.frame(c.taxonomy, c.name, c.unit, period).then((facts) => {
        frames.set(frameKey(c, period), new Map(facts.map((f) => [f.cik, f])));
      });

    // First every annual figure (and the ticker file), then only the quarter frames those year-ends need.
    const annual = [...new Set(Object.values(ANNUAL).flat())];
    const [tickers] = await Promise.all([
      this.edgar.tickerMap(),
      ...annual.flatMap((c) => years.map((p) => load(c, p))),
    ]);
    const ciks = new Set(securities.map((s) => s.cik ?? tickers.get(normalizeTicker(s.symbol))).filter((c): c is number => c != null));
    const quarters = new Set<string>();
    for (const cik of ciks) {
      const end = latestYearEnd(frames, cik, years);
      if (end) quarters.add(nearestQuarter(end));
    }
    const yearEnd = [...new Set(Object.values(YEAR_END).flat())];
    await Promise.all(yearEnd.flatMap((c) => [...quarters].map((q) => load(c, q))));
    this.log.log(`  ${this.edgar.requests} SEC requests (${years.join(', ')}; ${quarters.size} quarter-ends)`);
    return { securities, tickers, years, frames };
  }

  protected transform(raw: Raw): Records {
    const rows: FundamentalsRecord[] = [];
    const newCiks: Records['newCiks'] = [];
    const cache = new Map<number, ReturnType<typeof figuresFor>>();
    let withCik = 0;
    for (const s of raw.securities) {
      const cik = s.cik ?? raw.tickers.get(normalizeTicker(s.symbol)) ?? null;
      if (cik === null) continue;
      withCik++;
      if (s.cik === null) newCiks.push({ id: s.id, cik });
      if (!cache.has(cik)) cache.set(cik, figuresFor(raw.frames, cik, raw.years));
      const f = cache.get(cik);
      if (f) rows.push({ securityId: s.id, ...f });
    }
    // An empty answer from the SEC must not wipe the figures already in the database.
    if (withCik > 0 && rows.length === 0) throw new Error(`EDGAR returned no figures for any of ${withCik} companies; refusing to import.`);
    return { rows, newCiks, withCik, stocks: raw.securities.length };
  }

  protected async save(r: Records, tx: Tx): Promise<Stats> {
    if (r.newCiks.length) {
      await tx.query(
        `UPDATE securities s SET cik = v.cik FROM unnest($1::int[], $2::int[]) AS v(id, cik) WHERE s.id = v.id AND s.cik IS NULL`,
        [r.newCiks.map((c) => c.id), r.newCiks.map((c) => c.cik)],
      );
    }
    await tx.query('DELETE FROM fundamentals');
    const col = <K extends keyof FundamentalsRecord>(k: K) => r.rows.map((row) => row[k]);
    await tx.query(
      `INSERT INTO fundamentals (security_id, fiscal_period_end, revenue, net_income, eps_diluted, total_assets,
                                 total_liabilities, stockholders_equity, shares_outstanding)
       SELECT * FROM unnest($1::int[], $2::date[], $3::numeric[], $4::numeric[], $5::numeric[], $6::numeric[],
                            $7::numeric[], $8::numeric[], $9::bigint[])`,
      [col('securityId'), col('fiscalPeriodEnd'), col('revenue'), col('netIncome'), col('epsDiluted'), col('totalAssets'),
        col('totalLiabilities'), col('stockholdersEquity'), col('sharesOutstanding')],
    );
    return {
      stocks: r.stocks,
      'matched to an SEC filer': r.withCik,
      'with annual figures': r.rows.length,
      'without figures (no row)': r.withCik - r.rows.length,
    };
  }
}
