// Portfolio and trading shapes that cross the HTTP boundary (spec 2.11–2.13).
import type { Holding, Side } from './tradingRules';

export const TRADE_PAGE_SIZE = 25;

/** What the client sends to place an order. Any price it sends is ignored: the server uses the latest close. */
export interface OrderRequest {
  symbol: string;
  side: Side;
  shares: number;
}

export interface TradeRow {
  id: number;
  /** When the order was placed (ISO timestamp). */
  executedAt: string;
  side: Side;
  symbol: string;
  shares: number;
  price: number;
  total: number;
}

export interface OrderResult {
  trade: TradeRow;
  cash: number;
  /** The position after the fill; null when a sell closed it. */
  position: Holding | null;
}

/** What the Trade Modal needs to estimate an order: the user's cash and their position in one stock. */
export interface TradeAccount {
  cash: number;
  position: Holding | null;
}

export interface PositionView {
  symbol: string;
  name: string;
  shares: number;
  avgCost: number;
  /** Latest close. */
  price: number;
  changePct: number | null;
  value: number;
  /** Unrealized gain in dollars, and as a fraction of cost. */
  gain: number;
  gainPct: number | null;
}

export interface PortfolioView {
  /** Date of the latest closing prices everything is valued at; null if none have been imported. */
  asOf: string | null;
  cash: number;
  holdingsValue: number;
  equity: number;
  /** Fraction: 0.1778 = +17.78% since $100,000. */
  totalReturn: number;
  positions: PositionView[];
}
