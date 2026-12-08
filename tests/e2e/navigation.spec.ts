// Navigation (spec 2.6): nav buttons, Back, reloads and deep links, and not-found feedback.
import { test, expect, login } from './helpers/test';

test('each nav button opens its screen and is highlighted', async ({ page }) => {
  await login(page);
  await page.goto('/markets');
  const nav = page.getByRole('navigation', { name: 'Main' });
  const screens: [string, RegExp, RegExp][] = [
    ['Trending', /\/trending$/, /^Trending$/],
    ['Lists', /\/lists$/, /Recommendation Lists$/],
    ['Investors', /\/investors$/, /Investors/],
    ['Portfolio', /\/portfolio$/, /^My Portfolio$/],
    ['Markets', /\/markets$/, /Markets/],
  ];
  for (const [label, url, heading] of screens) {
    await nav.getByRole('link', { name: label }).click();
    await expect(page).toHaveURL(url);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await expect(nav.locator('.nav-button.active')).toHaveText(label);
    await expect(nav.locator('.nav-button.active')).toHaveCount(1);
  }
});

test('Trending → a stock → Back returns to Trending', async ({ page }) => {
  await page.goto('/trending');
  const first = page.locator('.trending-table tbody tr').first().getByRole('link');
  const symbol = await first.innerText();
  await first.click();
  await expect(page).toHaveURL(new RegExp(`/stocks/${symbol}$`));
  await expect(page.getByRole('heading', { name: 'Statistics' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/trending$/);
  await expect(page.locator('.trending-table')).toBeVisible();
});

test('a reload or a typed address keeps the screen, its search and its page', async ({ page }) => {
  await login(page);
  for (const path of ['/stocks/AAPL', '/portfolio?page=2', '/lists?symbol=AAPL', '/investors?q=shmo']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    await page.reload();
    await expect(page, path).toHaveURL(new RegExp(path.replace(/[?]/g, '\\?') + '$'));
    await expect(page.getByRole('heading', { name: /not found/i })).toHaveCount(0);
  }
  await page.goto('/stocks/AAPL');
  await expect(page.locator('.stock')).toContainText('AAPL');
});

test('unknown addresses, stocks, lists and investors say they were not found', async ({ page }) => {
  const cases: [string, string][] = [
    ['/nope', 'Page not found'],
    ['/stocks/ZZZZ', 'Stock not found'],
    ['/lists/999999', 'List not found'],
    ['/lists/abc', 'List not found'],
    ['/investors/999999', 'Investor not found'],
  ];
  for (const [path, title] of cases) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }), path).toHaveText(title);
    await expect(page.getByRole('link', { name: 'Go to Markets' })).toBeVisible();
  }
  await page.getByRole('link', { name: 'Go to Markets' }).click();
  await expect(page).toHaveURL(/\/markets$/);
});
