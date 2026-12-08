// Trending (spec 2.22): live scores from every investor's current opinion; drafts never count.
import { TRENDING_SIZE } from '../../shared/src/rankings';
import { RATING_SCORE, type Rating } from '../../shared/src/rating';
import { test, expect, json, login, sql, userId, JANE } from './helpers/test';
import type { Page } from '@playwright/test';

/** Every stock's score straight from the database (current_opinions), highest first, ties by symbol. */
async function scores() {
  return sql<{ symbol: string; score: number; investors: number }>(`
    SELECT s.symbol, sum(o.rating)::int AS score, count(*)::int AS investors
      FROM current_opinions o JOIN securities s ON s.id = o.security_id
     GROUP BY s.symbol ORDER BY score DESC, s.symbol`);
}
const scoreOf = async (symbol: string) => (await scores()).find((r) => r.symbol === symbol) ?? { symbol, score: 0, investors: 0 };

async function newList(page: Page, items: [string, Rating][], publish: boolean): Promise<number> {
  const { id } = await json(await page.request.post('/api/lists'));
  const content = {
    name: 'Trending test', description: '',
    items: await Promise.all(items.map(async ([symbol, rating]) => ({
      securityId: (await sql('SELECT id FROM securities WHERE symbol = $1', [symbol]))[0].id, rating, targetPrice: null, note: null,
    }))),
  };
  await json(await page.request[publish ? 'post' : 'put'](`/api/lists/${id}${publish ? '/publish' : ''}`, { data: content }));
  return id;
}

test('the table shows the top 25 by score, as the database computes it, with the explanation', async ({ page }) => {
  await page.goto('/trending');
  const expected = (await scores()).slice(0, TRENDING_SIZE);
  const rows = page.locator('.trending-table tbody tr');
  await expect(rows).toHaveCount(expected.length);
  expect(await rows.locator('td:nth-child(2)').allInnerTexts()).toEqual(expected.map((r) => r.symbol));
  const shown = (await rows.locator('td:nth-child(4)').allInnerTexts()).map((t) => Number(t.replace('+', '').replace('−', '-')));
  expect(shown).toEqual(expected.map((r) => r.score));
  await expect(page.getByRole('heading', { name: 'How the score works' })).toBeVisible();
  await expect(page.locator('.page-head-note')).toContainText(/Live as of .+\. Closing prices for/);
  await expect(page.locator('body')).not.toContainText(/NaN|undefined/);
});

test("Jane rating AMD Strong Buy changes its score at once; deleting the list puts it back; a draft does nothing", async ({ page }) => {
  await login(page, JANE);
  const jane = await userId(JANE.username);
  const before = await scoreOf('AMD');
  const [prior] = await sql<{ rating: number }>(
    "SELECT o.rating FROM current_opinions o JOIN securities s ON s.id = o.security_id WHERE o.user_id = $1 AND s.symbol = 'AMD'", [jane]);
  const api = async () => (await json(await page.request.get('/api/trending'))).rows.find((r: any) => r.symbol === 'AMD');

  await newList(page, [['AMD', 'STRONG_SELL']], false); // a draft
  expect(await scoreOf('AMD')).toEqual(before);

  const id = await newList(page, [['AMD', 'STRONG_BUY']], true);
  const after = await scoreOf('AMD');
  expect(after.score).toBe(before.score + RATING_SCORE.STRONG_BUY - (prior?.rating ?? 0));
  expect(after.investors).toBe(before.investors + (prior ? 0 : 1));
  const row = await api();
  if (row) expect([row.score, row.investors]).toEqual([after.score, after.investors]);
  const top = (await scores()).slice(0, TRENDING_SIZE);
  if (top.some((r) => r.symbol === 'AMD')) {
    await page.goto('/trending');
    const amd = page.locator('.trending-table tbody tr', { has: page.getByRole('link', { name: 'AMD', exact: true }) });
    await expect(amd.locator('td:nth-child(4)')).toHaveText(after.score > 0 ? `+${after.score}` : after.score < 0 ? `−${-after.score}` : '0');
  }

  expect((await page.request.delete(`/api/lists/${id}`)).status()).toBe(204);
  expect(await scoreOf('AMD')).toEqual(before);
  const back = await api();
  if (back) expect(back.score).toBe(before.score);
});

test('a symbol opens its Stock screen', async ({ page }) => {
  await page.goto('/trending');
  const link = page.locator('.trending-table tbody tr').first().getByRole('link');
  const symbol = await link.innerText();
  await link.click();
  await expect(page).toHaveURL(new RegExp(`/stocks/${symbol}$`));
});
