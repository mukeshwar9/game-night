// Intent: solo moves in Connect Four, Tic Tac Toe, Reversi, Hex and Checkers
// play the room's move sound, with a different one for captures.
import { test, expect } from '@playwright/test'

// Records the pitch of every tone the page asks the audio engine for.
async function recordTones(page) {
  await page.addInitScript(() => {
    window.__tones = []
    const create = BaseAudioContext.prototype.createOscillator
    BaseAudioContext.prototype.createOscillator = function () {
      const osc = create.call(this)
      const set = osc.frequency.setValueAtTime.bind(osc.frequency)
      osc.frequency.setValueAtTime = (value, at) => { window.__tones.push(value); return set(value, at) }
      return osc
    }
    localStorage.setItem('music', 'off')
  })
}
const heard = (page, pitch) => page.evaluate((p) => window.__tones.includes(p), pitch)

// The room's move tone for each side (sounds.move).
const X_MOVE = 440
const O_MOVE = 330

const FIRST_MOVE = {
  tictactoe: (page) => page.getByRole('button', { name: 'Row 1, column 1, empty' }),
  connectfour: (page) => page.getByRole('button', { name: /^Column 1,/ }),
  reversi: (page) => page.locator('button:enabled[aria-label*="legal move"]').first(),
  hex: (page) => page.getByTestId('hex-cell-5-5'),
}

for (const [type, move] of Object.entries(FIRST_MOVE)) {
  test(`/solo/${type} sounds both your move and the CPU's`, async ({ page }) => {
    await recordTones(page)
    await page.goto(`/solo/${type}`)
    await move(page).click()
    await expect.poll(() => heard(page, X_MOVE)).toBe(true)
    await expect.poll(() => heard(page, O_MOVE)).toBe(true)
  })
}

test('/solo/checkers sounds a plain move by side', async ({ page }) => {
  await recordTones(page)
  await page.goto('/solo/checkers')
  await page.locator('[data-testid^="checkers-cell-5-"]:enabled').first().click()
  await page.locator('button[aria-label*="move here"]').first().click()
  await expect.poll(() => heard(page, X_MOVE)).toBe(true)
  await expect.poll(() => heard(page, O_MOVE)).toBe(true)
})

const CAPTURE = 200 // sounds.bust

test('/solo/checkers sounds a capture differently, for you and for the CPU', async ({ page }) => {
  // A fixed bot and a fixed choice of moves reach a capture by both sides.
  await page.addInitScript(() => { Math.random = () => 0 })
  await recordTones(page)
  await page.goto('/solo/checkers')

  const mine = page.locator('[data-testid^="checkers-cell-"]:enabled')
  const target = page.locator('button[aria-label*="move here"]')
  const men = async (side) => Number((await page.getByText(new RegExp(`^${side} · \\d+ MEN$`)).innerText()).match(/\d+/)[0])
  const clearTones = () => page.evaluate(() => { window.__tones.length = 0 })
  const sounded = new Set()
  for (let turn = 0; turn < 40 && sounded.size < 2; turn++) {
    await expect(page.getByText('YOUR MOVE')).toBeVisible()
    const [botMen, myMen] = [await men('BOT'), await men('YOU')]
    await mine.first().click()
    await clearTones()
    await target.first().click()
    if (await men('BOT') < botMen) {
      expect(await heard(page, CAPTURE), 'your capture').toBe(true)
      sounded.add('yours')
    }
    await clearTones()
    await expect(page.getByText('YOUR MOVE')).toBeVisible()
    if (await men('YOU') < myMen) {
      expect(await heard(page, CAPTURE), "the CPU's capture").toBe(true)
      sounded.add('cpu')
    }
  }
  expect([...sounded].sort()).toEqual(['cpu', 'yours'])
})
