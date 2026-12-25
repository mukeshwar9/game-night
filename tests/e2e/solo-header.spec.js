// Every solo game shows its whole name beside the CPU level menu, and the whole
// line under it, on 390 and 412 px wide phones. Intent: a phone check at 390 px
// found ten cut names, such as "CHAIN REAC…", and 37 cut lines.
import { test, expect } from '@playwright/test'
import { soloGameTypes } from './registry.js'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
test.describe.configure({ mode: 'parallel' })

// The header would split a word too wide for its line (break-words). Splitting is
// off while measuring, so such a name counts as cut too.
const cutTexts = (header) => [...header.querySelectorAll('h1, h1 + p')].filter((el) => {
  el.style.overflowWrap = 'normal'
  return el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight + 1
}).map((el) => el.textContent)

for (const type of soloGameTypes()) {
  test(`/solo/${type} shows its whole name and line in the header`, async ({ page }) => {
    await page.goto(`/solo/${type}`)
    // The level menu arrives with the game, so measure once the game is there. Not
    // toBeVisible: a full-screen stage (Updraft) leaves this box without a size.
    await expect(page.locator('[data-demo-board]')).not.toContainText('NOW LOADING')
    await page.evaluate(() => document.fonts.ready)
    for (const width of [390, 412]) {
      await page.setViewportSize({ width, height: 844 })
      expect(await page.getByTestId('solo-header').evaluate(cutTexts), `cut at ${width} px`).toEqual([])
    }
  })
}
