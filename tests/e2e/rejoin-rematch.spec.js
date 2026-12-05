// Phase 4 of the two-phone plan: a player drops mid-game (offline, reload,
// closed tab) and comes back to the same seat, the match finishes, and PLAY
// AGAIN starts a clean second round for both.
import { test, expect } from '@playwright/test'
import { createRoom, expectNoPageErrors, joinViaInvite, newPlayer, onboard } from './helpers.js'

test.describe.configure({ timeout: 180_000 })

const cell = (page, row, col) => page.getByRole('button', { name: new RegExp(`^Row ${row}, column ${col}, `) })
const occupiedBy = (symbol) => new RegExp(`^Row \\d, column \\d, ${symbol}(,|$)`)
const emptyCell = /^Row \d, column \d, empty/

async function play(mover, watcher, row, col, symbol) {
  await expect(mover.page.getByText('YOUR TURN')).toBeVisible()
  await cell(mover.page, row, col).click()
  await expect(cell(mover.page, row, col)).toHaveAccessibleName(occupiedBy(symbol))
  await expect(cell(watcher.page, row, col)).toHaveAccessibleName(occupiedBy(symbol), { timeout: 15_000 })
}

test('a dropped player rejoins the same seat and both can rematch', async ({ browser }) => {
  const alice = await newPlayer(browser)
  const bob = await newPlayer(browser)
  let url

  await test.step('Alice and Bob start a Tic Tac Toe round', async () => {
    await onboard(alice.page, 'Alice')
    url = await createRoom(alice.page, 'TIC TAC TOE')
    await joinViaInvite(bob.page, url, 'Bob')
    await expect(alice.page.getByText('YOUR TURN')).toBeVisible()
  })

  await play(alice, bob, 2, 2, 'X')
  await play(bob, alice, 1, 1, 'O')

  await test.step('Bob loses the link, Alice plays on, Bob reconnects to the same seat', async () => {
    await bob.context.setOffline(true)
    await expect(alice.page.getByText('YOUR TURN')).toBeVisible()
    await cell(alice.page, 1, 2).click()
    await expect(cell(alice.page, 1, 2)).toHaveAccessibleName(occupiedBy('X'))
    await bob.context.setOffline(false)
    await expect(cell(bob.page, 1, 2)).toHaveAccessibleName(occupiedBy('X'), { timeout: 45_000 })
    await expect(bob.page.getByText('YOUR TURN')).toBeVisible({ timeout: 45_000 })
  })

  await test.step('Bob reloads the page and keeps his seat and the board', async () => {
    await bob.page.reload()
    await expect(bob.page.getByText('YOUR TURN')).toBeVisible({ timeout: 30_000 })
    await expect(cell(bob.page, 2, 2)).toHaveAccessibleName(occupiedBy('X'))
    await expect(bob.page.getByRole('heading', { name: /YOU.RE INVITED/ })).toHaveCount(0)
    await play(bob, alice, 1, 3, 'O')
  })

  await test.step('Bob closes the tab and opens the room link in a new one', async () => {
    await bob.page.close()
    bob.page = await bob.context.newPage()
    bob.page.on('pageerror', (err) => bob.errors.push(err))
    await bob.page.goto(url)
    await expect(bob.page.getByText("ALICE'S TURN")).toBeVisible({ timeout: 30_000 })
    await expect(bob.page.getByRole('heading', { name: /YOU.RE INVITED/ })).toHaveCount(0)
    await expect(cell(bob.page, 1, 3)).toHaveAccessibleName(occupiedBy('O'))
  })

  await test.step('the round finishes with Bob\'s rejoined seat', async () => {
    await play(alice, bob, 3, 2, 'X')
    await expect(alice.page.getByText('YOU WIN!')).toBeVisible()
    await expect(bob.page.getByText('ALICE WINS!')).toBeVisible()
  })

  await test.step('PLAY AGAIN: one asks, the other accepts, a fresh board starts', async () => {
    await alice.page.getByRole('button', { name: /PLAY AGAIN/ }).first().click()
    await bob.page.getByRole('button', { name: /ACCEPT|PLAY AGAIN/ }).first().click()
    for (const { page } of [alice, bob]) {
      await expect(cell(page, 2, 2)).toHaveAccessibleName(emptyCell, { timeout: 15_000 })
      await expect(cell(page, 1, 1)).toHaveAccessibleName(emptyCell)
    }
  })

  expectNoPageErrors(alice, bob)
  await alice.context.close()
  await bob.context.close()
})

