// Round to round on a phone (Android and iPhone review, December 2026): one
// result card with one score that reads the same on both phones, a picked game
// that starts at once, one header row in rooms and solo games, one row of faces
// in Sketch, a short game list, and a first Home that meets a new player.
import { test, expect } from '@playwright/test'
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
