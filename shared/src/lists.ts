// Recommendation lists (spec 2.14–2.21): the Find Lists query, the shapes the API sends, and the body
// of Save Draft / Publish. Ratings travel as Rating names ('STRONG_BUY' …); the database stores −2..2.
import type { Rating } from './rating';

export const LIST_PAGE_SIZE = 20;
/** Most stocks one list may hold. Not in the spec; it keeps a single save to a sane size. */
export const MAX_LIST_ITEMS = 100;
/** How many symbols a list card shows before "and N more" (Figures 3.11, 3.12). */
export const CARD_SYMBOLS = 5;

/** The Lists Sorting Criteria (spec §1.4), in the order the Sort drop down shows them. */
export const LIST_SORTS = [
  { key: 'date_desc', label: 'Date (New-Old)' },
  { key: 'date_asc', label: 'Date (Old-New)' },
  { key: 'likes_desc', label: 'Likes (Hi-Lo)' },
  { key: 'likes_asc', label: 'Likes (Lo-Hi)' },
  { key: 'comments_desc', label: 'Comments (Hi-Lo)' },
  { key: 'comments_asc', label: 'Comments (Lo-Hi)' },
  { key: 'owner_asc', label: 'Owner user name (A-Z)' },
  { key: 'owner_desc', label: 'Owner user name (Z-A)' },
  { key: 'stocks_desc', label: 'Number of stocks (Hi-Lo)' },
  { key: 'stocks_asc', label: 'Number of stocks (Lo-Hi)' },
] as const;
export type ListSort = (typeof LIST_SORTS)[number]['key'];
export const DEFAULT_LIST_SORT: ListSort = 'date_desc';

export interface ListQuery {
  /** Text in the list's name. */
  name: string;
  /** Text in the owner's user name. */
  owner: string;
  /** A symbol the list must contain. */
  symbol: string;
  sort: ListSort;
  page: number;
}

export const EMPTY_LIST_QUERY: ListQuery = { name: '', owner: '', symbol: '', sort: DEFAULT_LIST_SORT, page: 1 };

const isListSort = (s: unknown): s is ListSort => LIST_SORTS.some((o) => o.key === s);

/** Uppercases a typed symbol and drops anything that can't be part of one. */
export const cleanSymbol = (s: string): string => s.trim().toUpperCase().replace(/[^A-Z0-9.\-]/g, '').slice(0, 12);

export function readListQuery(get: (name: string) => string | null): ListQuery {
  const sort = get('sort');
  const page = Number(get('page'));
  return {
    name: (get('name') ?? '').trim().slice(0, 100),
    owner: (get('owner') ?? '').trim().slice(0, 40),
    symbol: cleanSymbol(get('symbol') ?? ''),
    sort: isListSort(sort) ? sort : DEFAULT_LIST_SORT,
    page: Number.isInteger(page) && page >= 1 && page <= 100_000 ? page : 1,
  };
}

export function listQueryString(q: ListQuery): string {
  const p = new URLSearchParams();
  if (q.name.trim()) p.set('name', q.name.trim());
  if (q.owner.trim()) p.set('owner', q.owner.trim());
  if (q.symbol) p.set('symbol', q.symbol);
  if (q.sort !== DEFAULT_LIST_SORT) p.set('sort', q.sort);
  if (q.page > 1) p.set('page', String(q.page));
  const s = p.toString();
  return s ? `?${s}` : '';
}

/** No criteria: a logged-in user sees their own lists, a guest every published list (spec 2.19). */
export const hasListCriteria = (q: ListQuery): boolean => q.name.trim() !== '' || q.owner.trim() !== '' || q.symbol !== '';

export interface ListOwner {
  id: number;
  username: string;
  avatarVersion: number;
}

/** One card on the Lists Screen. Email addresses are never included. */
export interface ListCardView {
  id: number;
  owner: ListOwner;
  /** May be empty: then the title is "Draft" or the publish date (ListPolicy.title). */
  name: string;
  /** null for a draft. */
  publishedAt: string | null;
  /** When it was last saved. */
  updatedAt: string;
  description: string;
  itemCount: number;
  likeCount: number;
  commentCount: number;
  /** The first CARD_SYMBOLS stocks, in list order. */
  symbols: string[];
}

export interface ListItemView {
  securityId: number;
  symbol: string;
  name: string;
  rating: Rating;
  targetPrice: number | null;
  note: string | null;
  close: number | null;
  changePct: number | null;
}

export interface ListDetail extends ListCardView {
  items: ListItemView[];
  /** Whether the logged-in viewer has liked it; false for a guest. */
  liked: boolean;
  /** The list this one was copied from, if it still exists and the viewer can see it. */
  copiedFrom: { id: number; owner: string } | null;
}

/** A draft as the Add to List Modal offers it (spec 2.16). */
export interface DraftSummary {
  id: number;
  name: string;
  updatedAt: string;
  itemCount: number;
  symbols: string[];
}

/** The body of Save Draft and Publish: the whole content, committed in one transaction (spec 2.15). */
export interface ListContent {
  name: string;
  description: string;
  items: { securityId: number; rating: Rating; targetPrice: number | null; note: string | null }[];
}

export interface AddToListRequest {
  /** null = a new draft. */
  listId: number | null;
  symbol: string;
  rating: Rating;
}

export interface LikeState {
  liked: boolean;
  likeCount: number;
}
