// POP POSTER on the Games screen. Intents: it is the default look; a drawing
// moves gently only while on screen; small pictures hold still; and reduced
// motion holds every picture still.
import { expect, test } from '@playwright/test'

async function openCatalog(page, view) {
  await page.addInitScript((v) => {
    localStorage.setItem('onboarded', '1')
    localStorage.setItem('gn-catalog-view', v)
  }, view)
  await page.goto('/games')
}

const art = (page, type) => page.locator(`[data-game-art="${type}"]`).first()
const runningLoops = (tile) => tile.evaluate(el => el.getAnimations({ subtree: true }).filter(a => a.playState === 'running').length)

test('a large tile moves while on screen and rests once scrolled away', async ({ page }) => {
  await openCatalog(page, 'detailed')
  const tile = art(page, 'tictactoe')
  await tile.scrollIntoViewIfNeeded()
  await expect.poll(() => runningLoops(tile)).toBeGreaterThan(0)
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await expect.poll(() => runningLoops(tile)).toBe(0)
})

test('a small list picture holds still', async ({ page }) => {
  await openCatalog(page, 'row')
  const tile = art(page, 'tictactoe')
  await tile.scrollIntoViewIfNeeded()
  await expect(tile).toHaveAttribute('data-live', '1')
  expect(await runningLoops(tile)).toBe(0)
})

test('reduced motion holds a large tile still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openCatalog(page, 'detailed')
  const tile = art(page, 'tictactoe')
  await tile.scrollIntoViewIfNeeded()
  await expect(tile).toHaveAttribute('data-live', '1')
  expect(await runningLoops(tile)).toBe(0)
})
