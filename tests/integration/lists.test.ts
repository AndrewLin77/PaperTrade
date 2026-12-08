// Recommendation lists (2.14–2.21) through ListService, against the TEST database reset to test-size
// sample data. Skipped without TEST_DATABASE_URL. Never touches the development database.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EMPTY_LIST_QUERY, LIST_PAGE_SIZE, LIST_SORTS, type ListCardView, type ListQuery, type ListSort } from '../../shared/src/lists';
import { LikeRepository } from '../../server/src/repositories/LikeRepository';
import { ListRepository } from '../../server/src/repositories/ListRepository';
import { ListService } from '../../server/src/services/ListService';
import { ResetSampleData } from '../../scripts/src/seed/ResetSampleData';
import { SampleDataGenerator } from '../../scripts/src/seed/SampleDataGenerator';
import { SizeProfile } from '../../scripts/src/seed/SizeProfile';
import { installInventedMarket } from '../fixtures/inventedMarket';
import { TestDatabase, testDatabaseUrl } from '../fixtures/testDatabase';

const url = testDatabaseUrl();

describe.skipIf(!url)('lists on the TEST database', () => {
  let db: TestDatabase;
  let lists: ListService;
  let alice: number;
  let bob: number;
  const reset = () => new ResetSampleData(new SampleDataGenerator(SizeProfile.TEST)).run(db);
  const all = async (sql: string, params?: unknown[]) => (await db.query(sql, params)).rows;
  const sec = async (symbol: string) => (await all('SELECT id FROM securities WHERE symbol = $1', [symbol]))[0].id as number;
  const status = (p: Promise<unknown>) => p.then(() => 200, (e) => (e as { status?: number }).status ?? 500);
  const content = async (description: string, ...items: [string, string, number?][]) => ({
    name: '',
    description,
    items: await Promise.all(items.map(async ([symbol, rating, targetPrice]) =>
      ({ securityId: await sec(symbol), rating, targetPrice: targetPrice ?? null, note: null }))),
  });
  /** Every card for a query, page by page. */
  const everything = async (q: Partial<ListQuery>, viewer: number | null) => {
    const rows: ListCardView[] = [];
    for (let page = 1; ; page++) {
      const p = await lists.find({ ...EMPTY_LIST_QUERY, ...q, page }, viewer);
      rows.push(...p.rows);
      if (page * p.pageSize >= p.total) return { rows, total: p.total };
    }
  };

  beforeAll(async () => {
    db = new TestDatabase(url);
    await installInventedMarket(db);
    await reset();
    lists = new ListService(db, new ListRepository(db), new LikeRepository(db));
    [alice, bob] = (await all('SELECT id FROM users ORDER BY id LIMIT 2')).map((r) => r.id as number);
  }, 60_000);
  afterAll(async () => {
    if (!db) return;
    await reset();
    await db.close();
  }, 60_000);

  it('Create List makes an empty draft that only its owner can see', async () => {
    const { id } = await lists.create(alice);
    const mine = await lists.get(id, alice);
    expect(mine).toMatchObject({ id, publishedAt: null, description: '', itemCount: 0, items: [], liked: false });
    expect(mine.owner).toEqual({ id: alice, username: expect.any(String), avatarVersion: expect.any(Number) });
    expect(JSON.stringify(mine)).not.toContain('@'); // no email addresses
    expect(await status(lists.get(id, bob))).toBe(404);
    expect(await status(lists.get(id, null))).toBe(404);
    expect(await status(lists.get(null, alice))).toBe(404);
  });

  it('Save Draft replaces the whole content in order, and refuses invalid content without changing anything', async () => {
    const { id } = await lists.create(alice);
    await lists.save(alice, id, await content('  First take  ', ['AAPL', 'STRONG_BUY', 250], ['MSFT', 'HOLD'], ['AMD', 'SELL']));
    let d = await lists.get(id, alice);
    expect(d.description).toBe('First take');
    expect(d.items.map((i) => [i.symbol, i.rating, i.targetPrice])).toEqual([['AAPL', 'STRONG_BUY', 250], ['MSFT', 'HOLD', null], ['AMD', 'SELL', null]]);
    expect(d.itemCount).toBe(3);
    expect(d.symbols).toEqual(['AAPL', 'MSFT', 'AMD']);
    expect((await all('SELECT position FROM list_items WHERE list_id = $1 ORDER BY position', [id])).map((r) => r.position)).toEqual([1, 2, 3]);

    // Reordered and one removed, in one save.
    await lists.save(alice, id, await content('Second take', ['AMD', 'BUY'], ['AAPL', 'STRONG_BUY']));
    d = await lists.get(id, alice);
    expect(d.items.map((i) => i.symbol)).toEqual(['AMD', 'AAPL']);
    expect(d.itemCount).toBe(2);

    const bad = [
      await content('dup', ['AMD', 'BUY'], ['AMD', 'SELL']),
      await content('price', ['AMD', 'BUY', -5]),
      await content('x'.repeat(2001)),
      { description: '', items: [{ securityId: 999_999_999, rating: 'BUY', targetPrice: null, note: null }] },
      { description: '', items: [{ securityId: await sec('AMD'), rating: 'MEH' }] },
      { description: 5, items: [] },
      { description: '', items: 'AMD' },
    ];
    for (const body of bad) expect(await status(lists.save(alice, id, body))).toBe(400);
    expect((await lists.get(id, alice)).items.map((i) => i.symbol)).toEqual(['AMD', 'AAPL']);
  });

  it('a list may have a name: saved, shown as the title, searched, and kept by Copy', async () => {
    const { id } = await lists.create(alice);
    expect((await lists.get(id, alice)).name).toBe('');
    await lists.save(alice, id, { ...(await content('', ['AAPL', 'BUY'])), name: '  Zebra Picks  ' });
    expect((await lists.get(id, alice)).name).toBe('Zebra Picks');
    await lists.publish(alice, id, { ...(await content('', ['AAPL', 'BUY'])), name: 'Zebra Picks' });
    expect(await status(lists.save(alice, (await lists.create(alice)).id, { ...(await content('')), name: 'x'.repeat(101) }))).toBe(400);
    expect(await status(lists.save(alice, (await lists.create(alice)).id, { ...(await content('')), name: 5 }))).toBe(400);

    const found = await everything({ name: 'zebra' }, bob);
    expect(found.rows.map((r) => r.id)).toEqual([id]); // case-insensitive, any user's published list
    expect(found.rows[0].name).toBe('Zebra Picks');
    expect((await everything({ name: 'zebra', owner: 'no-such-owner' }, bob)).total).toBe(0); // ALL criteria
    expect((await lists.find({ ...EMPTY_LIST_QUERY, name: '%' }, null)).total).toBe(0);

    const copy = await lists.copy(bob, id);
    expect((await lists.get(copy.id, bob)).name).toBe('Zebra Picks');
  });

  it('Publish needs a stock, dates the list, and after that the list never changes', async () => {
    const { id } = await lists.create(alice);
    expect(await status(lists.publish(alice, id, await content('empty')))).toBe(400);
    expect((await lists.get(id, alice)).publishedAt).toBeNull(); // nothing was saved either

    await lists.publish(alice, id, await content('Go', ['NVDA', 'STRONG_BUY']));
    const d = await lists.get(id, null); // now everyone can see it
    expect(d.publishedAt).not.toBeNull();
    expect(d.items.map((i) => i.symbol)).toEqual(['NVDA']);

    expect(await status(lists.save(alice, id, await content('edit')))).toBe(409);
    expect(await status(lists.publish(alice, id, await content('again', ['AMD', 'BUY'])))).toBe(409);
    expect(await status(lists.addItem(alice, { listId: id, symbol: 'AMD', rating: 'BUY' }))).toBe(409);
    expect(await status(lists.save(bob, id, await content('x')))).toBe(409);
  });

  it("access: someone else's draft does not exist; someone else's published list is visible but not theirs", async () => {
    const draft = (await lists.create(alice)).id;
    const pub = (await lists.create(alice)).id;
    await lists.publish(alice, pub, await content('', ['AAPL', 'BUY']));

    expect(await status(lists.save(bob, draft, await content('mine now')))).toBe(404);
    expect(await status(lists.remove(bob, draft))).toBe(404);
    expect(await status(lists.copy(bob, draft))).toBe(404);
    expect(await status(lists.addItem(bob, { listId: draft, symbol: 'AMD', rating: 'BUY' }))).toBe(404);
    expect(await status(lists.remove(bob, pub))).toBe(403);
    expect(await status(lists.save(alice, 999_999_999, await content('')))).toBe(404);
    expect(await status(lists.get(pub, bob))).toBe(200);
  });

  it('Add to List appends to a draft or starts a new one, once per stock', async () => {
    const { listId } = await lists.addItem(alice, { listId: null, symbol: 'aapl', rating: 'BUY' });
    await lists.addItem(alice, { listId, symbol: 'MSFT', rating: 'STRONG_SELL' });
    const d = await lists.get(listId, alice);
    expect(d.publishedAt).toBeNull();
    expect(d.items.map((i) => [i.symbol, i.rating])).toEqual([['AAPL', 'BUY'], ['MSFT', 'STRONG_SELL']]);
    expect(d.itemCount).toBe(2);

    const dup = await lists.addItem(alice, { listId, symbol: 'AAPL', rating: 'SELL' }).catch((e) => e);
    expect([dup.status, dup.code]).toEqual([409, 'ALREADY_IN_LIST']);
    expect(await status(lists.addItem(alice, { listId, symbol: 'ZZZZZZ', rating: 'BUY' }))).toBe(404);
    expect(await status(lists.addItem(alice, { listId, symbol: 'AMD', rating: 'MEH' }))).toBe(400);

    const drafts = await lists.drafts(alice);
    expect(drafts[0].id).toBe(listId); // most recently saved first
    expect(drafts.every((x, i) => i === 0 || x.updatedAt <= drafts[i - 1].updatedAt)).toBe(true);
  });

  it('Copy makes a draft of your own with the same content, and remembers where it came from', async () => {
    const src = (await lists.create(alice)).id;
    await lists.publish(alice, src, await content('Original', ['AAPL', 'BUY', 300], ['AMD', 'HOLD']));
    const { id } = await lists.copy(bob, src);
    const copy = await lists.get(id, bob);
    expect(copy.owner.id).toBe(bob);
    expect(copy.publishedAt).toBeNull();
    expect(copy.description).toBe('Original');
    expect(copy.items.map((i) => [i.symbol, i.rating, i.targetPrice])).toEqual([['AAPL', 'BUY', 300], ['AMD', 'HOLD', null]]);
    expect(copy.copiedFrom).toEqual({ id: src, owner: expect.any(String) });

    // Deleting the original leaves the copy whole.
    await lists.remove(alice, src);
    expect(await status(lists.get(src, alice))).toBe(404);
    const after = await lists.get(id, bob);
    expect(after.copiedFrom).toBeNull();
    expect(after.items).toHaveLength(2);
  });

  it('Find Lists: guests see published lists; a user with no criteria sees their own; criteria all apply', async () => {
    const guest = await everything({}, null);
    const published = Number((await all('SELECT count(*) FROM lists WHERE published_at IS NOT NULL'))[0].count);
    expect(guest.total).toBe(published);
    expect(guest.rows.every((r) => r.publishedAt !== null)).toBe(true);

    const own = await everything({}, alice);
    expect(own.total).toBe(Number((await all('SELECT count(*) FROM lists WHERE owner_id = $1', [alice]))[0].count));
    expect(own.rows.every((r) => r.owner.id === alice)).toBe(true);

    const [{ username }] = await all('SELECT username FROM users WHERE id = $1', [bob]);
    const part = username.slice(1, 4).toUpperCase();
    const found = await everything({ owner: part, symbol: 'AAPL' }, alice);
    const expected = await all(
      `SELECT l.id FROM lists l JOIN users u ON u.id = l.owner_id
       WHERE u.username ILIKE $1 AND (l.published_at IS NOT NULL OR l.owner_id = $2)
         AND EXISTS (SELECT 1 FROM list_items i JOIN securities s ON s.id = i.security_id WHERE i.list_id = l.id AND s.symbol = 'AAPL')`,
      [`%${part}%`, alice]);
    expect(found.rows.map((r) => r.id).sort()).toEqual(expected.map((r) => r.id).sort());
    expect(found.rows.every((r) => r.publishedAt !== null || r.owner.id === alice)).toBe(true);

    // LIKE wildcards in the owner text are matched literally.
    expect((await lists.find({ ...EMPTY_LIST_QUERY, owner: '%' }, null)).total).toBe(0);
  });

  it('Find Lists orders correctly by each of the 10 sorting criteria, across every page', async () => {
    const time = (r: ListCardView) => new Date(r.publishedAt ?? r.updatedAt).getTime();
    const key: Record<ListSort, (r: ListCardView) => number | string> = {
      date_desc: time, date_asc: time,
      likes_desc: (r) => r.likeCount, likes_asc: (r) => r.likeCount,
      comments_desc: (r) => r.commentCount, comments_asc: (r) => r.commentCount,
      owner_asc: (r) => r.owner.username.toLowerCase(), owner_desc: (r) => r.owner.username.toLowerCase(),
      stocks_desc: (r) => r.itemCount, stocks_asc: (r) => r.itemCount,
    };
    expect(LIST_SORTS).toHaveLength(10);
    const total = (await lists.find(EMPTY_LIST_QUERY, null)).total;
    for (const { key: sort } of LIST_SORTS) {
      const { rows } = await everything({ sort }, null);
      const k = rows.map(key[sort]);
      const down = sort.endsWith('_desc');
      const bad = k.findIndex((v, i) => i > 0 && (down ? v > k[i - 1] : v < k[i - 1]));
      expect(bad, sort).toBe(-1);
      expect(rows.length, sort).toBe(total);
      expect(new Set(rows.map((r) => r.id)).size, sort).toBe(total); // none on two pages, none skipped
    }
    expect((await lists.find(EMPTY_LIST_QUERY, null)).rows).toHaveLength(LIST_PAGE_SIZE);
  });

  it('Like and Unlike keep the count right, and liking twice counts once', async () => {
    const id = (await lists.create(alice)).id;
    await lists.publish(alice, id, await content('', ['AAPL', 'BUY']));
    expect(await lists.like(bob, id, true)).toEqual({ liked: true, likeCount: 1 });
    expect(await lists.like(bob, id, true)).toEqual({ liked: true, likeCount: 1 });
    expect((await lists.get(id, bob)).liked).toBe(true);
    expect((await lists.get(id, alice)).liked).toBe(false);
    expect(await lists.like(alice, id, true)).toEqual({ liked: true, likeCount: 2 });
    expect(await lists.like(bob, id, false)).toEqual({ liked: false, likeCount: 1 });
    expect(await lists.like(bob, id, false)).toEqual({ liked: false, likeCount: 1 });

    const draft = (await lists.create(alice)).id;
    expect(await status(lists.like(alice, draft, true))).toBe(409);
    expect(await status(lists.like(bob, draft, true))).toBe(404);

    const drift = await all(`SELECT l.id FROM lists l
      WHERE l.like_count <> (SELECT count(*) FROM list_likes k WHERE k.list_id = l.id)
         OR l.item_count <> (SELECT count(*) FROM list_items i WHERE i.list_id = l.id)`);
    expect(drift).toEqual([]);
  });

  it('Delete removes the list with its items and likes', async () => {
    const id = (await lists.create(alice)).id;
    await lists.publish(alice, id, await content('', ['AAPL', 'BUY']));
    await lists.like(bob, id, true);
    await lists.remove(alice, id);
    expect(await status(lists.get(id, alice))).toBe(404);
    expect(await all('SELECT 1 FROM list_items WHERE list_id = $1 UNION ALL SELECT 1 FROM list_likes WHERE list_id = $1', [id])).toEqual([]);
    expect(await status(lists.remove(alice, id))).toBe(404);
  });
});
