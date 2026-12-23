// UserRepository — users. Avatar images live in object storage (AvatarStorage); only the version is here.
import type { Me } from '@papertrade/shared';
import { BaseRepository } from './BaseRepository';

const ME_COLUMNS = `id, email::text AS email, username, share_portfolio AS "sharePortfolio", avatar_version AS "avatarVersion", is_demo AS demo`;

/** A user row as the server reads it: the account plus whether it is a shared demo (sample) account. */
export type UserRecord = Omit<Me, 'readOnly'> & { demo: boolean };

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

  /** AuthService turns `demo` into Me.readOnly, which also depends on the site's settings. */
  findById(id: number): Promise<UserRecord | null> {
    return this.one<UserRecord>(`SELECT ${ME_COLUMNS} FROM users WHERE id = $1`, [id]);
  }

  /** Whether this is a shared sample account (false for an unknown id). */
  async isDemo(id: number): Promise<boolean> {
    return (await this.one<{ d: boolean }>('SELECT is_demo AS d FROM users WHERE id = $1', [id]))?.d ?? false;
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
   * Gives the user a new avatar version and returns it. The version is at least the current time in
   * seconds, so it never repeats even after a removal, and each version's image can be cached for good.
   */
  async nextAvatarVersion(id: number): Promise<number> {
    const row = await this.one<{ v: number }>(
      `UPDATE users SET avatar_version = GREATEST(avatar_version + 1, extract(epoch FROM now())::int)
       WHERE id = $1 RETURNING avatar_version AS v`,
      [id],
    );
    if (!row) throw new Error(`No user ${id}`);
    return row.v;
  }

  async clearAvatar(id: number): Promise<void> {
    await this.sql.query('UPDATE users SET avatar_version = 0 WHERE id = $1', [id]);
  }

  /** The current avatar version (0 = none), or null when there is no such user. */
  async avatarVersion(id: number): Promise<number | null> {
    return (await this.one<{ v: number }>('SELECT avatar_version AS v FROM users WHERE id = $1', [id]))?.v ?? null;
  }
}
