// SampleDataGenerator — makeUsers, simulateTrading, makeLists, makeComments, makeLikes; bulk insert (spec 2.35).
//
// generate() is pure: the same seed, market data and "now" always give exactly the same rows, so two team
// members who run it get identical data apart from timestamps. run() refuses to touch a database that
// already has users, then saves everything with one multi-row INSERT per table and chunk.
import bcrypt from 'bcryptjs';
import type { Side } from '@papertrade/shared';
import type { Queryable } from '@papertrade/server/db/Database';
import { HistoricalPrices } from './HistoricalPrices';
import { FIRST_NAMES, LAST_NAMES, itemNote, listComment, listDescription, listName, replyComment, stockComment, username } from './sampleText';
import { SeededRandom, WeightedPicker, allocate } from './SeededRandom';
import { SimulatedAccount } from './SimulatedAccount';
import type { SampleCounts, SizeProfile } from './SizeProfile';

export const DEFAULT_SEED = 316;

/** The two accounts the spec names (2.35). */
export const SAMPLE_ACCOUNTS = [
  { email: 'joe@shmo.com', username: 'Joe Shmo', password: '12345678' },
  { email: 'jane@doe.com', username: 'Jane Doe', password: 'abcdefgh' },
] as const;

/** Every other sample user's password, so a developer can log in as anyone (their emails end in @example.com). */
export const SAMPLE_PASSWORD = 'papertrade';

/** A stock the sample users trade and rate, most popular (highest dollar volume) first. */
export interface UniverseStock {
  id: number;
  symbol: string;
  close: number;
}

export interface MarketData {
  stocks: UniverseStock[];
  prices: HistoricalPrices;
}

export interface UserRow { id: number; email: string; username: string; passwordHash: string; sharePortfolio: boolean; cash: number; createdAt: Date }
export interface ListRow {
  id: number; ownerId: number; name: string; description: string; publishedAt: Date | null; copiedFromId: number | null;
  createdAt: Date; updatedAt: Date; itemCount: number; likeCount: number; commentCount: number;
}
export interface ListItemRow { listId: number; securityId: number; position: number; rating: number; targetPrice: number | null; note: string | null }
export interface PositionRow { userId: number; securityId: number; shares: number; avgCost: number }
export interface TradeRow { id: number; userId: number; securityId: number; side: Side; shares: number; price: number; total: number; priceDate: string; executedAt: Date }
export interface CommentRow {
  id: number; authorId: number; securityId: number | null; listId: number | null; parentId: number | null;
  body: string; createdAt: Date; editedAt: Date | null; likeCount: number;
}
export interface LikeRow { targetId: number; userId: number; createdAt: Date }

export interface SampleData {
  users: UserRow[];
  lists: ListRow[];
  listItems: ListItemRow[];
  positions: PositionRow[];
  trades: TradeRow[];
  comments: CommentRow[];
  listLikes: LikeRow[];
  commentLikes: LikeRow[];
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// A trade placed between one close and the next fills at the first close (spec 2.37: "at the latest close").
// 21:00 UTC is after 16:00 in New York and 20:00 UTC is before it, in both standard and daylight time.
const afterClose = (iso: string): number => Date.parse(`${iso}T21:00:00Z`);
const beforeClose = (iso: string): number => Date.parse(`${iso}T20:00:00Z`);
const isoDate = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

const BCRYPT_ALPHABET = './ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

/** A bcrypt salt drawn from the seed, so the stored hashes are the same on every run. Cost 10, like the server. */
function seededSalt(rng: SeededRandom): string {
  let salt = '$2a$10$';
  for (let i = 0; i < 22; i++) salt += BCRYPT_ALPHABET[rng.int(0, 63)];
  return salt;
}

/** Initial opinion of a stock: Strong Buy 2 … Strong Sell −2, leaning bullish like real retail investors. */
const RATING_PICKER = new WeightedPicker([0.22, 0.36, 0.24, 0.12, 0.06]);
const initialRating = (rng: SeededRandom): number => 2 - RATING_PICKER.pick(rng);
const clampRating = (r: number): number => Math.max(-2, Math.min(2, r));

interface ItemSpec { securityId: number; rating: number; targetPrice: number | null; note: string | null }
interface ListSpec {
  owner: number; at: number; createdAt: number; draft: boolean; name: string; description: string; items: ItemSpec[];
  copiedFrom: ListSpec | null; weight: number; id: number; likeCount: number; commentCount: number;
}
interface CommentSpec {
  author: number; securityId: number | null; list: ListSpec | null; parent: CommentSpec | null; body: string;
  at: number; editedAt: number | null; weight: number; id: number; likeCount: number;
}

export class SampleDataGenerator {
  constructor(
    readonly profile: SizeProfile,
    readonly seed: number = DEFAULT_SEED,
    /** Recent activity is placed relative to this moment (spec 2.35). */
    readonly now: Date = new Date(),
  ) {}

  /** Stocks to trade and rate: S&P 500 members with prices, most traded first. */
  static async loadMarket(db: Queryable): Promise<MarketData> {
    const { rows: stocks } = await db.query<UniverseStock>(
      `SELECT s.id, s.symbol, sn.close
       FROM securities s JOIN security_snapshots sn ON sn.security_id = s.id
       WHERE s.type = 'stock' AND s.in_sp500 AND sn.close > 0
       ORDER BY sn.close * coalesce(sn.avg_volume_3m, sn.volume, 0) DESC, s.symbol`,
    );
    if (stocks.length < 5) {
      throw new Error('There is no market data to trade at. Run npm run import:universe, then npm run import:prices, first.');
    }
    return { stocks, prices: await HistoricalPrices.load(db, stocks.map((s) => s.id)) };
  }

  /** Refuses if there are users; otherwise generates and saves everything. Run it inside a transaction. */
  async run(db: Queryable): Promise<SampleCounts> {
    const { rows } = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM users');
    const n = rows[0].n;
    if (n > 0) {
      throw new Error(
        `There ${n === 1 ? 'is already 1 user' : `are already ${n} users`}, and sample data is only generated into a database with none. ` +
        'Run npm run reset to erase all users and generate it again.',
      );
    }
    const data = this.generate(await SampleDataGenerator.loadMarket(db));
    await SampleDataGenerator.save(db, data);
    return SampleDataGenerator.counts(data);
  }

  static counts(data: SampleData): SampleCounts {
    return {
      users: data.users.length,
      lists: data.lists.length,
      comments: data.comments.length,
      trades: data.trades.length,
      likes: data.listLikes.length + data.commentLikes.length,
    };
  }

  /** Builds every row in memory. Pure: the same seed, market and now always give the same result. */
  generate(market: MarketData): SampleData {
    const { stocks, prices } = market;
    if (prices.days.length < 2) throw new Error('At least two days of prices are needed to simulate trading.');
    const counts = this.profile.counts;
    const root = new SeededRandom(this.seed);
    const now = this.now.getTime();

    // Users. Activity follows a power law: a few users do far more than the rest (spec 2.35).
    const people = this.makeUsers(root.fork('users'));
    const n = people.length;
    const ranks = root.fork('ranks').shuffle(people.map((_, i) => i).slice(SAMPLE_ACCOUNTS.length));
    ranks.splice(Math.min(3, ranks.length), 0, 0); // Joe is among the most active, so his screens are full
    ranks.splice(Math.min(8, ranks.length), 0, 1); // Jane too, a little less
    const activity = new Array<number>(n);
    ranks.forEach((u, rank) => { activity[u] = 1 / (rank + 1) ** 0.7; });
    const userPicker = new WeightedPicker(activity);
    const stockRank = new Map(stocks.map((s, i) => [s.id, i]));
    const pickStock = (r: SeededRandom) => stocks[r.zipf(stocks.length, 1)];

    // Each user follows a handful of stocks, mostly popular ones; heavier users follow more.
    const maxActivity = Math.max(...activity);
    const tastes = people.map((_, u) => {
      const r = root.fork(`taste:${u}`);
      const want = Math.min(stocks.length, r.int(4, 8) + Math.round((12 * activity[u]) / maxActivity));
      const chosen = new Map<number, UniverseStock>();
      for (let tries = 0; chosen.size < want && tries < want * 20; tries++) {
        const s = pickStock(r);
        chosen.set(s.id, s);
      }
      return [...chosen.values()];
    });

    // Trades
    const tradeCounts = allocate(counts.trades, activity, counts.trades >= 3 * n ? 3 : 0);
    const accounts = people.map((_, u) => this.simulateTrading(root.fork(`trades:${u}`), tradeCounts[u], tastes[u], market, now));
    const trades: TradeRow[] = accounts
      .flatMap((a, u) => a.trades.map((t, seq) => ({ u, seq, t })))
      .sort((x, y) => x.t.at - y.t.at || x.u - y.u || x.seq - y.seq)
      .map(({ u, t }, i) => ({
        id: i + 1, userId: u + 1, securityId: t.securityId, side: t.side, shares: t.shares, price: t.price,
        total: t.total, priceDate: prices.days[t.day], executedAt: new Date(t.at),
      }));

    const lists = this.makeLists(root, people.length, activity, tastes, market, now);
    const published = lists.filter((l) => !l.draft);
    const comments = this.makeComments(root.fork('comments'), people, userPicker, pickStock, stockRank, published, market, now);
    const likeRng = root.fork('likes');
    const listLikeCount = published.length ? Math.round(counts.likes * 0.4) : 0;
    const listLikes = this.makeLikes(likeRng, listLikeCount, published, (l) => l.owner, (l) => l.at, userPicker, now);
    const commentLikes = this.makeLikes(likeRng, counts.likes - listLikeCount, comments, (c) => c.author, (c) => c.at, userPicker, now);

    // Each user joined a little before the first thing they did.
    const first = new Array<number>(n).fill(Infinity);
    const seen = (u: number, at: number) => { first[u] = Math.min(first[u], at); };
    trades.forEach((t) => seen(t.userId - 1, t.executedAt.getTime()));
    lists.forEach((l) => seen(l.owner, l.createdAt));
    comments.forEach((c) => seen(c.author, c.at));
    [...listLikes, ...commentLikes].forEach((l) => seen(l.userId - 1, l.createdAt.getTime()));
    const joinRng = root.fork('joined');
    const shareRng = root.fork('share');

    const data: SampleData = {
      users: people.map((p, u) => ({
        id: u + 1,
        email: p.email,
        username: p.username,
        passwordHash: p.passwordHash,
        sharePortfolio: u < SAMPLE_ACCOUNTS.length || shareRng.chance(0.88),
        cash: accounts[u].cash,
        createdAt: new Date(
          Number.isFinite(first[u]) ? first[u] - joinRng.between(HOUR, 30 * DAY) : now - joinRng.between(DAY, 300 * DAY),
        ),
      })),
      lists: lists.map((l) => ({
        id: l.id, ownerId: l.owner + 1, name: l.name, description: l.description,
        publishedAt: l.draft ? null : new Date(l.at), copiedFromId: l.copiedFrom?.id ?? null,
        createdAt: new Date(l.createdAt), updatedAt: new Date(l.at),
        itemCount: l.items.length, likeCount: l.likeCount, commentCount: l.commentCount,
      })),
      listItems: lists.flatMap((l) => l.items.map((it, i) => ({ listId: l.id, position: i + 1, ...it }))),
      positions: accounts.flatMap((a, u) =>
        [...a.positions].map(([securityId, h]) => ({ userId: u + 1, securityId, shares: h.shares, avgCost: h.avgCost }))),
      trades,
      comments: comments.map((c) => ({
        id: c.id, authorId: c.author + 1, securityId: c.securityId, listId: c.list?.id ?? null, parentId: c.parent?.id ?? null,
        body: c.body, createdAt: new Date(c.at), editedAt: c.editedAt === null ? null : new Date(c.editedAt), likeCount: c.likeCount,
      })),
      listLikes,
      commentLikes,
    };

    const made = SampleDataGenerator.counts(data);
    for (const key of Object.keys(counts) as (keyof SampleCounts)[]) {
      if (made[key] !== counts[key]) throw new Error(`Generated ${made[key]} ${key} instead of ${counts[key]}.`);
    }
    return data;
  }

  private makeUsers(r: SeededRandom): { email: string; username: string; passwordHash: string }[] {
    const sharedHash = bcrypt.hashSync(SAMPLE_PASSWORD, seededSalt(r));
    const users: { email: string; username: string; passwordHash: string }[] = SAMPLE_ACCOUNTS.map((a) => ({ email: a.email, username: a.username, passwordHash: bcrypt.hashSync(a.password, seededSalt(r)) }));
    for (let i = users.length; i < this.profile.counts.users; i++) {
      const first = r.pick(FIRST_NAMES);
      const last = r.pick(LAST_NAMES);
      users.push({
        email: `${first}.${last}.${i + 1}@example.com`.toLowerCase(),
        username: username(r, first, last),
        passwordHash: sharedHash,
      });
    }
    return users;
  }

  /** One user's trading history: `count` trades on random days, each obeying the trading rules. */
  private simulateTrading(r: SeededRandom, count: number, taste: UniverseStock[], market: MarketData, now: number): SimulatedAccount {
    const { days } = market.prices;
    const account = new SimulatedAccount();
    const start = r.int(0, Math.floor((days.length - 1) * 0.4)); // when they started trading
    const slots = Array.from({ length: count }, () => {
      const day = r.int(start, days.length - 1);
      const from = afterClose(days[day]);
      const to = day + 1 < days.length ? beforeClose(days[day + 1]) : Math.max(now, from + HOUR);
      return { day, at: Math.floor(from + r.next() * (to - from)) };
    }).sort((a, b) => a.at - b.at);

    for (const slot of slots) {
      if (!this.tradeOnce(r, account, slot.day, slot.at, taste, market)) {
        throw new Error(`No stock could be traded on ${days[slot.day]}; the price data looks incomplete.`);
      }
    }
    return account;
  }

  private tradeOnce(r: SeededRandom, account: SimulatedAccount, day: number, at: number, taste: UniverseStock[], { stocks, prices }: MarketData): boolean {
    const tryBuy = (): boolean => {
      for (let k = 0; k < 8; k++) {
        const s = r.chance(0.8) ? r.pick(taste) : stocks[r.zipf(stocks.length, 1)];
        const price = prices.close(s.id, day);
        if (price === null || price > account.cash) continue;
        const shares = Math.max(1, Math.floor((account.cash * r.between(0.03, 0.3)) / price));
        if (account.trade('buy', s.id, shares, price, day, at)) return true;
      }
      return false;
    };
    const trySell = (): boolean => {
      const held = [...account.positions.keys()];
      for (let k = 0; k < 4 && held.length > 0; k++) {
        const id = r.pick(held);
        const price = prices.close(id, day);
        if (price === null) continue;
        const have = account.holds(id);
        const shares = r.chance(0.35) ? have : Math.max(1, Math.floor(have * r.between(0.2, 0.8)));
        if (account.trade('sell', id, shares, price, day, at)) return true;
      }
      return false;
    };

    const n = account.positions.size;
    const buyChance = n === 0 ? 1 : n >= 20 ? 0.2 : account.cash > 30_000 ? 0.65 : account.cash > 5_000 ? 0.45 : 0.15;
    if (r.chance(buyChance) ? tryBuy() || trySell() : trySell() || tryBuy()) return true;

    // Last resort: one share of the cheapest stock priced that day.
    let cheapest: { id: number; price: number } | null = null;
    for (const s of stocks) {
      const price = prices.close(s.id, day);
      if (price !== null && (!cheapest || price < cheapest.price)) cheapest = { id: s.id, price };
    }
    return cheapest !== null && account.trade('buy', cheapest.id, 1, cheapest.price, day, at);
  }

  /**
   * Lists over the last profile.activityDays days. Each user rates stocks they follow, and their opinion of
   * a stock drifts from one list to the next, so many users have several lists that rate the same stocks
   * differently over time (spec 2.35). A few lists are copies of someone else's.
   */
  private makeLists(root: SeededRandom, n: number, activity: number[], tastes: UniverseStock[][], market: MarketData, now: number): ListSpec[] {
    const { stocks, prices } = market;
    const window = this.profile.activityDays * DAY;
    const listCounts = allocate(this.profile.counts.lists, activity.map((a) => a ** 0.8), activity.map((_, u) => (u === 0 ? 4 : u === 1 ? 3 : 0)));
    const bySymbol = new Map(stocks.map((s) => [s.symbol, s]));
    const lists: ListSpec[] = [];

    // Target prices start from the close the same time before the last price date as the list is before
    // now, so they don't depend on when the script runs (same seed and market → same data).
    const lastClose = afterClose(prices.days[prices.days.length - 1]);
    const target = (r: SeededRandom, securityId: number, rating: number, at: number): number | null => {
      if (!r.chance(0.6)) return null;
      const base = prices.closeOnOrBefore(securityId, isoDate(lastClose - (now - at))) ?? stocks.find((s) => s.id === securityId)!.close;
      const tp = Math.round(base * (1 + 0.08 * rating + 0.04 * r.normal()) * 100) / 100;
      return tp > 0 ? tp : null;
    };

    for (let u = 0; u < n; u++) {
      const m = listCounts[u];
      if (m === 0) continue;
      const r = root.fork(`lists:${u}`);
      const opinions = new Map<number, number>();
      // Its own fork, so names don't change any other generated value.
      const nameRng = root.fork(`names:${u}`);
      const usedNames = new Map<string, number>();
      let times = Array.from({ length: m }, () => now - window * r.next() ** 1.3).sort((a, b) => a - b);
      // Joe's latest published list is a week old and rates AAPL Strong Buy and AMD Buy (spec 2.22 scenario).
      const joeSpecial = u === 0 && bySymbol.has('AAPL') && bySymbol.has('AMD');
      if (joeSpecial) times = [...times.slice(0, -1).map((t) => Math.min(t, now - 8 * DAY)).sort((a, b) => a - b), now - 7 * DAY];

      times.forEach((at, k) => {
        const last = k === m - 1;
        const draft = !joeSpecial && last && r.chance(m >= 2 ? 0.25 : 0.05);
        const fixed = joeSpecial && last ? [{ id: bySymbol.get('AAPL')!.id, rating: 2 }, { id: bySymbol.get('AMD')!.id, rating: 1 }] : [];
        const size = Math.min(stocks.length, Math.max(fixed.length + 1, 1 + r.zipf(8, 0.3)));
        const chosen = new Set(fixed.map((f) => f.id));
        for (let tries = 0; chosen.size < size && tries < size * 20; tries++) {
          chosen.add((r.chance(0.85) ? r.pick(tastes[u]) : stocks[r.zipf(stocks.length, 1)]).id);
        }
        const items = [...chosen].map((securityId): ItemSpec => {
          const prev = opinions.get(securityId);
          const rating = fixed.find((f) => f.id === securityId)?.rating
            ?? (prev === undefined ? initialRating(r) : r.chance(0.45) ? clampRating(prev + (r.chance(0.5) ? 1 : -1)) : prev);
          if (!draft) opinions.set(securityId, rating);
          return { securityId, rating, targetPrice: target(r, securityId, rating, at), note: r.chance(0.35) ? itemNote(r, rating) : null };
        });
        lists.push({
          owner: u, at, draft, items, name: listName(nameRng, usedNames), description: listDescription(r), copiedFrom: null,
          createdAt: at - r.between(5 * MINUTE, (draft ? 5 : 2) * DAY),
          weight: activity[u] * Math.exp(0.8 * r.normal()), id: 0, likeCount: 0, commentCount: 0,
        });
      });
    }

    // About 4% of published lists start as a copy of an earlier list by someone else (spec 2.17).
    const copyRng = root.fork('copies');
    const published = lists.filter((l) => !l.draft);
    const sourcePicker = published.length ? new WeightedPicker(published.map((l) => l.weight)) : null;
    for (const list of published) {
      if (!sourcePicker || !copyRng.chance(0.04) || (list.owner === 0 && list.at >= now - 7 * DAY - MINUTE)) continue;
      for (let tries = 0; tries < 10; tries++) {
        const source = published[sourcePicker.pick(copyRng)];
        if (source.owner === list.owner || source.at >= list.createdAt || source.copiedFrom) continue;
        list.copiedFrom = source;
        list.name = source.name;
        list.items = source.items.map((it) => (copyRng.chance(0.3) ? { ...it, rating: clampRating(it.rating + (copyRng.chance(0.5) ? 1 : -1)) } : { ...it }));
        break;
      }
    }

    lists.sort((a, b) => a.createdAt - b.createdAt || a.owner - b.owner);
    lists.forEach((l, i) => { l.id = i + 1; });
    return lists;
  }

  /** 70% start a thread on a stock or a published list; the rest reply to one (one level of replies). */
  private makeComments(
    r: SeededRandom, people: { username: string }[], userPicker: WeightedPicker, pickStock: (r: SeededRandom) => UniverseStock,
    stockRank: Map<number, number>, published: ListSpec[], { stocks }: MarketData, now: number,
  ): CommentSpec[] {
    const total = this.profile.counts.comments;
    const window = this.profile.activityDays * DAY;
    const listPicker = published.length ? new WeightedPicker(published.map((l) => l.weight)) : null;
    const symbolOf = new Map(stocks.map((s) => [s.id, s.symbol]));
    const threads = new Map<string, CommentSpec[]>();
    const comments: CommentSpec[] = [];

    const pickTarget = (): { securityId: number | null; list: ListSpec | null } =>
      !listPicker || r.chance(0.55) ? { securityId: pickStock(r).id, list: null } : { securityId: null, list: published[listPicker.pick(r)] };
    const keyOf = (t: { securityId: number | null; list: ListSpec | null }) => (t.list ? `l${t.list.id}` : `s${t.securityId}`);

    const topCount = total === 0 ? 0 : Math.max(1, Math.round(total * 0.7));
    for (let i = 0; i < topCount; i++) {
      const author = userPicker.pick(r);
      const target = pickTarget();
      let at: number;
      let body: string;
      let weight: number;
      if (target.list) {
        const list = target.list;
        const item = r.pick(list.items);
        at = list.at + (now - list.at) * r.next() ** 1.5;
        body = listComment(r, people[list.owner].username, symbolOf.get(item.securityId)!, item.rating);
        weight = list.weight;
      } else {
        at = now - window * r.next() ** 1.6;
        body = stockComment(r, symbolOf.get(target.securityId!)!, initialRating(r));
        weight = 1 / (stockRank.get(target.securityId!)! + 1);
      }
      const c: CommentSpec = { author, ...target, parent: null, body, at, editedAt: null, weight: weight * Math.exp(0.7 * r.normal()), id: 0, likeCount: 0 };
      comments.push(c);
      const key = keyOf(target);
      threads.set(key, [...(threads.get(key) ?? []), c]);
    }

    const tops = [...comments];
    for (let i = topCount; i < total; i++) {
      const parent = r.pick(threads.get(keyOf(pickTarget())) ?? tops);
      let author = userPicker.pick(r);
      for (let tries = 0; author === parent.author && tries < 5; tries++) author = userPicker.pick(r);
      let at = parent.at + -Math.log(1 - r.next()) * 6 * HOUR;
      if (at > now) at = parent.at + (now - parent.at) * r.next();
      const symbol = parent.securityId !== null ? symbolOf.get(parent.securityId)! : symbolOf.get(r.pick(parent.list!.items).securityId)!;
      comments.push({
        author, securityId: parent.securityId, list: parent.list, parent, body: replyComment(r, symbol), at, editedAt: null,
        weight: parent.weight * 0.3 * Math.exp(0.7 * r.normal()), id: 0, likeCount: 0,
      });
    }

    for (const c of comments) {
      if (r.chance(0.04)) c.editedAt = Math.min(now, c.at + r.between(MINUTE, 90 * MINUTE));
      if (c.list) c.list.commentCount++;
    }
    comments.sort((a, b) => a.at - b.at); // stable: a parent always comes before its replies
    comments.forEach((c, i) => { c.id = i + 1; });
    return comments;
  }

  /** `count` distinct (target, user) likes, popular targets first; nobody likes their own list or comment. */
  private makeLikes<T extends { id: number; weight: number; likeCount: number }>(
    r: SeededRandom, count: number, targets: T[], ownerOf: (t: T) => number, timeOf: (t: T) => number,
    userPicker: WeightedPicker, now: number,
  ): LikeRow[] {
    if (count === 0) return [];
    const picker = new WeightedPicker(targets.map((t) => t.weight));
    const seen = new Set<number>();
    const likes: LikeRow[] = [];
    for (let attempts = 0; likes.length < count; attempts++) {
      if (attempts > count * 100 + 10_000) throw new Error(`Could not find ${count} distinct likes; there are too few users or targets.`);
      const t = targets[picker.pick(r)];
      const u = userPicker.pick(r);
      const key = t.id * userPicker.size + u;
      if (u === ownerOf(t) || seen.has(key)) continue;
      seen.add(key);
      t.likeCount++;
      const since = timeOf(t);
      likes.push({ targetId: t.id, userId: u + 1, createdAt: new Date(since + (now - since) * r.next() ** 2) });
    }
    return likes;
  }

  /** Bulk-inserts the generated rows with explicit ids, then moves each id sequence past them. */
  static async save(db: Queryable, d: SampleData): Promise<void> {
    const ts = (x: Date | null) => (x === null ? null : x.toISOString());
    await insertRows(db, 'users',
      [['id', 'int'], ['email', 'citext'], ['username', 'text'], ['password_hash', 'text'], ['share_portfolio', 'bool'], ['cash', 'numeric'], ['created_at', 'timestamptz'],
        ['is_demo', 'bool']],
      // Every sample user is a demo account: their passwords are published (read-only with DEMO_READ_ONLY).
      d.users.map((u) => [u.id, u.email, u.username, u.passwordHash, u.sharePortfolio, u.cash, ts(u.createdAt), true]));
    await insertRows(db, 'lists',
      [['id', 'int'], ['owner_id', 'int'], ['name', 'text'], ['description', 'text'], ['published_at', 'timestamptz'], ['copied_from_id', 'int'],
        ['created_at', 'timestamptz'], ['updated_at', 'timestamptz'], ['item_count', 'int'], ['like_count', 'int'], ['comment_count', 'int']],
      d.lists.map((l) => [l.id, l.ownerId, l.name, l.description, ts(l.publishedAt), l.copiedFromId, ts(l.createdAt), ts(l.updatedAt), l.itemCount, l.likeCount, l.commentCount]));
    await insertRows(db, 'list_items',
      [['list_id', 'int'], ['security_id', 'int'], ['position', 'int2'], ['rating', 'int2'], ['target_price', 'numeric'], ['note', 'text']],
      d.listItems.map((i) => [i.listId, i.securityId, i.position, i.rating, i.targetPrice, i.note]));
    await insertRows(db, 'positions',
      [['user_id', 'int'], ['security_id', 'int'], ['shares', 'int'], ['avg_cost', 'numeric']],
      d.positions.map((p) => [p.userId, p.securityId, p.shares, p.avgCost]));
    await insertRows(db, 'trades',
      [['id', 'int8'], ['user_id', 'int'], ['security_id', 'int'], ['side', 'trade_side'], ['shares', 'int'], ['price', 'numeric'],
        ['total', 'numeric'], ['price_date', 'date'], ['executed_at', 'timestamptz']],
      d.trades.map((t) => [t.id, t.userId, t.securityId, t.side, t.shares, t.price, t.total, t.priceDate, ts(t.executedAt)]));
    await insertRows(db, 'comments',
      [['id', 'int'], ['author_id', 'int'], ['security_id', 'int'], ['list_id', 'int'], ['parent_id', 'int'], ['body', 'text'],
        ['created_at', 'timestamptz'], ['edited_at', 'timestamptz'], ['like_count', 'int']],
      d.comments.map((c) => [c.id, c.authorId, c.securityId, c.listId, c.parentId, c.body, ts(c.createdAt), ts(c.editedAt), c.likeCount]));
    await insertRows(db, 'list_likes', [['list_id', 'int'], ['user_id', 'int'], ['created_at', 'timestamptz']],
      d.listLikes.map((l) => [l.targetId, l.userId, ts(l.createdAt)]));
    await insertRows(db, 'comment_likes', [['comment_id', 'int'], ['user_id', 'int'], ['created_at', 'timestamptz']],
      d.commentLikes.map((l) => [l.targetId, l.userId, ts(l.createdAt)]));

    for (const table of ['users', 'lists', 'comments', 'trades']) {
      await db.query(
        `SELECT setval(pg_get_serial_sequence('${table}', 'id'), coalesce((SELECT max(id) FROM ${table}), 0) + 1, false)`,
      );
    }
  }
}

/** INSERT … SELECT FROM unnest(arrays): one round trip per 5,000 rows instead of one per row. */
async function insertRows(db: Queryable, table: string, columns: [name: string, type: string][], rows: unknown[][], chunk = 5_000): Promise<void> {
  const names = columns.map(([name]) => name).join(', ');
  const arrays = columns.map(([, type], i) => `$${i + 1}::${type}[]`).join(', ');
  for (let start = 0; start < rows.length; start += chunk) {
    const part = rows.slice(start, start + chunk);
    await db.query(`INSERT INTO ${table} (${names}) SELECT * FROM unnest(${arrays})`, columns.map((_, i) => part.map((row) => row[i])));
  }
}
