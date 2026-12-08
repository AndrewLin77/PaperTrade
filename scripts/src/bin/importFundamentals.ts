// npm run import:fundamentals — the latest annual figures from SEC EDGAR (spec 2.34).
// Needs EDGAR_USER_AGENT in .env: the SEC asks every client to name itself with a contact email.
import { EdgarClient } from '../clients/EdgarClient';
import { FundamentalsImporter } from '../import/FundamentalsImporter';
import { runScript } from './runScript';

await runScript('Import fundamentals', (db) =>
  new FundamentalsImporter(db, new EdgarClient(process.env.EDGAR_USER_AGENT ?? '')).run());
