// npm script entry point: seed (spec 2.35).
//   npm run seed                        500 users, 2,000 lists, 20,000 comments, 50,000 trades, 10,000 likes
//   npm run seed -- --seed 7 --size test
// Refuses to run if there are already users; use npm run reset for that.
import { generatorFromArgs, report } from './seedArgs';
import { runScript } from './runScript';

await runScript('Generate sample data', async (db) => {
  const generator = generatorFromArgs();
  report(generator, await db.transaction((tx) => generator.run(tx)));
});
