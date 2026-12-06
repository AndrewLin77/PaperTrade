import { defineConfig } from '@playwright/test';

// E2E tests run against the TEST database only (spec 2.36), reset before every test.
export default defineConfig({
  testDir: './tests/e2e',
  use: { baseURL: 'http://localhost:5173' },
});
