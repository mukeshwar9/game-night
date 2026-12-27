// Intent: TRON, SNAKE, SPACE DUEL, PAINT TURF, SUMO, PUCK RUSH and AIR HOCKEY
// are big enough to see and play with a phone held sideways (the first four were
// a 49 px square on a Pixel 4a, SUMO 4 px, the two tables 10 and 48 px tall), and
// stay as they were upright and on a computer.
import { test, expect } from '@playwright/test'
import { newPlayer, createRoom, joinViaInvite, completeOnboarding, onboard, expectNoPageErrors, ROOM_URL } from './helpers'
import { DB_ORIGIN } from './emulator.js'

const NS = 'demo-game-night-default-rtdb'
const roomId = (url) => new URL(url).pathname.split('/').pop()

// What Chrome leaves of a Pixel 4a's screen on its side, and upright.
const SIDEWAYS = { viewport: { width: 801, height: 308 }, isMobile: true, hasTouch: true }
const UPRIGHT = { viewport: { width: 392, height: 745 }, isMobile: true, hasTouch: true }
const GAMES = ['tron', 'snake', 'spaceduel', 'paint']
// How many times longer than wide each table is. Sideways it lies on its side.
const TABLES = { puckrush: 1.3, airhockey: 1.5 }

// Every arena marks its square as the box that takes the finger.
const courtOf = (page) => page.locator('.touch-none[style*="aspect-ratio"]')

async function openSolo(page, type) {
  await page.goto(`/solo/${type}`)
  await expect(page.getByTestId('start-prompt')).toBeVisible()
}

async function expectBigAndWhole(page, long = 1) {
  const court = await courtOf(page).boundingBox()
  const { height } = page.viewportSize()
  expect(court.height).toBeGreaterThan(height * 0.65)
  expect(court.width).toBeCloseTo(court.height * long, 0)
  expect(court.y + court.height).toBeLessThanOrEqual(height)
  return court
}

// A real finger: Playwright's touchscreen only taps.
async function finger(page) {
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points })
  return {
    down: (x, y) => touch('touchStart', [{ x, y }]),
    move: (x, y) => touch('touchMove', [{ x, y }]),
    up: () => touch('touchEnd', []),
  }
}

async function swipeUp(page, x, y) {
  const { down, move, up } = await finger(page)
  await down(x, y)
  for (const dy of [15, 30, 45, 60]) await move(x, y - dy)
  await up()
}

const middleOf = async (locator) => {
  const { x, y, width, height } = await locator.boundingBox()
  return { x: x + width / 2, y: y + height / 2 }
}
const howFar = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

// The pucks are dealt in turn, X then O, so 4 and 5 are the middle ones, in
// line with the gap in the wall. Your end is at the left whichever side you are.
async function flingMiddlePuck(page, side) {
  const puck = courtOf(page).locator('.arena-puck').nth(side === 'X' ? 4 : 5)
  const from = await middleOf(puck)
  const pulled = { x: from.x - 20, y: from.y }
  const { down, move, up } = await finger(page)
  await down(from.x, from.y)
  await move(pulled.x, pulled.y)
  // The finger is measured across the table's 4 px frame, the puck inside it.
  await expect.poll(async () => howFar(await middleOf(puck), pulled)).toBeLessThan(5)
  await up()
  await expect.poll(async () => (await middleOf(puck)).x, { intervals: [30] }).toBeGreaterThan(from.x + 10)
}

async function startParty(browser, options) {
  const alice = await newPlayer(browser, options)
  const bob = await newPlayer(browser, options)
  await onboard(alice.page, 'ALICE')
  await alice.page.getByTestId('start-party').click()
  await alice.page.waitForURL(ROOM_URL)
  await joinViaInvite(bob.page, alice.page.url(), 'BOB')
  await expect(bob.page.getByTestId('party-lobby')).toBeVisible()
  return { alice, bob }
}

async function playInParty({ page }, label) {
  await page.getByLabel('Search games').fill(label.toLowerCase())
  await page.getByRole('button', { name: `Play ${label}` }).click()
}

// A hidden game is in no list, so no lobby starts it, while a room already on
// it still runs: the party picks TRON, whose seats and scores are the same
// shape, and the room is then moved on in the database.
async function moveToHidden(alice, bob, type) {
  await playInParty(alice, 'TRON')
  await expect(bob.page.getByTestId('start-prompt')).toBeVisible({ timeout: 30_000 })
  const moved = await fetch(`${DB_ORIGIN}/games/${roomId(alice.page.url())}.json?ns=${NS}`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner' },
    body: JSON.stringify({ gameType: type, [`${type}ScoreX`]: 0, [`${type}ScoreO`]: 0, tronScoreX: null, tronScoreO: null }),
  })
  expect(moved.ok).toBe(true)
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

  test('/solo/sumo fills the height of the screen, with PUSH beside the ring', async ({ page }) => {
    await page.goto('/solo/sumo')
    await expect(page.getByText('PUSH TO START')).toBeVisible()
    const court = await expectBigAndWhole(page)
    const push = await page.getByRole('button', { name: 'PUSH', exact: true }).boundingBox()
    expect(push.x).toBeGreaterThanOrEqual(court.x + court.width)
    expect(push.x + push.width).toBeLessThanOrEqual(page.viewportSize().width)
    expect(push.y + push.height).toBeLessThanOrEqual(page.viewportSize().height)
    await page.getByRole('button', { name: 'PUSH', exact: true }).tap()
    await expect(page.getByText('PUSH TO START')).toBeHidden()
  })

  for (const [type, long] of Object.entries(TABLES)) {
    test(`/solo/${type} lies on its side and fills the height of the screen`, async ({ page }) => {
      await page.goto(`/solo/${type}`)
      const court = await expectBigAndWhole(page, long)
      // Your count stands at your end, the left.
      const you = await page.getByText(/^YOU (\d|·)/).boundingBox()
      const cpu = await page.getByText(/^CPU (\d|·)/).boundingBox()
      expect(you.x + you.width).toBeLessThanOrEqual(court.x)
      expect(cpu.x).toBeGreaterThanOrEqual(court.x + court.width)
    })
  }

  test('the AIR HOCKEY mallet follows the finger across the turned table', async ({ page }) => {
    await page.goto('/solo/airhockey')
    const court = await courtOf(page).boundingBox()
    const mallet = courtOf(page).locator('.bg-retro-p1.rounded-full')
    const { down, move, up } = await finger(page)
    await down(court.x + court.width * 0.17, court.y + court.height / 2)
    for (const [across, along] of [[0.35, 0.2], [0.1, 0.8]]) {
      const at = { x: court.x + court.width * across, y: court.y + court.height * along }
      await move(at.x, at.y)
      await expect.poll(async () => howFar(await middleOf(mallet), at)).toBeLessThan(3)
    }
    await up()
  })

  test('a PUCK RUSH puck pulled back flies the other way along the turned table', async ({ page }) => {
    await page.goto('/solo/puckrush')
    await flingMiddlePuck(page, 'X')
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

  test('in a PUCK RUSH room both players have the whole turned table, their own end at the left', async ({ browser }) => {
    const alice = await newPlayer(browser, SIDEWAYS)
    const bob = await newPlayer(browser, SIDEWAYS)
    await alice.page.goto('/')
    await completeOnboarding(alice.page, 'ALICE', "LET'S PLAY")
    await joinViaInvite(bob.page, await createRoom(alice.page, 'PUCK RUSH'), 'BOB')
    for (const [side, { page }] of [['X', alice], ['O', bob]]) {
      await expect(page.getByTestId('puckrush-table')).toBeVisible({ timeout: 30_000 })
      await expect(page.getByTestId('puckrush-overlay')).toBeHidden({ timeout: 30_000 })
      const court = await expectBigAndWhole(page, TABLES.puckrush)
      const forfeit = await page.getByRole('button', { name: 'FORFEIT ROUND' }).boundingBox()
      expect(forfeit.x).toBeGreaterThanOrEqual(court.x + court.width)
      expect(forfeit.y + forfeit.height).toBeLessThanOrEqual(page.viewportSize().height)
      await flingMiddlePuck(page, side)
    }
    expectNoPageErrors(alice, bob)
    await alice.context.close()
    await bob.context.close()
  })

  test('in a party the SUMO ring is whole and PUSH stands above the chat', async ({ browser }) => {
    const { alice, bob } = await startParty(browser, SIDEWAYS)
    await moveToHidden(alice, bob, 'sumo')
    const push = bob.page.getByRole('button', { name: 'PUSH', exact: true })
    await expect(push).toBeVisible({ timeout: 30_000 })
    const court = await courtOf(bob.page).boundingBox()
    const chat = await bob.page.getByTestId('shell-footer').boundingBox()
    expect(court.height).toBeGreaterThan(100)
    expect(court.y + court.height).toBeLessThanOrEqual(chat.y)
    const button = await push.boundingBox()
    expect(button.y + button.height).toBeLessThanOrEqual(chat.y)
    const forfeit = await bob.page.getByRole('button', { name: 'FORFEIT ROUND' }).boundingBox()
    expect(forfeit.y + forfeit.height).toBeLessThanOrEqual(button.y)
    expectNoPageErrors(alice, bob)
    await alice.context.close()
    await bob.context.close()
  })

  // A party keeps its faces above the game and its chat below, which leaves a
  // court shorter than the lines beside it.
  test('in a party the start prompt stays in the court and the SPACE DUEL buttons above the chat', async ({ browser }) => {
    const { alice, bob } = await startParty(browser, SIDEWAYS)
    await moveToHidden(alice, bob, 'spaceduel')
    await expect(bob.page.getByRole('button', { name: 'thrust', exact: true })).toBeVisible({ timeout: 30_000 })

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

// The upright width of SUMO's ring and the two tables: what the lines above and
// below them leave of the window's height, never wider than the page's column.
const STACKED = {
  sumo: (height) => height - 320,
  puckrush: (height) => (height - 400) / 1.3,
  airhockey: (height) => (height - 260) / 1.5,
}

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
    for (const [type, room] of Object.entries(STACKED)) {
      test(`/solo/${type} keeps its size and stands upright`, async ({ page }) => {
        await page.goto(`/solo/${type}`)
        const court = await courtOf(page).boundingBox()
        const column = await page.getByTestId('solo-header').boundingBox()
        expect(court.width).toBeCloseTo(Math.min(column.width, room(options.viewport.height)), 0)
        expect(court.height).toBeCloseTo(court.width * (TABLES[type] ?? 1), 0)
      })
    }
  })
}
