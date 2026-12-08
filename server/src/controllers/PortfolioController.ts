// PortfolioController — GET /portfolio, /portfolio/trades, /portfolio/account/:symbol;
// POST /portfolio/orders, /portfolio/reset. Every route needs a logged-in user and acts on that user only.
import { requireAuth } from '../middleware/requireAuth';
import type { SecurityRepository } from '../repositories/SecurityRepository';
import type { TradingService } from '../services/TradingService';
import { BaseController } from './BaseController';

const pageParam = (v: unknown): number => {
  const n = typeof v === 'string' && /^\d{1,6}$/.test(v) ? Number(v) : 1;
  return n >= 1 ? n : 1;
};

export class PortfolioController extends BaseController {
  constructor(private readonly trading: TradingService, private readonly securities: Pick<SecurityRepository, 'latestDate'>) {
    super();
  }

  protected routes(): void {
    this.get('/portfolio', requireAuth, async (req) =>
      this.trading.portfolio(req.viewerId!, await this.securities.latestDate()),
    );

    this.get('/portfolio/trades', requireAuth, (req) => this.trading.trades(req.viewerId!, pageParam(req.query.page)));

    this.get('/portfolio/account/:symbol', requireAuth, (req) => this.trading.account(req.viewerId!, req.params.symbol));

    this.post('/portfolio/orders', requireAuth, async (req, res) => {
      // Only symbol, side and shares are read: a price in the body is ignored (spec 2.11).
      const b = req.body ?? {};
      const result = await this.trading.placeOrder(req.viewerId!, { symbol: b.symbol, side: b.side, shares: b.shares });
      res.status(201);
      return result;
    });

    this.post('/portfolio/reset', requireAuth, async (req) => {
      await this.trading.startOver(req.viewerId!);
    });
  }
}
