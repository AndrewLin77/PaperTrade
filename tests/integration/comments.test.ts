// Comments (2.23–2.27) through CommentService, against the TEST database reset to test-size sample data.
// Skipped without TEST_DATABASE_URL. Never touches the development database.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { COMMENT_PAGE_SIZE, type CommentThreadView } from '../../shared/src/comments';
import { CommentRepository } from '../../server/src/repositories/CommentRepository';
import { LikeRepository } from '../../server/src/repositories/LikeRepository';
import { ListRepository } from '../../server/src/repositories/ListRepository';
import { CommentService, type TargetParam } from '../../server/src/services/CommentService';
import { ListService } from '../../server/src/services/ListService';
import { ResetSampleData } from '../../scripts/src/seed/ResetSampleData';
import { SampleDataGenerator } from '../../scripts/src/seed/SampleDataGenerator';
import { SizeProfile } from '../../scripts/src/seed/SizeProfile';
import { installInventedMarket } from '../fixtures/inventedMarket';
import { TestDatabase, testDatabaseUrl } from '../fixtures/testDatabase';

const url = testDatabaseUrl();

describe.skipIf(!url)('comments on the TEST database', () => {
  let db: TestDatabase;
  let comments: CommentService;
  let lists: ListService;
  let joe: number;
  let jane: number;
  const KO: TargetParam = { kind: 'stock', symbol: 'KO' };
  const reset = () => new ResetSampleData(new SampleDataGenerator(SizeProfile.TEST)).run(db);
  const all = async (sql: string, params?: unknown[]) => (await db.query(sql, params)).rows;
  const status = (p: Promise<unknown>) => p.then(() => 200, (e) => (e as { status?: number }).status ?? 500);
  /** Every thread on a target, page by page. */
  const everything = async (t: TargetParam, sort: 'newest' | 'most_liked', viewer: number | null) => {
    const threads: CommentThreadView[] = [];
    for (let page = 1; ; page++) {
      const p = await comments.page(t, sort, page, viewer);
      threads.push(...p.threads);
      if (page * p.pageSize >= p.threadTotal) return { threads, total: p.total, threadTotal: p.threadTotal };
    }
  };
  const publishedList = async (owner: number) => {
    const { id } = await lists.create(owner);
    const [{ id: sec }] = await all("SELECT id FROM securities WHERE symbol = 'AAPL'");
    await lists.publish(owner, id, { name: 'Test', description: '', items: [{ securityId: sec, rating: 'BUY', targetPrice: null, note: null }] });
    return id;
  };

  beforeAll(async () => {
    db = new TestDatabase(url);
    await installInventedMarket(db);
    await reset();
    const listRepo = new ListRepository(db);
    const likes = new LikeRepository(db);
    lists = new ListService(db, listRepo, likes);
    comments = new CommentService(db, new CommentRepository(db), likes, listRepo);
    [joe, jane] = (await all('SELECT id FROM users ORDER BY id LIMIT 2')).map((r) => r.id as number);
  }, 60_000);
  afterAll(async () => {
    if (!db) return;
    await reset();
    await db.close();
  }, 60_000);

  it('Post: appears at the top with author name and avatar, stored as plain text; blank and over-long are refused', async () => {
    const script = '<script>alert(1)</script> Owls are underrated.';
    const c = await comments.post(joe, KO, { body: `  ${script}  ` });
    expect(c).toMatchObject({ body: script, parentId: null, editedAt: null, likeCount: 0, liked: false });
    expect(c.author).toEqual({ id: joe, username: 'Joe Shmo', avatarVersion: expect.any(Number) });
    const first = (await comments.page(KO, 'newest', 1, null)).threads[0];
    expect(first.id).toBe(c.id);
    expect(JSON.stringify(first)).not.toMatch(/@(shmo|doe|example)\./); // no email addresses

    for (const body of ['', '   ', 'x'.repeat(1001), 42, undefined]) {
      expect(await status(comments.post(joe, KO, { body }))).toBe(400);
    }
    expect(await status(comments.post(joe, KO, { body: 'x'.repeat(1000) }))).toBe(200);
    expect(await status(comments.post(joe, { kind: 'stock', symbol: 'ZZZZZZ' }, { body: 'hi' }))).toBe(404);
  });

  it('Reply: one level only, oldest first, and only to a comment on the same page', async () => {
    const parent = await comments.post(joe, KO, { body: 'Thoughts?' });
    const a = await comments.post(jane, KO, { body: 'Agreed.', parentId: parent.id });
    const b = await comments.post(joe, KO, { body: 'Thanks.', parentId: parent.id });
    const thread = (await everything(KO, 'newest', null)).threads.find((t) => t.id === parent.id)!;
    expect(thread.replies.map((r) => r.id)).toEqual([a.id, b.id]);
    expect(thread.replies[0].parentId).toBe(parent.id);

    const nested = await comments.post(jane, KO, { body: 'deeper', parentId: a.id }).catch((e) => e);
    expect([nested.status, nested.code]).toEqual([400, 'NESTED_REPLY']);
    expect(await status(comments.post(jane, { kind: 'stock', symbol: 'AAPL' }, { body: 'wrong place', parentId: parent.id }))).toBe(400);
    expect(await status(comments.post(jane, KO, { body: 'x', parentId: 999_999_999 }))).toBe(400);
    expect(await status(comments.post(jane, KO, { body: 'x', parentId: 'abc' }))).toBe(400);
  });

  it('Edit: the author only, marked edited', async () => {
    const c = await comments.post(joe, KO, { body: 'Tpyo' });
    const fixed = await comments.edit(joe, c.id, { body: 'Typo' });
    expect(fixed.body).toBe('Typo');
    expect(fixed.editedAt).not.toBeNull();
    expect(await status(comments.edit(jane, c.id, { body: 'mine now' }))).toBe(403);
    expect(await status(comments.edit(joe, c.id, { body: ' ' }))).toBe(400);
    expect(await status(comments.edit(joe, 999_999_999, { body: 'x' }))).toBe(404);
    expect((await comments.page(KO, 'newest', 1, null)).threads.find((t) => t.id === c.id)?.body).toBe('Typo');
  });

  it('Delete: the author only; its replies go with it, and the list count follows', async () => {
    const listId = await publishedList(jane);
    const L: TargetParam = { kind: 'list', id: listId };
    const c = await comments.post(joe, L, { body: 'Nice list' });
    await comments.post(jane, L, { body: 'Thanks', parentId: c.id });
    await comments.post(jane, L, { body: 'Another' });
    const count = async () => (await all('SELECT comment_count FROM lists WHERE id = $1', [listId]))[0].comment_count;
    expect(await count()).toBe(3);
    expect((await comments.page(L, 'newest', 1, null)).total).toBe(3);

    expect(await status(comments.remove(jane, c.id))).toBe(403);
    await comments.remove(joe, c.id);
    expect(await count()).toBe(1);
    const left = await comments.page(L, 'newest', 1, null);
    expect([left.total, left.threadTotal, left.threads.map((t) => t.body)]).toEqual([1, 1, ['Another']]);
    expect(await status(comments.remove(joe, c.id))).toBe(404);
  });

  it('Like: counts once per user, unlike takes it back, Most liked puts it first', async () => {
    const c = await comments.post(jane, KO, { body: 'Like me' });
    expect(await comments.like(joe, c.id, true)).toEqual({ liked: true, likeCount: 1 });
    expect(await comments.like(joe, c.id, true)).toEqual({ liked: true, likeCount: 1 });
    expect(await comments.like(jane, c.id, true)).toEqual({ liked: true, likeCount: 2 });
    expect(await comments.like(joe, c.id, false)).toEqual({ liked: false, likeCount: 1 });
    expect((await comments.page(KO, 'newest', 1, jane)).threads.find((t) => t.id === c.id)?.liked).toBe(true);
    expect((await comments.page(KO, 'newest', 1, joe)).threads.find((t) => t.id === c.id)?.liked).toBe(false);
    expect(await status(comments.like(joe, 999_999_999, true))).toBe(404);

    // Give it the most likes on KO, then sort.
    const [{ max }] = await all("SELECT coalesce(max(like_count), 0) AS max FROM comments c JOIN securities s ON s.id = c.security_id WHERE s.symbol = 'KO'");
    const likers = (await all('SELECT id FROM users ORDER BY id LIMIT $1', [Number(max) + 2])).map((r) => r.id as number);
    for (const u of likers) await comments.like(u, c.id, true);
    const top = (await comments.page(KO, 'most_liked', 1, null)).threads[0];
    expect(top.id).toBe(c.id);
  });

  it('sorts hold across pages, and every count matches the rows', async () => {
    for (const sort of ['newest', 'most_liked'] as const) {
      const { threads, threadTotal } = await everything(KO, sort, null);
      expect(threads).toHaveLength(threadTotal);
      expect(new Set(threads.map((t) => t.id)).size).toBe(threadTotal);
      const key = (t: CommentThreadView) => (sort === 'newest' ? new Date(t.createdAt).getTime() : t.likeCount);
      expect(threads.every((t, i) => i === 0 || key(t) <= key(threads[i - 1]))).toBe(true);
      expect(threads.every((t) => t.replies.every((r, i) => i === 0 || r.createdAt >= t.replies[i - 1].createdAt))).toBe(true);
    }
    expect((await comments.page(KO, 'newest', 1, null)).threads.length).toBeLessThanOrEqual(COMMENT_PAGE_SIZE);
    const drift = await all(`
      SELECT c.id FROM comments c WHERE c.like_count <> (SELECT count(*) FROM comment_likes k WHERE k.comment_id = c.id)
      UNION ALL
      SELECT l.id FROM lists l WHERE l.comment_count <> (SELECT count(*) FROM comments c WHERE c.list_id = l.id)`);
    expect(drift).toEqual([]);
  });

  it("a draft's comments do not exist for anyone but its owner, and a draft can't be commented on", async () => {
    const { id: draft } = await lists.create(joe);
    expect(await status(comments.page({ kind: 'list', id: draft }, 'newest', 1, jane))).toBe(404);
    expect(await status(comments.page({ kind: 'list', id: draft }, 'newest', 1, null))).toBe(404);
    expect(await status(comments.post(jane, { kind: 'list', id: draft }, { body: 'hi' }))).toBe(404);
    expect(await status(comments.post(joe, { kind: 'list', id: draft }, { body: 'hi' }))).toBe(409);
    expect(await status(comments.page({ kind: 'list', id: null }, 'newest', 1, null))).toBe(404);
  });
});
