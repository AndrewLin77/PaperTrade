// Avatars uploaded straight to file storage, and lists and trades downloaded through short-lived links.
import { readFile } from 'node:fs/promises';
import { test, expect, login, json, sql, userId, JOE } from './helpers/test';

/** A real 1×1 PNG, so the browser can draw it. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const GIF = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'latin1');

test('Joe uploads an avatar; it shows in the header; removing it brings back his initials', async ({ page }) => {
  await login(page);
  const joe = await userId(JOE.username);
  await page.goto('/account');
  await page.getByLabel('Avatar (PNG, JPEG or WebP, under 1 MB)').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: PNG });
  await page.getByRole('button', { name: 'Complete' }).click();
  await expect(page.getByText('Your account has been updated.')).toBeVisible();

  const [{ avatar_version: version }] = await sql('SELECT avatar_version FROM users WHERE id = $1', [joe]);
  expect(version).toBeGreaterThan(0);
  const img = page.getByRole('button', { name: `Account menu for ${JOE.username}` }).locator('img.avatar');
  await expect(img).toHaveAttribute('src', `/api/users/${joe}/avatar?v=${version}`);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBe(1); // it really loads

  await page.goto('/account');
  await page.getByRole('button', { name: 'Remove' }).click();
  await page.getByRole('button', { name: 'Complete' }).click();
  await expect(page.getByText('Your account has been updated.')).toBeVisible();
  await expect(page.getByRole('button', { name: `Account menu for ${JOE.username}` }).locator('img.avatar')).toHaveCount(0);
  expect((await page.request.get(`/api/users/${joe}/avatar?v=${version}`, { maxRedirects: 0 })).status()).toBe(404);
});

test('the server checks the bytes: a GIF sent as a PNG is refused and nothing changes', async ({ page }) => {
  await login(page);
  const joe = await userId(JOE.username);
  const ticket = await json(await page.request.post('/api/uploads/avatar', { data: { contentType: 'image/png', size: GIF.length } }));
  const put = await fetch(ticket.url, { method: 'PUT', headers: ticket.headers, body: GIF });
  expect(put.ok).toBe(true);

  const res = await page.request.patch('/api/account', {
    data: { username: JOE.username, currentPassword: '', newPassword: '', confirmPassword: '', avatarUpload: ticket.uploadId },
  });
  expect(res.status()).toBe(400);
  expect((await res.json()).fields.avatar).toBe('Avatar must be a PNG, JPEG or WebP image.');
  expect((await sql('SELECT avatar_version FROM users WHERE id = $1', [joe]))[0].avatar_version).toBe(0);
});

test("an upload ticket works only in the session that asked for it", async ({ page, browser }) => {
  await login(page);
  const ticket = await json(await page.request.post('/api/uploads/avatar', { data: { contentType: 'image/png', size: PNG.length } }));
  await fetch(ticket.url, { method: 'PUT', headers: ticket.headers, body: PNG });

  const other = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const res = await other.request.post('/api/auth/register', {
    data: { email: 'thief@example.com', username: 'Thief', password: 'thief12345', confirmPassword: 'thief12345', avatarUpload: ticket.uploadId },
  });
  expect(res.status()).toBe(400);
  expect((await res.json()).fields.avatar).toMatch(/expired/);
  expect(await sql('SELECT 1 FROM users WHERE email = $1', ['thief@example.com'])).toHaveLength(0);
  await other.close();
});

test('a guest downloads a published list as CSV; the file matches the list', async ({ page }) => {
  const [{ id }] = await sql(
    `SELECT l.id FROM lists l WHERE l.published_at IS NOT NULL
     AND (SELECT count(*) FROM list_items i WHERE i.list_id = l.id) >= 2 ORDER BY l.id LIMIT 1`,
  );
  const list = await json(await page.request.get(`/api/lists/${id}`));
  await page.goto(`/lists/${id}`);

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download this list as CSV' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(new RegExp(`^papertrade-list-${id}-[a-z0-9-]+\\.csv$`));
  const lines = (await readFile((await download.path())!, 'utf8')).replace(/^\uFEFF/, '').trimEnd().split('\r\n');
  expect(lines[0]).toBe('Symbol,Name,Rating,Target Price,Note,Last Close,Change %');
  expect(lines.slice(1).map((l) => l.split(',')[0])).toEqual(list.items.map((i: any) => i.symbol));
  await expect(page).toHaveURL(new RegExp(`/lists/${id}$`)); // the page stays
});

test("someone else's draft cannot be downloaded", async ({ page }) => {
  const joe = await userId(JOE.username);
  const [draft] = await sql('SELECT id FROM lists WHERE owner_id <> $1 AND published_at IS NULL LIMIT 1', [joe]);
  await login(page);
  expect((await page.request.post(`/api/lists/${draft.id}/export`, { data: { format: 'csv' } })).status()).toBe(404);
});

test('Joe downloads his trade history as JSON, newest first', async ({ page }) => {
  await login(page);
  const joe = await userId(JOE.username);
  const [{ n }] = await sql('SELECT count(*)::int AS n FROM trades WHERE user_id = $1', [joe]);
  expect(n).toBeGreaterThan(0);
  await page.goto('/portfolio');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download your trades as JSON' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^papertrade-trades-\d{4}-\d{2}-\d{2}\.json$/);
  const trades = JSON.parse(await readFile((await download.path())!, 'utf8'));
  expect(trades).toHaveLength(n);
  expect(trades[0]).toEqual({ executedAt: expect.any(String), side: expect.stringMatching(/^(buy|sell)$/), symbol: expect.any(String), shares: expect.any(Number), price: expect.any(Number), total: expect.any(Number) });
  const times = trades.map((t: any) => t.executedAt);
  expect([...times].sort().reverse()).toEqual(times);
});
