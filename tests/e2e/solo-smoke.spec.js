// Render smoke test for every game the registry advertises as solo-capable
// (`solo: true` in src/lib/games.js, which drives the Games page's SOLO OK
// filter and the VS CPU button). Each /solo/<type> page must render
// without tripping ErrorBoundary or throwing an uncaught error.
import { test, expect } from '@playwright/test'
import { ERROR_BOUNDARY_TEXT } from './helpers.js'
import { soloGameTypes } from './registry.js'

const SOLO_TYPES = soloGameTypes()

// Each page load is independent, so spread them across workers.
test.describe.configure({ mode: 'parallel' })

// BUG (found by this suite): these are `solo: true` in games.js, so the Games
// page offers VS CPU, but Demo.jsx's DEMOS list has no entry for
// them and /solo/<type> dead-ends on "NO SOLO DEMO". Remove a type from this
// set once it gets a demo (or loses the flag).
const MISSING_SOLO_DEMO = new Set(['wordrace', 'password', 'anagrams'])

test('the registry scan found the solo games', () => {
  // Guards against the text scan in registry.js silently matching nothing.
  expect(SOLO_TYPES.length).toBeGreaterThan(40)
  expect(SOLO_TYPES).toContain('tictactoe')
})

for (const type of SOLO_TYPES) {
  test(`/solo/${type} renders without errors`, async ({ page }) => {
    const errors = []
    page.on('pageerror', (err) => errors.push(err.message))

    await page.goto(`/solo/${type}`)
    // A solo page is headed by its game's name; the fallback says "NO SOLO DEMO".
    await expect(page.getByRole('heading', { level: 1 }).or(page.getByText('NO SOLO DEMO')).or(page.getByText(ERROR_BOUNDARY_TEXT)).first()).toBeVisible()

    await expect(page.getByText(ERROR_BOUNDARY_TEXT)).toHaveCount(0)
    if (!MISSING_SOLO_DEMO.has(type)) {
      await expect(page.getByText('NO SOLO DEMO')).toHaveCount(0)
    }
    expect(errors).toEqual([])
  })
}

for (const type of MISSING_SOLO_DEMO) {
  test.fixme(`/solo/${type} offers a solo demo — registry has solo: true but Demo.jsx DEMOS has no entry, so VS CPU lands on NO SOLO DEMO`, async ({ page }) => {
    await page.goto(`/solo/${type}`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByText('NO SOLO DEMO')).toHaveCount(0)
  })
}
