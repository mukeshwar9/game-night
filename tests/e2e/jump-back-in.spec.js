// Intent (the two-phone Tic Tac Toe report): Home's JUMP BACK IN shows the game
// a room really played last, on the host's phone and the guest's. A game left
// behind by a switch, before any result, has no tile.
import { test, expect } from '@playwright/test'
import { expectNoPageErrors, joinViaInvite, newPlayer, onboard, roomMenuPick, ROOM_URL } from './helpers.js'

const cell = (page, row, column) => page.getByRole('button', { name: new RegExp(`^Row ${row}, column ${column}, `) })
const tiles = (page) => page.getByRole('heading', { name: 'JUMP BACK IN' }).locator('..').getByRole('button')

test('jump back in follows a switch that keeps the same seats', async ({ browser }) => {
  test.setTimeout(120_000)
  const host = await newPlayer(browser)
  const guest = await newPlayer(browser)

  await test.step('a party of two starts Connect Four', async () => {
    await onboard(host.page, 'Hana')
    await host.page.getByTestId('start-party').click()
    await host.page.waitForURL(ROOM_URL)
    await joinViaInvite(guest.page, host.page.url(), 'Gus')
    await host.page.locator('[data-game="connectfour"]').click()
    await expect(host.page.getByText('YOUR TURN')).toBeVisible()
    await expect(guest.page.getByText("HANA'S TURN")).toBeVisible()
  })

  await test.step('the host switches straight to Tic Tac Toe and wins', async () => {
    await roomMenuPick(host.page, 'SWITCH GAME')
    const sheet = host.page.getByRole('dialog', { name: 'Play another game' })
    await sheet.getByRole('button', { name: /^BOARD\b/ }).click()
    await sheet.getByRole('button', { name: /^TIC TAC TOE\b/ }).first().click()
    await expect(cell(host.page, 1, 1)).toBeEnabled()
    for (const [mover, other, row, column] of [[host, guest, 1, 1], [guest, host, 2, 1], [host, guest, 1, 2], [guest, host, 2, 2], [host, guest, 1, 3]]) {
      await cell(mover.page, row, column).click()
      await expect(cell(other.page, row, column)).not.toHaveAccessibleName(/empty/)
    }
    await expect(host.page.getByText('YOU WIN!').first()).toBeVisible()
  })

  await test.step('both Homes offer Tic Tac Toe and not Connect Four', async () => {
    for (const { page } of [host, guest]) {
      await page.goto('/')
      await expect(tiles(page).first()).toContainText('TIC TAC TOE')
      await expect(tiles(page).filter({ hasText: /^CONNECT FOUR/ })).toHaveCount(0)
    }
  })

  expectNoPageErrors(host, guest)
})
