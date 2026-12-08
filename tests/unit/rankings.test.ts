import { describe, expect, it, vi } from 'vitest';
import { EMPTY_INVESTOR_QUERY, investorQueryString, readInvestorQuery } from '../../shared/src/rankings';
import { RankingService } from '../../server/src/services/RankingService';
import type { BoardRow } from '../../server/src/repositories/RankingRepository';
import { ordinal } from '../../client/src/lib/format';

const board = (over: Partial<BoardRow>): BoardRow => ({
  id: 1, username: 'Joe Shmo', avatarVersion: 0, sharePortfolio: true, equity: 112_500, publishedLists: 3, place: 4, ...over,
});

function setup(sharePortfolio: boolean) {
  const repo = {
    investor: vi.fn(async (id: number) => (id === 2 ? { id: 2, username: 'Jane Doe', avatarVersion: 1, sharePortfolio } : null)),
    publishedLists: vi.fn(async () => []),
    investorCount: vi.fn(async () => 500),
    boardRow: vi.fn(async (id: number) => board({ id, sharePortfolio, place: 20 })),
  };
  const trading = {
    portfolio: vi.fn(async () => ({ asOf: '2026-10-30', cash: 50_000, holdingsValue: 60_000, equity: 110_000, totalReturn: 0.1, positions: [] })),
  };
  const service = new RankingService(repo as any, trading, { latestDate: async () => '2026-10-30' });
  return { service, trading };
}

describe('Investors query', () => {
  it('round-trips through the URL and ignores anything unknown', () => {
    const q = { q: 'shmo', sort: 'lists_desc' as const, page: 3 };
    const qs = investorQueryString(q);
    expect(qs).toBe('?q=shmo&sort=lists_desc&page=3');
    expect(readInvestorQuery((n) => new URLSearchParams(qs).get(n))).toEqual(q);
    expect(investorQueryString(EMPTY_INVESTOR_QUERY)).toBe('');
    expect(readInvestorQuery((n) => ({ sort: 'email_asc', page: '-2', q: 'x'.repeat(99) } as Record<string, string>)[n] ?? null))
      .toEqual({ q: 'x'.repeat(40), sort: 'return_desc', page: 1 });
  });
});

describe('RankingService privacy', () => {
  it('a private leaderboard row has no return and no rank', () => {
    expect(RankingService.toRow(board({}))).toMatchObject({ rank: 4, totalReturn: 0.125 });
    const row = RankingService.toRow(board({ sharePortfolio: false }));
    expect(row.rank).toBeNull();
    expect('totalReturn' in row).toBe(false);
  });

  it('a private profile sends no return, rank or holdings to others, and never looks them up', async () => {
    const { service, trading } = setup(false);
    const p = await service.investor('2', 1);
    for (const key of ['totalReturn', 'holdings', 'equity', 'cash', 'rank', 'holdingsValue']) expect(key in p).toBe(false);
    expect(p).toMatchObject({ private: true, self: false });
    expect(trading.portfolio).not.toHaveBeenCalled();
  });

  it('the investor always sees their own portfolio, even when private', async () => {
    const { service } = setup(false);
    expect(await service.investor('2', 2)).toMatchObject({ self: true, private: true, totalReturn: 0.1, holdings: [], rank: null });
  });

  it('a shared profile shows return, rank and holdings to guests', async () => {
    const { service } = setup(true);
    expect(await service.investor('2', null)).toMatchObject({ self: false, private: false, totalReturn: 0.1, rank: 20, investors: 500 });
  });

  it('unknown or malformed ids are 404', async () => {
    const { service } = setup(true);
    for (const id of ['99', 'abc', '1e3', '-1', '']) await expect(service.investor(id, null)).rejects.toMatchObject({ status: 404 });
  });
});

describe('ordinal', () => {
  it('uses the right suffix', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 20, 21, 22, 101, 111, 1002].map(ordinal)).toEqual(
      ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '20th', '21st', '22nd', '101st', '111th', '1,002nd'],
    );
  });
});
