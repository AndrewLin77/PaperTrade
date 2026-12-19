// TradeEstimator — wraps the shared TradingRules for the Trade Modal's estimate and early warnings.
// It uses the same arithmetic as the server, but the server decides: it re-checks everything.
import { TradingRules, parseShares, type Holding, type Side } from '@papertrade/shared';

export interface Estimate {
  /** The parsed share count, or null while the field is empty or invalid. */
  shares: number | null;
  /** Estimated cost (buy) or proceeds (sell); null when there is nothing to estimate. */
  total: number | null;
  /** Why the order would be refused, or null. Empty input is not an error, just nothing to estimate yet. */
  error: string | null;
}

export class TradeEstimator {
  constructor(private readonly cash: number, private readonly position: Holding | null) {}

  estimate(side: Side, sharesText: string, price: number): Estimate {
    if (sharesText.trim() === '') return { shares: null, total: null, error: null };
    const shares = parseShares(sharesText);
    if (shares === null) return { shares: null, total: null, error: 'Enter a whole number of shares greater than 0.' };
    const refusal = TradingRules.check({ side, shares, price }, { cash: this.cash, position: this.position });
    return { shares, total: TradingRules.cost(shares, price), error: refusal?.message ?? null };
  }

  /** "You have $99,278.50 in cash" / "You hold 10 shares" — shown under the toggle. */
  describe(side: Side): string {
    if (side === 'buy') return `You have ${this.cash.toLocaleString('en-US', { style: 'currency', currency: 'USD' })} in cash.`;
    const held = this.position?.shares ?? 0;
    return held === 0 ? 'You do not hold any shares.' : `You hold ${held.toLocaleString('en-US')} share${held === 1 ? '' : 's'}.`;
  }
}
