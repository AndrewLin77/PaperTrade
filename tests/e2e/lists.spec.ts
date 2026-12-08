// Lists Screen and List Screen (spec 2.14, 2.15, 2.18–2.21, Figures 3.11–3.13, 3.15).
import { LIST_PAGE_SIZE, LIST_SORTS, type ListCardView } from '../../shared/src/lists';
import { test, expect, login, json, otherUser, sql, userId, JOE, JANE } from './helpers/test';
import type { APIRequestContext } from '@playwright/test';

const cards = (page: import('@playwright/test').Page) => page.locator('.list-card');

async function everyCard(request: APIRequestContext, params: string): Promise<ListCardView[]> {
  const out: ListCardView[] = [];
  for (let page = 1; ; page++) {
    const p = await json(await request.get(`/api/lists?${params}&page=${page}`));
    expect(p.rows.length).toBeLessThanOrEqual(LIST_PAGE_SIZE);
    out.push(...p.rows);
    if (page * p.pageSize >= p.total) return out;
  }
}

test('a guest browses published lists: 20 a page, searched by symbol and name, sorted, and cleared', async ({ page }) => {
  await page.goto('/lists');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Recommendation Lists');
  await expect(cards(page)).toHaveCount(LIST_PAGE_SIZE);
  await expect(page.locator('.list-card .tag')).toHaveCount(0); // no drafts
  await expect(page.locator('.sort-select option')).toHaveCount(10);
  await expect(page.locator('.list-card-meta').first()).toHaveText(/· updated [A-Z][a-z]{2} \d{1,2}, \d{4}$/);

  const form = page.getByRole('search', { name: 'Find lists' });
  await form.getByLabel('Contains symbol').fill('nvda');
  await form.getByLabel('Contains symbol').press('Enter');
  await expect(page).toHaveURL(/symbol=NVDA/);
  await page.locator('.sort-select select').selectOption('likes_desc');
  await expect(page).toHaveURL(/sort=likes_desc/);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  const likes = (await page.locator('.list-card-meta').allInnerTexts()).map((t) => Number(/(\d+) likes?/.exec(t)![1]));
  expect(likes.length).toBeGreaterThan(0);
  expect(likes.every((v, i) => i === 0 || v <= likes[i - 1])).toBe(true);
  const nvda = await json(await page.request.get('/api/lists?symbol=NVDA'));
  const [{ n }] = await sql(`
    SELECT count(DISTINCT l.id)::int AS n FROM lists l JOIN list_items li ON li.list_id = l.id
      JOIN securities s ON s.id = li.security_id WHERE s.symbol = 'NVDA' AND l.published_at IS NOT NULL`);
  expect(nvda.total).toBe(n);

  await form.getByLabel('List name').fill('picks');
  await form.getByRole('button', { name: 'Search' }).click();
  await expect(page).toHaveURL(/name=picks/);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  for (const t of await page.locator('.list-card-title').allInnerTexts()) expect(t).toMatch(/picks/i);

  await form.getByRole('button', { name: 'Clear' }).click();
  await expect(page).toHaveURL(/\/lists\?sort=likes_desc$/);
  await expect(form.getByLabel('Contains symbol')).toHaveValue('');
});

test('all ten list sorts hold across pages', async ({ request }) => {
  const key: Record<string, (l: ListCardView) => string | number> = {
    date: (l) => l.publishedAt ?? l.updatedAt, likes: (l) => l.likeCount, comments: (l) => l.commentCount,
    owner: (l) => l.owner.username.toLowerCase(), stocks: (l) => l.itemCount,
  };
  const [{ n }] = await sql('SELECT count(*)::int AS n FROM lists WHERE published_at IS NOT NULL');
  for (const { key: sort } of LIST_SORTS) {
    const [field, dir] = sort.split('_');
    const rows = await everyCard(request, `sort=${sort}`);
    expect(rows, sort).toHaveLength(n);
    expect(new Set(rows.map((r) => r.id)).size, sort).toBe(n);
    const v = rows.map(key[field]);
    expect(v.every((x, i) => i === 0 || (dir === 'asc' ? v[i - 1] <= x : v[i - 1] >= x)), sort).toBe(true);
  }
});

test("Joe's Lists screen shows his own lists, drafts first; Jane never sees them", async ({ page, browser }) => {
  await login(page);
  const joe = await userId(JOE.username);
  await json(await page.request.post('/api/lists')); // a fresh empty draft
  await page.goto('/lists');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('My Recommendation Lists');
  await expect(page.locator('.list-card-title').first()).toHaveText(/^Draft/);
  for (const owner of await page.locator('.list-card-owner > span:last-child').allInnerTexts()) expect(owner.trim()).toBe(JOE.username);

  const [{ id: draft }] = await sql('SELECT id FROM lists WHERE owner_id = $1 AND published_at IS NULL ORDER BY id DESC LIMIT 1', [joe]);
  const jane = await otherUser(browser, JANE);
  await jane.goto(`/lists/${draft}`);
  await expect(jane.getByRole('heading', { level: 1 })).toHaveText('List not found');
  expect((await jane.request.get(`/api/lists/${draft}`)).status()).toBe(404);
  const seen = await everyCard(jane.request, 'owner=Joe%20Shmo');
  expect(seen.every((l) => l.publishedAt !== null)).toBe(true);
  expect(seen.map((l) => l.id)).not.toContain(draft);
  await jane.context().close();
});

test('a list shows its columns; Edit and Delete only for the owner; Delete asks first', async ({ page }) => {
  await login(page);
  const joe = await userId(JOE.username);
  const [{ id: others }] = await sql('SELECT id FROM lists WHERE owner_id <> $1 AND published_at IS NOT NULL ORDER BY id LIMIT 1', [joe]);
  await page.goto(`/lists/${others}`);
  await expect(page.locator('.list-items-table thead')).toHaveText(/Symbol\s*Name\s*Rating\s*Price\s*Day\s*Target\s*Note/);
  await expect(page.getByRole('button', { name: 'Delete' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  expect((await page.request.delete(`/api/lists/${others}`)).status()).toBe(403);
  // Refused either way: 409 because a published list is final (checked before the 403 for not being the owner).
  expect([403, 409]).toContain((await page.request.put(`/api/lists/${others}`, { data: { name: '', description: 'mine', items: [] } })).status());
  expect((await sql('SELECT description FROM lists WHERE id = $1', [others]))[0].description).not.toBe('mine');

  const [mine] = await sql("SELECT id, coalesce(nullif(name, ''), 'x') AS name FROM lists WHERE owner_id = $1 AND published_at IS NOT NULL AND name <> '' ORDER BY id LIMIT 1", [joe]);
  await page.goto(`/lists/${mine.id}`);
  await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0); // published lists are final
  expect((await page.request.put(`/api/lists/${mine.id}`, { data: { name: 'x', description: 'x', items: [] } })).status()).toBe(409);
  await page.getByRole('button', { name: 'Delete' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete List?' });
  await expect(dialog.locator('.modal-text')).toHaveText(`Are you sure you want to permanently delete ${mine.name}?`);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  expect(await sql('SELECT 1 FROM lists WHERE id = $1', [mine.id])).toHaveLength(1);

  await page.getByRole('button', { name: 'Delete' }).click();
  await dialog.getByRole('button', { name: 'Delete List' }).click();
  await expect(page).toHaveURL(/\/lists$/);
  expect(await sql('SELECT 1 FROM lists WHERE id = $1', [mine.id])).toHaveLength(0);
  expect(await sql('SELECT 1 FROM comments WHERE list_id = $1', [mine.id])).toHaveLength(0);
});
