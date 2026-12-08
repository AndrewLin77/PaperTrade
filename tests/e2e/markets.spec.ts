// Markets (spec 2.7–2.9, Figures 3.6, 3.7): the overview, Find Stocks, and server-side sorting and paging.
import { STOCK_PAGE_SIZE, STOCK_SORTS, type StockRow, type StockSort } from '../../shared/src/market';
import { rebuildSnapshots } from '../../server/src/db/snapshots';
import { TestDatabase } from '../fixtures/testDatabase';
import { test, expect, json, sql } from './helpers/test';
import type { APIRequestContext } from '@playwright/test';

/** Every row of a search, page by page, checking that no response holds more than one page. */
async function everyRow(request: APIRequestContext, params: string): Promise<{ rows: StockRow[]; total: number }> {
  const rows: StockRow[] = [];
  for (let page = 1; ; page++) {
    const p = await json(await request.get(`/api/stocks?${params}&page=${page}`));
    expect(p.rows.length).toBeLessThanOrEqual(STOCK_PAGE_SIZE);
    rows.push(...p.rows);
    if (page * p.pageSize >= p.total) return { rows, total: p.total };
  }
}

test('the overview shows the date, index cards, sectors and movers; a loser opens its Stock screen', async ({ page }) => {
  await page.goto('/markets');
  await expect(page.locator('.page-head')).toContainText(/Closing prices for \w+ \d+, \d{4}/);
  for (const label of ['S&P 500', 'Dow 30', 'NASDAQ']) {
    const card = page.getByRole('region', { name: label, exact: true });
    await expect(card.locator('.index-card-counts'), label).toHaveText(/^\d+ up, \d+ down today$/);
    await expect(card.locator('.index-card-note')).toContainText(/Equal-weight average of \d+ members\./);
  }
  await expect(page.locator('.overview-grid')).toContainText('Information Technology');
  await expect(page.getByRole('heading', { name: 'Top gainers (S&P 500)' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Most active' })).toBeVisible();

  const losers = page.locator('section', { has: page.getByRole('heading', { name: 'Top losers (S&P 500)' }) });
  const loser = losers.getByRole('link').first();
  const symbol = await loser.innerText();
  await loser.click();
  await expect(page).toHaveURL(new RegExp(`/stocks/${symbol}$`));
  await expect(page.locator('.stock')).toContainText(symbol);
  await expect(page.locator('body')).not.toContainText(/NaN|undefined/);
});

test('with no prices, the overview explains why instead of showing empty cards', async ({ page }) => {
  await sql('DELETE FROM security_snapshots');
  try {
    await page.goto('/markets');
    await expect(page.getByRole('heading', { name: 'No closing prices yet' })).toBeVisible();
    await expect(page.locator('.index-card')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText(/NaN|undefined/);
  } finally {
    const db = new TestDatabase();
    await rebuildSnapshots(db.pool).finally(() => db.close()); // the market is not part of the per-test reset
  }
});

test('Find: S&P 500 + Information Technology + at most $500, by ENTER; Next; Clear', async ({ page }) => {
  const [{ n }] = await sql(`
    SELECT count(*)::int AS n FROM securities s JOIN security_snapshots ss ON ss.security_id = s.id
     WHERE s.in_sp500 AND s.sector = 'Information Technology' AND ss.close <= 500`);
  const [{ all }] = await sql('SELECT count(*)::int AS all FROM securities');

  await page.goto('/markets');
  const form = page.getByRole('search', { name: 'Find stocks' });
  await form.getByLabel('Index').selectOption({ label: 'S&P 500' });
  await form.getByLabel('Sector').selectOption('Information Technology');
  await form.getByLabel('Maximum price').fill('500');
  await expect(page.locator('.stock-table tbody tr')).toHaveCount(Math.min(all, STOCK_PAGE_SIZE)); // nothing searched yet
  await form.getByLabel('Maximum price').press('Enter');
  await expect(page).toHaveURL(/index=sp500/);
  await expect(page.locator('.stock-table tbody tr')).toHaveCount(n);
  for (const price of await page.locator('.stock-table tbody tr td:nth-child(4)').allInnerTexts()) {
    expect(Number(price.replace(/[$,]/g, ''))).toBeLessThanOrEqual(500);
  }

  await form.getByRole('button', { name: 'Clear' }).click();
  await expect(page).toHaveURL(/\/markets$/);
  await expect(form.getByLabel('Maximum price')).toHaveValue('');
  await expect(page.locator('.stock-table tbody tr')).toHaveCount(STOCK_PAGE_SIZE);
  await page.locator('.find-stocks').getByRole('button', { name: /next/i }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.locator('.stock-table tbody tr')).toHaveCount(all - STOCK_PAGE_SIZE);

  await form.getByLabel('Minimum price').fill('-5');
  await form.getByRole('button', { name: 'Search' }).click();
  await expect(form.getByRole('alert')).toHaveText('Enter a price of 0 or more.');
});

test('Dow 30 by day change (Hi-Lo) in the UI', async ({ page }) => {
  await page.goto('/markets');
  await page.getByRole('search', { name: 'Find stocks' }).getByLabel('Index').selectOption({ label: 'Dow 30' });
  await page.getByRole('search', { name: 'Find stocks' }).getByRole('button', { name: 'Search' }).click();
  await page.locator('.find-stocks .sort-select select').selectOption({ label: 'Day change (Hi-Lo)' });
  await expect(page).toHaveURL(/sort=change_desc/);
  const [{ n }] = await sql('SELECT count(*)::int AS n FROM securities WHERE in_dow30');
  await expect(page.locator('.stock-table tbody tr')).toHaveCount(n);
  const day = (await page.locator('.stock-table tbody tr td:nth-child(5)').allInnerTexts())
    .map((t) => Number(t.replace(/[%+]/g, '').replace('−', '-')));
  expect(day.every((v, i) => i === 0 || v <= day[i - 1])).toBe(true);
});

test('all ten sorts hold across pages, and a stock without a price sorts last both ways', async ({ request }) => {
  type Key = (r: StockRow) => string | number | null;
  const keys: Record<string, Key> = {
    symbol: (r) => r.symbol, name: (r) => r.name.toLowerCase(), price: (r) => r.close, change: (r) => r.changePct, volume: (r) => r.volume,
  };
  for (const { key: sort } of STOCK_SORTS) {
    const [field, dir] = sort.split('_') as [string, 'asc' | 'desc'];
    const { rows, total } = await everyRow(request, `sort=${sort as StockSort}`);
    expect(rows, sort).toHaveLength(total);
    expect(new Set(rows.map((r) => r.symbol)).size, sort).toBe(total);
    const values = rows.map(keys[field]);
    const priced = values.filter((v) => v !== null);
    expect(values.slice(priced.length).every((v) => v === null), `${sort}: unpriced last`).toBe(true);
    const ordered = priced.every((v, i) => i === 0 || (dir === 'asc' ? priced[i - 1]! <= v! : priced[i - 1]! >= v!));
    expect(ordered, sort).toBe(true);
    if (['price', 'change', 'volume'].includes(field)) expect(rows.at(-1)!.symbol, sort).toBe('NOPX');
  }
});
