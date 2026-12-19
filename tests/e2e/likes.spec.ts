// Likes on lists and comments (spec 2.20, 2.27): once per user, undone by a second click, counted on the server.
import { test, expect, login, json, otherUser, sql, userId, num, JOE, JANE } from './helpers/test';

test('liking a list adds one, a second click takes it back, and the count is shared', async ({ page, browser }) => {
  await login(page);
  const joe = await userId(JOE.username);
  const [{ id }] = await sql(`
    SELECT l.id FROM lists l WHERE l.owner_id <> $1 AND l.published_at IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM list_likes k WHERE k.list_id = l.id AND k.user_id = $1) ORDER BY l.id LIMIT 1`, [joe]);
  await page.goto(`/lists/${id}`);
  const like = page.locator('.list-header-actions').getByRole('button', { name: /^Like/ });
  const before = num(await like.innerText());
  await expect(like).toHaveAttribute('aria-pressed', 'false');
  await like.click();
  const liked = page.locator('.list-header-actions').getByRole('button', { name: /^Liked/ });
  await expect(liked).toHaveText(`Liked (${before + 1})`);
  await expect(liked).toHaveAttribute('aria-pressed', 'true');

  // The same like twice through the API still counts once.
  expect((await json(await page.request.put(`/api/lists/${id}/like`))).likeCount).toBe(before + 1);
  const jane = await otherUser(browser, JANE);
  await jane.goto(`/lists/${id}`);
  await expect(jane.locator('.list-header-actions').getByRole('button', { name: /^Like/ })).toHaveText(`Like (${before + 1})`);
  await jane.context().close();

  await liked.click();
  await expect(like).toHaveText(`Like (${before})`);
  const [{ like_count, actual }] = await sql(
    'SELECT like_count, (SELECT count(*)::int FROM list_likes WHERE list_id = $1) AS actual FROM lists WHERE id = $1', [id]);
  expect(like_count).toBe(before);
  expect(actual).toBe(before);
});

test('Lists sorted by likes move when a list is liked', async ({ page, browser }) => {
  // Every other sample user likes Jane's least-liked list, so it rises to the top.
  const jane = await userId(JANE.username);
  const [{ id }] = await sql('SELECT id FROM lists WHERE owner_id = $1 AND published_at IS NOT NULL ORDER BY like_count, id LIMIT 1', [jane]);
  const [{ max }] = await sql('SELECT max(like_count)::int AS max FROM lists WHERE published_at IS NOT NULL');
  const likers = await sql<{ email: string }>("SELECT email FROM users WHERE id <> $1 AND email NOT IN ('joe@shmo.com') ORDER BY id LIMIT $2", [jane, max + 1]);
  expect(likers.length).toBe(max + 1);
  for (const { email } of likers) {
    const p = await otherUser(browser, { email, password: 'papertrade' });
    expect((await p.request.put(`/api/lists/${id}/like`)).ok()).toBe(true);
    await p.context().close();
  }
  await page.goto('/lists?sort=likes_desc');
  await expect(page.locator('.list-card').first().locator('.list-card-title a')).toHaveAttribute('href', `/lists/${id}`);
});

test('liking a comment counts once and is undone by a second click', async ({ page }) => {
  await login(page);
  await page.goto('/stocks/KO');
  const first = page.locator('.comment-thread').first().locator('.comment').first();
  await first.waitFor();
  const like = first.locator('.comment-actions button').first();
  const before = num(await like.innerText());
  const wasLiked = (await like.getAttribute('aria-pressed')) === 'true';
  await like.click();
  await expect(like).toHaveText(new RegExp(`\\(${before + (wasLiked ? -1 : 1)}\\)`));
  await expect(like).toHaveAttribute('aria-pressed', String(!wasLiked));
  await like.click();
  await expect(like).toHaveText(new RegExp(`\\(${before}\\)`));
  const drift = await sql('SELECT id FROM comments c WHERE like_count <> (SELECT count(*) FROM comment_likes k WHERE k.comment_id = c.id)');
  expect(drift).toEqual([]);
});
