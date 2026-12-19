// RankingController — GET /trending, /investors, /investors/:id. Open to guests; a logged-in viewer
// also gets their own rank, and always sees their own portfolio on their profile.
import { readInvestorQuery } from '@papertrade/shared';
import { optionalAuth } from '../middleware/optionalAuth';
import type { RankingService } from '../services/RankingService';
import { BaseController } from './BaseController';

export class RankingController extends BaseController {
  constructor(private readonly rankings: RankingService) {
    super();
  }

  protected routes(): void {
    this.get('/trending', () => this.rankings.trending());

    this.get('/investors', optionalAuth, (req) =>
      this.rankings.investors(
        readInvestorQuery((name) => {
          const v = req.query[name];
          return typeof v === 'string' ? v : null;
        }),
        req.viewerId ?? null,
      ),
    );

    this.get('/investors/:id', optionalAuth, (req) => this.rankings.investor(req.params.id, req.viewerId ?? null));
  }
}
