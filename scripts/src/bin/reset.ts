// Market data is not touched. Takes the same options as npm run seed.
import { ResetSampleData } from '../seed/ResetSampleData';
import { generatorFromArgs, report } from './seedArgs';
import { runScript } from './runScript';

await runScript('Reset sample data', async (db) => {
  const generator = generatorFromArgs();
  report(generator, await new ResetSampleData(generator).run(db));
});
