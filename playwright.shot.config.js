// `npm run shot` (scripts/shot.mjs): the browser tests' web server and
// emulators, running the one script that takes screenshots.
import base from './playwright.config.js'

export default {
  ...base,
  testDir: 'scripts/shot',
  testMatch: 'shot.spec.js',
  // A second try would hide why the first picture failed.
  retries: 0,
  workers: 1,
  // A wrong game name or a selector in --steps fails in seconds, not at the test timeout.
  use: { ...base.use, trace: 'off', actionTimeout: 15_000 },
  projects: [{ name: 'shot' }],
}
