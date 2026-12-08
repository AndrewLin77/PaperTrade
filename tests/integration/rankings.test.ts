// Trending (2.22), Find Investors and the Leaderboard (2.28, 2.29), and the Investor profile (2.30),
// against the TEST database reset to test-size sample data with invented prices. Skipped without
// TEST_DATABASE_URL. Never touches the development database.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { INVESTOR_SORTS, type InvestorQuery, type InvestorRow } from '../../shared/src/rankings';
import { PortfolioRepository } from '../../server/src/repositories/PortfolioRepository';
import { RankingRepository } from '../../server/src/repositories/RankingRepository';
import { SecurityRepository } from '../../server/src/repositories/SecurityRepository';
import { RankingService } from '../../server/src/services/RankingService';
import { TradingService } from '../../server/src/services/TradingService';
import { ResetSampleData } from '../../scripts/src/seed/ResetSampleData';
import { SampleDataGenerator } from '../../scripts/src/seed/SampleDataGenerator';
import { SizeProfile } from '../../scripts/src/seed/SizeProfile';
import { installInventedMarket } from '../fixtures/inventedMarket';
import { TestDatabase, testDatabaseUrl } from '../fixtures/testDatabase';

const url = testDatabaseUrl();

describe.skipIf(!url)('rankings on the TEST database', () => {
  let db: TestDatabase;
  let repo: RankingRepository;
  let service: RankingService;
  let trading: TradingService;
  const reset = (profile = SizeProfile.TEST) => new ResetSampleData(new SampleDataGenerator(profile)).run(db);
  const all = async (sql: string, params?: unknown[]) => (await db.query(sql, params)).rows;
  const id = async (symbol: string) => (await all('SELECT id FROM securities WHERE symbol = $1', [symbol]))[0].id as number;
  const scoreOf = async (symbol: string) => (await repo.trending(1000)).find((r) => r.symbol === symbol)?.score ?? 0;
  /** Every investor, page by page, for one sort. */
  const everyone = async (sort: InvestorQuery['sort'], q = '') => {
    const rows: InvestorRow[] = [];
    for (let page = 1; ; page++) {
      const p = await service.investors({ q, sort, page }, null);
      rows.push(...p.rows);
      if (page * p.pageSize >= p.total) return rows;
    }
  };
  /** Publishes (or saves as a draft) a list for a user, as the List service will. */
  const publish = async (ownerId: number, items: [string, number][], draft = false) => {
    const [list] = await all(
      `INSERT INTO lists (owner_id, published_at) VALUES ($1, ${draft ? 'NULL' : 'now()'}) RETURNING id`, [ownerId]);
    for (const [i, [symbol, rating]] of items.entries()) {
      await db.query('INSERT INTO list_items (list_id, security_id, position, rating) VALUES ($1, $2, $3, $4)', [list.id, await id(symbol), i + 1, rating]);
    }
    return list.id as number;
  };

  beforeAll(async () => {
    db = new TestDatabase(url);
    await installInventedMarket(db);
    await reset();
    repo = new RankingRepository(db);
    trading = new TradingService(db, new PortfolioRepository(db));
    service = new RankingService(repo, trading, new SecurityRepository(db));
  }, 60_000);
  afterAll(async () => {
    if (!db) return;
    await reset(); // leave the sample data as it was
    await db.close();
  }, 60_000);

  it('trending matches a direct calculation of current opinions: top 25, ties by symbol, every column', async () => {
    const items = await all(`SELECT l.id, l.owner_id, l.published_at, s.symbol, li.rating
      FROM lists l JOIN list_items li ON li.list_id = l.id JOIN securities s ON s.id = li.security_id
      WHERE l.published_at IS NOT NULL ORDER BY l.published_at DESC, l.id DESC`);
    const current = new Map<string, { symbol: string; rating: number }>();
    for (const i of items) if (!current.has(`${i.owner_id}:${i.symbol}`)) current.set(`${i.owner_id}:${i.symbol}`, i);
    const bySymbol = new Map<string, { symbol: string; score: number; investors: number; bullish: number; bearish: number }>();
    for (const { symbol, rating } of current.values()) {
      const s = bySymbol.get(symbol) ?? { symbol, score: 0, investors: 0, bullish: 0, bearish: 0 };
      s.score += rating; s.investors++; if (rating > 0) s.bullish++; if (rating < 0) s.bearish++;
      bySymbol.set(symbol, s);
    }
    const expected = [...bySymbol.values()].sort((a, b) => b.score - a.score || (a.symbol < b.symbol ? -1 : 1)).slice(0, 25);

    const t = await service.trending();
    expect(t.rows).toHaveLength(Math.min(25, bySymbol.size));
    expect(t.rows.map(({ symbol, score, investors, bullish, bearish }) => ({ symbol, score, investors, bullish, bearish }))).toEqual(expected);
    expect(t.rows.map((r) => r.rank)).toEqual(t.rows.map((_, i) => i + 1));
    expect(t.asOf).toBe('2026-10-30');
    expect(t.rows.every((r) => typeof r.close === 'number' && typeof r.changePct === 'number')).toBe(true);
  });

  it('spec 2.22 scenario: Joe re-rates AMD Strong Buy (+1), AAPL keeps his Strong Buy; a draft does nothing; deleting reverts', async () => {
    const amd = await scoreOf('AMD');
    const aapl = await scoreOf('AAPL');
    const fresh = await publish(1, [['AMD', 2]]);
    expect(await scoreOf('AMD')).toBe(amd + 1);
    expect(await scoreOf('AAPL')).toBe(aapl);

    await publish(1, [['AMD', -2], ['AAPL', -2]], true); // draft
    expect([await scoreOf('AMD'), await scoreOf('AAPL')]).toEqual([amd + 1, aapl]);

    await db.query('DELETE FROM lists WHERE id = $1', [fresh]);
    expect(await scoreOf('AMD')).toBe(amd);
  });

  it('opens as the leaderboard: public investors by return with ranks 1, 2, 3…, then private ones as "Private"', async () => {
    const rows = await everyone('return_desc');
    const [{ n }] = await all('SELECT count(*)::int AS n FROM users');
    expect(rows).toHaveLength(n);
    const pub = rows.filter((r) => r.totalReturn !== undefined);
    const priv = rows.slice(pub.length);
    expect(priv.length).toBeGreaterThan(0); // the test sample has some private investors
    expect(priv.every((r) => r.totalReturn === undefined && r.rank === null)).toBe(true);
    expect(pub.map((r) => r.rank)).toEqual(pub.map((_, i) => i + 1));
    for (let i = 1; i < pub.length; i++) expect(pub[i - 1].totalReturn!).toBeGreaterThanOrEqual(pub[i].totalReturn!);
  });

  it('each return equals the investor’s own Portfolio Screen return', async () => {
    for (const r of (await everyone('return_desc')).filter((x) => x.totalReturn !== undefined)) {
      const p = await trading.portfolio(r.id, '2026-10-30');
      expect(r.totalReturn).toBeCloseTo(p.totalReturn, 12);
    }
  });

  it('all 6 sort options order everyone correctly', async () => {
    const key = (r: InvestorRow) => r.username.toLowerCase();
    for (const { key: sort } of INVESTOR_SORTS) {
      const rows = await everyone(sort);
      for (let i = 1; i < rows.length; i++) {
        const [a, b] = [rows[i - 1], rows[i]];
        if (sort === 'return_asc' && a.totalReturn !== undefined && b.totalReturn !== undefined) expect(a.totalReturn).toBeLessThanOrEqual(b.totalReturn);
        if (sort.startsWith('return')) expect(a.totalReturn === undefined && b.totalReturn !== undefined).toBe(false); // private last
        if (sort === 'lists_desc') expect(a.publishedLists).toBeGreaterThanOrEqual(b.publishedLists);
        if (sort === 'lists_asc') expect(a.publishedLists).toBeLessThanOrEqual(b.publishedLists);
        if (sort === 'name_asc') expect(key(a) <= key(b)).toBe(true);
        if (sort === 'name_desc') expect(key(a) >= key(b)).toBe(true);
      }
    }
  });

  it('finds investors by any part of their user name, any case; same-named users are all listed', async () => {
    expect((await everyone('return_desc', 'shmo')).map((r) => r.username)).toEqual(['Joe Shmo']);
    expect((await everyone('return_desc', 'SHMO')).map((r) => r.id)).toEqual([1]);
    expect(await everyone('return_desc', '%')).toEqual([]); // wildcards match themselves
    await db.query(`UPDATE users SET username = 'Sam Twin' WHERE id IN (5, 6)`);
    expect((await everyone('name_asc', 'twin')).map((r) => r.id)).toEqual([5, 6]);
  });

  it('no response contains an email address', async () => {
    const responses = [
      await service.trending(),
      ...(await Promise.all(INVESTOR_SORTS.map((s) => service.investors({ q: '', sort: s.key, page: 1 }, 1)))),
      await service.investors({ q: 'example', sort: 'return_desc', page: 1 }, null),
      ...(await Promise.all([1, 2, 3, 4].map((u) => service.investor(String(u), 2)))),
    ];
    for (const r of responses) expect(JSON.stringify(r)).not.toMatch(/@/);
  });

  it('a private investor’s profile has no return or holdings for others, but the owner sees theirs', async () => {
    await db.query('UPDATE users SET share_portfolio = false WHERE id = 2');
    const other = await service.investor('2', 1);
    for (const key of ['totalReturn', 'holdings', 'equity', 'cash', 'rank']) expect(key in other).toBe(false);
    const own = await service.investor('2', 2);
    expect(own).toMatchObject({ self: true, private: true, rank: null });
    expect(own.holdings).toBeInstanceOf(Array);
    expect((await service.investors({ q: 'jane doe', sort: 'return_desc', page: 1 }, 2)).viewer).toEqual({ id: 2, rank: null });
  });

  it('a profile lists only published lists, newest first, with their counts', async () => {
    const draft = await publish(1, [['KO', 1]], true);
    const p = await service.investor('1', 1);
    const [{ n }] = await all('SELECT count(*)::int AS n FROM lists WHERE owner_id = 1 AND published_at IS NOT NULL');
    expect(p.lists).toHaveLength(n);
    expect(p.lists.some((l) => l.id === draft)).toBe(false);
    const times = p.lists.map((l) => new Date(l.publishedAt).getTime());
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    const [db1] = await all(`SELECT like_count, comment_count, item_count FROM lists WHERE id = $1`, [p.lists[0].id]);
    expect([p.lists[0].likeCount, p.lists[0].commentCount, p.lists[0].itemCount]).toEqual([db1.like_count, db1.comment_count, db1.item_count]);
    expect(p).toMatchObject({ self: true, totalReturn: expect.any(Number), rank: expect.any(Number) });
  });

  it.skipIf(!process.env.SEED_FULL)('Trending and the leaderboard answer in under 1 second on the full sample data (SEED_FULL=1)', async () => {
    await reset(SizeProfile.FULL);
    for (const run of [() => service.trending(), () => service.investors({ q: '', sort: 'return_desc', page: 1 }, 1),
      () => service.investors({ q: '', sort: 'name_desc', page: 20 }, null), () => service.investor('1', null)]) {
      const started = performance.now();
      await run();
      expect(performance.now() - started).toBeLessThan(1000);
    }
  }, 120_000);
});
