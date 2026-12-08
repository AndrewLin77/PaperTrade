// CommentRepository — comment threads.
import { BaseRepository } from "./BaseRepository";

export class CommentRepository extends BaseRepository {
  // TODO: implement
  async findThreads(
    targetType: 'stock' | 'list',
    targetId: string,
    sort: 'newest' | 'most_liked',
    page: number,
    pageSize: number
  ) {
    const offset = (page - 1) * pageSize;
    const targetColumn = targetType === 'stock' ? 'security_id' : 'list_id';

    const sortClause = sort === 'most_liked'
      ? 'like_count DESC, c.created_at DESC'
      : 'c.created_at DESC';

    const items = await this.many(
      `SELECT c.*, u.username, u.avatar,
              (SELECT COUNT(*) FROM comment_likes cl WHERE cl.comment_id = c.id)::int AS like_count
       FROM comments c
       JOIN users u ON c.author_id = u.id
       WHERE c.${targetColumn} = $1 AND c.parent_id IS NULL
       ORDER BY ${sortClause}
       LIMIT $2 OFFSET $3`,
      [targetId, pageSize, offset]
    );

    const totalRow = await this.one<{ count: string }>(
      `SELECT COUNT(*) FROM comments WHERE ${targetColumn} = $1 AND parent_id IS NULL`,
      [targetId]
    );

    return { items, total: parseInt(totalRow?.count ?? '0', 10), page, pageSize };
  }

  async findById(id: number) {
    return this.one(
      `SELECT c.*,
              (SELECT COUNT(*) FROM comment_likes cl WHERE cl.comment_id = c.id)::int AS like_count
       FROM comments c
       WHERE c.id = $1`,
      [id]
    );
  }

  async create(data: {
    authorId: number;
    targetType: 'stock' | 'list';
    targetId: string;
    body: string;
    parentId: number | null;
  }) {
    const securityId = data.targetType === 'stock' ? data.targetId : null;
    const listId = data.targetType === 'list' ? data.targetId : null;

    return this.one(
      `INSERT INTO comments (author_id, security_id, list_id, body, parent_id)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [data.authorId, securityId, listId, data.body, data.parentId]
    );
  }

  async updateBody(id: number, body: string) {
    return this.one(
      `UPDATE comments SET body = $1, edited_at = CURRENT_TIMESTAMP
       WHERE id = $2
       RETURNING *`,
      [body, id]
    );
  }

  async delete(id: number) {
    await this.sql.query('DELETE FROM comments WHERE id = $1', [id]);
  }

  async addLike(commentId: number, userId: number) {
    await this.sql.query(
      'INSERT INTO comment_likes (comment_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [commentId, userId]
    );
    return this.findById(commentId);
  }

  async removeLike(commentId: number, userId: number) {
    await this.sql.query(
      'DELETE FROM comment_likes WHERE comment_id = $1 AND user_id = $2',
      [commentId, userId]
    );
    return this.findById(commentId);
  }
}