// ImportScript — Template Method: fetch → transform → save (one transaction) → report.
// Everything is downloaded before the database is touched, so a failed download leaves existing data alone.
import type { Database, Tx } from '@wolfiehood/server/db/Database';

export type Stats = Record<string, number | string>;

export abstract class ImportScript<Raw, Records> {
  constructor(protected readonly db: Pick<Database, 'query' | 'transaction'>, protected readonly log: Pick<Console, 'log' | 'warn'> = console) {}

  async run(): Promise<Stats> {
    const raw = await this.fetch();
    const records = this.transform(raw);
    const stats = await this.db.transaction((tx) => this.save(records, tx));
    this.report(stats);
    return stats;
  }

  protected abstract fetch(): Promise<Raw>;
  protected abstract transform(raw: Raw): Records;
  protected abstract save(records: Records, tx: Tx): Promise<Stats>;

  protected report(stats: Stats): void {
    for (const [k, v] of Object.entries(stats)) this.log.log(`  ${k}: ${v}`);
  }
}
