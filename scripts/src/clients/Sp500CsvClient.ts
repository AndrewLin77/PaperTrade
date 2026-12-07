// Sp500CsvClient — S&P 500 constituents and GICS sectors from the datasets/s-and-p-500-companies CSV.
import { MarketDataClient } from './MarketDataClient';

export interface Sp500Row {
  symbol: string;
  name: string;
  sector: string;
  cik: number | null;
}

const URL_CSV = 'https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv';

/** Minimal RFC-4180 CSV parser (handles quoted fields with commas and "" escapes). */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c !== '')) rows.push(row);
  const [header, ...body] = rows;
  return body.map((cells) => Object.fromEntries(header.map((h, i) => [h.trim(), (cells[i] ?? '').trim()])));
}

export class Sp500CsvClient extends MarketDataClient {
  async constituents(): Promise<Sp500Row[]> {
    return Sp500CsvClient.parse(await this.getText(URL_CSV));
  }

  static parse(text: string): Sp500Row[] {
    return parseCsv(text).map((r) => ({
      symbol: r['Symbol'],
      name: r['Security'],
      sector: r['GICS Sector'],
      cik: r['CIK'] ? Number(r['CIK']) : null,
    }));
  }
}
