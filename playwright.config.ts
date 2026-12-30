import { defineConfig, devices } from '@playwright/test'

const PORT = 5199

/**
 * Browser tests: the real app in a real browser, against a pretend relay
 * (see `e2e/app.ts`). No wallet is connected and nothing is ever sent to a
 * seller, so a run costs nothing.
 */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: 'off', ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
  webServer: { command: `pnpm exec vite --host 127.0.0.1 --port ${PORT} --strictPort --bypass-lock`, url: `http://127.0.0.1:${PORT}`, reuseExistingServer: !process.env.CI, timeout: 60_000 },
})
