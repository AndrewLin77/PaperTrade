// RankingService — trending, leaderboard, investor profile (spec 2.22, 2.28–2.31).
// Privacy lives here: for an investor who does not share their portfolio, the return, rank and
// holdings are left out of the response entirely, unless the viewer is that investor.
import {
  INVESTOR_PAGE_SIZE,
  TRENDING_SIZE,
  TradingRules,
  type InvestorPage,
  type InvestorProfile,
  type InvestorQuery,
  type InvestorRow,
  type Trending,
} from '@papertrade/shared';
import { NotFoundError } from '../errors/AppError';
import type { BoardRow, RankingRepository } from '../repositories/RankingRepository';
import type { SecurityRepository } from '../repositories/SecurityRepository';
import type { TradingService } from './TradingService';

const notFound = () => new NotFoundError('INVESTOR_NOT_FOUND', 'There is no such investor.');

export class RankingService {
  constructor(
    private readonly rankings: RankingRepository,
    private readonly trading: Pick<TradingService, 'portfolio'>,
    private readonly securities: Pick<SecurityRepository, 'latestDate'>,
  ) {}

  async trending(): Promise<Trending> {
    const [asOf, rows] = await Promise.all([this.securities.latestDate(), this.rankings.trending(TRENDING_SIZE)]);
    return { asOf, computedAt: new Date().toISOString(), rows: rows.map((r, i) => ({ rank: i + 1, ...r })) };
  }

  /** A leaderboard row as others see it: "Private" investors get no return and no rank. */
  static toRow(r: BoardRow): InvestorRow {
    const row: InvestorRow = {
      id: r.id,
      username: r.username,
      avatarVersion: r.avatarVersion,
      rank: r.sharePortfolio ? r.place : null,
      publishedLists: r.publishedLists,
    };
    if (r.sharePortfolio) row.totalReturn = TradingRules.totalReturn(r.equity);
    return row;
  }

  async investors(query: InvestorQuery, viewerId: number | null): Promise<InvestorPage> {
    const [{ rows, total }, investors, me] = await Promise.all([
      this.rankings.investors(query.q, query.sort, query.page, INVESTOR_PAGE_SIZE),
      this.rankings.investorCount(),
      viewerId === null ? null : this.rankings.boardRow(viewerId),
    ]);
    const page: InvestorPage = { rows: rows.map(RankingService.toRow), total, page: query.page, pageSize: INVESTOR_PAGE_SIZE, investors };
    if (me) page.viewer = { id: me.id, rank: me.sharePortfolio ? me.place : null };
    return page;
  }

  async investor(idParam: string, viewerId: number | null): Promise<InvestorProfile> {
    const id = /^\d{1,9}$/.test(idParam) ? Number(idParam) : null;
    if (id === null) throw notFound();
    const user = await this.rankings.investor(id);
    if (!user) throw notFound();

    const self = viewerId === id;
    const [lists, investors] = await Promise.all([this.rankings.publishedLists(id), this.rankings.investorCount()]);
    const profile: InvestorProfile = {
      id: user.id,
      username: user.username,
      avatarVersion: user.avatarVersion,
      private: !user.sharePortfolio,
      self,
      investors,
      lists,
    };
    // Not shared and not the owner: the server does not even look the portfolio up.
    if (!user.sharePortfolio && !self) return profile;

    const asOf = await this.securities.latestDate();
    const [portfolio, board] = await Promise.all([this.trading.portfolio(id, asOf), this.rankings.boardRow(id)]);
    return {
      ...profile,
      asOf: portfolio.asOf,
      rank: user.sharePortfolio ? board?.place ?? null : null,
      totalReturn: portfolio.totalReturn,
      equity: portfolio.equity,
      cash: portfolio.cash,
      holdingsValue: portfolio.holdingsValue,
      holdings: [...portfolio.positions].sort((a, b) => b.value - a.value || a.symbol.localeCompare(b.symbol)),
    };
  }
}
