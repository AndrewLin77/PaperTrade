// Stock screen (spec 2.10, Figure 3.8): every card, and sensible text when data is missing.
import { test, expect, login, sql } from './helpers/test';

test('AAPL shows statistics, returns, fundamentals and what lists say, with a link to those lists', async ({ page }) => {
  await login(page);
  await page.goto('/stocks/AAPL');
  for (const h of [/^Statistics$/, /^Returns$/, /^Fundamentals( \(FY \d{4}\))?$/, /^What \d+ lists? says?$/]) {
    await expect(page.getByRole('heading', { name: h })).toBeVisible();
  }
  // The invented test market has no annual reports; the card must say so rather than show blanks.
  const fundamentals = page.locator('section', { has: page.getByRole('heading', { name: /^Fundamentals/ }) });
  await expect(fundamentals).toContainText(/FY \d{4}|No annual report is available for AAPL\./);
  await expect(page.getByRole('button', { name: 'Trade' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add to List' })).toBeVisible();
  await page.getByRole('link', { name: 'See the lists' }).click();
  await expect(page).toHaveURL(/\/lists\?symbol=AAPL$/);
  await expect(page.locator('.list-card').first()).toBeVisible();
});

test('QQQ (an ETF) explains its missing fundamentals', async ({ page }) => {
  await page.goto('/stocks/QQQ');
  await expect(page.getByText('ETFs do not file annual reports, so there are no fundamentals to show.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Statistics' })).toBeVisible();
});

test('NOPX (never priced) says so, and cannot be traded', async ({ page }) => {
  await login(page);
  await page.goto('/stocks/NOPX');
  await expect(page.getByText('No prices have been imported for NOPX yet.')).toBeVisible();
  await expect(page.getByText('No price yet')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Trade' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add to List' })).toBeVisible();
});

test('no stock page ever shows NaN, undefined or null', async ({ page }) => {
  const symbols = (await sql<{ symbol: string }>('SELECT symbol FROM securities ORDER BY symbol')).map((r) => r.symbol);
  for (const symbol of symbols) {
    await page.goto(`/stocks/${symbol}`);
    await expect(page.getByRole('heading', { name: /^Statistics$/ }), symbol).toBeVisible();
    await expect(page.locator('.stock-grid'), symbol).not.toContainText(/NaN|undefined|null|Infinity/);
  }
});
