// UserRepository — users and user_avatars.
import type { Me } from '@wolfiehood/shared';
import { BaseRepository } from './BaseRepository';

const ME_COLUMNS = `id, email::text AS email, username, share_portfolio AS "sharePortfolio", avatar_version AS "avatarVersion"`;

export interface NewUser {
  email: string;
  username: string;
  passwordHash: string;
}

export interface UserPatch {
  username?: string;
  passwordHash?: string;
  sharePortfolio?: boolean;
}

export interface AvatarImage {
  mimeType: string;
  data: Buffer;
}

export class UserRepository extends BaseRepository {
  /** The new user's id, or null if the email is already registered (emails are case-insensitive). */
  async create(user: NewUser): Promise<number | null> {
    const row = await this.one<{ id: number }>(
      `INSERT INTO users (email, username, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING RETURNING id`,
      [user.email, user.username, user.passwordHash],
    );
    return row?.id ?? null;
  }

  findById(id: number): Promise<Me | null> {
    return this.one<Me>(`SELECT ${ME_COLUMNS} FROM users WHERE id = $1`, [id]);
  }

  findCredentials(email: string): Promise<{ id: number; passwordHash: string } | null> {
    return this.one(`SELECT id, password_hash AS "passwordHash" FROM users WHERE email = $1`, [email]);
  }

  async passwordHash(id: number): Promise<string | null> {
    const row = await this.one<{ h: string }>('SELECT password_hash AS h FROM users WHERE id = $1', [id]);
    return row?.h ?? null;
  }

  async update(id: number, patch: UserPatch): Promise<void> {
    await this.sql.query(
      `UPDATE users SET
         username        = COALESCE($2, username),
         password_hash   = COALESCE($3, password_hash),
         share_portfolio = COALESCE($4, share_portfolio)
       WHERE id = $1`,
      [id, patch.username ?? null, patch.passwordHash ?? null, patch.sharePortfolio ?? null],
    );
  }

  /**
   * Stores the avatar and gives it a new version. The version is at least the current time in seconds,
   * so it never repeats even after a removal, and browsers can cache /users/:id/avatar?v=N forever.
   */
  async setAvatar(id: number, image: AvatarImage): Promise<void> {
    await this.sql.query(
      `INSERT INTO user_avatars (user_id, mime_type, data) VALUES ($1, $2, $3)
       ON CONFLICT (user_id) DO UPDATE SET mime_type = EXCLUDED.mime_type, data = EXCLUDED.data`,
      [id, image.mimeType, image.data],
    );
    await this.sql.query(
      `UPDATE users SET avatar_version = GREATEST(avatar_version + 1, extract(epoch FROM now())::int) WHERE id = $1`,
      [id],
    );
  }

  async removeAvatar(id: number): Promise<void> {
    await this.sql.query('DELETE FROM user_avatars WHERE user_id = $1', [id]);
    await this.sql.query('UPDATE users SET avatar_version = 0 WHERE id = $1', [id]);
  }

  avatar(id: number): Promise<AvatarImage | null> {
    return this.one<AvatarImage>('SELECT mime_type AS "mimeType", data FROM user_avatars WHERE user_id = $1', [id]);
  }
}
