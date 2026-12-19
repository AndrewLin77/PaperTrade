// RankingRepository — trending (current_opinions), leaderboard. Everything is computed from the live
// tables at the moment of the request (spec 2.22: "not a nightly calculation"); with the full sample
// data each query takes a few milliseconds, because positions and published list items are small.
import type { InvestorSort, ListSummary } from '@papertrade/shared';
import { BaseRepository } from './BaseRepository';

export interface TrendingStock {
  symbol: string;
  name: string;
  score: number;
  investors: number;
  bullish: number;
  bearish: number;
  close: number | null;
  changePct: number | null;
}

/** One investor on the leaderboard. Equity is cash + holdings at the latest close, as on the Portfolio Screen. */
export interface BoardRow {
  id: number;
  username: string;
  avatarVersion: number;
  sharePortfolio: boolean;
  equity: number;
  publishedLists: number;
  /** 1-based place: every public investor by equity, high to low, then every private one. */
  place: number;
}

export interface InvestorRecord {
  id: number;
  username: string;
  avatarVersion: number;
  sharePortfolio: boolean;
}

/**
 * The leaderboard as a CTE. Each holding is valued like TradingRules.holdingsValue (rounded to cents,
 * falling back to average cost if prices were wiped), so a return here matches the Portfolio Screen.
 * No email column is ever selected.
 */
const BOARD = `
  WITH holdings AS (
    SELECT p.user_id, sum(round(p.shares * coalesce(sn.close, p.avg_cost), 2)) AS value
    FROM positions p LEFT JOIN security_snapshots sn ON sn.security_id = p.security_id
    GROUP BY p.user_id
  ), published AS (
    SELECT owner_id, count(*)::int AS n FROM lists WHERE published_at IS NOT NULL GROUP BY owner_id
  ), board AS (
    SELECT u.id, u.username, u.avatar_version, u.share_portfolio,
           u.cash + coalesce(h.value, 0) AS equity,
           coalesce(pl.n, 0) AS lists,
           row_number() OVER (ORDER BY u.share_portfolio DESC, u.cash + coalesce(h.value, 0) DESC, lower(u.username), u.id)::int AS place
    FROM users u
    LEFT JOIN holdings h ON h.user_id = u.id
    LEFT JOIN published pl ON pl.owner_id = u.id
  )`;

const BOARD_COLUMNS = `id, username, avatar_version AS "avatarVersion", share_portfolio AS "sharePortfolio",
  equity, lists AS "publishedLists", place`;

/** Whitelisted ORDER BY per sort (Strategy): user input never becomes SQL. Private investors stay last on return sorts. */
const INVESTOR_ORDER: Record<InvestorSort, string> = {
  return_desc: 'place',
  return_asc: 'share_portfolio DESC, equity ASC, lower(username), id',
  lists_desc: 'lists DESC, lower(username), id',
  lists_asc: 'lists ASC, lower(username), id',
  name_asc: 'lower(username), id',
  name_desc: 'lower(username) DESC, id DESC',
};

/** Escapes LIKE wildcards so "%" or "_" typed by the user match themselves. */
const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export class RankingRepository extends BaseRepository {
  /**
   * The top stocks by the sum of every investor's current opinion (the current_opinions view: each
   * investor's rating in their most recently published list that includes the stock; drafts never
   * count). Ties in alphabetical order of symbol.
   */
  trending(limit: number): Promise<TrendingStock[]> {
    return this.many<TrendingStock>(
      `SELECT s.symbol, s.name, t.score, t.investors, t.bullish, t.bearish, sn.close, sn.change_pct AS "changePct"
       FROM (
         SELECT security_id,
                sum(rating)::int AS score,
                count(*)::int AS investors,
                count(*) FILTER (WHERE rating > 0)::int AS bullish,
                count(*) FILTER (WHERE rating < 0)::int AS bearish
         FROM current_opinions
         GROUP BY security_id
       ) t
       JOIN securities s ON s.id = t.security_id
       LEFT JOIN security_snapshots sn ON sn.security_id = t.security_id
       ORDER BY t.score DESC, s.symbol
       LIMIT $1`,
      [limit],
    );
  }

  /** One page of investors whose user name contains q (any case), plus how many match. */
  async investors(q: string, sort: InvestorSort, page: number, pageSize: number): Promise<{ rows: BoardRow[]; total: number }> {
    const filter = `WHERE ($1 = '' OR username ILIKE '%' || $1 || '%')`;
    const term = likeEscape(q);
    const [rows, count] = await Promise.all([
      this.many<BoardRow>(
        `${BOARD} SELECT ${BOARD_COLUMNS} FROM board ${filter} ORDER BY ${INVESTOR_ORDER[sort]} LIMIT $2 OFFSET $3`,
        [term, pageSize, (page - 1) * pageSize],
      ),
      this.one<{ total: number }>(`SELECT count(*)::int AS total FROM users ${filter}`, [term]),
    ]);
    return { rows, total: count?.total ?? 0 };
  }

  /** One investor's place on the leaderboard and equity, or null if there is no such user. */
  boardRow(userId: number): Promise<BoardRow | null> {
    return this.one<BoardRow>(`${BOARD} SELECT ${BOARD_COLUMNS} FROM board WHERE id = $1`, [userId]);
  }

  async investorCount(): Promise<number> {
    const row = await this.one<{ n: number }>('SELECT count(*)::int AS n FROM users');
    return row?.n ?? 0;
  }

  investor(userId: number): Promise<InvestorRecord | null> {
    return this.one<InvestorRecord>(
      `SELECT id, username, avatar_version AS "avatarVersion", share_portfolio AS "sharePortfolio" FROM users WHERE id = $1`,
      [userId],
    );
  }

  /** An investor's published lists, newest first, with live counts and their first six stocks. Never drafts. */
  publishedLists(ownerId: number): Promise<ListSummary[]> {
    return this.many<ListSummary>(
      `SELECT l.id, l.name, l.published_at AS "publishedAt", l.description,
              (SELECT count(*) FROM list_items i WHERE i.list_id = l.id)::int AS "itemCount",
              (SELECT count(*) FROM list_likes k WHERE k.list_id = l.id)::int AS "likeCount",
              (SELECT count(*) FROM comments c WHERE c.list_id = l.id)::int AS "commentCount",
              coalesce((SELECT array_agg(s.symbol ORDER BY i.position)
                        FROM (SELECT security_id, position FROM list_items WHERE list_id = l.id ORDER BY position LIMIT 6) i
                        JOIN securities s ON s.id = i.security_id), '{}') AS symbols
       FROM lists l
       WHERE l.owner_id = $1 AND l.published_at IS NOT NULL
       ORDER BY l.published_at DESC, l.id DESC`,
      [ownerId],
    );
  }
}
