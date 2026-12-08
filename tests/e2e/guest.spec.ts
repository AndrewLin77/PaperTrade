// Guests (spec 2.5): they can look at everything public, but cannot trade, list, comment or like.
import { test, expect, json } from './helpers/test';

test('Continue as Guest opens Markets, without the Portfolio button', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Continue as Guest' }).click();
  await expect(page).toHaveURL(/\/markets$/);
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link')).toHaveText(['Markets', 'Trending', 'Lists', 'Investors']);
  await page.getByRole('button', { name: 'Account menu' }).click();
  await expect(page.getByRole('menuitem')).toHaveText(['Log In', 'Create Account']);
});

test('no Trade, Add to List, Create List, Post or Like controls', async ({ page }) => {
  await page.goto('/stocks/AAPL');
  await expect(page.getByRole('heading', { name: 'Statistics' })).toBeVisible();
  await page.locator('.comment-thread, .comments .empty-message').first().waitFor();
  await expect(page.getByRole('button', { name: 'Trade' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add to List' })).toHaveCount(0);
  await expect(page.locator('.comments textarea')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Post' })).toHaveCount(0);
  await expect(page.locator('.comment-actions button')).toHaveCount(0);
  await expect(page.getByText('to comment, reply or like.')).toBeVisible();

  await page.goto('/lists');
  await page.locator('.list-card').first().waitFor();
  await expect(page.getByRole('button', { name: 'Create List' })).toHaveCount(0);
  await page.locator('.list-card-title a').first().click();
  await page.locator('.list-items-table').waitFor();
  await expect(page.getByRole('button', { name: /^Like/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Copy' })).toHaveCount(0);
});

test('private screens send a guest to Log In', async ({ page }) => {
  for (const path of ['/portfolio', '/account']) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/login$/);
  }
});

test('the API refuses a guest everything that needs an account', async ({ page }) => {
  const list = (await json(await page.request.get('/api/lists'))).rows[0];
  const calls = [
    page.request.get('/api/portfolio'),
    page.request.post('/api/portfolio/orders', { data: { symbol: 'KO', side: 'buy', shares: 1 } }),
    page.request.post('/api/lists'),
    page.request.put(`/api/lists/${list.id}/like`),
    page.request.post('/api/stocks/KO/comments', { data: { body: 'hi' } }),
    page.request.patch('/api/account', { multipart: { username: 'x' } }),
  ];
  for (const res of await Promise.all(calls)) expect(res.status(), res.url()).toBe(401);
});
