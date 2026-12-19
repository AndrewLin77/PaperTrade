// SimulatedAccount — cash, positions, trades; buy/sell via shared TradingRules. Because every sample trade
// goes through the same rules as a real order, cash and positions always agree with trade history (spec 2.35).
import { START_CASH, TradingRules, type Holding, type Side } from '@papertrade/shared';

export interface SimulatedTrade {
  securityId: number;
  side: Side;
  shares: number;
  price: number;
  total: number;
  /** Index into HistoricalPrices.days: the close the trade filled at. */
  day: number;
  /** When it was placed, in ms since the epoch. */
  at: number;
}

export class SimulatedAccount {
  cash = START_CASH;
  readonly positions = new Map<number, Holding>();
  readonly trades: SimulatedTrade[] = [];

  /** Fills the order if the trading rules allow it. A refused order changes nothing and returns false. */
  trade(side: Side, securityId: number, shares: number, price: number, day: number, at: number): boolean {
    const result = TradingRules.fill({ side, shares, price }, { cash: this.cash, position: this.positions.get(securityId) ?? null });
    if (!result.ok) return false;
    this.cash = result.cash;
    if (result.position) this.positions.set(securityId, result.position);
    else this.positions.delete(securityId);
    this.trades.push({ securityId, side, shares, price, total: result.total, day, at });
    return true;
  }

  holds(securityId: number): number {
    return this.positions.get(securityId)?.shares ?? 0;
  }
}
