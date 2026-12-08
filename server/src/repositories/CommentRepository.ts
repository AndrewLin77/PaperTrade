// CommentRepository — comment threads on a stock or a list (one level of replies), and their likes.
// comments.like_count and lists.comment_count are kept on the rows, in step with every change, so
// sorting by likes and the "Comments (N)" counts need no counting queries. Writes are meant to run
// inside one Database.transaction() (withTx).
import type { CommentSort, CommentThreadView, CommentView } from '@wolfiehood/shared';
import { BaseRepository } from './BaseRepository';

/** What a comment is attached to: a security, or a list. */
export type CommentTarget = { kind: 'stock'; securityId: number } | { kind: 'list'; listId: number };

/** The columns rules need: who wrote it, where it is, and whether it is a reply. */
export interface CommentRef {
  id: number;
  authorId: number;
  securityId: number | null;
  listId: number | null;
  parentId: number | null;
}

/** Whitelisted ORDER BY per sort (Strategy); ties newest first, then by id, so paging is stable. */
const THREAD_ORDER: Record<CommentSort, string> = {
  newest: 'c.created_at DESC, c.id DESC',
  most_liked: 'c.like_count DESC, c.created_at DESC, c.id DESC',
};

/** A comment as the client sees it: the author's public profile, never their email. $1 = viewer or null. */
const VIEW_SELECT = `
  SELECT c.id, c.parent_id AS "parentId", c.body, c.created_at AS "createdAt", c.edited_at AS "editedAt",
         c.like_count AS "likeCount",
         json_build_object('id', u.id, 'username', u.username, 'avatarVersion', u.avatar_version) AS author,
         ($1::int IS NOT NULL AND EXISTS (SELECT 1 FROM comment_likes k WHERE k.comment_id = c.id AND k.user_id = $1)) AS liked
  FROM comments c JOIN users u ON u.id = c.author_id`;

const column = (t: CommentTarget) => (t.kind === 'stock' ? 'security_id' : 'list_id');
const targetId = (t: CommentTarget) => (t.kind === 'stock' ? t.securityId : t.listId);

export class CommentRepository extends BaseRepository {
  /** One page of top-level comments with all their replies, plus the counts. */
  async threads(target: CommentTarget, sort: CommentSort, page: number, pageSize: number, viewerId: number | null) {
    const where = `c.${column(target)} = $2`;
    const [tops, counts] = await Promise.all([
      this.many<CommentView>(
        `${VIEW_SELECT} WHERE ${where} AND c.parent_id IS NULL ORDER BY ${THREAD_ORDER[sort]} LIMIT $3 OFFSET $4`,
        [viewerId, targetId(target), pageSize, (page - 1) * pageSize],
      ),
      this.one<{ threads: number; total: number }>(
        `SELECT count(*) FILTER (WHERE parent_id IS NULL)::int AS threads, count(*)::int AS total
         FROM comments c WHERE ${where.replace('$2', '$1')}`,
        [targetId(target)],
      ),
    ]);
    const replies = tops.length === 0 ? [] : await this.many<CommentView>(
      `${VIEW_SELECT} WHERE c.parent_id = ANY($2::int[]) ORDER BY c.created_at ASC, c.id ASC`,
      [viewerId, tops.map((t) => t.id)],
    );
    const threads: CommentThreadView[] = tops.map((t) => ({ ...t, replies: replies.filter((r) => r.parentId === t.id) }));
    return { threads, threadTotal: counts?.threads ?? 0, total: counts?.total ?? 0 };
  }

  view(id: number, viewerId: number | null): Promise<CommentView | null> {
    return this.one<CommentView>(`${VIEW_SELECT} WHERE c.id = $2`, [viewerId, id]);
  }

  ref(id: number): Promise<CommentRef | null> {
    return this.one<CommentRef>(
      `SELECT id, author_id AS "authorId", security_id AS "securityId", list_id AS "listId", parent_id AS "parentId"
       FROM comments WHERE id = $1`,
      [id],
    );
  }

  /** Locks the comment's row, so an edit and a delete of it can't interleave. */
  lock(id: number): Promise<CommentRef | null> {
    return this.one<CommentRef>(
      `SELECT id, author_id AS "authorId", security_id AS "securityId", list_id AS "listId", parent_id AS "parentId"
       FROM comments WHERE id = $1 FOR UPDATE`,
      [id],
    );
  }

  securityBySymbol(symbol: string): Promise<{ id: number } | null> {
    return this.one('SELECT id FROM securities WHERE symbol = upper($1)', [symbol]);
  }

  async create(authorId: number, target: CommentTarget, parentId: number | null, body: string): Promise<number> {
    const row = await this.one<{ id: number }>(
      `INSERT INTO comments (author_id, ${column(target)}, parent_id, body) VALUES ($1, $2, $3, $4) RETURNING id`,
      [authorId, targetId(target), parentId, body],
    );
    if (target.kind === 'list') await this.addToListCount(target.listId, 1);
    return row!.id;
  }

  async updateBody(id: number, body: string): Promise<void> {
    await this.sql.query('UPDATE comments SET body = $2, edited_at = now() WHERE id = $1', [id, body]);
  }

  /** Deletes it and its replies (ON DELETE CASCADE); returns how many comments went. */
  async delete(c: CommentRef): Promise<number> {
    const { rowCount } = await this.sql.query('DELETE FROM comments WHERE id = $1 OR parent_id = $1', [c.id]);
    const gone = rowCount ?? 0;
    if (c.listId !== null && gone > 0) await this.addToListCount(c.listId, -gone);
    return gone;
  }

  private async addToListCount(listId: number, delta: number): Promise<void> {
    await this.sql.query('UPDATE lists SET comment_count = comment_count + $2 WHERE id = $1', [listId, delta]);
  }
}
