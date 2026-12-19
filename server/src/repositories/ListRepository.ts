// ListRepository — lists, list_items. Methods that change a list are meant to run inside one
// Database.transaction() (withTx), after lock() has locked the list's row. item_count, like_count and
// comment_count are kept on the lists row, so the Lists Screen can sort and show counts without
// counting rows (design doc §1).
import {
  CARD_SYMBOLS,
  LIST_PAGE_SIZE,
  RATING_SCORE,
  ratingFromScore,
  type DraftSummary,
  type ListCardView,
  type ListContent,
  type ListItemView,
  type ListSort,
} from '@papertrade/shared';
import { BaseRepository } from './BaseRepository';

/** Who owns a list and whether it is published: all ListPolicy needs. */
export interface ListRef {
  id: number;
  ownerId: number;
  publishedAt: Date | null;
}

export interface FindListsFilter {
  name: string;
  owner: string;
  symbol: string;
  /** Only this user's lists (drafts included): the default view of a logged-in user. */
  ownedBy: number | null;
  /** Drafts are visible only to their owner: everyone else's must not appear (spec 2.19). */
  viewerId: number | null;
}

/** Whitelisted ORDER BY per sort (Strategy). A draft's date is when it was last saved. Ties go newest
 *  first, then by id, so paging never shows a list twice or skips one. */
const NEWEST = 'coalesce(l.published_at, l.updated_at) DESC, l.id DESC';
const LIST_ORDER: Record<ListSort, string> = {
  date_desc: NEWEST,
  date_asc: 'coalesce(l.published_at, l.updated_at) ASC, l.id ASC',
  likes_desc: `l.like_count DESC, ${NEWEST}`,
  likes_asc: `l.like_count ASC, ${NEWEST}`,
  comments_desc: `l.comment_count DESC, ${NEWEST}`,
  comments_asc: `l.comment_count ASC, ${NEWEST}`,
  owner_asc: `lower(u.username) ASC, ${NEWEST}`,
  owner_desc: `lower(u.username) DESC, ${NEWEST}`,
  stocks_desc: `l.item_count DESC, ${NEWEST}`,
  stocks_asc: `l.item_count ASC, ${NEWEST}`,
};

/** The card columns, with the owner and the first few symbols. Never the owner's email. */
const CARD_SELECT = `
  SELECT l.id, l.name, l.published_at AS "publishedAt", l.updated_at AS "updatedAt", l.description,
         l.item_count AS "itemCount", l.like_count AS "likeCount", l.comment_count AS "commentCount",
         json_build_object('id', u.id, 'username', u.username, 'avatarVersion', u.avatar_version) AS owner,
         coalesce((SELECT array_agg(s.symbol ORDER BY i.position)
                   FROM (SELECT security_id, position FROM list_items WHERE list_id = l.id ORDER BY position LIMIT ${CARD_SYMBOLS}) i
                   JOIN securities s ON s.id = i.security_id), '{}') AS symbols
  FROM lists l JOIN users u ON u.id = l.owner_id`;

const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export class ListRepository extends BaseRepository {
  /** One page of cards meeting ALL the criteria, plus the total. */
  async find(f: FindListsFilter, sort: ListSort, page: number): Promise<{ rows: ListCardView[]; total: number }> {
    const where: string[] = [];
    const params: unknown[] = [];
    const param = (v: unknown) => `$${params.push(v)}`;

    if (f.ownedBy !== null) where.push(`l.owner_id = ${param(f.ownedBy)}`);
    else if (f.viewerId !== null) where.push(`(l.published_at IS NOT NULL OR l.owner_id = ${param(f.viewerId)})`);
    else where.push('l.published_at IS NOT NULL');
    if (f.name) where.push(`l.name ILIKE '%' || ${param(likeEscape(f.name))} || '%'`);
    if (f.owner) where.push(`u.username ILIKE '%' || ${param(likeEscape(f.owner))} || '%'`);
    if (f.symbol) {
      where.push(`EXISTS (SELECT 1 FROM list_items i JOIN securities s ON s.id = i.security_id
                          WHERE i.list_id = l.id AND s.symbol = ${param(f.symbol)})`);
    }
    const filter = `WHERE ${where.join(' AND ')}`;
    const n = params.length;
    const [rows, count] = await Promise.all([
      this.many<ListCardView>(
        `${CARD_SELECT} ${filter} ORDER BY ${LIST_ORDER[sort]} LIMIT $${n + 1} OFFSET $${n + 2}`,
        [...params, LIST_PAGE_SIZE, (page - 1) * LIST_PAGE_SIZE],
      ),
      this.one<{ total: number }>(`SELECT count(*)::int AS total FROM lists l JOIN users u ON u.id = l.owner_id ${filter}`, params),
    ]);
    return { rows, total: count?.total ?? 0 };
  }

  card(id: number): Promise<ListCardView | null> {
    return this.one<ListCardView>(`${CARD_SELECT} WHERE l.id = $1`, [id]);
  }

  ref(id: number): Promise<ListRef | null> {
    return this.one<ListRef>('SELECT id, owner_id AS "ownerId", published_at AS "publishedAt" FROM lists WHERE id = $1', [id]);
  }

  /** Locks the list's row until the transaction ends, so two saves of one draft can't interleave. */
  lock(id: number): Promise<ListRef | null> {
    return this.one<ListRef>('SELECT id, owner_id AS "ownerId", published_at AS "publishedAt" FROM lists WHERE id = $1 FOR UPDATE', [id]);
  }

  async items(listId: number): Promise<ListItemView[]> {
    const rows = await this.many<Omit<ListItemView, 'rating'> & { score: number }>(
      `SELECT i.security_id AS "securityId", s.symbol, s.name, i.rating AS score, i.target_price AS "targetPrice", i.note,
              sn.close, sn.change_pct AS "changePct"
       FROM list_items i
       JOIN securities s ON s.id = i.security_id
       LEFT JOIN security_snapshots sn ON sn.security_id = i.security_id
       WHERE i.list_id = $1
       ORDER BY i.position`,
      [listId],
    );
    return rows.map(({ score, ...r }) => ({ ...r, rating: ratingFromScore(score) }));
  }

  async copiedFrom(listId: number): Promise<{ id: number; ownerId: number; publishedAt: Date | null; owner: string } | null> {
    return this.one(
      `SELECT src.id, src.owner_id AS "ownerId", src.published_at AS "publishedAt", u.username AS owner
       FROM lists l JOIN lists src ON src.id = l.copied_from_id JOIN users u ON u.id = src.owner_id
       WHERE l.id = $1`,
      [listId],
    );
  }

  async liked(listId: number, userId: number): Promise<boolean> {
    return (await this.one('SELECT 1 FROM list_likes WHERE list_id = $1 AND user_id = $2', [listId, userId])) !== null;
  }

  /** A user's drafts, most recently saved first (spec 2.16). */
  drafts(ownerId: number): Promise<DraftSummary[]> {
    return this.many<DraftSummary>(
      `SELECT l.id, l.name, l.updated_at AS "updatedAt", l.item_count AS "itemCount",
              coalesce((SELECT array_agg(s.symbol ORDER BY i.position)
                        FROM (SELECT security_id, position FROM list_items WHERE list_id = l.id ORDER BY position LIMIT ${CARD_SYMBOLS}) i
                        JOIN securities s ON s.id = i.security_id), '{}') AS symbols
       FROM lists l
       WHERE l.owner_id = $1 AND l.published_at IS NULL
       ORDER BY l.updated_at DESC, l.id DESC`,
      [ownerId],
    );
  }

  async create(ownerId: number, copiedFromId: number | null = null): Promise<number> {
    const row = await this.one<{ id: number }>(
      'INSERT INTO lists (owner_id, copied_from_id) VALUES ($1, $2) RETURNING id',
      [ownerId, copiedFromId],
    );
    return row!.id;
  }

  /** Securities with these ids that exist. */
  async existingSecurities(ids: number[]): Promise<Set<number>> {
    const rows = await this.many<{ id: number }>('SELECT id FROM securities WHERE id = ANY($1::int[])', [ids]);
    return new Set(rows.map((r) => r.id));
  }

  securityBySymbol(symbol: string): Promise<{ id: number; symbol: string } | null> {
    return this.one('SELECT id, symbol FROM securities WHERE symbol = upper($1)', [symbol]);
  }

  /** Replaces the name, description and every item, in the given order (positions 1, 2, 3 …). */
  async replaceContent(listId: number, content: ListContent): Promise<void> {
    const items = content.items;
    await this.sql.query('DELETE FROM list_items WHERE list_id = $1', [listId]);
    if (items.length > 0) {
      await this.sql.query(
        `INSERT INTO list_items (list_id, security_id, position, rating, target_price, note)
         SELECT $1, * FROM unnest($2::int[], $3::int2[], $4::int2[], $5::numeric[], $6::text[])`,
        [listId, items.map((i) => i.securityId), items.map((_, k) => k + 1), items.map((i) => RATING_SCORE[i.rating]),
          items.map((i) => i.targetPrice), items.map((i) => i.note)],
      );
    }
    await this.sql.query(
      'UPDATE lists SET name = $2, description = $3, item_count = $4, updated_at = now() WHERE id = $1',
      [listId, content.name, content.description, items.length],
    );
  }

  /** Appends one stock at the end of a draft. */
  async appendItem(listId: number, securityId: number, score: number): Promise<void> {
    await this.sql.query(
      `INSERT INTO list_items (list_id, security_id, position, rating)
       VALUES ($1, $2, (SELECT coalesce(max(position), 0) + 1 FROM list_items WHERE list_id = $1), $3)`,
      [listId, securityId, score],
    );
    await this.sql.query('UPDATE lists SET item_count = item_count + 1, updated_at = now() WHERE id = $1', [listId]);
  }

  async contains(listId: number, securityId: number): Promise<boolean> {
    return (await this.one('SELECT 1 FROM list_items WHERE list_id = $1 AND security_id = $2', [listId, securityId])) !== null;
  }

  /** Gives it its date and time and makes it visible to everyone (spec 2.15). */
  async publish(listId: number): Promise<void> {
    await this.sql.query('UPDATE lists SET published_at = now(), updated_at = now() WHERE id = $1', [listId]);
  }

  /** Removes it with its items, comments and likes (ON DELETE CASCADE). Copies keep their content. */
  async delete(listId: number): Promise<void> {
    await this.sql.query('DELETE FROM lists WHERE id = $1', [listId]);
  }
}
