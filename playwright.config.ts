import { defineConfig } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';

// Resolve custom Chromium installed in %LOCALAPPDATA%\ms-playwright\chromium-1234
const localAppData = process.env.LOCALAPPDATA || '';
const customChromium = path.join(
  localAppData,
  'ms-playwright',
  'chromium-1234',
  'chrome-win64',
  'chrome.exe'
);
const executablePath = fs.existsSync(customChromium) ? customChromium : undefined;

/**
 * Playwright E2E configuration for Peg (v1.0.2).
 * Runs test suites across mobile (375px), tablet (768px), and desktop (1280px) viewports.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [['list']],
  timeout: 45000,
  expect: {
    timeout: 10000,
  },
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    launchOptions: executablePath
      ? {
          executablePath,
          args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
        }
      : {
          args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
        },
  },
  projects: [
    {
      name: 'desktop',
      use: {
        browserName: 'chromium',
        viewport: { width: 1280, height: 800 },
      },
    },
    {
      name: 'tablet',
      use: {
        browserName: 'chromium',
        viewport: { width: 768, height: 1024 },
      },
    },
    {
      name: 'mobile',
      use: {
        browserName: 'chromium',
        viewport: { width: 375, height: 667 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command: 'node scripts/runner.js vite preview --port 5173',
    port: 5173,
    reuseExistingServer: !process.env.CI,
    timeout: 60000,
  },
});
