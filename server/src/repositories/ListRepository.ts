// ListRepository — lists, list_items.
import { BaseRepository } from "./BaseRepository";
import { Database, Tx } from "../db/Database";

export class ListRepository extends BaseRepository {
  
  // Create a new draft
  async createDraft(ownerId: number, description: string | null = null) {
    const res = await this.sql.query(
      `INSERT INTO lists (owner_id, description, published_at) 
       VALUES ($1, $2, NULL) 
       RETURNING *`,
      [ownerId, description]
    );
    return res.rows[0];
  }

  // Get a single list by ID
  async findById(listId: number) {
    const list = await this.one(
      `SELECT * FROM lists WHERE id = $1`, 
      [listId]
    );
    
    if (!list) return null;

    // Fetch the items for this list, ordered by their position
    const itemsRes = await this.sql.query(
      `SELECT li.*, s.symbol, s.name 
       FROM list_items li
       JOIN securities s ON li.security_id = s.id
       WHERE li.list_id = $1
       ORDER BY li.position ASC`,
      [listId]
    );
    
    list.items = itemsRes.rows;
    return list;
  }

  // Get a user's drafts
  async findDraftsByOwner(ownerId: number) {
    const res = await this.sql.query(
      `SELECT * FROM lists WHERE owner_id = $1 AND published_at IS NULL ORDER BY created_at DESC`,
      [ownerId]
    );
    return res.rows;
  }

  // Find published lists with sorting
  async findPublished(sort: 'date_new' | 'date_old' | 'likes_hilo' | 'likes_lohi', page: number, pageSize: number) {
    const offset = (page - 1) * pageSize;
    
    let orderBy = 'published_at DESC';
    if (sort === 'date_new') orderBy = 'published_at DESC';
    if (sort === 'date_old') orderBy = 'published_at ASC';
    if (sort === 'likes_hilo') orderBy = 'like_count DESC';
    if (sort === 'likes_lohi') orderBy = 'like_count ASC';

    const res = await this.sql.query(
      `SELECT l.*, u.username, u.avatar,
             (SELECT COUNT(*) FROM list_likes ll WHERE ll.list_id = l.id) as like_count
       FROM lists l
       JOIN users u ON l.owner_id = u.id
       WHERE l.published_at IS NOT NULL
       ORDER BY ${orderBy}
       LIMIT $1 OFFSET $2`,
      [pageSize, offset]
    );
    
    const countRow = await this.one(
      `SELECT COUNT(*) as count FROM lists WHERE published_at IS NOT NULL`
    );
    const total = countRow ? parseInt(countRow.count, 10) : 0;

    return {
      items: res.rows,
      total,
      page,
      pageSize
    };
  }

  // Update a draft
  async updateDraft(listId: number, ownerId: number, description: string, items: any[]) {
    await Database.get().transaction(async (client: Tx) => {
      
      // Update description
      await client.query(
        `UPDATE lists SET description = $1 WHERE id = $2 AND owner_id = $3 AND published_at IS NULL`,
        [description, listId, ownerId]
      );

      // Clear old items
      await client.query(`DELETE FROM list_items WHERE list_id = $1`, [listId]);
      
      // Insert new items
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        await client.query(
          `INSERT INTO list_items (list_id, security_id, rating, target_price, note, position)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [listId, item.security_id, item.rating, item.target_price, item.note, i]
        );
      }
    });
  }

  // Publish a list
  async publish(listId: number, ownerId: number) {
    const res = await this.sql.query(
      `UPDATE lists 
       SET published_at = CURRENT_TIMESTAMP 
       WHERE id = $1 AND owner_id = $2 AND published_at IS NULL
       RETURNING *`,
      [listId, ownerId]
    );
    return res.rows[0];
  }

  // Delete a list
  async deleteList(listId: number, ownerId: number) {
    await this.sql.query(
      `DELETE FROM lists WHERE id = $1 AND owner_id = $2`, 
      [listId, ownerId]
    );
  }

  // Compute Current Opinions for Trending
  async getCurrentOpinions() {
    const res = await this.sql.query(
      `WITH RankedOpinions AS (
        SELECT li.security_id, li.rating, l.owner_id,
               ROW_NUMBER() OVER(PARTITION BY l.owner_id, li.security_id ORDER BY l.published_at DESC) as rn
        FROM list_items li
        JOIN lists l ON li.list_id = l.id
        WHERE l.published_at IS NOT NULL
      )
      SELECT security_id, rating, owner_id
      FROM RankedOpinions
      WHERE rn = 1`
    );
    return res.rows;
  }
}