// Intent: TRON, SNAKE, SPACE DUEL and PAINT TURF are big enough to see and play
// with a phone held sideways (the arena was a 49 px square on a Pixel 4a), and
// stay as they were upright and on a computer.
import { test, expect } from '@playwright/test'
import { newPlayer, createRoom, joinViaInvite, completeOnboarding, onboard, expectNoPageErrors, ROOM_URL } from './helpers'

// What Chrome leaves of a Pixel 4a's screen on its side, and upright.
const SIDEWAYS = { viewport: { width: 801, height: 308 }, isMobile: true, hasTouch: true }
const UPRIGHT = { viewport: { width: 392, height: 745 }, isMobile: true, hasTouch: true }
const GAMES = ['tron', 'snake', 'spaceduel', 'paint']

// Every arena marks its square as the box that takes the finger.
const courtOf = (page) => page.locator('.touch-none[style*="aspect-ratio"]')

async function openSolo(page, type) {
  await page.goto(`/solo/${type}`)
  await expect(page.getByTestId('start-prompt')).toBeVisible()
}

async function expectBigAndWhole(page) {
  const court = await courtOf(page).boundingBox()
  const { height } = page.viewportSize()
  expect(court.height).toBeGreaterThan(height * 0.65)
  expect(court.width).toBeCloseTo(court.height, 0)
  expect(court.y + court.height).toBeLessThanOrEqual(height)
  return court
}

// A real finger: Playwright's touchscreen only taps.
async function swipeUp(page, x, y) {
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points })
  await touch('touchStart', [{ x, y }])
  for (const dy of [15, 30, 45, 60]) await touch('touchMove', [{ x, y: y - dy }])
  await touch('touchEnd', [])
}

test.describe('phone held sideways', () => {
  test.use(SIDEWAYS)

  for (const type of GAMES) {
    test(`/solo/${type} fills the height of the screen, with nothing on top of it`, async ({ page }) => {
      await openSolo(page, type)
      const court = await expectBigAndWhole(page)
      // The names stand either side of the court.
      const you = await page.getByText(/^YOU( \(YOU\))?$/).boundingBox()
      const bot = await page.getByText('BOT', { exact: true }).boundingBox()
      expect(you.x + you.width).toBeLessThanOrEqual(court.x)
      expect(bot.x).toBeGreaterThanOrEqual(court.x + court.width)
    })
  }

  test('a swipe beside the TRON court starts the round and steers', async ({ page }) => {
    await openSolo(page, 'tron')
    const court = await courtOf(page).boundingBox()
    const cycle = page.locator('[style*="translate("]').first()
    const row = () => cycle.evaluate((el) => parseFloat(el.style.transform.split(',')[1]))
    const start = await row()
    await swipeUp(page, court.x / 2, court.y + court.height / 2)
    // The cycle sets off to the right, so only a turn changes its row.
    await expect.poll(row, { intervals: [50] }).toBeLessThan(start)
  })

  test('the SPACE DUEL buttons stand beside the court, in reach and in view', async ({ page }) => {
    await openSolo(page, 'spaceduel')
    const court = await courtOf(page).boundingBox()
    const { width, height } = page.viewportSize()
    for (const [name, side] of [['rotate left', 'left'], ['rotate right', 'left'], ['thrust', 'right'], ['fire', 'right']]) {
      const box = await page.getByRole('button', { name, exact: true }).boundingBox()
      expect(box.x, name).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width, name).toBeLessThanOrEqual(width)
      expect(box.y + box.height, name).toBeLessThanOrEqual(height)
      if (side === 'left') expect(box.x + box.width, name).toBeLessThanOrEqual(court.x)
      else expect(box.x, name).toBeGreaterThanOrEqual(court.x + court.width)
    }
  })

  test('a room fits the court and FORFEIT on the screen', async ({ browser }) => {
    const alice = await newPlayer(browser, SIDEWAYS)
    const bob = await newPlayer(browser, SIDEWAYS)
    await alice.page.goto('/')
    await completeOnboarding(alice.page, 'ALICE', "LET'S PLAY")
    await joinViaInvite(bob.page, await createRoom(alice.page, 'SNAKE'), 'BOB')
    for (const { page } of [alice, bob]) {
      await expect(page.getByTestId('start-prompt')).toContainText('TO START', { timeout: 30_000 })
      const court = await expectBigAndWhole(page)
      const forfeit = await page.getByRole('button', { name: 'FORFEIT ROUND' }).boundingBox()
      expect(forfeit.x).toBeGreaterThanOrEqual(court.x + court.width)
      expect(forfeit.y + forfeit.height).toBeLessThanOrEqual(page.viewportSize().height)
    }
    expectNoPageErrors(alice, bob)
    await alice.context.close()
    await bob.context.close()
  })

  // A party keeps its faces above the game and its chat below, which leaves a
  // court shorter than the lines beside it.
  test('in a party the start prompt stays in the court and the SPACE DUEL buttons above the chat', async ({ browser }) => {
    const alice = await newPlayer(browser, SIDEWAYS)
    const bob = await newPlayer(browser, SIDEWAYS)
    await onboard(alice.page, 'ALICE')
    await alice.page.getByTestId('start-party').click()
    await alice.page.waitForURL(ROOM_URL)
    await joinViaInvite(bob.page, alice.page.url(), 'BOB')
    await expect(bob.page.getByTestId('party-lobby')).toBeVisible()
    await alice.page.getByLabel('Search games').fill('space duel')
    await alice.page.getByRole('button', { name: 'Play SPACE DUEL' }).click()

    const prompt = bob.page.getByTestId('start-prompt')
    await expect(prompt).toContainText('TO START', { timeout: 30_000 })
    const court = await courtOf(bob.page).boundingBox()
    const box = await prompt.boundingBox()
    expect(box.y).toBeGreaterThanOrEqual(court.y)
    expect(box.y + box.height).toBeLessThanOrEqual(court.y + court.height)
    const chat = await bob.page.getByTestId('shell-footer').boundingBox()
    for (const name of ['rotate left', 'rotate right', 'thrust', 'fire']) {
      const button = await bob.page.getByRole('button', { name, exact: true }).boundingBox()
      expect(button.y + button.height / 2, name).toBeLessThan(chat.y)
    }
    expectNoPageErrors(alice, bob)
    await alice.context.close()
    await bob.context.close()
  })
})

// Upright the arena is as wide as the page's column. On a computer it leaves
// 260 px of the window's height to what stands above and below it.
for (const [where, options, side] of [
  ['an upright phone', UPRIGHT, (column) => column.width],
  ['a computer', { viewport: { width: 1280, height: 640 } }, () => 640 - 260],
]) {
  test.describe(where, () => {
    test.use(options)
    for (const type of GAMES) {
      test(`/solo/${type} keeps its size and its stack`, async ({ page }) => {
        await openSolo(page, type)
        const court = await courtOf(page).boundingBox()
        expect(court.width).toBeCloseTo(side(await page.getByTestId('solo-header').boundingBox()), 0)
        const you = await page.getByText(/^YOU( \(YOU\))?$/).boundingBox()
        expect(you.y).toBeGreaterThanOrEqual(court.y + court.height)
      })
    }
  })
}
