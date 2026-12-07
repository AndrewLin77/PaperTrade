// NasdaqTraderClient — Nasdaq Trader symbol directories (pipe-delimited text files).
import { MarketDataClient } from './MarketDataClient';

export interface SymbolRow {
  symbol: string;
  name: string;
  exchange: string;
  isEtf: boolean;
  isTest: boolean;
}

const BASE = 'https://www.nasdaqtrader.com/dynamic/SymDir';

// otherlisted.txt exchange codes → our short names (VARCHAR(12))
const OTHER_EXCHANGES: Record<string, string> = {
  A: 'NYSE AMER',
  N: 'NYSE',
  P: 'NYSE ARCA',
  Z: 'CBOE',
  V: 'IEX',
};

export function parsePipeFile(text: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('File Creation Time'));
  const header = lines[0].split('|');
  return lines.slice(1).map((line) => {
    const cells = line.split('|');
    return Object.fromEntries(header.map((h, i) => [h, cells[i] ?? '']));
  });
}

export class NasdaqTraderClient extends MarketDataClient {
  async symbols(): Promise<{ nasdaq: SymbolRow[]; other: SymbolRow[] }> {
    const [nasdaqText, otherText] = await Promise.all([
      this.getText(`${BASE}/nasdaqlisted.txt`),
      this.getText(`${BASE}/otherlisted.txt`),
    ]);
    return { nasdaq: NasdaqTraderClient.parseNasdaq(nasdaqText), other: NasdaqTraderClient.parseOther(otherText) };
  }

  static parseNasdaq(text: string): SymbolRow[] {
    return parsePipeFile(text).map((r) => ({
      symbol: r['Symbol'],
      name: r['Security Name'],
      exchange: 'NASDAQ',
      isEtf: r['ETF'] === 'Y',
      isTest: r['Test Issue'] === 'Y',
    }));
  }

  static parseOther(text: string): SymbolRow[] {
    return parsePipeFile(text).map((r) => ({
      symbol: r['ACT Symbol'],
      name: r['Security Name'],
      exchange: OTHER_EXCHANGES[r['Exchange']] ?? r['Exchange'],
      isEtf: r['ETF'] === 'Y',
      isTest: r['Test Issue'] === 'Y',
    }));
  }
}
