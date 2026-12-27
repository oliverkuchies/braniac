import type { PlaywrightTestConfig } from 'playwright/test';
import { defineConfig } from 'playwright/test';

const isCI = Boolean(process.env.CI);
const retries = Number(isCI);
const reporter: NonNullable<PlaywrightTestConfig['reporter']> = [['list']];

if (isCI) {
  reporter.push(['html', { open: 'never', outputFolder: 'playwright-report/server' }]);
}

export default defineConfig({
  testDir: './e2e/server',
  testMatch: '**/*.spec.ts',
  timeout: 120_000,
  expect: {
    timeout: 20_000,
  },
  fullyParallel: true,
  workers: 2,
  retries,
  forbidOnly: Boolean(process.env.CI),
  reporter,
  outputDir: 'test-results/server',
});
