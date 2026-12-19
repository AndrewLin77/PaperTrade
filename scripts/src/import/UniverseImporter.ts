// UniverseImporter (spec 2.32) — all NASDAQ-listed securities, plus S&P 500 and Dow 30 members listed elsewhere.
import type { Database, Tx } from '@papertrade/server/db/Database';
import { NasdaqTraderClient, type SymbolRow } from '../clients/NasdaqTraderClient';
import { Sp500CsvClient, type Sp500Row } from '../clients/Sp500CsvClient';
import { DOW30 } from './dow30';
import { ImportScript, type Stats } from './ImportScript';

interface Raw {
  nasdaq: SymbolRow[];
  other: SymbolRow[];
  sp500: Sp500Row[];
}

export interface SecurityRecord {
  symbol: string;
  name: string;
  exchange: string;
  type: 'stock' | 'etf';
  sector: string | null;
  inSp500: boolean;
  inDow30: boolean;
  inNasdaq: boolean;
  cik: number | null;
}

/** "Apple Inc. - Common Stock" → "Apple Inc.";  "Dell Technologies Inc. - Class C Common Stock" → "Dell Technologies Inc. Class C" */
export function cleanName(raw: string): string {
  const i = raw.lastIndexOf(' - ');
  if (i < 0) return raw.trim();
  const base = raw.slice(0, i).trim();
  const cls = raw.slice(i + 3).match(/^(Class [A-Z])\b/);
  return cls ? `${base} ${cls[1]}` : base;
}

export class UniverseImporter extends ImportScript<Raw, SecurityRecord[]> {
  constructor(
    db: Pick<Database, 'query' | 'transaction'>,
    private readonly nasdaq = new NasdaqTraderClient(),
    private readonly sp500 = new Sp500CsvClient(),
    private readonly dow30: readonly string[] = DOW30,
  ) {
    super(db);
  }

  // Both downloads must succeed, or nothing is written.
  protected async fetch(): Promise<Raw> {
    const [symbols, sp500] = await Promise.all([this.nasdaq.symbols(), this.sp500.constituents()]);
    if (symbols.nasdaq.length < 1000) throw new Error(`nasdaqlisted.txt has only ${symbols.nasdaq.length} rows; refusing to import.`);
    if (sp500.length < 400) throw new Error(`S&P 500 file has only ${sp500.length} rows; refusing to import.`);
    return { ...symbols, sp500 };
  }

  protected transform(raw: Raw): SecurityRecord[] {
    const bySymbol = new Map<string, SecurityRecord>();
    const fromRow = (r: SymbolRow): SecurityRecord => ({
      symbol: r.symbol,
      name: cleanName(r.name),
      exchange: r.exchange,
      type: r.isEtf ? 'etf' : 'stock',
      sector: null,
      inSp500: false,
      inDow30: false,
      inNasdaq: r.exchange === 'NASDAQ' && !r.isEtf,
      cik: null,
    });

    for (const r of raw.nasdaq) if (!r.isTest && r.symbol) bySymbol.set(r.symbol, fromRow(r));

    const other = new Map(raw.other.filter((r) => !r.isTest).map((r) => [r.symbol, r]));
    const findOrAdd = (symbol: string, fallbackName: string): SecurityRecord => {
      let rec = bySymbol.get(symbol);
      if (!rec) {
        const row = other.get(symbol);
        rec = row
          ? fromRow(row)
          : { ...fromRow({ symbol, name: fallbackName, exchange: 'UNKNOWN', isEtf: false, isTest: false }) };
        if (!row) this.log.warn(`  ${symbol} not found in either symbol directory; exchange = UNKNOWN`);
        bySymbol.set(symbol, rec);
      }
      return rec;
    };

    for (const s of raw.sp500) {
      const rec = findOrAdd(s.symbol, s.name);
      Object.assign(rec, { inSp500: true, sector: s.sector || null, cik: s.cik, name: s.name || rec.name, type: 'stock' });
    }
    for (const symbol of this.dow30) findOrAdd(symbol, symbol).inDow30 = true;

    return [...bySymbol.values()].filter((r) => r.symbol.length <= 12);
  }

  protected async save(recs: SecurityRecord[], tx: Tx): Promise<Stats> {
    const col = <K extends keyof SecurityRecord>(k: K) => recs.map((r) => r[k]);
    const res = await tx.query<{ inserted: boolean }>(
      `INSERT INTO securities (symbol, name, exchange, type, sector, in_sp500, in_dow30, in_nasdaq, cik, updated_at)
       SELECT *, now() FROM unnest($1::text[], $2::text[], $3::text[], $4::security_type[], $5::text[],
                                   $6::bool[], $7::bool[], $8::bool[], $9::int[])
       ON CONFLICT (symbol) DO UPDATE SET
         name = EXCLUDED.name, exchange = EXCLUDED.exchange, type = EXCLUDED.type,
         sector = COALESCE(EXCLUDED.sector, securities.sector),
         in_sp500 = EXCLUDED.in_sp500, in_dow30 = EXCLUDED.in_dow30, in_nasdaq = EXCLUDED.in_nasdaq,
         cik = COALESCE(EXCLUDED.cik, securities.cik), updated_at = now()
       RETURNING (xmax = 0) AS inserted`,
      [col('symbol'), col('name'), col('exchange'), col('type'), col('sector'),
       col('inSp500'), col('inDow30'), col('inNasdaq'), col('cik')],
    );
    // Securities that dropped out of the universe keep their rows (prices/trades reference them) but lose index flags.
    const dropped = await tx.query(
      `UPDATE securities SET in_sp500 = false, in_dow30 = false, in_nasdaq = false, updated_at = now()
       WHERE symbol <> ALL($1::text[]) AND (in_sp500 OR in_dow30 OR in_nasdaq)`,
      [col('symbol')],
    );
    const inserted = res.rows.filter((r) => r.inserted).length;
    return {
      securities: recs.length,
      inserted,
      updated: recs.length - inserted,
      'S&P 500': recs.filter((r) => r.inSp500).length,
      'Dow 30': recs.filter((r) => r.inDow30).length,
      'NASDAQ (stocks)': recs.filter((r) => r.inNasdaq).length,
      ETFs: recs.filter((r) => r.type === 'etf').length,
      'dropped from indexes': dropped.rowCount ?? 0,
    };
  }
}
