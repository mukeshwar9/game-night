// POP POSTER on the Games screen. Intents: it is the default look; a drawing
// moves gently only while on screen; small pictures hold still; and reduced
// motion holds every picture still unless the player turned motion back on.
import { expect, test } from '@playwright/test'

async function openCatalog(page, view) {
  await page.addInitScript((v) => {
    localStorage.setItem('onboarded', '1')
    localStorage.setItem('gn-catalog-view', v)
  }, view)
  await page.goto('/games')
}

// REVERSI has one picture on this screen: START HERE shows none of it.
const art = (page, type) => page.locator(`[data-game-art="${type}"]`)
const runningLoops = (tile) => tile.evaluate(el => el.getAnimations({ subtree: true }).filter(a => a.playState === 'running').length)

test('a large tile moves while on screen and rests once scrolled away', async ({ page }) => {
  await openCatalog(page, 'detailed')
  const tile = art(page, 'reversi')
  await tile.scrollIntoViewIfNeeded()
  await expect.poll(() => runningLoops(tile)).toBeGreaterThan(0)
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await expect.poll(() => runningLoops(tile)).toBe(0)
})

test('a small list picture holds still', async ({ page }) => {
  await openCatalog(page, 'row')
  const tile = art(page, 'reversi')
  await tile.scrollIntoViewIfNeeded()
  await expect(tile).toHaveAttribute('data-live', '1')
  expect(await runningLoops(tile)).toBe(0)
})

test('reduced motion holds a large tile still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openCatalog(page, 'detailed')
  const tile = art(page, 'reversi')
  await tile.scrollIntoViewIfNeeded()
  await expect(tile).toHaveAttribute('data-live', '1')
  expect(await runningLoops(tile)).toBe(0)
})

test('motion turned on in Settings outranks the system wish to reduce it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => localStorage.setItem('retro-motion', 'full'))
  await openCatalog(page, 'detailed')
  const tile = art(page, 'reversi')
  await tile.scrollIntoViewIfNeeded()
  await expect.poll(() => runningLoops(tile)).toBeGreaterThan(0)
})
