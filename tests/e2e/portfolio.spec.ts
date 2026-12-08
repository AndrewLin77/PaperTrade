// Portfolio (spec 2.12, 2.13, Figure 3.10): values agree with the database; history is paged; Start Over.
import { test, expect, login, json, sql, userId, num, JOE } from './helpers/test';

const usd = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });

/** Equity, cash and holdings straight from the TEST database. */
async function fromDb(id: number) {
  const [row] = await sql(`
    SELECT u.cash::float AS cash,
           coalesce(sum(p.shares * ss.close), 0)::float AS holdings,
           count(p.*)::int AS positions
      FROM users u
      LEFT JOIN positions p ON p.user_id = u.id
      LEFT JOIN security_snapshots ss ON ss.security_id = p.security_id
     WHERE u.id = $1 GROUP BY u.id`, [id]);
  return { ...row, equity: row.cash + row.holdings };
}

test('equity, cash, holdings and return match the database, and every column is shown', async ({ page }) => {
  await login(page);
  const db = await fromDb(await userId(JOE.username));
  await page.goto('/portfolio');

  await expect(page.getByRole('region', { name: 'Cash' })).toContainText(usd(db.cash));
  await expect(page.getByRole('region', { name: 'Holdings' })).toContainText(usd(db.holdings));
  const equity = page.getByRole('region', { name: 'Equity' });
  await expect(equity).toContainText(usd(db.equity));
  const pct = ((db.equity - 100_000) / 100_000) * 100;
  expect(num(await equity.locator('.summary-sub span').first().innerText())).toBeCloseTo(pct, 1);
  await expect(equity).toContainText('since $100,000.00');

  await expect(page.locator('.page-head-note')).toContainText(/Simulated money, valued at the close on \w+/);
  const headers = await page.locator('.positions-table thead th').allInnerTexts();
  expect(headers.slice(0, 7)).toEqual(['Symbol', 'Shares', 'Avg cost', 'Price', 'Day', 'Value', 'Gain']);
  await expect(page.locator('.positions-table tbody tr')).toHaveCount(db.positions);
  await expect(page.locator('body')).not.toContainText(/NaN|undefined/);
});

test('trade history is paged, newest first', async ({ page }) => {
  await login(page);
  const total = (await sql('SELECT count(*)::int AS n FROM trades WHERE user_id = $1', [await userId(JOE.username)]))[0].n;
  expect(total).toBeGreaterThan(25);

  const first = await json(await page.request.get('/api/portfolio/trades?page=1'));
  const second = await json(await page.request.get('/api/portfolio/trades?page=2'));
  expect(first.rows).toHaveLength(25);
  expect(first.total).toBe(total);
  const all = [...first.rows, ...second.rows];
  expect(all.every((t: any, i: number) => i === 0 || t.executedAt <= all[i - 1].executedAt)).toBe(true);

  await page.goto('/portfolio');
  await expect(page.locator('.trades-table tbody tr')).toHaveCount(25);
  await page.locator('.trade-history').getByRole('button', { name: /next/i }).click();
  await expect(page).toHaveURL(/\?page=2$/);
  await expect(page.locator('.trades-table tbody tr')).toHaveCount(Math.min(25, total - 25));
  await expect(page.locator('.trades-table tbody tr').first()).toContainText(second.rows[0].symbol);
});

test('a new user sees $100,000 and the empty messages', async ({ page }) => {
  const email = 'fresh@example.com';
  await page.request.post('/api/auth/register', { multipart: { email, username: 'Fresh', password: 'longenough', confirmPassword: 'longenough' } });
  await login(page, { email, password: 'longenough' });
  await page.goto('/portfolio');
  await expect(page.getByRole('region', { name: 'Equity' })).toContainText('$100,000.00');
  await expect(page.getByRole('region', { name: 'Cash' })).toContainText('$100,000.00');
  await expect(page.getByText("You don't own any stocks yet.")).toBeVisible();
  await expect(page.getByText('No trades yet.')).toBeVisible();
});

test('Start Over: Cancel changes nothing; confirming restores $100,000 and keeps lists and comments', async ({ page }) => {
  await login(page);
  const joe = await userId(JOE.username);
  const before = await fromDb(joe);
  const counts = async () => (await sql(
    'SELECT (SELECT count(*) FROM lists WHERE owner_id = $1)::int AS lists, (SELECT count(*) FROM comments WHERE author_id = $1)::int AS comments', [joe],
  ))[0];
  const kept = await counts();

  await page.goto('/portfolio');
  await page.getByRole('button', { name: 'Start over' }).click();
  const dialog = page.getByRole('dialog', { name: 'Start Over?' });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  expect(await fromDb(joe)).toEqual(before);

  await page.getByRole('button', { name: 'Start over' }).click();
  await dialog.getByRole('button', { name: 'Start Over' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Equity' })).toContainText('$100,000.00');
  await expect(page.getByText('No trades yet.')).toBeVisible();
  expect(await fromDb(joe)).toMatchObject({ cash: 100_000, holdings: 0, positions: 0 });
  expect(await counts()).toEqual(kept);

  const profile = await json(await page.request.get(`/api/investors/${joe}`));
  expect(profile.totalReturn).toBe(0);
});
