// Trade (spec 2.11, Figure 3.9): whole shares at the latest close; the server re-checks every order.
import { test, expect, login, json, sql, userId, JOE } from './helpers/test';

const usd = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const close = async (symbol: string) =>
  Number((await sql('SELECT ss.close FROM security_snapshots ss JOIN securities s ON s.id = ss.security_id WHERE s.symbol = $1', [symbol]))[0].close);
const cashOf = async (id: number) => Number((await sql('SELECT cash FROM users WHERE id = $1', [id]))[0].cash);

test('buying 10 KO fills at the close, says so, and shows in the Portfolio', async ({ page }) => {
  await login(page);
  const price = await close('KO');
  const joe = await userId(JOE.username);
  const cash0 = await cashOf(joe);

  await page.goto('/stocks/KO');
  await page.getByRole('button', { name: 'Trade' }).click();
  const modal = page.getByRole('dialog', { name: 'Trade KO' });
  await expect(modal.getByText(`You have ${usd(cash0)} in cash.`)).toBeVisible();
  const shares = modal.getByLabel('Shares');
  await expect(shares).toBeFocused();

  await shares.fill('1');
  await expect(modal.locator('.trade-estimate strong')).toHaveText(usd(price));
  await shares.fill('10');
  await expect(modal.locator('.trade-estimate strong')).toHaveText(usd(Math.round(price * 1000) / 100));
  await modal.getByRole('button', { name: 'Place Order' }).click();

  await expect(modal).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText(`Bought 10 shares of KO for ${usd(price * 10)}.`);
  expect(await cashOf(joe)).toBeCloseTo(cash0 - price * 10, 2);

  await page.getByRole('link', { name: 'Portfolio', exact: true }).click();
  const latest = page.locator('.trades-table tbody tr').first();
  await expect(latest).toContainText('Buy');
  await expect(latest).toContainText('KO');
  await expect(page.locator('.positions-table tbody tr', { has: page.getByRole('link', { name: 'KO', exact: true }) })).toHaveCount(1);
});

test('the modal refuses buying beyond cash, selling beyond holdings, and anything but whole shares', async ({ page }) => {
  await login(page);
  const joe = await userId(JOE.username);
  await page.goto('/stocks/PEP');
  await page.getByRole('button', { name: 'Trade' }).click();
  const modal = page.getByRole('dialog', { name: 'Trade PEP' });
  const shares = modal.getByLabel('Shares');
  const place = modal.getByRole('button', { name: 'Place Order' });

  await shares.fill('100000');
  await expect(modal.getByRole('alert')).toContainText('but you only have');
  await expect(place).toBeDisabled();
  for (const bad of ['0', '1.5', '-3', '1e3', 'abc']) {
    await shares.fill(bad);
    await expect(modal.getByRole('alert'), bad).toHaveText('Enter a whole number of shares greater than 0.');
    await expect(place).toBeDisabled();
  }

  const held = Number((await sql(
    "SELECT coalesce(sum(p.shares), 0) AS n FROM positions p JOIN securities s ON s.id = p.security_id WHERE p.user_id = $1 AND s.symbol = 'PEP'", [joe],
  ))[0].n);
  await modal.getByRole('radio', { name: 'Sell' }).click();
  await shares.fill(String(held + 1));
  await expect(modal.getByRole('alert')).toBeVisible();
  await expect(place).toBeDisabled();
  await modal.getByRole('button', { name: 'Cancel' }).click();
  await expect(modal).toHaveCount(0);
});

test('the API refuses bad share counts and ignores a forged price', async ({ page }) => {
  await login(page);
  const joe = await userId(JOE.username);
  const trades0 = (await sql('SELECT count(*)::int AS n FROM trades WHERE user_id = $1', [joe]))[0].n;

  for (const shares of [0, 1.5, -3, '1e3', true, null]) {
    const res = await page.request.post('/api/portfolio/orders', { data: { symbol: 'KO', side: 'buy', shares } });
    expect(res.status(), `shares ${JSON.stringify(shares)}`).toBe(400);
  }
  expect((await page.request.post('/api/portfolio/orders', { data: { symbol: 'NOPX', side: 'buy', shares: 1 } })).ok()).toBe(false);
  expect((await sql('SELECT count(*)::int AS n FROM trades WHERE user_id = $1', [joe]))[0].n).toBe(trades0);

  const price = await close('KO');
  const r = await json(await page.request.post('/api/portfolio/orders', { data: { symbol: 'KO', side: 'buy', shares: 2, price: 0.01, total: 0.02 } }));
  expect(r.trade.price).toBeCloseTo(price, 4);
  expect(r.trade.total).toBeCloseTo(price * 2, 2);

  // A guest cannot trade at all.
  await page.request.post('/api/auth/logout');
  expect((await page.request.post('/api/portfolio/orders', { data: { symbol: 'KO', side: 'buy', shares: 1 } })).status()).toBe(401);
});

test('ten simultaneous buys cannot overdraw cash', async ({ page }) => {
  await login(page);
  const joe = await userId(JOE.username);
  const price = await close('KO');
  const cost = Math.round(price * 10 * 100) / 100;
  await sql('UPDATE users SET cash = $2 WHERE id = $1', [joe, (cost * 3.5).toFixed(2)]); // room for exactly 3

  const results = await Promise.all(
    Array.from({ length: 10 }, () => page.request.post('/api/portfolio/orders', { data: { symbol: 'KO', side: 'buy', shares: 10 } })),
  );
  const ok = results.filter((r) => r.ok()).length;
  expect(ok).toBe(3);
  expect(results.filter((r) => !r.ok()).every((r) => r.status() === 422)).toBe(true);
  expect(await cashOf(joe)).toBeCloseTo(cost * 0.5, 2);
});
