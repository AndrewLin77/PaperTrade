// TradingRules (spec 2.37), shared by the server (the final authority), the client's TradeEstimator
// and the sample data generator, so all three do exactly the same arithmetic.
//
// Money is computed in whole cents to avoid float drift (10 × 95.72 must be 957.20, not 957.1999…).
// Cash and trade totals are rounded to cents; average cost keeps 4 decimals, like the price columns.

export const START_CASH = 100_000;
/** Largest share count accepted; fits Postgres INTEGER with room to spare. */
export const MAX_SHARES = 1_000_000_000;

export type Side = 'buy' | 'sell';

export interface Holding {
  shares: number;
  avgCost: number;
}

export interface Order {
  side: Side;
  shares: number;
  /** Latest close. The server always looks this up itself and ignores any price the client sends. */
  price: number;
}

export interface AccountState {
  cash: number;
  /** The user's position in this security, or null if they hold none. */
  position: Holding | null;
}

export type RefusalCode = 'INVALID_SHARES' | 'NO_PRICE' | 'INSUFFICIENT_CASH' | 'INSUFFICIENT_SHARES';

export interface Refusal {
  code: RefusalCode;
  message: string;
}

export type FillResult =
  | { ok: true; total: number; cash: number; position: Holding | null }
  | ({ ok: false } & Refusal);

export interface ValuedHolding {
  shares: number;
  price: number;
}

/** Round half-up to `dp` decimals. toPrecision(15) removes binary noise first (1.005 → 1.01, not 1.00). */
function round(x: number, dp: number): number {
  const f = 10 ** dp;
  return Math.round(Number((x * f).toPrecision(15))) / f;
}

const cents = (dollars: number): number => Math.round(Number((dollars * 100).toPrecision(15)));
const fromCents = (c: number): number => c / 100;
const money = (dollars: number): string =>
  dollars.toLocaleString('en-US', { style: 'currency', currency: 'USD' });

export class TradingRules {
  /** Whole number of shares greater than 0 (and not absurdly large). */
  static isValidShares(shares: unknown): shares is number {
    return typeof shares === 'number' && Number.isInteger(shares) && shares > 0 && shares <= MAX_SHARES;
  }

  /** Cost of a buy, or proceeds of a sell, in dollars rounded to cents. No fees. */
  static cost(shares: number, price: number): number {
    return fromCents(cents(shares * price));
  }

  /** Why the order would be refused, or null if it may be filled. */
  static check(order: Order, state: AccountState): Refusal | null {
    if (!TradingRules.isValidShares(order.shares)) {
      return { code: 'INVALID_SHARES', message: 'Enter a whole number of shares greater than 0.' };
    }
    if (!(Number.isFinite(order.price) && order.price > 0)) {
      return { code: 'NO_PRICE', message: 'This security has no price yet, so it cannot be traded.' };
    }
    if (order.side === 'buy') {
      const cost = TradingRules.cost(order.shares, order.price);
      if (cents(cost) > cents(state.cash)) {
        return {
          code: 'INSUFFICIENT_CASH',
          message: `This order costs ${money(cost)}, but you only have ${money(state.cash)} in cash.`,
        };
      }
    } else {
      const held = state.position?.shares ?? 0;
      if (order.shares > held) {
        return {
          code: 'INSUFFICIENT_SHARES',
          message: held === 0
            ? 'You do not hold any shares of this security.'
            : `You only hold ${held.toLocaleString('en-US')} share${held === 1 ? '' : 's'}.`,
        };
      }
    }
    return null;
  }

  /** The account after filling the order at its price, or the reason it is refused. Pure: changes nothing. */
  static fill(order: Order, state: AccountState): FillResult {
    const refusal = TradingRules.check(order, state);
    if (refusal) return { ok: false, ...refusal };

    const total = TradingRules.cost(order.shares, order.price);
    if (order.side === 'buy') {
      const old = state.position ?? { shares: 0, avgCost: 0 };
      const shares = old.shares + order.shares;
      // Weighted average of what was held and what was bought.
      const avgCost = round((old.shares * old.avgCost + order.shares * order.price) / shares, 4);
      return { ok: true, total, cash: fromCents(cents(state.cash) - cents(total)), position: { shares, avgCost } };
    }

    const left = state.position!.shares - order.shares;
    return {
      ok: true,
      total,
      cash: fromCents(cents(state.cash) + cents(total)),
      // Selling does not change average cost; a position with no shares left ceases to exist.
      position: left > 0 ? { shares: left, avgCost: state.position!.avgCost } : null,
    };
  }

  /** Value of the shares held, at the given prices, rounded to cents. */
  static holdingsValue(holdings: readonly ValuedHolding[]): number {
    return fromCents(holdings.reduce((sum, h) => sum + cents(h.shares * h.price), 0));
  }

  /** Equity = cash + holdings value. */
  static equity(cash: number, holdings: readonly ValuedHolding[]): number {
    return fromCents(cents(cash) + cents(TradingRules.holdingsValue(holdings)));
  }

  /** Total return = equity / $100,000 − 1, as a fraction (0.2337 = +23.37%). */
  static totalReturn(equity: number): number {
    return equity / START_CASH - 1;
  }

  /** Unrealized gain on one position. */
  static gain(holding: Holding, price: number): number {
    return fromCents(cents(holding.shares * price) - cents(holding.shares * holding.avgCost));
  }
}
