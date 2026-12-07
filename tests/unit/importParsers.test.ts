import { describe, expect, it } from 'vitest';
import { NasdaqTraderClient } from '../../scripts/src/clients/NasdaqTraderClient';
import { parseCsv } from '../../scripts/src/clients/Sp500CsvClient';
import { cleanName } from '../../scripts/src/import/UniverseImporter';
import { weekdaysDesc } from '../../scripts/src/import/dates';

describe('import parsers', () => {
  it('parses nasdaqlisted.txt and flags test issues and ETFs', () => {
    const text = [
      'Symbol|Security Name|Market Category|Test Issue|Financial Status|Round Lot Size|ETF|NextShares',
      'AAPL|Apple Inc. - Common Stock|Q|N|N|100|N|N',
      'QQQ|Invesco QQQ Trust, Series 1|G|N|N|100|Y|N',
      'ZXZZT|NASDAQ TEST STOCK|G|Y|N|100|N|N',
      'File Creation Time: 1205202617:01|||||||',
    ].join('\r\n');
    const rows = NasdaqTraderClient.parseNasdaq(text);
    expect(rows.map((r) => [r.symbol, r.isEtf, r.isTest])).toEqual([
      ['AAPL', false, false], ['QQQ', true, false], ['ZXZZT', false, true],
    ]);
  });

  it('parses quoted CSV fields', () => {
    expect(parseCsv('Symbol,Security,Where\nMMM,3M,"Saint Paul, Minnesota"\n')).toEqual([
      { Symbol: 'MMM', Security: '3M', Where: 'Saint Paul, Minnesota' },
    ]);
  });

  it('cleans security names', () => {
    expect(cleanName('Apple Inc. - Common Stock')).toBe('Apple Inc.');
    expect(cleanName('Dell Technologies Inc. - Class C Common Stock')).toBe('Dell Technologies Inc. Class C');
    expect(cleanName('Invesco QQQ Trust, Series 1')).toBe('Invesco QQQ Trust, Series 1');
  });

  it('lists weekdays newest first', () => {
    expect(weekdaysDesc('2026-12-04', '2026-12-08')).toEqual(['2026-12-08', '2026-12-07', '2026-12-04']);
  });
});
