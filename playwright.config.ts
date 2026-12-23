import { defineConfig, devices } from '@playwright/test'

// Started by scripts/e2e.mjs, which makes the database and the build and picks the port.
const baseURL = `http://127.0.0.1:${process.env.PORT}`

export default defineConfig({
  testDir: './tests/e2e',
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: devices['Desktop Chrome'] }],
  webServer: { command: 'npx next start --hostname 127.0.0.1', url: baseURL, timeout: 120_000 },
})
