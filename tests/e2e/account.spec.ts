// Edit Account (spec 2.3, 2.31, Figure 3.4).
import { test, expect, login, json, sql, userId, otherUser, JOE, JANE } from './helpers/test';

test('renaming Joe shows the new name on his lists and comments', async ({ page }) => {
  await login(page);
  const joe = await userId(JOE.username);
  await page.goto('/markets');
  await page.getByRole('button', { name: `Account menu for ${JOE.username}` }).click();
  await page.getByRole('menuitem', { name: 'Edit Account' }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByLabel('Email (cannot be changed)')).toHaveValue(JOE.email);
  await expect(page.getByLabel('Email (cannot be changed)')).toHaveAttribute('readonly', '');

  await page.getByLabel('User name').fill('Joseph Shmo');
  await page.getByRole('button', { name: 'Complete' }).click();
  await expect(page).toHaveURL(/\/markets$/); // back where he came from
  await expect(page.getByRole('button', { name: 'Account menu for Joseph Shmo' })).toBeVisible();

  const lists = await json(await page.request.get('/api/lists?owner=Joseph%20Shmo'));
  expect(lists.total).toBeGreaterThan(0);
  expect(lists.rows.every((l: any) => l.owner.username === 'Joseph Shmo')).toBe(true);
  expect((await json(await page.request.get('/api/lists?owner=Joe%20Shmo'))).total).toBe(0);

  const [{ symbol }] = await sql(
    'SELECT s.symbol FROM comments c JOIN securities s ON s.id = c.security_id WHERE c.author_id = $1 LIMIT 1', [joe],
  );
  await page.goto(`/stocks/${symbol}`);
  await page.locator('.comment-thread').first().waitFor();
  const comments = await json(await page.request.get(`/api/stocks/${symbol}/comments?page=1`));
  const authors = comments.threads.flatMap((t: any) => [t, ...t.replies]).filter((c: any) => c.author.id === joe);
  if (authors.length) expect(authors.every((c: any) => c.author.username === 'Joseph Shmo')).toBe(true);
  await expect(page.locator('.comments')).not.toContainText('Joe Shmo');
});

test('a wrong current password is highlighted and nothing changes', async ({ page }) => {
  await login(page);
  const joe = await userId(JOE.username);
  const [{ password_hash: before }] = await sql('SELECT password_hash FROM users WHERE id = $1', [joe]);
  await page.goto('/account');
  await page.getByLabel('Current password').fill('wrong-password');
  await page.getByLabel('New password', { exact: true }).fill('brandnewpass');
  await page.getByLabel('Confirm new password').fill('brandnewpass');
  await page.getByRole('button', { name: 'Complete' }).click();
  await expect(page.getByLabel('Current password')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('Your current password is incorrect.')).toBeVisible();
  await expect(page).toHaveURL(/\/account$/);
  expect((await sql('SELECT password_hash FROM users WHERE id = $1', [joe]))[0].password_hash).toBe(before);
});

test('a blank user name disables Complete; Cancel goes back and changes nothing', async ({ page }) => {
  await login(page);
  await page.goto('/lists');
  await page.getByRole('button', { name: `Account menu for ${JOE.username}` }).click();
  await page.getByRole('menuitem', { name: 'Edit Account' }).click();
  const complete = page.getByRole('button', { name: 'Complete' });
  await page.getByLabel('User name').fill('    ');
  await expect(complete).toBeDisabled();
  await expect(page.getByText('Enter a user name.')).toBeVisible();
  await page.getByLabel('User name').fill('Somebody Else');
  await expect(complete).toBeEnabled();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page).toHaveURL(/\/lists$/);
  expect((await sql('SELECT username FROM users WHERE email = $1', [JOE.email]))[0].username).toBe(JOE.username);

  // Typed straight into the address bar there is nowhere to go back to, so Cancel goes to the Portfolio.
  await page.goto('/account');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page).toHaveURL(/\/portfolio$/);
});

test('unsharing the portfolio shows "Private" to others; Joe still sees everything', async ({ page, browser }) => {
  await login(page);
  const joe = await userId(JOE.username);
  await page.goto('/account');
  const share = page.getByLabel('Share my portfolio on my profile and the leaderboard');
  await expect(share).toBeChecked();
  await share.uncheck();
  await page.getByRole('button', { name: 'Complete' }).click();
  await expect(page).not.toHaveURL(/\/account$/);
  expect((await sql('SELECT share_portfolio FROM users WHERE id = $1', [joe]))[0].share_portfolio).toBe(false);

  const jane = await otherUser(browser, JANE);
  await jane.goto(`/investors/${joe}`);
  await expect(jane.locator('.profile-return-value')).toHaveText('Private');
  await expect(jane.getByText('Joe Shmo keeps their portfolio private.')).toBeVisible();
  const seen = await json(await jane.request.get(`/api/investors/${joe}`));
  expect(seen).not.toHaveProperty('totalReturn');
  expect(seen).not.toHaveProperty('holdings');
  await jane.context().close();

  await page.goto(`/investors/${joe}`);
  await expect(page.locator('.profile-return-value')).not.toHaveText('Private');
  await expect(page.getByText('Your portfolio is private: only you can see your return and holdings.')).toBeVisible();
  await expect(page.locator('.investor table tbody tr').first()).toBeVisible();
});
