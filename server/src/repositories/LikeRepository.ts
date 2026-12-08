// LikeRepository — list_likes, comment_likes (ON CONFLICT DO NOTHING).
import { BaseRepository } from "./BaseRepository";

export class LikeRepository extends BaseRepository {
  // Comment likes

  async addCommentLike(commentId: number, userId: number): Promise<void> {
    // ON CONFLICT DO NOTHING ensures a user can't like the same comment twice
    await this.sql.query(
      `INSERT INTO comment_likes (comment_id, user_id)
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [commentId, userId]
    );
  }

  async removeCommentLike(commentId: number, userId: number): Promise<void> {
    await this.sql.query(
      `DELETE FROM comment_likes WHERE comment_id = $1 AND user_id = $2`,
      [commentId, userId]
    );
  }

  async hasLikedComment(commentId: number, userId: number): Promise<boolean> {
    const row = await this.one(
      `SELECT 1 FROM comment_likes WHERE comment_id = $1 AND user_id = $2`,
      [commentId, userId]
    );
    return row !== null;
  }

  // List likes

  // Both keep lists.like_count in step in the same statement, so the Lists Screen can sort by likes,
  // and return the like count afterwards.

  async addListLike(listId: number, userId: number): Promise<number> {
    const row = await this.one<{ likeCount: number }>(
      `WITH ins AS (
         INSERT INTO list_likes (list_id, user_id) VALUES ($1, $2)
         ON CONFLICT DO NOTHING RETURNING list_id
       )
       UPDATE lists SET like_count = like_count + (SELECT count(*) FROM ins)::int
       WHERE id = $1 RETURNING like_count AS "likeCount"`,
      [listId, userId]
    );
    return row?.likeCount ?? 0;
  }

  async removeListLike(listId: number, userId: number): Promise<number> {
    const row = await this.one<{ likeCount: number }>(
      `WITH del AS (
         DELETE FROM list_likes WHERE list_id = $1 AND user_id = $2 RETURNING list_id
       )
       UPDATE lists SET like_count = like_count - (SELECT count(*) FROM del)::int
       WHERE id = $1 RETURNING like_count AS "likeCount"`,
      [listId, userId]
    );
    return row?.likeCount ?? 0;
  }

  async hasLikedList(listId: number, userId: number): Promise<boolean> {
    const row = await this.one(
      `SELECT 1 FROM list_likes WHERE list_id = $1 AND user_id = $2`,
      [listId, userId]
    );
    return row !== null;
  }
}