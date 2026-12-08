// Resets the TEST database to SizeProfile.TEST sample data before every test (spec 2.36).
// Must never point at the development database: TestDatabase refuses anything but TEST_DATABASE_URL.
import { ResetSampleData } from '../../../scripts/src/seed/ResetSampleData';
import { DEFAULT_SEED, SampleDataGenerator } from '../../../scripts/src/seed/SampleDataGenerator';
import { SizeProfile } from '../../../scripts/src/seed/SizeProfile';
import { installInventedMarket } from '../../fixtures/inventedMarket';
import { TestDatabase } from '../../fixtures/testDatabase';

export async function resetDb(seed = DEFAULT_SEED): Promise<void> {
  const db = new TestDatabase();
  try {
    await installInventedMarket(db.pool); // only the first time: the market itself is never reset
    await new ResetSampleData(new SampleDataGenerator(SizeProfile.TEST, seed)).run(db);
  } finally {
    await db.close();
  }
}
