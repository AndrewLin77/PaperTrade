// npm run snapshots — rebuild security_snapshots from daily_prices without importing.
import { rebuildSnapshots } from '@wolfiehood/server/db/snapshots';
import { runScript } from './runScript';

await runScript('Rebuild snapshots', async (db) => {
  const n = await db.transaction((tx) => rebuildSnapshots(tx));
  console.log(`  ${n} snapshots`);
});
