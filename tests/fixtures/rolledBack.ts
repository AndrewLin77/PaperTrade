// One connection inside BEGIN … ROLLBACK, with the Database query()/transaction() shape. Each
// transaction() is a savepoint, so an import can fail and roll back one step like it would for real,
// and close() undoes everything: tests can import into the shared TEST database without changing it.
import pg from 'pg';

export class RolledBack {
  private constructor(private readonly client: pg.PoolClient) {}

  static async open(pool: pg.Pool): Promise<RolledBack> {
    const client = await pool.connect();
    await client.query('BEGIN');
    return new RolledBack(client);
  }

  query<R extends pg.QueryResultRow = any>(text: string, params?: unknown[]) {
    return this.client.query<R>(text, params);
  }

  async transaction<T>(fn: (tx: pg.PoolClient) => Promise<T>): Promise<T> {
    await this.client.query('SAVEPOINT import_step');
    try {
      const result = await fn(this.client);
      await this.client.query('RELEASE SAVEPOINT import_step');
      return result;
    } catch (err) {
      await this.client.query('ROLLBACK TO SAVEPOINT import_step');
      throw err;
    }
  }

  async close(): Promise<void> {
    await this.client.query('ROLLBACK').catch(() => {});
    this.client.release();
  }
}
