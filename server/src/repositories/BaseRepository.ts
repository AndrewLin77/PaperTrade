// BaseRepository — holds the connection to query through, plus withTx(tx) so several repositories
// can run inside one Database.transaction() (Unit of Work).
import type { QueryResult, QueryResultRow } from 'pg';
import type { Tx } from '../db/Database';

/** Anything that can run a query: the Database singleton or a transaction's client. */
export interface Sql {
  query<R extends QueryResultRow = any>(text: string, params?: unknown[]): Promise<QueryResult<R>>;
}

export abstract class BaseRepository {
  constructor(protected readonly sql: Sql) {}

  /** The same repository, running its queries inside the given transaction. */
  withTx(tx: Tx): this {
    const Ctor = this.constructor as new (sql: Sql) => this;
    return new Ctor(tx);
  }

  protected async one<R extends QueryResultRow>(text: string, params?: unknown[]): Promise<R | null> {
    const { rows } = await this.sql.query<R>(text, params);
    return rows[0] ?? null;
  }

  protected async many<R extends QueryResultRow>(text: string, params?: unknown[]): Promise<R[]> {
    const { rows } = await this.sql.query<R>(text, params);
    return rows;
  }
}
