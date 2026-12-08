// Comments (spec 2.23–2.27, Figures 3.8, 3.13): post, reply, edit, delete, sort, and more.
import { test, expect, login, otherUser, sql, num, JANE } from './helpers/test';
import type { Page } from '@playwright/test';

const heading = (page: Page) => page.locator('#comments-title', { hasText: /\(\d+\)/ });
const count = async (page: Page) => num(await heading(page).innerText());

test('a guest reads comments but cannot write, reply or like', async ({ page }) => {
  await page.goto('/stocks/AAPL');
  await expect(heading(page)).toHaveText(/^Comments \(\d+\)$/);
  await expect(page.getByText('to comment, reply or like.')).toBeVisible();
  await expect(page.locator('.comments textarea')).toHaveCount(0);
  await expect(page.locator('.comment-actions button')).toHaveCount(0);
  await expect(page.locator('.comments .sort-select option')).toHaveText(['Newest', 'Most liked']);
});

test('post, edit, reply, and delete with its reply', async ({ page, browser }) => {
  let dialogs = 0;
  page.on('dialog', (d) => { dialogs++; void d.dismiss(); });
  await login(page);
  await page.goto('/stocks/KO');
  const box = page.getByLabel('Add a comment');
  const post = page.getByRole('button', { name: 'Post' });
  const before = await count(page);
  await expect(post).toBeDisabled();
  await box.fill('x'.repeat(1001));
  await expect(page.getByText('A comment must be at most 1,000 characters.')).toBeVisible();
  await expect(post).toBeDisabled();

  await box.fill('<script>alert("x")</script> Owls are underrated.');
  await post.click();
  const mine = page.locator('.comment-thread').first();
  await expect(mine.locator('.comment-body').first()).toHaveText('<script>alert("x")</script> Owls are underrated.');
  await expect(mine.locator('.comment-head').first()).toContainText('Joe Shmo');
  await expect(heading(page)).toHaveText(`Comments (${before + 1})`);
  await expect(box).toHaveValue('');
  expect(dialogs).toBe(0);

  await mine.getByRole('button', { name: 'Edit' }).first().click();
  await mine.getByLabel('Edit your comment').fill('Owls are underrated, truly.');
  await mine.getByRole('button', { name: 'Cancel' }).click();
  await expect(mine.locator('.comment-body').first()).toContainText('Owls are underrated.');
  await mine.getByRole('button', { name: 'Edit' }).first().click();
  await mine.getByLabel('Edit your comment').fill('Owls are underrated, truly.');
  await mine.getByRole('button', { name: 'Save' }).click();
  await expect(mine.getByText('(edited)')).toBeVisible();
  await expect(mine.locator('.comment-body').first()).toHaveText('Owls are underrated, truly.');

  // Jane: no Edit/Delete on Joe's comment, and the API refuses; she replies.
  const jane = await otherUser(browser, JANE);
  await jane.goto('/stocks/KO');
  const thread = jane.locator('.comment-thread').filter({ hasText: 'Owls are underrated, truly.' });
  await expect(thread).toHaveCount(1);
  await expect(thread.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await expect(thread.getByRole('button', { name: 'Delete' })).toHaveCount(0);
  const [{ id }] = await sql("SELECT id FROM comments WHERE body = 'Owls are underrated, truly.'");
  expect((await jane.request.patch(`/api/comments/${id}`, { data: { body: 'hacked' } })).status()).toBe(403);
  expect((await jane.request.delete(`/api/comments/${id}`)).status()).toBe(403);
  await thread.getByRole('button', { name: 'Reply' }).click();
  await thread.getByLabel('Write a reply').fill('Agreed.');
  await thread.getByRole('button', { name: 'Reply', exact: true }).last().click();
  await expect(thread.locator('.comment-replies .comment')).toHaveCount(1);
  await expect(thread.locator('.comment-replies .comment').getByRole('button', { name: 'Reply' })).toHaveCount(0);
  await jane.context().close();

  // Joe deletes his comment; the reply goes too.
  await page.reload();
  const t = page.locator('.comment-thread').filter({ hasText: 'Owls are underrated, truly.' });
  const c0 = await count(page);
  await t.locator('.comment').first().getByRole('button', { name: 'Delete' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete Comment?' });
  await expect(dialog).toContainText('Its reply will be deleted too.');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(t).toHaveCount(1);
  await t.locator('.comment').first().getByRole('button', { name: 'Delete' }).click();
  await dialog.getByRole('button', { name: 'Delete Comment' }).click();
  await expect(t).toHaveCount(0);
  await expect(heading(page)).toHaveText(`Comments (${c0 - 2})`);
  expect(await sql('SELECT 1 FROM comments WHERE id = $1 OR parent_id = $1', [id])).toHaveLength(0);
});

test('Most liked orders threads by likes; Show more comments adds the next page', async ({ page }) => {
  await page.goto('/stocks/AAPL');
  await expect(heading(page)).toBeVisible();
  const shown = await page.locator('.comment-thread').count();
  const more = page.getByRole('button', { name: 'Show more comments' });
  if (await more.count()) {
    await more.click();
    await expect.poll(() => page.locator('.comment-thread').count()).toBeGreaterThan(shown);
  } else {
    expect(shown).toBeLessThanOrEqual(10);
  }
  await page.locator('.comments .sort-select select').selectOption('most_liked');
  await expect(page.locator('.comments [aria-busy="true"]')).toHaveCount(0);
  await expect.poll(async () => {
    const likes = (await page.locator('.comment-thread > .comment .comment-likes, .comment-thread > .comment .comment-actions').allInnerTexts()).map(num);
    return likes.every((v, i) => i === 0 || v <= likes[i - 1]);
  }).toBe(true);
});

test("a published list has comments; a draft has none; another's draft can't be commented on", async ({ page }) => {
  await login(page);
  const [{ id }] = await sql('SELECT id FROM lists WHERE published_at IS NOT NULL ORDER BY id LIMIT 1');
  await page.goto(`/lists/${id}`);
  await expect(heading(page)).toHaveText(/^Comments \(\d+\)$/);
  await page.getByLabel('Add a comment').fill('Nice list.');
  await page.getByRole('button', { name: 'Post' }).click();
  await expect(page.locator('.comment-thread').first()).toContainText('Nice list.');
  const [{ comment_count, actual }] = await sql(
    'SELECT comment_count, (SELECT count(*)::int FROM comments WHERE list_id = $1) AS actual FROM lists WHERE id = $1', [id]);
  expect(comment_count).toBe(actual);

  const [{ id: draft }] = await sql("SELECT id FROM lists WHERE published_at IS NULL AND owner_id <> (SELECT id FROM users WHERE email = 'joe@shmo.com') LIMIT 1")
    .then((r) => (r.length ? r : [{ id: 0 }]));
  if (draft) expect((await page.request.post(`/api/lists/${draft}/comments`, { data: { body: 'hi' } })).status()).toBe(404);
  const own = await (await page.request.post('/api/lists')).json();
  await page.goto(`/lists/${own.id}`);
  await expect(page.locator('.list-items-table, .empty-message').first()).toBeVisible();
  await expect(page.locator('#comments-title')).toHaveCount(0);
});
