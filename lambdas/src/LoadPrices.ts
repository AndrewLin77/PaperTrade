// LoadPrices — the load-prices Lambda's job: import the dates whose raw files just arrived, with the same
// PriceImporter the CLI uses, then rebuild the snapshots. Importing a date again replaces its rows, so a
// repeated S3 event (they can arrive more than once) changes nothing.
import type { Database } from '@papertrade/server/db/Database';
import type { ObjectStore } from '@papertrade/server/adapters/ObjectStore';
import { PriceImporter } from '@papertrade/scripts/import/PriceImporter';
import { ArchivedBars, dateFromKey } from './rawPrices';

export class LoadPrices {
  constructor(
    private readonly db: Pick<Database, 'query' | 'transaction'>,
    private readonly store: Pick<ObjectStore, 'read'>,
    private readonly log: Pick<Console, 'log' | 'warn'> = console,
  ) {}

  /** Imports the raw files named by these object keys; returns the dates imported, oldest first. */
  async load(keys: readonly string[]): Promise<string[]> {
    const dates = [...new Set(keys.map(dateFromKey).filter((d): d is string => d !== null))].sort();
    const ignored = keys.filter((k) => dateFromKey(k) === null);
    if (ignored.length > 0) this.log.warn(`Not raw price files, ignored: ${ignored.join(', ')}`);
    if (dates.length === 0) return [];
    await new PriceImporter(this.db, new ArchivedBars(this.store), { log: this.log }).importDates(dates);
    return dates;
  }
}
