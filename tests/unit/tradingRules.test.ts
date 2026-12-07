import { describe, expect, it } from 'vitest';
import { START_CASH, TradingRules, type AccountState } from '../../shared/src/tradingRules';

const fresh: AccountState = { cash: START_CASH, position: null };

describe('TradingRules (spec 2.37)', () => {
  it('accepts only whole numbers of shares greater than 0', () => {
    for (const ok of [1, 10, 5000]) expect(TradingRules.isValidShares(ok)).toBe(true);
    for (const bad of [0, -3, 1.5, NaN, Infinity, '10', null, undefined]) expect(TradingRules.isValidShares(bad)).toBe(false);
  });

  it('computes cost in exact cents with no fees', () => {
    expect(TradingRules.cost(10, 95.72)).toBe(957.2);
    expect(TradingRules.cost(3, 0.1)).toBe(0.3);
    expect(TradingRules.cost(1, 1.005)).toBe(1.01); // half-up, not float-truncated
    expect(TradingRules.cost(7, 123.4567)).toBe(864.2);
  });

  it('fills a buy: cash goes down by the cost, a new position at the fill price', () => {
    const r = TradingRules.fill({ side: 'buy', shares: 10, price: 95.72 }, fresh);
    expect(r).toEqual({ ok: true, total: 957.2, cash: 99_042.8, position: { shares: 10, avgCost: 95.72 } });
  });

  it('refuses a buy costing more than cash, but allows spending exactly all of it', () => {
    const state = { cash: 1000, position: null };
    expect(TradingRules.fill({ side: 'buy', shares: 11, price: 91 }, state)).toMatchObject({ ok: false, code: 'INSUFFICIENT_CASH' });
    expect(TradingRules.fill({ side: 'buy', shares: 10, price: 100 }, state)).toMatchObject({ ok: true, cash: 0 });
  });

  it('makes average cost the weighted average when buying more', () => {
    const r = TradingRules.fill({ side: 'buy', shares: 30, price: 120 }, { cash: 10_000, position: { shares: 10, avgCost: 100 } });
    expect(r).toMatchObject({ ok: true, position: { shares: 40, avgCost: 115 } });
  });

  it('keeps average cost on a sell and removes the position when none are left', () => {
    const state = { cash: 0, position: { shares: 10, avgCost: 115 } };
    expect(TradingRules.fill({ side: 'sell', shares: 4, price: 200 }, state))
      .toEqual({ ok: true, total: 800, cash: 800, position: { shares: 6, avgCost: 115 } });
    expect(TradingRules.fill({ side: 'sell', shares: 10, price: 200 }, state))
      .toEqual({ ok: true, total: 2000, cash: 2000, position: null });
  });

  it('refuses selling more shares than held, or any when none are held', () => {
    expect(TradingRules.fill({ side: 'sell', shares: 11, price: 10 }, { cash: 0, position: { shares: 10, avgCost: 1 } }))
      .toMatchObject({ ok: false, code: 'INSUFFICIENT_SHARES', message: 'You only hold 10 shares.' });
    expect(TradingRules.fill({ side: 'sell', shares: 1, price: 10 }, fresh)).toMatchObject({ ok: false, code: 'INSUFFICIENT_SHARES' });
  });

  it('refuses bad share counts and missing prices before anything else', () => {
    for (const shares of [0, 1.5, -3]) {
      expect(TradingRules.check({ side: 'buy', shares, price: 10 }, fresh)?.code).toBe('INVALID_SHARES');
    }
    expect(TradingRules.check({ side: 'buy', shares: 1, price: NaN }, fresh)?.code).toBe('NO_PRICE');
    expect(TradingRules.check({ side: 'buy', shares: 1, price: 0 }, fresh)?.code).toBe('NO_PRICE');
  });

  it('never lets cash go negative over many buys', () => {
    let state: AccountState = fresh;
    for (;;) {
      const r = TradingRules.fill({ side: 'buy', shares: 7, price: 333.33 }, state);
      if (!r.ok) break;
      state = { cash: r.cash, position: r.position };
    }
    expect(state.cash).toBeGreaterThanOrEqual(0);
    expect(state.cash).toBeLessThan(7 * 333.33);
    expect(Math.round(state.cash * 100)).toBe(state.cash * 100); // still whole cents
  });

  it('computes holdings value, equity and total return', () => {
    const holdings = [{ shares: 10, price: 345.87 }, { shares: 3, price: 0.1 }];
    expect(TradingRules.holdingsValue(holdings)).toBe(3459);
    expect(TradingRules.equity(96_541, holdings)).toBe(100_000);
    expect(TradingRules.totalReturn(100_000)).toBe(0);
    expect(TradingRules.totalReturn(123_370)).toBeCloseTo(0.2337, 10);
    expect(TradingRules.gain({ shares: 10, avgCost: 100 }, 95.5)).toBe(-45);
  });
});
