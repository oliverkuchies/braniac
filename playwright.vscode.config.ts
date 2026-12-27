import type { PlaywrightTestConfig } from 'playwright/test';
import { defineConfig } from 'playwright/test';

const isCI = Boolean(process.env.CI);
const retries = Number(isCI);
const reporter: NonNullable<PlaywrightTestConfig['reporter']> = [['list']];

if (isCI) {
  reporter.push(['html', { open: 'never', outputFolder: 'playwright-report/vscode' }]);
}

export default defineConfig({
  testDir: './e2e/vscode',
  testMatch: '**/*.spec.ts',
  timeout: 120_000,
  expect: {
    timeout: 20_000,
  },
  fullyParallel: false,
  workers: 1,
  retries,
  forbidOnly: Boolean(process.env.CI),
  reporter,
  outputDir: 'test-results/vscode',
});
