import { describe, expect, it } from 'vitest';
import type { Holding } from '../../shared/src/tradingRules';
import { TradingService } from '../../server/src/services/TradingService';
import type { PortfolioRepository } from '../../server/src/repositories/PortfolioRepository';
import { TradeEstimator } from '../../client/src/lib/TradeEstimator';

// An in-memory account: one user, KO at $72.15, NOPX never priced. transaction() commits only if fn succeeds.
function setup(cash = 1000) {
  let state = { cash, positions: new Map<number, Holding>(), trades: [] as any[] };
  const secs: Record<string, { id: number; symbol: string; name: string; close: number | null; asOf: string | null }> = {
    KO: { id: 1, symbol: 'KO', name: 'Coca-Cola', close: 72.15, asOf: '2026-10-30' },
    NOPX: { id: 3, symbol: 'NOPX', name: 'No Price', close: null, asOf: null },
  };
  const repo: any = {
    withTx: () => repo,
    lockCash: async () => state.cash,
    cash: async () => state.cash,
    setCash: async (_u: number, c: number) => { state.cash = c; },
    pricedSecurity: async (s: string) => secs[s.toUpperCase()] ?? null,
    position: async (_u: number, id: number) => state.positions.get(id) ?? null,
    savePosition: async (_u: number, id: number, h: Holding | null) => { h ? state.positions.set(id, h) : state.positions.delete(id); },
    insertTrade: async (t: any) => state.trades.push(t),
    trade: async (id: number) => ({ id, ...state.trades[id - 1] }),
    positions: async () => [...state.positions].map(([id, h]) => ({ symbol: 'KO', name: 'Coca-Cola', ...h, close: secs.KO.close, changePct: 0.01 })),
    reset: async () => { state = { cash: 100_000, positions: new Map(), trades: [] }; },
  };
  const db = {
    transaction: async <T,>(fn: (tx: any) => Promise<T>) => {
      const before = { cash: state.cash, positions: new Map(state.positions), trades: [...state.trades] };
      try { return await fn({}); } catch (e) { state = before; throw e; }
    },
  };
  return { service: new TradingService(db, repo as PortfolioRepository), get: () => state };
}

describe('TradingService.parseOrder', () => {
  it('accepts whole shares as numbers or digit strings', () => {
    expect(TradingService.parseOrder({ symbol: 'KO', side: 'buy', shares: 10 })).toEqual({ symbol: 'KO', side: 'buy', shares: 10 });
    expect(TradingService.parseOrder({ symbol: 'KO', side: 'sell', shares: '7' }).shares).toBe(7);
  });

  it('refuses 0, 1.5, -3, "1e3", booleans, bad sides and bad symbols with field errors', () => {
    for (const shares of [0, 1.5, -3, '1e3', true, null, 2e9]) {
      expect(() => TradingService.parseOrder({ symbol: 'KO', side: 'buy', shares })).toThrow(expect.objectContaining({ status: 400, fields: { shares: expect.any(String) } }));
    }
    expect(() => TradingService.parseOrder({ symbol: 'KO', side: 'short', shares: 1 })).toThrow(expect.objectContaining({ fields: { side: expect.any(String) } }));
    expect(() => TradingService.parseOrder({ symbol: "KO'; --", side: 'buy', shares: 1 })).toThrow(expect.objectContaining({ fields: { symbol: expect.any(String) } }));
  });
});

describe('TradingService.placeOrder', () => {
  it('fills at the server price, ignoring any price sent, and updates cash, position and trades', async () => {
    const { service, get } = setup();
    const r = await service.placeOrder(1, { symbol: 'ko', side: 'buy', shares: 10, price: 0.01 } as any);
    expect(r.trade).toMatchObject({ side: 'buy', shares: 10, price: 72.15, total: 721.5 });
    expect(get().cash).toBe(278.5);
    expect(get().positions.get(1)).toEqual({ shares: 10, avgCost: 72.15 });
  });

  it('refuses rule-breaking orders with 422 and changes nothing', async () => {
    const { service, get } = setup();
    await expect(service.placeOrder(1, { symbol: 'KO', side: 'buy', shares: 14 })).rejects.toMatchObject({ status: 422, code: 'INSUFFICIENT_CASH' });
    await expect(service.placeOrder(1, { symbol: 'KO', side: 'sell', shares: 1 })).rejects.toMatchObject({ status: 422, code: 'INSUFFICIENT_SHARES' });
    await expect(service.placeOrder(1, { symbol: 'NOPX', side: 'buy', shares: 1 })).rejects.toMatchObject({ status: 422, code: 'NO_PRICE' });
    await expect(service.placeOrder(1, { symbol: 'ZZZZ', side: 'buy', shares: 1 })).rejects.toMatchObject({ status: 404 });
    expect(get()).toMatchObject({ cash: 1000, trades: [] });
  });

  it('selling every share closes the position', async () => {
    const { service, get } = setup();
    await service.placeOrder(1, { symbol: 'KO', side: 'buy', shares: 3 });
    const r = await service.placeOrder(1, { symbol: 'KO', side: 'sell', shares: 3 });
    expect(r.position).toBeNull();
    expect(get().positions.size).toBe(0);
    expect(get().cash).toBe(1000);
  });
});

describe('TradingService.portfolio and startOver', () => {
  it('values everything at the latest close', async () => {
    const { service } = setup(100_000);
    await service.placeOrder(1, { symbol: 'KO', side: 'buy', shares: 10 });
    const p = await service.portfolio(1, '2026-10-30');
    expect(p).toMatchObject({ cash: 99_278.5, holdingsValue: 721.5, equity: 100_000, totalReturn: 0 });
    expect(p.positions[0]).toMatchObject({ value: 721.5, gain: 0, gainPct: 0 });
  });

  it('start over restores $100,000 with no positions or trades', async () => {
    const { service, get } = setup(5);
    await service.startOver(1);
    expect(get()).toMatchObject({ cash: 100_000, trades: [] });
    expect(get().positions.size).toBe(0);
  });
});

describe('TradeEstimator', () => {
  const est = new TradeEstimator(1000, { shares: 10, avgCost: 50 });
  it('estimates and warns like the server', () => {
    expect(est.estimate('buy', '', 72.15)).toEqual({ shares: null, total: null, error: null });
    expect(est.estimate('buy', '10', 72.15)).toEqual({ shares: 10, total: 721.5, error: null });
    expect(est.estimate('buy', '14', 72.15).error).toMatch(/only have \$1,000\.00/);
    expect(est.estimate('sell', '11', 72.15).error).toBe('You only hold 10 shares.');
    expect(est.estimate('buy', '1.5', 72.15).error).toMatch(/whole number/);
    expect(est.describe('sell')).toBe('You hold 10 shares.');
  });
});
