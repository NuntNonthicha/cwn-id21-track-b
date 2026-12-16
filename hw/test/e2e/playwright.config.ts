import { defineConfig } from '@playwright/test';

const OUT = process.env.E2E_OUT || 'out';

/** One shared database → fully serial, 1 worker. Every test records a video (converted to GIF by gif.mjs). */
export default defineConfig({
  testDir: './specs',
  outputDir: `${OUT}/test-results`,
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 240_000,
  expect: { timeout: 10_000 },
  reporter: [
    ['list'],
    ['json', { outputFile: `${OUT}/results.json` }],
    ['html', { outputFolder: `${OUT}/playwright-report`, open: 'never' }],
  ],
  use: {
    baseURL: process.env.BASE_URL || 'http://127.0.0.1:3430',
    viewport: { width: 960, height: 600 },
    video: { mode: 'on', size: { width: 960, height: 600 } },
    trace: 'off',
    screenshot: 'off',
  },
});
