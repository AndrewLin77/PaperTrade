// npm run import:prices [-- --days 380]
import { MassiveClient } from '../clients/MassiveClient';
import { PriceImporter } from '../import/PriceImporter';
import { runScript } from './runScript';

const i = process.argv.indexOf('--days');
const days = i > 0 ? Number(process.argv[i + 1]) : undefined;

await runScript('Import prices', (db) =>
  new PriceImporter(db, new MassiveClient(process.env.MASSIVE_API_KEY ?? ''), { days }).run());
