// The `test` every spec imports: before each test the TEST database is reset to the sample data
// (spec 2.36), so tests never depend on each other. Plus small helpers for logging in and calling the API.
import { test as base, expect, type APIResponse, type Browser, type Page } from '@playwright/test';
import { resetDb } from './resetDb';
import { TestDatabase } from '../../fixtures/testDatabase';

/** The sample accounts (scripts/src/seed/SampleDataGenerator.ts). Every other sample user's password is "wolfiehood". */
export const JOE = { email: 'joe@shmo.com', password: '12345678', username: 'Joe Shmo' } as const;
export const JANE = { email: 'jane@doe.com', password: 'abcdefgh', username: 'Jane Doe' } as const;
export type Account = { email: string; password: string };

export const test = base.extend<{ resetData: void }>({
  resetData: [async ({}, use) => { // eslint-disable-line no-empty-pattern
    await resetDb();
    await use();
  }, { auto: true }],
});
export { expect };

/** Logs in through the API (fast), sharing the cookie with the page. */
export async function login(page: Page, who: Account = JOE): Promise<void> {
  const res = await page.request.post('/api/auth/login', { data: { email: who.email, password: who.password } });
  expect(res.status(), `login as ${who.email}`).toBe(200);
}

/** Logs in through the Login Screen, as a user would. */
export async function loginWithForm(page: Page, who: Account = JOE): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email').fill(who.email);
  await page.getByLabel('Password', { exact: true }).fill(who.password);
  await page.getByRole('button', { name: 'Log In', exact: true }).click();
  await page.waitForURL('**/portfolio');
}

/** A second, separate browser session (another user at the same time). */
export async function otherUser(browser: Browser, who: Account): Promise<Page> {
  const ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const page = await ctx.newPage();
  await login(page, who);
  return page;
}

/** JSON body of an API response, failing the test with its status if it isn't OK. */
export async function json<T = any>(res: APIResponse): Promise<T> {
  expect(res.ok(), `${res.url()} → ${res.status()}`).toBe(true);
  return (await res.json()) as T;
}

/** Runs SQL against the TEST database (never the development one). */
export async function sql<R = any>(text: string, params?: unknown[]): Promise<R[]> {
  const db = new TestDatabase();
  try {
    return (await db.query(text, params)).rows as R[];
  } finally {
    await db.close();
  }
}

/** A sample user's id by user name. */
export async function userId(username: string): Promise<number> {
  const [row] = await sql<{ id: number }>('SELECT id FROM users WHERE username = $1 ORDER BY id LIMIT 1', [username]);
  return row.id;
}

/** Numbers out of text such as "Like (12)" or "$1,234.50". */
export const num = (text: string): number => Number(/-?[\d,]+(\.\d+)?/.exec(text.replace(/−/g, '-'))?.[0].replace(/,/g, '') ?? NaN);
