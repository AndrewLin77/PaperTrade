// Investors (spec 2.28–2.31): the leaderboard, search, sorts, private investors, and no email addresses.
import { INVESTOR_PAGE_SIZE, INVESTOR_SORTS, type InvestorRow } from '../../shared/src/rankings';
import { test, expect, json, login, sql, JOE } from './helpers/test';
import type { APIRequestContext } from '@playwright/test';

async function everyRow(request: APIRequestContext, params: string): Promise<InvestorRow[]> {
  const out: InvestorRow[] = [];
  for (let page = 1; ; page++) {
    const res = await request.get(`/api/investors?${params}&page=${page}`);
    expect(await res.text()).not.toMatch(/@|"email"/); // no email addresses, ever
    const p = await res.json();
    expect(p.rows.length).toBeLessThanOrEqual(INVESTOR_PAGE_SIZE);
    out.push(...p.rows);
    if (page * p.pageSize >= p.total) return out;
  }
}

test('searching "shmo" finds Joe; the search is kept in the address', async ({ page }) => {
  await login(page);
  await page.goto('/investors');
  await expect(page.locator('.leaderboard-table tbody tr.is-viewer')).toContainText(JOE.username);
  const form = page.getByRole('search', { name: 'Find investors' });
  await form.getByLabel('User name').fill('shmo');
  await form.getByLabel('User name').press('Enter');
  await expect(page).toHaveURL(/q=shmo/);
  const names = page.locator('.leaderboard-table tbody .investor-link');
  await expect(names).toHaveCount((await sql("SELECT count(*)::int AS n FROM users WHERE username ILIKE '%shmo%'"))[0].n);
  for (const n of await names.allInnerTexts()) expect(n).toMatch(/shmo/i);
  await names.first().click();
  await expect(page).toHaveURL(/\/investors\/\d+$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Shmo');

  await page.goBack();
  await form.getByLabel('User name').fill('zzzznobody');
  await form.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByText('No investor’s user name contains that text.')).toBeVisible();
  await form.getByRole('button', { name: 'Clear' }).click();
  await expect(page).toHaveURL(/\/investors$/);
});

test('every sort holds across pages, private investors have no rank and come last by return', async ({ request }) => {
  const [{ total, priv }] = await sql('SELECT count(*)::int AS total, (count(*) FILTER (WHERE NOT share_portfolio))::int AS priv FROM users');
  expect(priv).toBeGreaterThan(0);
  for (const { key: sort } of INVESTOR_SORTS) {
    const rows = await everyRow(request, `sort=${sort}`);
    expect(rows, sort).toHaveLength(total);
    expect(rows.filter((r) => r.totalReturn === undefined), sort).toHaveLength(priv);
    expect(rows.filter((r) => r.totalReturn === undefined).every((r) => r.rank === null), sort).toBe(true);
    const [field, dir] = sort.split('_');
    if (field === 'return') {
      expect(rows.slice(total - priv).every((r) => r.totalReturn === undefined), `${sort}: private last`).toBe(true);
      const v = rows.slice(0, total - priv).map((r) => r.totalReturn!);
      expect(v.every((x, i) => i === 0 || (dir === 'asc' ? v[i - 1] <= x : v[i - 1] >= x)), sort).toBe(true);
    } else {
      const v = rows.map((r) => (field === 'name' ? r.username.toLowerCase() : r.publishedLists));
      expect(v.every((x, i) => i === 0 || (dir === 'asc' ? v[i - 1] <= x : v[i - 1] >= x)), sort).toBe(true);
    }
  }
  // Ranks are 1..n over the public investors, by return.
  const byReturn = await everyRow(request, 'sort=return_desc');
  expect(byReturn.slice(0, total - priv).map((r) => r.rank)).toEqual(Array.from({ length: total - priv }, (_, i) => i + 1));
});

test("an investor's profile shows return, holdings and lists, but never an email", async ({ page }) => {
  const [{ id }] = await sql('SELECT id FROM users WHERE share_portfolio ORDER BY id DESC LIMIT 1');
  const res = await page.request.get(`/api/investors/${id}`);
  expect(await res.text()).not.toMatch(/@|"email"/);
  const profile = await json(res);
  await page.goto(`/investors/${id}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(profile.username);
  await expect(page.locator('.profile-return')).toContainText('total return since $100,000.00');
  await expect(page.getByRole('heading', { name: 'Holdings' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Published lists' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/NaN|undefined/);
});
