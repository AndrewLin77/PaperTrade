// Create, edit, publish, copy, and Add to List (spec 2.15–2.17, 2.19, Figure 3.14).
import { test, expect, login, sql, userId, JOE } from './helpers/test';
import type { Locator, Page } from '@playwright/test';

async function add(page: Page, dialog: Locator, symbol: string) {
  await dialog.getByLabel('Add a stock').fill(symbol);
  const option = dialog.locator('.stock-picker-list li').filter({ has: page.locator('strong', { hasText: new RegExp(`^${symbol}$`) }) });
  await option.dispatchEvent('mousedown');
}
const rows = (dialog: Locator) => dialog.locator('.draft-row-symbol').allInnerTexts();

test('Create List → add, move, rate, undo/redo, save a draft, then publish', async ({ page }) => {
  await login(page);
  await page.goto('/lists');
  await page.getByRole('button', { name: 'Create List' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit List' });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\/lists\/\d+/); // ?edit=1 opened the modal, then is dropped
  const id = Number(/\/lists\/(\d+)/.exec(page.url())![1]);
  await expect(dialog.getByText('No stocks yet. Search above to add one.')).toBeVisible();
  await expect(dialog.locator('label').first()).toHaveText('List name');

  for (const s of ['AAPL', 'MSFT', 'KO']) await add(page, dialog, s);
  expect(await rows(dialog)).toEqual(['AAPL', 'MSFT', 'KO']);
  await dialog.getByLabel('Add a stock').fill('AAPL');
  await expect(dialog.locator('.stock-picker-list li.taken').first()).toBeVisible(); // already in the list
  await dialog.getByLabel('Add a stock').fill('');

  await dialog.getByLabel('Move KO up').click();
  await dialog.getByLabel('Move KO up').click();
  await dialog.getByLabel('KO rating').selectOption('STRONG_BUY');
  await dialog.getByLabel('KO target price').fill('75');
  await dialog.getByLabel('KO note').fill('Steady dividend.');
  await dialog.getByLabel('Remove MSFT').click();
  expect(await rows(dialog)).toEqual(['KO', 'AAPL']);
  await dialog.getByRole('button', { name: 'Undo' }).click();
  expect(await rows(dialog)).toEqual(['KO', 'AAPL', 'MSFT']);
  await dialog.getByRole('button', { name: 'Redo' }).click();
  expect(await rows(dialog)).toEqual(['KO', 'AAPL']);
  await dialog.getByRole('button', { name: 'Undo' }).click();
  await page.keyboard.press('Control+z');
  await expect(dialog.getByLabel('KO note')).toHaveValue(''); // the whole note in one step
  await page.keyboard.press('Control+y');
  await expect(dialog.getByLabel('KO note')).toHaveValue('Steady dividend.');

  await dialog.getByLabel('List name').fill('Defensive Names');
  await dialog.getByLabel('Description').fill('Defensive names for a slow quarter.');
  await dialog.getByLabel('AAPL target price').fill('abc');
  await dialog.getByRole('button', { name: 'Save Draft' }).click();
  await expect(page.getByText('Target price must be greater than 0.').first()).toBeVisible();
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('AAPL target price').fill('');
  await dialog.getByRole('button', { name: 'Save Draft' }).click();
  await expect(dialog).toHaveCount(0);

  const table = page.locator('.list-items-table tbody tr');
  await expect(table).toHaveCount(3);
  await expect(table.first()).toContainText(/KO.*Strong Buy.*\$75\.00.*Steady dividend\./s);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Defensive Names/);
  const saved = await sql('SELECT s.symbol, li.position FROM list_items li JOIN securities s ON s.id = li.security_id WHERE li.list_id = $1 ORDER BY li.position', [id]);
  expect(saved.map((r) => r.symbol)).toEqual(['KO', 'AAPL', 'MSFT']);

  // Reopened: no undo history; Cancel abandons changes.
  await page.getByRole('button', { name: 'Edit' }).click();
  await expect(dialog.getByRole('button', { name: 'Undo' })).toBeDisabled();
  await dialog.getByLabel('Remove KO').click();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(table).toHaveCount(3);

  await page.getByRole('button', { name: 'Edit' }).click();
  await dialog.getByRole('button', { name: 'Publish' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Defensive Names');
  await expect(page.locator('.list-header-by')).toHaveText(/Joe Shmo\s*· updated [A-Z][a-z]{2} \d{1,2}, \d{4}$/);
  await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  expect((await sql('SELECT published_at FROM lists WHERE id = $1', [id]))[0].published_at).not.toBeNull();
});

test('an empty list cannot be published', async ({ page }) => {
  await login(page);
  await page.goto('/lists');
  await page.getByRole('button', { name: 'Create List' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit List' });
  await dialog.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('A list with no stocks cannot be published.').first()).toBeVisible();
  const id = Number(/\/lists\/(\d+)/.exec(page.url())![1]);
  expect((await sql('SELECT published_at FROM lists WHERE id = $1', [id]))[0].published_at).toBeNull();
});

test("Copy makes Joe's own draft; changing it leaves the original alone", async ({ page }) => {
  await login(page);
  const joe = await userId(JOE.username);
  const [{ id: original }] = await sql('SELECT id FROM lists WHERE owner_id <> $1 AND published_at IS NOT NULL AND item_count > 1 ORDER BY id LIMIT 1', [joe]);
  await page.goto(`/lists/${original}`);
  await expect(page.locator('.list-items-table tbody tr').first()).toBeVisible();
  const before = await page.locator('.list-items-table tbody tr').allTextContents();
  await page.getByRole('button', { name: 'Copy' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit List' });
  await expect(dialog).toBeVisible();
  expect(page.url()).not.toContain(`/lists/${original}`);
  await expect(dialog.locator('.draft-row-symbol')).toHaveCount(before.length);
  await dialog.locator('.draft-row button[aria-label^="Remove"]').first().click();
  await dialog.getByRole('button', { name: 'Save Draft' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.list-header-by')).toContainText(JOE.username);
  await expect(page.locator('.list-header-copied')).toHaveCount(1);
  const copy = Number(/\/lists\/(\d+)/.exec(page.url())![1]);
  expect((await sql('SELECT owner_id, copied_from_id, published_at FROM lists WHERE id = $1', [copy]))[0])
    .toMatchObject({ owner_id: joe, copied_from_id: original, published_at: null });

  await page.goto(`/lists/${original}`);
  await expect(page.locator('.list-items-table tbody tr')).toHaveText(before);
});

test('Add to List from a stock: a new draft, then the same stock again is refused', async ({ page }) => {
  await login(page);
  await page.goto('/stocks/PEP');
  await page.getByRole('button', { name: 'Add to List' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add PEP to a List' });
  await expect(dialog.locator('.draft-choice').last()).toHaveText('A new draft');
  await dialog.getByLabel('A new draft').check();
  await dialog.getByLabel('Rating').selectOption('BUY');
  await dialog.getByRole('button', { name: 'Add to List' }).click();
  await expect(page).toHaveURL(/\/lists\/\d+$/);
  await expect(page.locator('.list-items-table tbody')).toContainText(/PEP.*Buy/s);
  await expect(page.getByRole('status')).toContainText('Added PEP to your draft.');

  await page.goto('/stocks/PEP');
  await page.getByRole('button', { name: 'Add to List' }).click();
  await expect(dialog.locator('.draft-choice').first()).toBeVisible();
  await dialog.getByRole('button', { name: 'Add to List' }).click(); // the most recent draft: the PEP one
  await expect(page.getByText('PEP is already in that draft.').first()).toBeVisible();
});
