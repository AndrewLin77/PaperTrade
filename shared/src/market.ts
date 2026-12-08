// Market shapes and the Find Stocks criteria (spec 2.7–2.10), shared so the client builds exactly
// the query the server accepts. Changes and returns are fractions: 0.0123 = +1.23%.

export const STOCK_PAGE_SIZE = 25;

export const INDEXES = [
  { key: 'sp500', label: 'S&P 500' },
  { key: 'dow30', label: 'Dow 30' },
  { key: 'nasdaq', label: 'NASDAQ' },
] as const;
export type IndexKey = (typeof INDEXES)[number]['key'];

export const SECURITY_TYPES = [
  { key: 'stock', label: 'Stocks' },
  { key: 'etf', label: 'ETFs' },
] as const;
export type SecurityType = (typeof SECURITY_TYPES)[number]['key'];

/** The Stocks Sorting Criteria (spec §1.4), in the order the Sort drop down shows them. */
export const STOCK_SORTS = [
  { key: 'symbol_asc', label: 'Symbol (A-Z)' },
  { key: 'symbol_desc', label: 'Symbol (Z-A)' },
  { key: 'name_asc', label: 'Name (A-Z)' },
  { key: 'name_desc', label: 'Name (Z-A)' },
  { key: 'price_desc', label: 'Price (Hi-Lo)' },
  { key: 'price_asc', label: 'Price (Lo-Hi)' },
  { key: 'change_desc', label: 'Day change (Hi-Lo)' },
  { key: 'change_asc', label: 'Day change (Lo-Hi)' },
  { key: 'volume_desc', label: 'Volume (Hi-Lo)' },
  { key: 'volume_asc', label: 'Volume (Lo-Hi)' },
] as const;
export type StockSort = (typeof STOCK_SORTS)[number]['key'];
export const DEFAULT_STOCK_SORT: StockSort = 'symbol_asc';

/** Find Stocks criteria as they travel in the URL and the API query string. */
export interface StockQuery {
  q: string;
  index: IndexKey | '';
  sector: string;
  type: SecurityType | '';
  min: string;
  max: string;
  sort: StockSort;
  page: number;
}

export const EMPTY_STOCK_QUERY: StockQuery = {
  q: '', index: '', sector: '', type: '', min: '', max: '', sort: DEFAULT_STOCK_SORT, page: 1,
};

const isIn = <T extends string>(list: readonly { key: T }[], v: unknown): v is T =>
  typeof v === 'string' && list.some((x) => x.key === v);

/** Reads criteria from query-string values, dropping anything unknown (so a hand-edited URL still works). */
export function readStockQuery(get: (name: string) => string | null | undefined): StockQuery {
  const str = (n: string) => (get(n) ?? '').trim();
  const page = Number(str('page'));
  return {
    q: str('q').slice(0, 100),
    index: isIn(INDEXES, str('index')) ? (str('index') as IndexKey) : '',
    sector: str('sector').slice(0, 60),
    type: isIn(SECURITY_TYPES, str('type')) ? (str('type') as SecurityType) : '',
    min: str('min'),
    max: str('max'),
    sort: isIn(STOCK_SORTS, str('sort')) ? (str('sort') as StockSort) : DEFAULT_STOCK_SORT,
    page: Number.isInteger(page) && page >= 1 && page <= 100_000 ? page : 1,
  };
}

/** Criteria → query string, leaving out defaults so URLs stay short. */
export function stockQueryString(q: StockQuery): string {
  const p = new URLSearchParams();
  if (q.q) p.set('q', q.q);
  if (q.index) p.set('index', q.index);
  if (q.sector) p.set('sector', q.sector);
  if (q.type) p.set('type', q.type);
  if (q.min) p.set('min', q.min);
  if (q.max) p.set('max', q.max);
  if (q.sort !== DEFAULT_STOCK_SORT) p.set('sort', q.sort);
  if (q.page > 1) p.set('page', String(q.page));
  const s = p.toString();
  return s ? `?${s}` : '';
}

/** A price bound: '' (none) or a non-negative number. Returns an error message, or null. */
export function validatePriceBound(text: string): string | null {
  if (text.trim() === '') return null;
  const n = Number(text);
  return Number.isFinite(n) && n >= 0 && n < 1e9 ? null : 'Enter a price of 0 or more.';
}

export function validateStockQuery(q: StockQuery): Record<string, string> {
  const out: Record<string, string> = {};
  const minErr = validatePriceBound(q.min);
  const maxErr = validatePriceBound(q.max);
  if (minErr) out.min = minErr;
  if (maxErr) out.max = maxErr;
  if (!minErr && !maxErr && q.min !== '' && q.max !== '' && Number(q.min) > Number(q.max)) {
    out.max = 'The maximum price is below the minimum.';
  }
  return out;
}

// ---------- Response shapes ----------

export interface IndexSummary {
  key: IndexKey;
  label: string;
  /** Equal-weight average day change of the members priced on the latest date; null if none. */
  changePct: number | null;
  up: number;
  down: number;
  members: number;
}

export interface SectorSummary {
  sector: string;
  /** S&P 500 members in the sector. */
  members: number;
  changePct: number | null;
}

export interface Mover {
  symbol: string;
  name: string;
  close: number;
  changePct: number | null;
  volume: number | null;
}

export interface MarketOverview {
  /** Date of the latest closing prices (YYYY-MM-DD), or null when no prices have been imported. */
  asOf: string | null;
  indexes: IndexSummary[];
  sectors: SectorSummary[];
  gainers: Mover[];
  losers: Mover[];
  mostActive: Mover[];
}

export interface StockRow {
  /** The security id, which lists refer to stocks by. */
  id: number;
  symbol: string;
  name: string;
  type: SecurityType;
  sector: string | null;
  close: number | null;
  changePct: number | null;
  volume: number | null;
}

export interface Page<T> {
  rows: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface StockStats {
  asOf: string;
  close: number;
  change: number | null;
  changePct: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  avgVolume: number | null;
  high52w: number | null;
  low52w: number | null;
  /** close × shares outstanding from the latest annual report. */
  marketCap: number | null;
  /** close ÷ diluted EPS; null when EPS is missing or not positive. */
  pe: number | null;
}

export const RETURN_RANGES = [
  { key: '1w', label: '1W' },
  { key: '1m', label: '1M' },
  { key: '3m', label: '3M' },
  { key: '6m', label: '6M' },
  { key: '1y', label: '1Y' },
] as const;
export type ReturnRange = (typeof RETURN_RANGES)[number]['key'];

export interface Fundamentals {
  fiscalPeriodEnd: string;
  revenue: number | null;
  netIncome: number | null;
  epsDiluted: number | null;
  totalAssets: number | null;
  totalLiabilities: number | null;
  equity: number | null;
}

export interface RatingCounts {
  /** Published lists that include the stock. */
  lists: number;
  /** Lists per rating, keyed by the Rating enum (STRONG_BUY … STRONG_SELL). */
  counts: Record<'STRONG_BUY' | 'BUY' | 'HOLD' | 'SELL' | 'STRONG_SELL', number>;
  /** Average target price over those lists that give one; null if none do. */
  avgTarget: number | null;
}

export interface StockDetail {
  symbol: string;
  name: string;
  exchange: string;
  type: SecurityType;
  sector: string | null;
  indexes: IndexKey[];
  /** null when no prices have been imported for this security. */
  stats: StockStats | null;
  returns: Record<ReturnRange, number | null>;
  fundamentals: Fundamentals | null;
  ratings: RatingCounts;
}
