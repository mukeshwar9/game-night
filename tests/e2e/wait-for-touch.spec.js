// Intent: TRON, SNAKE, SPACE DUEL and PAINT TURF wait on a still first frame
// until the player touches, solo and in rooms (TRON used to end untouched in
// 3 to 5 seconds).
import { test, expect } from '@playwright/test'
import { newPlayer, createRoom, joinViaInvite, completeOnboarding, expectNoPageErrors } from './helpers'

// Longer than an unsteered TRON round took to end.
const UNTOUCHED_MS = 8000

// What moves first in each game once the round runs.
const texts = (locator) => locator.allTextContents()
const SOLO = {
  tron: (page) => texts(page.getByText(/^(YOU CRASHED|OPPONENT CRASHED|DRAW)$/)),
  // SNAKE wraps and can run for minutes, so read where the segments are drawn.
  snake: (page) => page.locator('[style*="translate("]').evaluateAll((els) => els.map((el) => el.style.transform)),
  spaceduel: (page) => texts(page.getByText(/^\d+s LEFT/)),
  paint: (page) => texts(page.getByText('SEC LEFT').locator('..')),
}

for (const [type, moving] of Object.entries(SOLO)) {
  test(`/solo/${type} holds its first frame until a key or a touch`, async ({ page }) => {
    await page.clock.install()
    await page.goto(`/solo/${type}`)
    const prompt = page.getByTestId('start-prompt')
    await expect(prompt).toBeVisible()
    const before = await moving(page)

    await page.clock.runFor(UNTOUCHED_MS)
    await expect(prompt).toBeVisible()
    expect(await moving(page)).toEqual(before)

    await page.keyboard.press('ArrowUp')
    await expect(prompt).toBeHidden()
    await page.clock.runFor(UNTOUCHED_MS)
    await expect.poll(() => moving(page)).not.toEqual(before)
  })
}

// The prompt ignores the pointer, so this press lands on the arena under it.
async function touchArena(page) {
  const box = await page.getByTestId('start-prompt').boundingBox()
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

async function openRoom(browser, label) {
  const alice = await newPlayer(browser)
  const bob = await newPlayer(browser)
  await alice.page.goto('/')
  await completeOnboarding(alice.page, 'ALICE', "LET'S PLAY")
  const url = await createRoom(alice.page, label)
  await joinViaInvite(bob.page, url, 'BOB')
  const prompts = [alice, bob].map((p) => p.page.getByTestId('start-prompt'))
  for (const prompt of prompts) await expect(prompt).toContainText('TO START', { timeout: 30_000 })
  return { alice, bob, prompts }
}

async function closeRoom(alice, bob) {
  expectNoPageErrors(alice, bob)
  await alice.context.close()
  await bob.context.close()
}

// One per loop: the shared tick driver, the shared frame driver and SNAKE's own.
for (const label of ['TRON', 'SPACE DUEL', 'PAINT TURF', 'SNAKE']) {
  test(`${label} room waits for both players to touch`, async ({ browser }) => {
    const { alice, bob, prompts } = await openRoom(browser, label)

    await touchArena(alice.page)
    await expect(prompts[0]).toContainText('WAITING FOR BOB')
    // The observation window: a round that started on one touch would be running by now.
    await alice.page.waitForTimeout(4000)
    await expect(prompts[0]).toContainText('WAITING FOR BOB')
    await expect(prompts[1]).toContainText('TO START')

    await touchArena(bob.page)
    for (const prompt of prompts) await expect(prompt).toBeHidden()
    await closeRoom(alice, bob)
  })
}

// Long enough that the reloaded host's snapshot numbers, which restart at 0,
// would take far longer to pass the old ones than the start is given below.
const HELD_BEFORE_RELOAD_MS = 20_000

test('a room still starts after the host reloads while waiting', async ({ browser }) => {
  const { alice, bob, prompts } = await openRoom(browser, 'TRON')
  await touchArena(bob.page)
  await expect(prompts[0]).toContainText('TO START')
  await expect(prompts[1]).toContainText('WAITING FOR ALICE')
  await bob.page.waitForTimeout(HELD_BEFORE_RELOAD_MS)

  await alice.page.reload()
  await expect(prompts[0]).toContainText('TO START', { timeout: 30_000 })
  await touchArena(alice.page)
  for (const prompt of prompts) await expect(prompt).toBeHidden({ timeout: 10_000 })
  await closeRoom(alice, bob)
})

// The second cycle's head, in cells down the grid.
const guestRow = (page) => page.locator('[style*="translate("]').nth(1)
  .evaluate((el) => parseFloat(el.style.transform.split(',')[1]) / 100)

test("a TRON guest's last turn before the start is the one taken", async ({ browser }) => {
  const { alice, bob, prompts } = await openRoom(browser, 'TRON')
  const startRow = await guestRow(alice.page)

  // The guest's cycle heads left: up, then a change of mind.
  await bob.page.keyboard.press('ArrowUp')
  await expect(prompts[1]).toContainText('WAITING FOR ALICE')
  await bob.page.waitForTimeout(500)
  await bob.page.keyboard.press('ArrowDown')

  await touchArena(alice.page)
  await expect.poll(() => guestRow(alice.page), { intervals: [50] }).not.toBe(startRow)
  expect(await guestRow(alice.page)).toBeGreaterThan(startRow)
  await closeRoom(alice, bob)
})

test("a SNAKE guest's last turn before the start is taken on the first step", async ({ browser }) => {
  const { alice, bob, prompts } = await openRoom(browser, 'SNAKE')

  // The guest's snake heads left: up, then a change of mind.
  await bob.page.keyboard.press('ArrowUp')
  await expect(prompts[1]).toContainText('WAITING FOR ALICE')
  await bob.page.waitForTimeout(500)
  await bob.page.keyboard.press('ArrowDown')
  await bob.page.waitForTimeout(500)

  // Both snakes are the same length, X's segments first. Keep where the second
  // head stood, and where its first move put it, on the host's own screen.
  await alice.page.evaluate(() => {
    const segments = document.querySelectorAll('[style*="translate("]')
    const head = segments[segments.length / 2]
    const cell = () => head.style.transform.match(/[\d.]+/g).map((v) => Number(v) / 100)
    const from = cell()
    new MutationObserver((_, observer) => {
      const to = cell()
      if (to[0] === from[0] && to[1] === from[1]) return
      window.__firstStep = [to[0] - from[0], to[1] - from[1]]
      observer.disconnect()
    }).observe(head, { attributes: true, attributeFilter: ['style'] })
  })
  await touchArena(alice.page)
  await expect.poll(() => alice.page.evaluate(() => window.__firstStep)).toEqual([0, 1])
  await closeRoom(alice, bob)
})
