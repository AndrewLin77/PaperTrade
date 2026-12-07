// Database — Singleton connection pool per process, plus transaction() (Unit of Work).
import pg from 'pg';

// Return DATE as 'YYYY-MM-DD' (not a local-midnight Date), BIGINT and NUMERIC as numbers.
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(20, (v) => Number(v));
pg.types.setTypeParser(1700, (v) => Number(v));

export type Tx = pg.PoolClient;
export type Queryable = pg.Pool | pg.PoolClient;

export class Database {
  private static instance: Database | null = null;
  readonly pool: pg.Pool;

  private constructor(connectionString: string) {
    this.pool = new pg.Pool({ connectionString });
  }

  /** The process-wide instance. The first call decides the connection string. */
  static get(connectionString = process.env.DATABASE_URL): Database {
    if (!Database.instance) {
      if (!connectionString) throw new Error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.');
      Database.instance = new Database(connectionString);
    }
    return Database.instance;
  }

  query<R extends pg.QueryResultRow = any>(text: string, params?: unknown[]) {
    return this.pool.query<R>(text, params);
  }

  /** Runs fn inside BEGIN/COMMIT; any throw rolls everything back. */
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

  async close(): Promise<void> {
    await this.pool.end();
    Database.instance = null;
  }
}
