// Asked for: six people who meet in a party game's own room, switch to a
// two-player game and press BACK TO PARTY all stay in, and each always finds
// their own face in the party header.
import { test, expect } from '@playwright/test'
import { createRoom, expectNoPageErrors, joinViaInvite, newPlayer, onboard } from './helpers.js'

const NAMES = ['Asha', 'Ben', 'Caro', 'Dev', 'Eli', 'Fay']

test('six friends stay together through a two-player game and BACK TO PARTY', async ({ browser }) => {
  test.setTimeout(300_000)
  const players = []
  for (const name of NAMES) players.push({ name, ...await newPlayer(browser, { viewport: { width: 390, height: 844 } }) })
  const [host, ...guests] = players
  const ownFace = (page) => page.getByTestId('shell-tile').filter({ hasText: 'YOU' })

  await test.step('six meet in a Herd Mind room', async () => {
    await onboard(host.page, host.name)
    const url = await createRoom(host.page, 'HERD MIND')
    for (const g of guests) await joinViaInvite(g.page, url, g.name)
    await expect(host.page.getByText(/^PLAYERS \(6\)/)).toBeVisible()
  })

  await test.step('the host switches the room to Tic Tac Toe', async () => {
    await host.page.getByRole('button', { name: 'SWITCH GAME', exact: true }).click()
    const sheet = host.page.getByRole('dialog', { name: 'Play another game' })
    await sheet.getByRole('button', { name: /^BOARD\b/ }).click()
    await sheet.getByRole('button', { name: /^TIC TAC TOE\b/ }).first().click()
    for (const { page } of players) {
      await expect(page.getByTestId('party-shell')).toBeVisible()
      await expect(ownFace(page)).toHaveCount(1)
      await expect(page.getByTestId('party-full')).toHaveCount(0)
    }
  })

  await test.step('BACK TO PARTY keeps all six', async () => {
    await host.page.getByTestId('back-to-party').click()
    for (const { page } of players) {
      await expect(page.getByTestId('party-lobby')).toBeVisible()
      await expect(page.getByTestId('party-lobby')).toContainText('6 / 6')
      await expect(ownFace(page)).toHaveCount(1)
      await expect(page.getByTestId('party-full')).toHaveCount(0)
    }
  })

  expectNoPageErrors(...players)
})
