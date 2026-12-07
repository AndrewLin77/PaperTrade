// npm run import:universe
import { UniverseImporter } from '../import/UniverseImporter';
import { runScript } from './runScript';

await runScript('Import stock universe', (db) => new UniverseImporter(db).run());
