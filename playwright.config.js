import { availableParallelism } from 'node:os'
import { defineConfig, devices } from '@playwright/test'

// Browser smoke tests against the local Firebase emulators. Run them with
// `npm run test:e2e`, which starts the Auth + Realtime Database emulators via
// `firebase emulators:exec` and then runs `playwright test`. The web server is
// a Vite dev server in `--mode emulator` (.env.emulator), so no test can ever
// reach the live project. tests/e2e/global-setup.js fails fast when the
// emulators are not running.
//
// E2E_PREVIEW=1 serves a production build (still --mode emulator) instead of
// the dev server: closer to what players run, immune to hot reloads from
// concurrent edits, and fast enough to expose timing races the dev server
// hides. CI uses it. scripts/e2e-build.mjs skips the build when nothing in it
// changed since the last run.
const PORT = Number(process.env.E2E_PORT) || 5190
const PREVIEW = process.env.E2E_PREVIEW === '1'

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.js',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  // A test here often holds two to six pages, so Playwright's own default (half
  // the threads) crashes pages and runs into timeouts on an 8-thread, 8 GB
  // computer. CI keeps that default; --workers overrides both.
  workers: process.env.CI ? undefined : Math.max(2, Math.floor(availableParallelism() / 4)),
  retries: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: PREVIEW
      ? `node scripts/e2e-build.mjs && npx vite preview --outDir dist-e2e --port ${PORT} --strictPort`
      : `npx vite --mode emulator --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    // A placeholder sandbox token so the Paddle checkout landing runs; the spec
    // stubs Paddle.js itself, so nothing reaches Paddle.
    env: { VITE_PADDLE_CLIENT_TOKEN: 'test_e2e_placeholder' },
    reuseExistingServer: false,
    timeout: PREVIEW ? 300_000 : 120_000,
  },
})
