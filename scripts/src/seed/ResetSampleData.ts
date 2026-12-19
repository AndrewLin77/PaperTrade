// ResetSampleData — TRUNCATE users ... CASCADE, then generator.run() (spec 2.36). One transaction: if
// generating fails, the old data is still there. Market data (securities, prices, snapshots,
// fundamentals) is never touched, because none of those tables refers to a user.
import type { Database } from '@papertrade/server/db/Database';
import type { SampleDataGenerator } from './SampleDataGenerator';
import type { SampleCounts } from './SizeProfile';

export class ResetSampleData {
  constructor(private readonly generator: SampleDataGenerator) {}

  run(db: Pick<Database, 'transaction'>): Promise<SampleCounts> {
    return db.transaction(async (tx) => {
      // CASCADE empties every table that refers to users: avatars, positions, trades, lists and their
      // items, likes and comments. RESTART IDENTITY starts their ids at 1 again. Sessions go too.
      await tx.query('TRUNCATE users, session RESTART IDENTITY CASCADE');
      return this.generator.run(tx);
    });
  }
}
