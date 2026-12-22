// SecurityRepository — securities, snapshots, fundamentals and the market overview.
// All searching, sorting and paging happens here in SQL; the browser never receives the whole table.
import {
  STOCK_PAGE_SIZE,
  type IndexKey,
  type Mover,
  type SecurityType,
  type StockQuery,
  type StockRow,
  type StockSort,
} from '@papertrade/shared';
import { BaseRepository } from './BaseRepository';

/**
 * Whitelisted ORDER BY per sort key. Stocks with no price sort last in either direction (spec 2.9).
 * Text sorts name their collation: the database default depends on the server's locale (case-insensitive
 * on Windows and glibc, byte order on Alpine), and the order must not change with where the app is deployed.
 * Names sort case-insensitively, symbols by their characters; ties break by symbol.
 */
const SYMBOL = 's.symbol COLLATE "C"';
const NAME = 'lower(s.name) COLLATE "C"';
const ORDER_BY: Record<StockSort, string> = {
  symbol_asc: `${SYMBOL} ASC`,
  symbol_desc: `${SYMBOL} DESC`,
  name_asc: `${NAME} ASC, ${SYMBOL} ASC`,
  name_desc: `${NAME} DESC, ${SYMBOL} ASC`,
  price_desc: `sn.close DESC NULLS LAST, ${SYMBOL} ASC`,
  price_asc: `sn.close ASC NULLS LAST, ${SYMBOL} ASC`,
  change_desc: `sn.change_pct DESC NULLS LAST, ${SYMBOL} ASC`,
  change_asc: `sn.change_pct ASC NULLS LAST, ${SYMBOL} ASC`,
  volume_desc: `sn.volume DESC NULLS LAST, ${SYMBOL} ASC`,
  volume_asc: `sn.volume ASC NULLS LAST, ${SYMBOL} ASC`,
};

const INDEX_COLUMN: Record<IndexKey, string> = { sp500: 's.in_sp500', dow30: 's.in_dow30', nasdaq: 's.in_nasdaq' };

/** Escapes LIKE wildcards so "%" or "_" typed by the user match themselves. */
const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export interface IndexRow { key: IndexKey; members: number; change_pct: number | null; up: number; down: number }
export interface SectorRow { sector: string; members: number; change_pct: number | null }

export interface SecurityRow {
  id: number;
  symbol: string;
  name: string;
  exchange: string;
  type: SecurityType;
  sector: string | null;
  in_sp500: boolean;
  in_dow30: boolean;
  in_nasdaq: boolean;
}

export interface SnapshotRow {
  as_of: string;
  close: number;
  change: number | null;
  change_pct: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  avg_volume_3m: number | null;
  high_52w: number | null;
  low_52w: number | null;
  return_1w: number | null;
  return_1m: number | null;
  return_3m: number | null;
  return_6m: number | null;
  return_1y: number | null;
}

export interface FundamentalsRow {
  fiscal_period_end: string;
  revenue: number | null;
  net_income: number | null;
  eps_diluted: number | null;
  total_assets: number | null;
  total_liabilities: number | null;
  stockholders_equity: number | null;
  shares_outstanding: number | null;
}

export interface RatingRow { rating: number; lists: number; targets: number; target_sum: number | null }

export class SecurityRepository extends BaseRepository {
  /** Date of the latest closing prices, or null if none have been imported. */
  async latestDate(): Promise<string | null> {
    const row = await this.one<{ as_of: string | null }>('SELECT max(as_of) AS as_of FROM security_snapshots');
    return row?.as_of ?? null;
  }

  /** Per index: all members, and the equal-weight day change of those priced on asOf. */
  indexSummaries(asOf: string): Promise<IndexRow[]> {
    return this.many<IndexRow>(
      `SELECT k.key,
              count(*)::int AS members,
              avg(sn.change_pct) FILTER (WHERE sn.as_of = $1) AS change_pct,
              count(*) FILTER (WHERE sn.as_of = $1 AND sn.change_pct > 0)::int AS up,
              count(*) FILTER (WHERE sn.as_of = $1 AND sn.change_pct < 0)::int AS down
       FROM (VALUES ('sp500'), ('dow30'), ('nasdaq')) AS k(key)
       JOIN securities s ON (k.key = 'sp500' AND s.in_sp500)
                         OR (k.key = 'dow30' AND s.in_dow30)
                         OR (k.key = 'nasdaq' AND s.in_nasdaq)
       LEFT JOIN security_snapshots sn ON sn.security_id = s.id
       GROUP BY k.key`,
      [asOf],
    );
  }

  /** S&P 500 sectors with the equal-weight day change of their members, best first. */
  sectorSummaries(asOf: string): Promise<SectorRow[]> {
    return this.many<SectorRow>(
      `SELECT s.sector,
              count(*)::int AS members,
              avg(sn.change_pct) FILTER (WHERE sn.as_of = $1) AS change_pct
       FROM securities s
       LEFT JOIN security_snapshots sn ON sn.security_id = s.id
       WHERE s.in_sp500 AND s.sector IS NOT NULL
       GROUP BY s.sector
       ORDER BY change_pct DESC NULLS LAST, s.sector`,
      [asOf],
    );
  }

  /** Distinct sectors, for the Find Stocks drop down. */
  async sectors(): Promise<string[]> {
    const rows = await this.many<{ sector: string }>(
      'SELECT DISTINCT sector FROM securities WHERE sector IS NOT NULL ORDER BY sector',
    );
    return rows.map((r) => r.sector);
  }

  /** S&P 500 top gainers ('desc') or losers ('asc') on asOf. */
  movers(asOf: string, direction: 'asc' | 'desc', limit = 5): Promise<Mover[]> {
    const dir = direction === 'desc' ? 'DESC' : 'ASC';
    return this.many<Mover>(
      `SELECT s.symbol, s.name, sn.close, sn.change_pct AS "changePct", sn.volume
       FROM securities s JOIN security_snapshots sn ON sn.security_id = s.id
       WHERE s.in_sp500 AND sn.as_of = $1 AND sn.change_pct IS NOT NULL
       ORDER BY sn.change_pct ${dir}, s.symbol
       LIMIT $2`,
      [asOf, limit],
    );
  }

  /** Stocks (not ETFs) with the highest share volume on asOf. Stocks under $1 are left out: they trade
   *  huge share counts for little money and would otherwise fill the panel. */
  mostActive(asOf: string, limit = 5): Promise<Mover[]> {
    return this.many<Mover>(
      `SELECT s.symbol, s.name, sn.close, sn.change_pct AS "changePct", sn.volume
       FROM securities s JOIN security_snapshots sn ON sn.security_id = s.id
       WHERE s.type = 'stock' AND sn.as_of = $1 AND sn.volume IS NOT NULL AND sn.close >= 1
       ORDER BY sn.volume DESC, s.symbol
       LIMIT $2`,
      [asOf, limit],
    );
  }

  /** One page of securities meeting ALL the criteria, plus the total count. */
  async search(q: StockQuery): Promise<{ rows: StockRow[]; total: number }> {
    const where: string[] = [];
    const params: unknown[] = [];
    const param = (v: unknown) => `$${params.push(v)}`;

    if (q.q) {
      const p = param(likeEscape(q.q));
      where.push(`(s.symbol ILIKE ${p} || '%' OR s.name ILIKE '%' || ${p} || '%')`);
    }
    if (q.index) where.push(INDEX_COLUMN[q.index]);
    if (q.sector) where.push(`s.sector = ${param(q.sector)}`);
    if (q.type) where.push(`s.type = ${param(q.type)}`);
    if (q.min !== '') where.push(`sn.close >= ${param(Number(q.min))}`);
    if (q.max !== '') where.push(`sn.close <= ${param(Number(q.max))}`);

    const from = `FROM securities s LEFT JOIN security_snapshots sn ON sn.security_id = s.id
                  ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`;
    const filterParams = [...params];
    const limit = param(STOCK_PAGE_SIZE);
    const offset = param((q.page - 1) * STOCK_PAGE_SIZE);

    const [rows, count] = await Promise.all([
      this.many<StockRow>(
        `SELECT s.id, s.symbol, s.name, s.type, s.sector, sn.close, sn.change_pct AS "changePct", sn.volume
         ${from}
         ORDER BY ${ORDER_BY[q.sort]}
         LIMIT ${limit} OFFSET ${offset}`,
        params,
      ),
      this.one<{ total: number }>(`SELECT count(*)::int AS total ${from}`, filterParams),
    ]);
    return { rows, total: count?.total ?? 0 };
  }

  /** Case-insensitive lookup by symbol. */
  bySymbol(symbol: string): Promise<SecurityRow | null> {
    return this.one<SecurityRow>(
      `SELECT id, symbol, name, exchange, type, sector, in_sp500, in_dow30, in_nasdaq
       FROM securities WHERE symbol = upper($1)`,
      [symbol],
    );
  }

  snapshot(securityId: number): Promise<SnapshotRow | null> {
    return this.one<SnapshotRow>(
      `SELECT as_of, close, change, change_pct, open, high, low, volume, avg_volume_3m, high_52w, low_52w,
              return_1w, return_1m, return_3m, return_6m, return_1y
       FROM security_snapshots WHERE security_id = $1`,
      [securityId],
    );
  }

  fundamentals(securityId: number): Promise<FundamentalsRow | null> {
    return this.one<FundamentalsRow>(
      `SELECT fiscal_period_end, revenue, net_income, eps_diluted, total_assets, total_liabilities,
              stockholders_equity, shares_outstanding
       FROM fundamentals WHERE security_id = $1`,
      [securityId],
    );
  }

  /** Published lists that include the security, grouped by rating. Drafts never count. */
  ratings(securityId: number): Promise<RatingRow[]> {
    return this.many<RatingRow>(
      `SELECT li.rating::int AS rating,
              count(*)::int AS lists,
              count(li.target_price)::int AS targets,
              sum(li.target_price) AS target_sum
       FROM list_items li JOIN lists l ON l.id = li.list_id
       WHERE li.security_id = $1 AND l.published_at IS NOT NULL
       GROUP BY li.rating`,
      [securityId],
    );
  }
}
