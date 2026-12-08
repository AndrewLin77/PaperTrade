// Trending (spec 2.22), Find Investors and the Leaderboard (2.28, 2.29), and the Investor Screen (2.30).
// Returns and changes are fractions: 0.0123 = +1.23%. Email addresses never appear in any of these.
import type { PositionView } from './portfolio';

export const TRENDING_SIZE = 25;

export interface TrendingRow {
  rank: number;
  symbol: string;
  name: string;
  /** Sum of every investor's current opinion: Strong Buy 2 … Strong Sell −2. */
  score: number;
  /** Investors with a current opinion of the stock. */
  investors: number;
  bullish: number;
  bearish: number;
  close: number | null;
  changePct: number | null;
}

export interface Trending {
  /** Date of the closing prices shown. */
  asOf: string | null;
  /** When the scores were worked out: they are live, computed on every request (ISO timestamp). */
  computedAt: string;
  rows: TrendingRow[];
}

export const INVESTOR_PAGE_SIZE = 25;

/** The Investors Sorting Criteria (spec §1.4), in the order the Sort drop down shows them. */
export const INVESTOR_SORTS = [
  { key: 'return_desc', label: 'Total return (Hi-Lo)' },
  { key: 'return_asc', label: 'Total return (Lo-Hi)' },
  { key: 'lists_desc', label: 'Published lists (Hi-Lo)' },
  { key: 'lists_asc', label: 'Published lists (Lo-Hi)' },
  { key: 'name_asc', label: 'User name (A-Z)' },
  { key: 'name_desc', label: 'User name (Z-A)' },
] as const;
export type InvestorSort = (typeof INVESTOR_SORTS)[number]['key'];
/** The leaderboard: highest return first (spec 2.29). */
export const DEFAULT_INVESTOR_SORT: InvestorSort = 'return_desc';

export const INVESTOR_QUERY_MAX = 40; // a user name is at most 40 characters

export interface InvestorQuery {
  q: string;
  sort: InvestorSort;
  page: number;
}

export const EMPTY_INVESTOR_QUERY: InvestorQuery = { q: '', sort: DEFAULT_INVESTOR_SORT, page: 1 };

const isInvestorSort = (s: unknown): s is InvestorSort => INVESTOR_SORTS.some((o) => o.key === s);

/** Reads ?q=&sort=&page= leniently: anything unknown falls back to the default. */
export function readInvestorQuery(get: (name: string) => string | null): InvestorQuery {
  const sort = get('sort');
  const page = Number(get('page'));
  return {
    q: (get('q') ?? '').trim().slice(0, INVESTOR_QUERY_MAX),
    sort: isInvestorSort(sort) ? sort : DEFAULT_INVESTOR_SORT,
    page: Number.isInteger(page) && page >= 1 && page <= 100_000 ? page : 1,
  };
}

/** "?q=shmo&page=2", leaving out defaults; "" for the plain leaderboard. */
export function investorQueryString(query: InvestorQuery): string {
  const p = new URLSearchParams();
  if (query.q.trim()) p.set('q', query.q.trim());
  if (query.sort !== DEFAULT_INVESTOR_SORT) p.set('sort', query.sort);
  if (query.page > 1) p.set('page', String(query.page));
  const s = p.toString();
  return s ? `?${s}` : '';
}

export interface InvestorRow {
  id: number;
  username: string;
  avatarVersion: number;
  /** Place on the leaderboard by return; null for a private investor (ranked after all public ones). */
  rank: number | null;
  /** Absent when the investor does not share their portfolio (spec 2.29: shown as "Private"). */
  totalReturn?: number;
  publishedLists: number;
}

export interface InvestorPage {
  rows: InvestorRow[];
  total: number;
  page: number;
  pageSize: number;
  /** Everyone on the leaderboard, public or private. */
  investors: number;
  /** The logged-in viewer's own rank (null if private); absent for a guest. */
  viewer?: { id: number; rank: number | null };
}

export interface ListSummary {
  id: number;
  name: string;
  publishedAt: string;
  description: string;
  itemCount: number;
  likeCount: number;
  commentCount: number;
  /** The first few stocks, in list order. */
  symbols: string[];
}

export interface InvestorProfile {
  id: number;
  username: string;
  avatarVersion: number;
  /** True when the investor does not share their portfolio. */
  private: boolean;
  /** True when the viewer is this investor, who always sees their own portfolio (spec 2.31). */
  self: boolean;
  investors: number;
  /** Published lists only, newest first; drafts are never shown on a profile (spec 2.30). */
  lists: ListSummary[];
  // Present only when the portfolio is shared or the viewer is its owner. The server leaves these
  // keys out entirely otherwise, rather than sending nulls (spec 2.30).
  asOf?: string | null;
  rank?: number | null;
  totalReturn?: number;
  equity?: number;
  cash?: number;
  holdingsValue?: number;
  holdings?: PositionView[];
}
