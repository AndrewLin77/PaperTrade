// Generate Sample Data (2.35) and Reset Sample Data (2.36), design doc §6. The in-memory tests need no
// database; the rest run against TEST_DATABASE_URL only (with invented prices) and are skipped without it.
import bcrypt from 'bcryptjs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TradingRules, type Holding } from '../../shared/src/tradingRules';
import { ResetSampleData } from '../../scripts/src/seed/ResetSampleData';
import { SAMPLE_ACCOUNTS, SAMPLE_PASSWORD, SampleDataGenerator, type SampleData } from '../../scripts/src/seed/SampleDataGenerator';
import { SeededRandom, allocate } from '../../scripts/src/seed/SeededRandom';
import { SizeProfile } from '../../scripts/src/seed/SizeProfile';
import { installInventedMarket, inventedMarketData } from '../fixtures/inventedMarket';
import { TestDatabase, testDatabaseUrl } from '../fixtures/testDatabase';

const NOW = new Date('2026-11-02T15:00:00Z');
const market = inventedMarketData();
const generate = (seed = 316, now = NOW, profile = SizeProfile.TEST) => new SampleDataGenerator(profile, seed, now).generate(market);

/** Every row with each timestamp replaced by whether it is set: what must match "apart from timestamps". */
function withoutTimestamps(d: SampleData) {
  const strip = (row: object) =>
    Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v instanceof Date ? 'time' : v === null && /At$/.test(k) ? null : v]));
  return Object.fromEntries(Object.entries(d).map(([table, rows]) => [table, (rows as object[]).map(strip)]));
}

/** Replays one user's trades through the trading rules; throws if any trade breaks one. */
function replay(trades: { side: 'buy' | 'sell'; securityId: number; shares: number; price: number; total: number }[]) {
  let cash = 100_000;
  const positions = new Map<number, Holding>();
  for (const t of trades) {
    const r = TradingRules.fill({ side: t.side, shares: t.shares, price: t.price }, { cash, position: positions.get(t.securityId) ?? null });
    if (!r.ok) throw new Error(`trade broke a rule: ${r.code}`);
    expect(r.total).toBe(t.total);
    cash = r.cash;
    if (r.position) positions.set(t.securityId, r.position);
    else positions.delete(t.securityId);
  }
  return { cash, positions };
}

describe('SeededRandom and allocate', () => {
  it('repeats exactly for the same seed, and forks are independent', () => {
    const a = new SeededRandom(7);
    const b = new SeededRandom(7);
    expect(Array.from({ length: 5 }, () => a.next())).toEqual(Array.from({ length: 5 }, () => b.next()));
    expect(new SeededRandom(7).fork('x').next()).not.toBe(new SeededRandom(7).fork('y').next());
  });

  it('zipf makes the first items far more popular', () => {
    const r = new SeededRandom(1);
    const hits = new Array(100).fill(0);
    for (let i = 0; i < 20_000; i++) hits[r.zipf(100)]++;
    expect(hits[0]).toBeGreaterThan(10 * hits[50]);
  });

  it('allocate sums exactly to the total and respects minimums', () => {
    const counts = allocate(1000, [5, 3, 1, 0.5, 0.1], [0, 0, 0, 0, 50]);
    expect(counts.reduce((x, y) => x + y)).toBe(1000);
    expect(counts[4]).toBeGreaterThanOrEqual(50);
    expect(() => allocate(10, [1, 1], 6)).toThrow();
  });
});

describe('generate (in memory, invented prices)', () => {
  const data = generate();

  it('makes the configured counts at the test size', () => {
    expect(SampleDataGenerator.counts(data)).toEqual(SizeProfile.TEST.counts);
  });

  it('the same seed gives identical rows; a later run differs only in timestamps; another seed differs', () => {
    expect(generate()).toEqual(data);
    expect(withoutTimestamps(generate(316, new Date(NOW.getTime() + 5 * 86_400_000)))).toEqual(withoutTimestamps(data));
    expect(withoutTimestamps(generate(317))).not.toEqual(withoutTimestamps(data));
  });

  it('replaying every user’s trades reproduces their cash and positions exactly, and no trade breaks a rule', () => {
    const closes = new Map(market.prices.days.map((d, i) => [d, i]));
    for (const user of data.users) {
      const trades = data.trades.filter((t) => t.userId === user.id); // already in id = time order
      for (const t of trades) expect(t.price).toBe(market.prices.close(t.securityId, closes.get(t.priceDate)!));
      const { cash, positions } = replay(trades);
      expect(cash).toBe(user.cash);
      const stored = data.positions.filter((p) => p.userId === user.id);
      expect(new Map(stored.map((p) => [p.securityId, { shares: p.shares, avgCost: p.avgCost }]))).toEqual(positions);
    }
  });

  it('includes Joe and Jane with their passwords', () => {
    for (const [i, a] of SAMPLE_ACCOUNTS.entries()) {
      expect(data.users[i]).toMatchObject({ id: i + 1, email: a.email, username: a.username });
      expect(bcrypt.compareSync(a.password, data.users[i].passwordHash)).toBe(true);
    }
    expect(bcrypt.compareSync(SAMPLE_PASSWORD, data.users[5].passwordHash)).toBe(true);
    const joe = (t: { userId?: number; ownerId?: number; authorId?: number }) => (t.userId ?? t.ownerId ?? t.authorId) === 1;
    expect([data.trades, data.lists, data.positions].every((rows) => rows.some(joe))).toBe(true);
  });

  it('Joe’s latest published list is a week old and rates AAPL Strong Buy and AMD Buy', () => {
    const latest = data.lists.filter((l) => l.ownerId === 1 && l.publishedAt).sort((a, b) => +b.publishedAt! - +a.publishedAt!)[0];
    expect(NOW.getTime() - latest.publishedAt!.getTime()).toBe(7 * 86_400_000);
    const items = data.listItems.filter((i) => i.listId === latest.id);
    const id = (sym: string) => market.stocks.find((s) => s.symbol === sym)!.id;
    expect(items.find((i) => i.securityId === id('AAPL'))?.rating).toBe(2);
    expect(items.find((i) => i.securityId === id('AMD'))?.rating).toBe(1);
  });

  it('comments: one level of replies on the same target, never on drafts, never before what they answer', () => {
    const byId = new Map(data.comments.map((c) => [c.id, c]));
    const lists = new Map(data.lists.map((l) => [l.id, l]));
    for (const c of data.comments) {
      expect((c.securityId === null) !== (c.listId === null)).toBe(true);
      expect(c.createdAt.getTime()).toBeLessThanOrEqual(NOW.getTime());
      if (c.listId !== null) {
        const list = lists.get(c.listId)!;
        expect(list.publishedAt).not.toBeNull();
        expect(c.createdAt.getTime()).toBeGreaterThanOrEqual(list.publishedAt!.getTime());
      }
      if (c.parentId !== null) {
        const parent = byId.get(c.parentId)!;
        expect(parent.parentId).toBeNull();
        expect([parent.securityId, parent.listId]).toEqual([c.securityId, c.listId]);
        expect(c.id).toBeGreaterThan(parent.id);
        expect(c.createdAt.getTime()).toBeGreaterThanOrEqual(parent.createdAt.getTime());
      }
      if (c.body.length === 0 || c.body.length > 1000) throw new Error('bad body');
    }
  });

  it('likes are unique, never on your own list or comment, and the counters agree', () => {
    const owner = new Map(data.lists.map((l) => [l.id, l.ownerId]));
    const author = new Map(data.comments.map((c) => [c.id, c.authorId]));
    expect(new Set(data.listLikes.map((l) => `${l.targetId}:${l.userId}`)).size).toBe(data.listLikes.length);
    expect(new Set(data.commentLikes.map((l) => `${l.targetId}:${l.userId}`)).size).toBe(data.commentLikes.length);
    expect(data.listLikes.some((l) => owner.get(l.targetId) === l.userId)).toBe(false);
    expect(data.commentLikes.some((l) => author.get(l.targetId) === l.userId)).toBe(false);
    for (const l of data.lists) {
      expect(l.likeCount).toBe(data.listLikes.filter((x) => x.targetId === l.id).length);
      expect(l.commentCount).toBe(data.comments.filter((c) => c.listId === l.id).length);
      expect(l.itemCount).toBe(data.listItems.filter((i) => i.listId === l.id).length);
    }
    for (const c of data.comments) expect(c.likeCount).toBe(data.commentLikes.filter((x) => x.targetId === c.id).length);
  });

  it('popularity is skewed, and users re-rate the same stocks differently over time (full size)', () => {
    const full = generate(316, NOW, SizeProfile.FULL);
    expect(SampleDataGenerator.counts(full)).toEqual(SizeProfile.FULL.counts);
    const perUser = new Map<number, number>();
    full.trades.forEach((t) => perUser.set(t.userId, (perUser.get(t.userId) ?? 0) + 1));
    const sorted = [...perUser.values()].sort((a, b) => b - a);
    const top10pct = sorted.slice(0, 50).reduce((a, b) => a + b, 0);
    expect(top10pct / full.trades.length).toBeGreaterThan(0.3);
    const likes = full.lists.map((l) => l.likeCount).sort((a, b) => b - a);
    expect(likes[0]).toBeGreaterThan(10 * likes[Math.floor(likes.length / 2)]);

    // Users whose published lists rate some stock differently at different times.
    const published = new Map(full.lists.filter((l) => l.publishedAt).map((l) => [l.id, l.ownerId]));
    const ratings = new Map<string, Set<number>>();
    for (const i of full.listItems) {
      const ownerId = published.get(i.listId);
      if (ownerId === undefined) continue;
      const key = `${ownerId}:${i.securityId}`;
      ratings.set(key, (ratings.get(key) ?? new Set()).add(i.rating));
    }
    const changers = new Set([...ratings].filter(([, set]) => set.size > 1).map(([key]) => key.split(':')[0]));
    expect(changers.size).toBeGreaterThan(100);
    expect(full.lists.filter((l) => l.copiedFromId !== null).length).toBeGreaterThan(20);
    expect(full.lists.filter((l) => l.publishedAt === null).length).toBeGreaterThan(20);
  }, 60_000);
});

const url = testDatabaseUrl();

describe.skipIf(!url)('generate and reset in the TEST database', () => {
  let db: TestDatabase;
  const reset = (profile = SizeProfile.TEST, seed = 316) => new ResetSampleData(new SampleDataGenerator(profile, seed)).run(db);
  const all = async (sql: string) => (await db.query(sql)).rows;

  // Everything in the user tables except timestamps (and the session table, which reset empties).
  const userData = async () => ({
    users: await all('SELECT id, email, username, password_hash, share_portfolio, cash FROM users ORDER BY id'),
    lists: await all('SELECT id, owner_id, description, published_at IS NULL AS draft, copied_from_id, item_count, like_count, comment_count FROM lists ORDER BY id'),
    items: await all('SELECT * FROM list_items ORDER BY list_id, position'),
    positions: await all('SELECT * FROM positions ORDER BY user_id, security_id'),
    trades: await all('SELECT id, user_id, security_id, side, shares, price, total, price_date FROM trades ORDER BY id'),
    comments: await all('SELECT id, author_id, security_id, list_id, parent_id, body, edited_at IS NULL AS unedited, like_count FROM comments ORDER BY id'),
    listLikes: await all('SELECT list_id, user_id FROM list_likes ORDER BY list_id, user_id'),
    commentLikes: await all('SELECT comment_id, user_id FROM comment_likes ORDER BY comment_id, user_id'),
  });
  const marketData = async () => ({
    securities: await all('SELECT md5(string_agg(s::text, \'|\' ORDER BY id)) AS h FROM securities s'),
    prices: await all('SELECT count(*)::int AS n, md5(string_agg(d::text, \'|\' ORDER BY security_id, trade_date)) AS h FROM daily_prices d'),
    snapshots: await all('SELECT md5(string_agg(sn::text, \'|\' ORDER BY security_id)) AS h FROM security_snapshots sn'),
  });

  beforeAll(async () => {
    db = new TestDatabase(url);
    await installInventedMarket(db);
    await reset();
  }, 60_000);
  afterAll(() => db?.close());

  it('the test size produces the configured counts', async () => {
    const [c] = await all(`SELECT (SELECT count(*) FROM users)::int AS users, (SELECT count(*) FROM lists)::int AS lists,
      (SELECT count(*) FROM comments)::int AS comments, (SELECT count(*) FROM trades)::int AS trades,
      ((SELECT count(*) FROM list_likes) + (SELECT count(*) FROM comment_likes))::int AS likes`);
    expect(c).toEqual(SizeProfile.TEST.counts);
  });

  it('replaying every user’s stored trades reproduces their cash and positions, at real stored closes', async () => {
    const trades = await all(`SELECT user_id, security_id AS "securityId", side, shares, price, total FROM trades ORDER BY executed_at, id`);
    const users = await all('SELECT id, cash FROM users');
    const positions = await all('SELECT user_id, security_id, shares, avg_cost FROM positions');
    for (const u of users) {
      const { cash, positions: replayed } = replay(trades.filter((t) => t.user_id === u.id));
      expect(cash).toBe(u.cash);
      const stored = positions.filter((p) => p.user_id === u.id).map((p) => [p.security_id, { shares: p.shares, avgCost: p.avg_cost }] as const);
      expect(new Map(stored)).toEqual(replayed);
    }
    const [off] = await all(`SELECT count(*)::int AS n FROM trades t
      LEFT JOIN daily_prices d ON d.security_id = t.security_id AND d.trade_date = t.price_date
      WHERE d.close IS DISTINCT FROM t.price OR t.executed_at < (t.price_date + time '21:00') AT TIME ZONE 'UTC'`); // placed after that day's close
    expect(off.n).toBe(0);
  });

  it('stored counters agree with the rows they count', async () => {
    const [bad] = await all(`SELECT
      (SELECT count(*) FROM lists l WHERE item_count <> (SELECT count(*) FROM list_items i WHERE i.list_id = l.id)
         OR like_count <> (SELECT count(*) FROM list_likes k WHERE k.list_id = l.id)
         OR comment_count <> (SELECT count(*) FROM comments c WHERE c.list_id = l.id))::int AS lists,
      (SELECT count(*) FROM comments c WHERE like_count <> (SELECT count(*) FROM comment_likes k WHERE k.comment_id = c.id))::int AS comments`);
    expect(bad).toEqual({ lists: 0, comments: 0 });
  });

  it('every sample user is a demo account, since their passwords are public', async () => {
    const [d] = await all(`SELECT count(*) FILTER (WHERE NOT is_demo)::int AS real FROM users`);
    expect(d.real).toBe(0);
  });

  it('new rows get ids after the generated ones', async () => {
    const [u] = await all(`INSERT INTO users (email, username, password_hash) VALUES ('new@x.com', 'New', 'x') RETURNING id`);
    expect(u.id).toBe(SizeProfile.TEST.counts.users + 1);
    expect((await db.query('SELECT is_demo FROM users WHERE id = $1', [u.id])).rows[0].is_demo).toBe(false); // a registered account
    await db.query('DELETE FROM users WHERE id = $1', [u.id]);
  });

  it('the generator refuses to run when users already exist, and changes nothing', async () => {
    const before = await userData();
    await expect(db.transaction((tx) => new SampleDataGenerator(SizeProfile.TEST).run(tx))).rejects.toThrow(/already 30 users/);
    expect(await userData()).toEqual(before);
  });

  it('reset after a mess restores identical user data and leaves market tables untouched', async () => {
    const before = await userData();
    const market = await marketData();
    // Make a mess: a trade, a new user, a deleted list.
    await db.query(`UPDATE users SET cash = cash - 1 WHERE id = 1`);
    await db.query(`INSERT INTO users (email, username, password_hash) VALUES ('mess@x.com', 'Mess', 'x')`);
    await db.query('DELETE FROM lists WHERE id = 3');
    await reset();
    expect(await userData()).toEqual(before);
    expect(await marketData()).toEqual(market);
  }, 60_000);

  it('a failed reset rolls back and keeps the old data', async () => {
    const before = await userData();
    const broken = new SampleDataGenerator(SizeProfile.TEST);
    broken.generate = () => { throw new Error('boom'); };
    await expect(new ResetSampleData(broken).run(db)).rejects.toThrow('boom');
    expect(await userData()).toEqual(before);
  });

  it.skipIf(!process.env.SEED_FULL)('the full size finishes in under 90 seconds (SEED_FULL=1)', async () => {
    const started = Date.now();
    expect(await reset(SizeProfile.FULL)).toEqual(SizeProfile.FULL.counts);
    expect(Date.now() - started).toBeLessThan(90_000);
    await reset();
  }, 180_000);
});
