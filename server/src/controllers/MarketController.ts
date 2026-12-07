// MarketController — GET /market/overview, /market/sectors, /stocks, /stocks/:symbol. Open to guests.
import { readStockQuery } from '@wolfiehood/shared';
import type { MarketService } from '../services/MarketService';
import { BaseController } from './BaseController';

export class MarketController extends BaseController {
  constructor(private readonly market: MarketService) {
    super();
  }

  protected routes(): void {
    this.get('/market/overview', () => this.market.overview());

    this.get('/market/sectors', async () => ({ sectors: await this.market.sectors() }));

    this.get('/stocks', (req) =>
      this.market.search(readStockQuery((name) => {
        const v = req.query[name];
        return typeof v === 'string' ? v : null; // ?q=a&q=b arrives as an array: ignored
      })),
    );

    this.get('/stocks/:symbol', (req) => this.market.stock(req.params.symbol));
  }
}
