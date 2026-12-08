// The TEST database, and nothing else (spec 2.36: tests must never touch the development database).
// Refuses to connect unless TEST_DATABASE_URL is set, differs from DATABASE_URL, and names a *test* database.
import '../../server/src/env';
import pg from 'pg';
// Imported for its pg type parsers (DATE → 'YYYY-MM-DD', NUMERIC/BIGINT → number), so tests read rows
// exactly as the server and scripts do.
import '../../server/src/db/Database';
import type { Tx } from '../../server/src/db/Database';

/** null when TEST_DATABASE_URL is not set, so database tests can be skipped instead of failing. */
export function testDatabaseUrl(): string | null {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return null;
  if (url === process.env.DATABASE_URL) throw new Error('TEST_DATABASE_URL must not be the same as DATABASE_URL.');
  const name = decodeURIComponent(new URL(url).pathname.slice(1));
  if (!/test/i.test(name)) throw new Error(`TEST_DATABASE_URL names "${name}"; the test database's name must contain "test".`);
  return url;
}

/** A small pool with the same query()/transaction() shape as the server's Database. */
export class TestDatabase {
  readonly pool: pg.Pool;

  constructor(url = testDatabaseUrl()) {
    if (!url) throw new Error('TEST_DATABASE_URL is not set in .env. Run npm run db:schema:test after setting it.');
    this.pool = new pg.Pool({ connectionString: url, max: 4 });
  }

  query<R extends pg.QueryResultRow = any>(text: string, params?: unknown[]) {
    return this.pool.query<R>(text, params);
  }

  async transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  close(): Promise<void> {
    return this.pool.end();
  }
}
