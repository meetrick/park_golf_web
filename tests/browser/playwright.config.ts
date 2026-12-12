import { defineConfig } from '@playwright/test';

const port = Number(process.env.E2E_PORT ?? 4175);
const channel = process.env.PLAYWRIGHT_CHANNEL;

export default defineConfig({
  testDir: './specs',
  testMatch: '**/*.e2e.ts',
  timeout: 30_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: './playwright-report' }],
  ],
  outputDir: './test-results',
  use: {
    baseURL: `http://127.0.0.1:${port}/park_golf_web/`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: process.env.CI ? 'retain-on-failure' : 'off',
    locale: 'ko-KR',
    ...(channel ? { channel } : {}),
  },
  projects: [
    {
      name: 'desktop-chromium',
      use: {
        browserName: 'chromium',
        viewport: { width: 1280, height: 800 },
      },
    },
    {
      name: 'mobile-chromium',
      use: {
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      },
    },
  ],
  webServer: {
    command: 'node staticServer.mjs',
    url: `http://127.0.0.1:${port}/park_golf_web/`,
    reuseExistingServer: !process.env.CI,
    timeout: 15_000,
  },
});
