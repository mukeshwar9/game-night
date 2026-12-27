// Spectators (report 4.1 #8): a third visitor to a full 2P room watches, is
// counted as "N WATCHING" through `spectators/{uid}` presence, and their
// reactions reach the players instead of being dropped.
import { test, expect } from '@playwright/test'
import { AA_TEXT, contrast } from './contrast.js'
import { createRoom, expectNoPageErrors, joinViaInvite, newPlayer, onboard } from './helpers.js'

test('a spectator is counted and can react', async ({ browser }) => {
  const alice = await newPlayer(browser)
  const bob = await newPlayer(browser)
  const carol = await newPlayer(browser)
  await carol.context.addInitScript(() => localStorage.setItem('retro-theme', 'shoreline'))

  await test.step('two players fill a Tic Tac Toe room', async () => {
    await onboard(alice.page, 'Alice')
    await createRoom(alice.page, 'TIC TAC TOE')
    await joinViaInvite(bob.page, alice.page.url(), 'Bob')
    await expect(alice.page.getByText('YOUR TURN')).toBeVisible()
    await expect(alice.page.getByText(/WATCHING$/)).toHaveCount(0)
  })

  await test.step('a third visitor watches and both players see the count', async () => {
    await joinViaInvite(carol.page, alice.page.url(), 'Carol')
    await expect(carol.page.getByText('SPECTATING', { exact: true })).toBeVisible()
    for (const { page } of [alice, bob, carol]) {
      await expect(page.getByText('1 WATCHING')).toBeVisible()
    }
  })

  // Intent: in Shoreline these words were a pale blue at 4.01 on the sea.
  await test.step('the word ROOM and the count are readable on the sea in Shoreline', async () => {
    // The sea is a chunk of its own; before it loads, the header lies on sand.
    await expect(carol.page.locator('.beach-backdrop')).toBeVisible()
    const header = carol.page.getByTestId('room-header')
    for (const text of [/^ROOM /, '1 WATCHING']) {
      expect.soft(await contrast(header.getByText(text)), String(text)).toBeGreaterThanOrEqual(AA_TEXT)
    }
  })

  // Intent: on a 360 px wide phone the count was drawn under the full screen button.
  await test.step('on a narrow phone the room code and the count end before the full screen button', async () => {
    await alice.page.setViewportSize({ width: 360, height: 640 })
    await alice.page.evaluate(() => document.fonts.ready)
    const header = alice.page.getByTestId('room-header')
    const button = await header.getByTestId('focus-enter').boundingBox()
    for (const text of [alice.page.url().split('/').pop(), '1 WATCHING']) {
      const { x, width } = await header.getByText(text, { exact: true }).boundingBox()
      expect(x + width, `right edge of ${text}`).toBeLessThanOrEqual(button.x)
    }
  })

  await test.step("the spectator's reaction floats for the players", async () => {
    await carol.page.getByRole('button', { name: /^Send .+ reaction$/ }).first().click()
    await expect(alice.page.getByText('Carol', { exact: true })).toBeVisible({ timeout: 5_000 })
  })

  await test.step('the count drops when the spectator leaves', async () => {
    await carol.context.close()
    await expect(alice.page.getByText('1 WATCHING')).toBeHidden()
  })

  expectNoPageErrors(alice, bob)
  await alice.context.close()
  await bob.context.close()
})

// Intent: watching these three rooms showed the app's error screen.
for (const label of ['ARTILLERY', 'BATTLESHIP', 'CHECKERS']) {
  test(`a third visitor can watch ${label}`, async ({ browser }) => {
    const alice = await newPlayer(browser)
    const bob = await newPlayer(browser)
    const carol = await newPlayer(browser)
    await onboard(alice.page, 'Alice')
    const roomUrl = await createRoom(alice.page, label)
    await joinViaInvite(bob.page, roomUrl, 'Bob')
    await expect(bob.page.getByRole('button', { name: 'Room menu' })).toBeVisible()

    await joinViaInvite(carol.page, roomUrl, 'Carol')
    await expect(carol.page.getByText('ROUND IN PROGRESS')).toBeVisible()

    expectNoPageErrors(alice, bob, carol)
    await alice.context.close()
    await bob.context.close()
    await carol.context.close()
  })
}
