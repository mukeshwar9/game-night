// Round to round on a phone (Android and iPhone review, December 2026): one
// result card with one score that reads the same on both phones, a picked game
// that starts at once, one header row in rooms and solo games, one row of faces
// in Sketch, a short game list, and a first Home that meets a new player.
import { test, expect } from '@playwright/test'
import { contrastRatio } from '../../src/lib/themeContrast.js'
import { completeOnboarding, expectNoPageErrors, newPlayer, onboard, openGameMenu, ROOM_URL } from './helpers.js'

const PHONE = { viewport: { width: 412, height: 870 }, hasTouch: true, isMobile: true }

const close = async (...players) => {
  expectNoPageErrors(...players)
  for (const { context } of players) await context.close()
}

const box = (locator) => locator.evaluate(el => {
  const r = el.getBoundingClientRect()
  return { top: r.top, bottom: r.bottom, width: r.width, height: r.height }
})

async function openParty(browser) {
  const host = await newPlayer(browser, PHONE)
  const guest = await newPlayer(browser, PHONE)
  await onboard(host.page, 'Asha')
  await host.page.getByTestId('start-party').click()
  await host.page.waitForURL(ROOM_URL)
  await onboard(guest.page, 'Ben')
  await guest.page.goto(host.page.url())
  const invited = guest.page.getByRole('heading', { name: /YOU.RE INVITED/ })
  const lobby = guest.page.getByTestId('party-lobby')
  await expect(invited.or(lobby)).toBeVisible()
  if (await invited.isVisible()) await completeOnboarding(guest.page, 'Ben', 'JOIN GAME')
  await expect(host.page.getByTestId('party-count')).toHaveText('2 / 4')
  return { host, guest }
}

const pick = async (page, label) => {
  await page.getByTestId('party-lobby').getByRole('textbox', { name: 'Search games' }).fill(label)
  await page.getByRole('button', { name: `Play ${label}`, exact: true }).click()
}

test('a party duel starts at once, and its result is one card with one score', async ({ browser }) => {
  test.setTimeout(180_000)
  const { host, guest } = await openParty(browser)
  const both = [host.page, guest.page]

  await test.step('the pick goes straight to the board, no second set-up screen', async () => {
    await pick(host.page, 'TIC TAC TOE')
    await expect(host.page.getByText('YOUR TURN')).toBeVisible()
    for (const page of both) await expect(page.getByRole('button', { name: /^START/ })).toHaveCount(0)
  })

  await test.step('the room header is one row with full-size targets', async () => {
    for (const control of [host.page.getByRole('button', { name: 'Room menu' }), host.page.getByRole('link', { name: 'Home', exact: true })]) {
      const target = await box(control)
      expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(44)
    }
  })

  await test.step('X wins the top row', async () => {
    const cell = (page, n) => page.getByRole('button', { name: new RegExp(`^Row ${Math.floor(n / 3) + 1}, column ${(n % 3) + 1}`) })
    const [first, second] = [host.page, guest.page]
    for (const [page, n] of [[first, 0], [second, 3], [first, 1], [second, 4], [first, 2]]) {
      await expect(cell(page, n)).toBeEnabled()
      await cell(page, n).click()
    }
  })

  await test.step('both phones show one card; the scores never contradict', async () => {
    for (const page of both) await expect(page.getByTestId('result-card')).toHaveCount(1)
    await expect(host.page.getByTestId('result-card')).toContainText('YOU WIN!')
    await expect(guest.page.getByTestId('result-card')).toContainText('ASHA WINS!')
    await expect(host.page.getByTestId('series-line')).toContainText('1–0')
    await expect(guest.page.getByTestId('series-line')).toContainText('0–1')
    const card = await box(guest.page.getByTestId('result-card'))
    expect(card.bottom).toBeLessThanOrEqual(870)
    await expect(host.page.getByRole('button', { name: 'PLAY AGAIN' })).toBeVisible()
    await expect(host.page.getByTestId('back-to-party')).toHaveCount(1)
  })
  await close(host, guest)
})

test('Sketch in a party shows each player once, and the drawing can still be reported', async ({ browser }) => {
  test.setTimeout(180_000)
  const { host, guest } = await openParty(browser)
  const both = [host.page, guest.page]
  await pick(host.page, 'SKETCH')
  await host.page.getByRole('button', { name: 'START ROUND' }).click()
  // Asha joined first, so she draws first.
  await host.page.getByRole('button').filter({ hasText: /(EASY|MEDIUM|HARD) ·/ }).first().click()
  const guesser = guest.page
  await expect(guesser.getByLabel('Your guess')).toBeVisible()
  for (const page of both) {
    await expect(page.getByTestId('sketch-faces')).toHaveCount(0)
    await expect(page.getByTestId('shell-role')).toHaveCount(1)
    await expect(page.getByRole('button', { name: 'SWITCH GAME' })).toHaveCount(0)
  }
  await guesser.getByRole('button', { name: 'Drawing menu' }).click()
  await expect(guesser.getByRole('dialog', { name: 'Artist menu' }).getByRole('button', { name: 'REPORT DRAWING' })).toBeVisible()
  await close(host, guest)
})

test.describe('one phone', () => {
  test.use(PHONE)

  test('a solo board starts under one header row', async ({ page }) => {
    await page.goto('/solo/tictactoe')
    await expect(page.getByRole('heading', { level: 1, name: 'TIC TAC TOE' })).toBeVisible()
    const cell = page.getByRole('button', { name: /^Row 1, column 1/ })
    await expect(cell).toBeVisible()
    // The board used to start at about half of the screen.
    expect((await box(cell)).top).toBeLessThan(870 * 0.3)
    expect((await box(page.getByTestId('solo-header'))).height).toBeLessThanOrEqual(56)
    const menu = await openGameMenu(page)
    for (const name of ['SWITCH GAME', 'HOW TO PLAY', 'SETTINGS']) await expect(menu.getByRole('button', { name })).toBeVisible()
  })

  test('the game list opens short, with the first games at the top', async ({ page }) => {
    await onboard(page, 'Asha')
    await page.goto('/games')
    const search = page.getByRole('textbox', { name: 'Search games' })
    await expect(search).toBeVisible()
    expect((await box(search)).top).toBeLessThan(140)
    // Detailed tiles made this page over 12,000 px tall.
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(9000)
    await page.getByRole('button', { name: 'Filter and view' }).click()
    const sheet = page.getByRole('dialog', { name: 'Filter games' })
    await sheet.getByRole('button', { name: 'Detailed view' }).click()
    await sheet.getByRole('button', { name: /^SHOW \d+ GAMES$/ }).click()
    await page.reload()
    await page.getByRole('button', { name: 'Filter and view' }).click()
    await expect(sheet.getByRole('button', { name: 'Detailed view' })).toHaveAttribute('aria-pressed', 'true')
  })

  test('a favourite heart is a full-size target', async ({ page }) => {
    await onboard(page, 'Asha')
    await page.goto('/games')
    const heart = await box(page.getByRole('button', { name: 'Add to favorites' }).first())
    expect(Math.min(heart.width, heart.height)).toBeGreaterThanOrEqual(44)
  })

  test('the first Home meets a new player, with START A PARTY above any offer', async ({ page }) => {
    await onboard(page, 'Asha')
    await expect(page.getByRole('heading', { name: 'WHAT DO YOU WANT TO PLAY?' })).toBeVisible()
    await expect(page.getByText('READY FOR ANOTHER ROUND?')).toHaveCount(0)
    expect((await box(page.getByTestId('start-party'))).top).toBeLessThan(870 / 2)
  })
})

// True when the middle of the element is what a tap there would hit, that is,
// nothing is drawn over it and it is on screen without scrolling.
const uncovered = (locator) => locator.evaluate(el => {
  const r = el.getBoundingClientRect()
  return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
})

// WCAG contrast of an element's ink on the ground drawn behind it. The ground is
// the commonest colour in a picture of it with the ink hidden, so a scene that
// shows through counts.
async function contrast(locator) {
  const channels = (css) => css.match(/[\d.]+/g).slice(0, 3).map(Number)
  const ink = channels(await locator.evaluate(el => getComputedStyle(el).color))
  const png = (await locator.screenshot({
    animations: 'disabled',
    style: '* { color: transparent !important; text-shadow: none !important }',
  })).toString('base64')
  const ground = await locator.page().evaluate(async (png) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), c => c.charCodeAt(0))]))
    const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d')
    canvas.drawImage(image, 0, 0)
    const { data } = canvas.getImageData(0, 0, image.width, image.height)
    const seen = new Map()
    for (let i = 0; i < data.length; i += 4) {
      const rgb = data.slice(i, i + 3).join()
      seen.set(rgb, (seen.get(rgb) ?? 0) + 1)
    }
    return [...seen].sort((a, b) => b[1] - a[1])[0][0]
  }, png)
  return contrastRatio(ink, channels(ground))
}
const AA_TEXT = 4.5

// Two asks for the person waiting: the result card must not hide who plays next,
// and in Shoreline the room's header and their place in line must be readable
// below the party's faces.
test('a person waiting in line reads the room header, their place and UP NEXT', async ({ browser }) => {
  test.setTimeout(180_000)
  const { host, guest } = await openParty(browser)
  const waiting = await newPlayer(browser, { ...PHONE, viewport: { width: 393, height: 760 } })
  await waiting.context.addInitScript(() => localStorage.setItem('retro-theme', 'shoreline'))
  await onboard(waiting.page, 'Cara')
  await waiting.page.goto(host.page.url())
  const invited = waiting.page.getByRole('heading', { name: /YOU.RE INVITED/ })
  const lobby = waiting.page.getByTestId('party-lobby')
  await expect(invited.or(lobby)).toBeVisible()
  if (await invited.isVisible()) await completeOnboarding(waiting.page, 'Cara', 'JOIN GAME')
  await expect(host.page.getByTestId('party-count')).toHaveText('3 / 4')

  await pick(host.page, 'TIC TAC TOE')
  await expect(host.page.getByText('YOUR TURN')).toBeVisible()
  await test.step('the header and their place in line are readable in Shoreline', async () => {
    const place = waiting.page.getByTestId('line-place')
    await expect(place).toHaveText("YOU'RE NEXT IN LINE")
    const header = waiting.page.getByTestId('room-header')
    for (const [what, part] of Object.entries({
      'the back arrow': header.getByRole('link', { name: 'Home' }),
      'the game name': header.getByText('TIC TAC TOE', { exact: true }),
      'the room code': header.getByText(host.page.url().split('/').pop(), { exact: true }),
      'the watcher count': header.getByText('1 WATCHING'),
      'the full screen button': header.getByTestId('focus-enter'),
      'the menu': header.getByRole('button', { name: 'Room menu' }),
      'their place in line': place,
    })) expect.soft(await contrast(part), what).toBeGreaterThanOrEqual(AA_TEXT)
  })
  const cell = (page, n) => page.getByRole('button', { name: new RegExp(`^Row ${Math.floor(n / 3) + 1}, column ${(n % 3) + 1}`) })
  for (const [page, n] of [[host.page, 0], [guest.page, 3], [host.page, 1], [guest.page, 4], [host.page, 2]]) await cell(page, n).click()

  await expect(waiting.page.getByTestId('result-card')).toBeVisible()
  for (const text of ['WINNER STAYS · UP NEXT', 'Cara (YOU)']) {
    await expect.poll(() => uncovered(waiting.page.getByText(text)), { message: `${text} is uncovered` }).toBe(true)
  }
  await close(host, guest, waiting)
})

// Shoreline prints the header in white over the sea; the CPU level chip in that
// header is a cream card, so its words need dark ink.
test('the CPU level chip is readable in Shoreline', async ({ browser }) => {
  const player = await newPlayer(browser, PHONE)
  await player.context.addInitScript(() => localStorage.setItem('retro-theme', 'shoreline'))
  await onboard(player.page, 'Asha')
  await player.page.goto('/solo/tictactoe')
  expect(await contrast(player.page.getByTestId('level-chip'))).toBeGreaterThanOrEqual(AA_TEXT)
  await close(player)
})
