// MarketService — the market overview (spec 2.7), Find Stocks (2.8, 2.9) and a stock's detail (2.10).
import {
  INDEXES,
  RATINGS,
  ratingFromScore,
  validateStockQuery,
  STOCK_PAGE_SIZE,
  type IndexKey,
  type MarketOverview,
  type Page,
  type RatingCounts,
  type StockDetail,
  type StockQuery,
  type StockRow,
} from '@wolfiehood/shared';
import { NotFoundError, ValidationError } from '../errors/AppError';
import type { SecurityRepository } from '../repositories/SecurityRepository';

type Repo = Pick<
  SecurityRepository,
  'latestDate' | 'indexSummaries' | 'sectorSummaries' | 'sectors' | 'movers' | 'mostActive' | 'search'
  | 'bySymbol' | 'snapshot' | 'fundamentals' | 'ratings'
>;

export class MarketService {
  constructor(private readonly securities: Repo) {}

  async overview(): Promise<MarketOverview> {
    const asOf = await this.securities.latestDate();
    if (!asOf) return { asOf: null, indexes: [], sectors: [], gainers: [], losers: [], mostActive: [] };

    const [indexRows, sectorRows, gainers, losers, mostActive] = await Promise.all([
      this.securities.indexSummaries(asOf),
      this.securities.sectorSummaries(asOf),
      this.securities.movers(asOf, 'desc'),
      this.securities.movers(asOf, 'asc'),
      this.securities.mostActive(asOf),
    ]);
    const byKey = new Map(indexRows.map((r) => [r.key, r]));
    return {
      asOf,
      // Always the three indexes, in the spec's order, even if one has no members yet.
      indexes: INDEXES.map(({ key, label }) => {
        const r = byKey.get(key);
        return { key, label, changePct: r?.change_pct ?? null, up: r?.up ?? 0, down: r?.down ?? 0, members: r?.members ?? 0 };
      }),
      sectors: sectorRows.map((r) => ({ sector: r.sector, members: r.members, changePct: r.change_pct })),
      gainers,
      losers,
      mostActive,
    };
  }

  sectors(): Promise<string[]> {
    return this.securities.sectors();
  }

  async search(query: StockQuery): Promise<Page<StockRow>> {
    const errors = validateStockQuery(query);
    if (Object.keys(errors).length) throw new ValidationError('INVALID_QUERY', 'Check the search criteria.', errors);
    const { rows, total } = await this.securities.search(query);
    return { rows, total, page: query.page, pageSize: STOCK_PAGE_SIZE };
  }

  async stock(symbol: string): Promise<StockDetail> {
    const sec = /^[A-Za-z0-9.\-]{1,12}$/.test(symbol) ? await this.securities.bySymbol(symbol) : null;
    if (!sec) throw new NotFoundError('STOCK_NOT_FOUND', `There is no stock with the symbol ${symbol.toUpperCase().slice(0, 12)}.`);

    const [snap, fund, ratingRows] = await Promise.all([
      this.securities.snapshot(sec.id),
      this.securities.fundamentals(sec.id),
      this.securities.ratings(sec.id),
    ]);

    const shares = fund?.shares_outstanding ?? null;
    const eps = fund?.eps_diluted ?? null;
    const indexes: IndexKey[] = [];
    if (sec.in_sp500) indexes.push('sp500');
    if (sec.in_dow30) indexes.push('dow30');
    if (sec.in_nasdaq) indexes.push('nasdaq');

    return {
      symbol: sec.symbol,
      name: sec.name,
      exchange: sec.exchange,
      type: sec.type,
      sector: sec.sector,
      indexes,
      stats: snap && {
        asOf: snap.as_of,
        close: snap.close,
        change: snap.change,
        changePct: snap.change_pct,
        open: snap.open,
        high: snap.high,
        low: snap.low,
        volume: snap.volume,
        avgVolume: snap.avg_volume_3m,
        high52w: snap.high_52w,
        low52w: snap.low_52w,
        marketCap: shares && shares > 0 ? snap.close * shares : null,
        pe: eps !== null && eps > 0 ? snap.close / eps : null,
      },
      returns: {
        '1w': snap?.return_1w ?? null,
        '1m': snap?.return_1m ?? null,
        '3m': snap?.return_3m ?? null,
        '6m': snap?.return_6m ?? null,
        '1y': snap?.return_1y ?? null,
      },
      fundamentals: fund && {
        fiscalPeriodEnd: fund.fiscal_period_end,
        revenue: fund.revenue,
        netIncome: fund.net_income,
        epsDiluted: fund.eps_diluted,
        totalAssets: fund.total_assets,
        totalLiabilities: fund.total_liabilities,
        equity: fund.stockholders_equity,
      },
      ratings: MarketService.ratingCounts(ratingRows),
    };
  }

  /** Rating rows (score −2..2) → counts per rating and the average target over lists that set one. */
  static ratingCounts(rows: { rating: number; lists: number; targets: number; target_sum: number | null }[]): RatingCounts {
    const counts = Object.fromEntries(RATINGS.map((r) => [r, 0])) as RatingCounts['counts'];
    let lists = 0;
    let targets = 0;
    let sum = 0;
    for (const r of rows) {
      counts[ratingFromScore(r.rating)] += r.lists;
      lists += r.lists;
      targets += r.targets;
      sum += r.target_sum ?? 0;
    }
    return { lists, counts, avgTarget: targets > 0 ? sum / targets : null };
  }
}
