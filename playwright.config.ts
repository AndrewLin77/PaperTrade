// End-to-end tests (design doc §6). They run against the TEST database only (spec 2.36): the API is
// started here with DATABASE_URL set to TEST_DATABASE_URL, on its own ports, and every test begins with a
// fresh reset of the sample data (tests/e2e/helpers/test.ts). Tests run one at a time, since they share it.
//
//   npm run test:e2e                      uses the installed Google Chrome
//   PW_CHANNEL=chromium npm run test:e2e  uses Playwright's own Chromium (after `npx playwright install chromium`)
import { defineConfig } from '@playwright/test';
import { config as loadEnv } from 'dotenv';

const fileEnv: Record<string, string> = {};
loadEnv({ path: '.env', processEnv: fileEnv, quiet: true }); // read without printing anything
const testUrl = process.env.TEST_DATABASE_URL ?? fileEnv.TEST_DATABASE_URL;
const devUrl = process.env.DATABASE_URL ?? fileEnv.DATABASE_URL;

if (!testUrl) throw new Error('TEST_DATABASE_URL is not set in .env; the end-to-end tests need a test database.');
if (testUrl === devUrl) throw new Error('TEST_DATABASE_URL must not be the development database.');
if (!/test/i.test(decodeURIComponent(new URL(testUrl).pathname.slice(1)))) {
  throw new Error("The test database's name must contain \"test\".");
}

const API_PORT = 4100;
const WEB_PORT = 5174;
const channel = process.env.PW_CHANNEL ?? 'chrome';

// Avatars and downloads go to S3Mock (docker compose up -d s3), in a bucket of their own, never the
// development one. globalSetup reads the same two values from the environment to check it is running.
process.env.E2E_S3_BUCKET = 'papertrade-test';
process.env.E2E_S3_ENDPOINT = process.env.S3_ENDPOINT ?? fileEnv.S3_ENDPOINT ?? 'http://localhost:9090';
const storageEnv = {
  S3_BUCKET: process.env.E2E_S3_BUCKET, S3_ENDPOINT: process.env.E2E_S3_ENDPOINT, S3_PUBLIC_ENDPOINT: '', MEDIA_URL: '',
};

export default defineConfig({
  testDir: './tests/e2e',
  globalSetup: './tests/e2e/helpers/globalSetup.ts',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'dot' : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    channel: channel === 'chromium' ? undefined : channel,
    viewport: { width: 1280, height: 900 },
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      // Never reuse a running server: it might be the development one.
      command: 'npm run start --workspace=server',
      env: { ...process.env, ...storageEnv, DATABASE_URL: testUrl, PORT: String(API_PORT), NODE_ENV: 'test' } as Record<string, string>,
      url: `http://localhost:${API_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: 'ignore',
    },
    {
      command: `npx vite --port ${WEB_PORT} --strictPort`,
      cwd: 'client',
      env: { ...process.env, API_PORT: String(API_PORT) } as Record<string, string>,
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: 'ignore',
    },
  ],
});
