import { defineConfig } from '@playwright/test'
const baseURL = process.env.ROUNDS_TEST_URL || 'http://127.0.0.1:3184'
export default defineConfig({
  testDir: './tests/browser',
  timeout: 80000,
  workers: 1,
  use: {
    baseURL,
    channel: process.env.ROUNDS_CHROME || undefined,
    viewport: { width: 1280, height: 800 },
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] },
  },
  webServer: process.env.ROUNDS_TEST_URL
    ? undefined
    : {
        command: 'npm run dev -- --port 3184',
        url: baseURL,
        reuseExistingServer: true,
        env: { SESSION_DATA_DIR: '.data/browser-tests' },
      },
})
