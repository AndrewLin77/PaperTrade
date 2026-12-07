import { describe, expect, it } from 'vitest';
import {
  EMPTY_STOCK_QUERY,
  readStockQuery,
  stockQueryString,
  validateStockQuery,
} from '../../shared/src/market';
import { MarketService } from '../../server/src/services/MarketService';
import type { SecurityRepository } from '../../server/src/repositories/SecurityRepository';
import { compact, compactMoney, date, money, signedPct, tone } from '../../client/src/lib/format';

const fromQs = (qs: string) => {
  const p = new URLSearchParams(qs);
  return readStockQuery((n) => p.get(n));
};

describe('Find Stocks criteria', () => {
  it('round-trips through the query string, leaving defaults out', () => {
    const q = { ...EMPTY_STOCK_QUERY, q: 'tech', index: 'sp500' as const, sector: 'Information Technology', max: '500', sort: 'change_desc' as const, page: 2 };
    expect(fromQs(stockQueryString(q))).toEqual(q);
    expect(stockQueryString(EMPTY_STOCK_QUERY)).toBe('');
  });

  it('drops unknown or hand-edited values instead of failing', () => {
    expect(fromQs('index=ftse&type=bond&sort=random&page=-3')).toEqual(EMPTY_STOCK_QUERY);
    expect(fromQs('page=1.5').page).toBe(1);
  });

  it('checks the price bounds', () => {
    expect(validateStockQuery({ ...EMPTY_STOCK_QUERY, min: 'abc' })).toHaveProperty('min');
    expect(validateStockQuery({ ...EMPTY_STOCK_QUERY, max: '-1' })).toHaveProperty('max');
    expect(validateStockQuery({ ...EMPTY_STOCK_QUERY, min: '50', max: '10' })).toEqual({ max: 'The maximum price is below the minimum.' });
    expect(validateStockQuery({ ...EMPTY_STOCK_QUERY, min: '0', max: '500' })).toEqual({});
  });
});

// A fake repository: AAPL with prices and fundamentals, an ETF with neither.
const repo = {
  bySymbol: async (s: string) => {
    const sym = s.toUpperCase();
    if (sym === 'AAPL') return { id: 1, symbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ', type: 'stock', sector: 'Information Technology', in_sp500: true, in_dow30: true, in_nasdaq: true };
    if (sym === 'NEWX') return { id: 2, symbol: 'NEWX', name: 'New ETF', exchange: 'NASDAQ', type: 'etf', sector: null, in_sp500: false, in_dow30: false, in_nasdaq: false };
    return null;
  },
  snapshot: async (id: number) => id === 1
    ? { as_of: '2026-10-30', close: 118, change: 0.25, change_pct: 0.0021, open: 117.99, high: 118.07, low: 117.6, volume: 7.1e6, avg_volume_3m: 1.07e7, high_52w: 124.4, low_52w: 100.67, return_1w: 0.0139, return_1m: 0.0318, return_3m: 0.0854, return_6m: -0.0046, return_1y: null }
    : null,
  fundamentals: async (id: number) => id === 1
    ? { fiscal_period_end: '2025-09-27', revenue: 416.16e9, net_income: 112.01e9, eps_diluted: 7.5, total_assets: 379.3e9, total_liabilities: 291.11e9, stockholders_equity: 88.19e9, shares_outstanding: 1.5e10 }
    : null,
  ratings: async (id: number) => id === 1
    ? [{ rating: 2, lists: 8, targets: 2, target_sum: 360 }, { rating: -1, lists: 2, targets: 0, target_sum: null }]
    : [],
} as unknown as SecurityRepository;

describe('MarketService.stock', () => {
  const service = new MarketService(repo);

  it('computes market cap, P/E and rating counts', async () => {
    const s = await service.stock('aapl');
    expect(s.indexes).toEqual(['sp500', 'dow30', 'nasdaq']);
    expect(s.stats?.marketCap).toBe(118 * 1.5e10);
    expect(s.stats?.pe).toBeCloseTo(118 / 7.5);
    expect(s.returns['1y']).toBeNull();
    expect(s.ratings).toEqual({
      lists: 10,
      counts: { STRONG_BUY: 8, BUY: 0, HOLD: 0, SELL: 2, STRONG_SELL: 0 },
      avgTarget: 180,
    });
  });

  it('returns nulls, not NaN, when prices and fundamentals are missing', async () => {
    const s = await service.stock('NEWX');
    expect(s.stats).toBeNull();
    expect(s.fundamentals).toBeNull();
    expect(Object.values(s.returns).every((v) => v === null)).toBe(true);
    expect(s.ratings.avgTarget).toBeNull();
    expect(JSON.stringify(s)).not.toMatch(/NaN/);
  });

  it('throws 404 for an unknown or malformed symbol', async () => {
    await expect(service.stock('ZZZZ')).rejects.toMatchObject({ status: 404, code: 'STOCK_NOT_FOUND' });
    await expect(service.stock("'; drop table x--")).rejects.toMatchObject({ status: 404 });
  });

  it('rejects bad search criteria with field errors', async () => {
    await expect(service.search({ ...EMPTY_STOCK_QUERY, min: 'x' })).rejects.toMatchObject({ status: 400, fields: { min: expect.any(String) } });
  });
});

describe('format', () => {
  it('formats like the figures and never shows NaN', () => {
    expect(money(1234.5)).toBe('$1,234.50');
    expect(signedPct(0.0014)).toBe('+0.14%');
    expect(signedPct(-0.0185)).toBe('−1.85%');
    expect(signedPct(-0.00001)).toBe('0.00%');
    expect(tone(-0.00001)).toBe('');
    expect(compact(7.1e6)).toBe('7.1M');
    expect(compact(16e6)).toBe('16M');
    expect(compact(594_700)).toBe('594.7K');
    expect(compact(999_960)).toBe('1M');
    expect(compactMoney(1.73e12)).toBe('$1.73T');
    expect(compactMoney(416.16e9)).toBe('$416.16B');
    expect(date('2026-10-30')).toBe('Oct 30, 2026');
    for (const f of [money, signedPct, compact, compactMoney]) {
      expect(f(null)).toBe('-');
      expect(f(NaN)).toBe('-');
    }
    expect(date(null)).toBe('-');
  });
});
