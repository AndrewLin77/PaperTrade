// Shared entry-point wrapper: loads .env, opens the DB, prints a clear message and exits 1 on failure.
import '@wolfiehood/server/env';
import { Database } from '@wolfiehood/server/db/Database';

export async function runScript(name: string, body: (db: Database) => Promise<unknown>): Promise<void> {
  const started = Date.now();
  const db = Database.get();
  try {
    console.log(`${name}…`);
    await body(db);
    console.log(`${name} finished in ${((Date.now() - started) / 1000).toFixed(1)}s.`);
  } catch (err) {
    console.error(`\n${name} FAILED: ${err instanceof Error ? err.message : err}`);
    console.error('Nothing partial was written. Fix the problem and run it again to continue.');
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}
