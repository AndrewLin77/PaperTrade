// TradingService — placeOrder (one transaction, SELECT ... FOR UPDATE), portfolio, trades, startOver
// (spec 2.11–2.13, 2.37). The server is the final authority: it looks up the price itself, checks every
// rule with the shared TradingRules, and applies the whole fill or nothing.
import {
  TRADE_PAGE_SIZE,
  TradingRules,
  parseShares,
  type OrderResult,
  type Page,
  type PortfolioView,
  type Side,
  type TradeAccount,
  type TradeRow,
} from '@papertrade/shared';
import type { Database } from '../db/Database';
import { AuthError, NotFoundError, RuleViolation, ValidationError } from '../errors/AppError';
import type { PortfolioRepository } from '../repositories/PortfolioRepository';

/** An order as it arrives in the request body: nothing about it is trusted yet. */
export interface RawOrder {
  symbol?: unknown;
  side?: unknown;
  shares?: unknown;
}

const SYMBOL_RE = /^[A-Za-z0-9.\-]{1,12}$/;

export class TradingService {
  constructor(
    private readonly db: Pick<Database, 'transaction'>,
    private readonly portfolios: PortfolioRepository,
  ) {}

  /** Checks the shape of an order: a known symbol format, buy or sell, and a whole number of shares > 0. */
  static parseOrder(raw: RawOrder): { symbol: string; side: Side; shares: number } {
    const fields: Record<string, string> = {};
    const symbol = typeof raw.symbol === 'string' && SYMBOL_RE.test(raw.symbol) ? raw.symbol : null;
    const side = raw.side === 'buy' || raw.side === 'sell' ? raw.side : null;
    // Accept 10 or "10"; refuse 0, 1.5, -3, "1e3", true, …
    const shares = typeof raw.shares === 'string' ? parseShares(raw.shares) : TradingRules.isValidShares(raw.shares) ? raw.shares : null;
    if (!symbol) fields.symbol = 'Choose a stock to trade.';
    if (!side) fields.side = 'Choose Buy or Sell.';
    if (shares === null) fields.shares = 'Enter a whole number of shares greater than 0.';
    if (!symbol || !side || shares === null) throw new ValidationError('INVALID_ORDER', 'Please fix the highlighted fields.', fields);
    return { symbol, side, shares };
  }

  async placeOrder(userId: number, raw: RawOrder): Promise<OrderResult> {
    const { symbol, side, shares } = TradingService.parseOrder(raw);

    return this.db.transaction(async (tx) => {
      const repo = this.portfolios.withTx(tx);
      const cash = await repo.lockCash(userId);
      if (cash === null) throw new AuthError('LOGIN_REQUIRED', 'Please log in to do that.');

      const sec = await repo.pricedSecurity(symbol);
      if (!sec) throw new NotFoundError('STOCK_NOT_FOUND', `There is no stock with the symbol ${symbol.toUpperCase()}.`);

      const position = await repo.position(userId, sec.id);
      const price = sec.close ?? NaN;
      const result = TradingRules.fill({ side, shares, price }, { cash, position });
      if (!result.ok) throw new RuleViolation(result.code, result.message, { shares: result.message });

      await repo.setCash(userId, result.cash);
      await repo.savePosition(userId, sec.id, result.position);
      const tradeId = await repo.insertTrade({
        userId, securityId: sec.id, side, shares, price, total: result.total, priceDate: sec.asOf!,
      });
      return { trade: await repo.trade(tradeId), cash: result.cash, position: result.position };
    });
  }

  /** Cash and the position in one stock, for the Trade Modal's estimate. */
  async account(userId: number, symbol: string): Promise<TradeAccount> {
    const sec = SYMBOL_RE.test(symbol) ? await this.portfolios.pricedSecurity(symbol) : null;
    if (!sec) throw new NotFoundError('STOCK_NOT_FOUND', `There is no stock with the symbol ${symbol.toUpperCase().slice(0, 12)}.`);
    const [cash, position] = await Promise.all([this.portfolios.cash(userId), this.portfolios.position(userId, sec.id)]);
    if (cash === null) throw new AuthError('LOGIN_REQUIRED', 'Please log in to do that.');
    return { cash, position };
  }

  /** Everything valued at the latest close (spec 2.12). */
  async portfolio(userId: number, asOf: string | null): Promise<PortfolioView> {
    const [cash, rows] = await Promise.all([this.portfolios.cash(userId), this.portfolios.positions(userId)]);
    if (cash === null) throw new AuthError('LOGIN_REQUIRED', 'Please log in to do that.');

    const positions = rows.map((r) => {
      // A position always had a price when it was bought; fall back to cost only if prices were wiped.
      const price = r.close ?? r.avgCost;
      const value = TradingRules.cost(r.shares, price);
      return {
        symbol: r.symbol,
        name: r.name,
        shares: r.shares,
        avgCost: r.avgCost,
        price,
        changePct: r.changePct,
        value,
        gain: TradingRules.gain({ shares: r.shares, avgCost: r.avgCost }, price),
        gainPct: r.avgCost > 0 ? price / r.avgCost - 1 : null,
      };
    });
    const holdings = positions.map((p) => ({ shares: p.shares, price: p.price }));
    const equity = TradingRules.equity(cash, holdings);
    return {
      asOf,
      cash,
      holdingsValue: TradingRules.holdingsValue(holdings),
      equity,
      totalReturn: TradingRules.totalReturn(equity),
      positions,
    };
  }

  async trades(userId: number, page: number): Promise<Page<TradeRow>> {
    const { rows, total } = await this.portfolios.trades(userId, page);
    return { rows, total, page, pageSize: TRADE_PAGE_SIZE };
  }

  /** Every trade, newest first, for a download. */
  allTrades(userId: number): Promise<TradeRow[]> {
    return this.portfolios.allTrades(userId);
  }

  /** Spec 2.13: back to $100,000 with no positions or trades, all or nothing. */
  async startOver(userId: number): Promise<void> {
    await this.db.transaction(async (tx) => {
      const repo = this.portfolios.withTx(tx);
      if ((await repo.lockCash(userId)) === null) throw new AuthError('LOGIN_REQUIRED', 'Please log in to do that.');
      await repo.reset(userId);
    });
  }
}
