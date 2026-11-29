// A Hard board-game bot plays its move from a Web Worker, and still plays it
// on the main thread when Workers are unavailable. Solo Connect Four on HARD:
// the human drops a disc, the bot must answer with one.
import { test, expect } from '@playwright/test'

const botDiscs = (page) => page.getByTestId(/^c4-cell-/).and(page.locator('[aria-label$=", O"], [aria-label*=", O,"]'))

async function playOneMove(page) {
  await page.addInitScript(() => localStorage.setItem('bot-difficulty-connectfour', 'hard'))
  await page.goto('/solo/connectfour')
  await page.getByTestId('c4-cell-5-3').click()
  await expect(botDiscs(page)).toHaveCount(1, { timeout: 15_000 })
}

test('Hard Connect Four bot moves from a Web Worker', async ({ page }) => {
  const workers = []
  page.on('worker', w => workers.push(w.url()))
  await playOneMove(page)
  expect(workers.some(u => u.includes('demoBots.worker'))).toBe(true)
})

test('Hard Connect Four bot still moves when Workers are unavailable', async ({ page }) => {
  await page.addInitScript(() => { delete window.Worker })
  const workers = []
  page.on('worker', w => workers.push(w.url()))
  await playOneMove(page)
  expect(workers.filter(u => u.includes('demoBots.worker'))).toHaveLength(0)
})
