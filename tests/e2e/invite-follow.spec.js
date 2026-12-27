// Asked for: a guest still on the invite screen is told about the room as it is
// now, so nobody joins under an old game's card. The host switches the game,
// locks the room and lets someone else in while the card stays open.
import { test, expect } from '@playwright/test'
import { completeOnboarding, createRoom, expectNoPageErrors, joinViaInvite, newPlayer, onboard, roomMenuPick } from './helpers.js'

test('the open invite follows the game, the lock and the last seat', async ({ browser }) => {
  const [alice, bob, carol] = [await newPlayer(browser), await newPlayer(browser), await newPlayer(browser)]
  const waiting = bob.page.getByTestId('invite-host-waiting')
  const expectCard = (text) => expect(bob.page.getByText(text, { exact: true })).toBeVisible()
  const setLock = async (from) => {
    await alice.page.getByTestId('host-controls').getByRole('button', { name: `${from} ROOM`, exact: true }).click()
    await alice.page.getByRole('dialog', { name: `${from} ROOM?` }).getByRole('button', { name: from, exact: true }).click()
  }
  let roomUrl

  await test.step('Bob opens the invite to Connect Four and starts on his name', async () => {
    await onboard(alice.page, 'Alice')
    roomUrl = await createRoom(alice.page, 'CONNECT FOUR')
    await bob.page.goto(roomUrl)
    await expectCard('CONNECT FOUR')
    await expect(waiting).toHaveText('ALICE IS WAITING · PICKED CONNECT FOUR')
    await bob.page.getByRole('textbox', { name: 'Your name' }).fill('Bobby')
  })

  await test.step('Alice switches to Tic Tac Toe: the card changes and keeps what Bob typed', async () => {
    await roomMenuPick(alice.page, 'SWITCH GAME')
    const sheet = alice.page.getByRole('dialog', { name: 'Play another game' })
    await sheet.getByRole('textbox').first().fill('tic tac toe')
    await sheet.getByRole('button', { name: /^TIC TAC TOE\b/ }).first().click()
    await expectCard('TIC TAC TOE')
    await expect(waiting).toHaveText('ALICE IS WAITING · PICKED TIC TAC TOE')
    await expect(bob.page.getByRole('textbox', { name: 'Your name' })).toHaveValue('Bobby')
  })

  await test.step('a locked room offers no seat until it is unlocked', async () => {
    await alice.page.getByRole('button', { name: /^HOST CONTROLS/ }).click()
    await setLock('LOCK')
    await expectCard("ROOM LOCKED — YOU'LL WATCH")
    await expect(waiting).toBeHidden()
    await setLock('UNLOCK')
    await expectCard('1 SEAT LEFT')
  })

  await test.step('Carol takes the seat: Bob is told he will watch, and does', async () => {
    await joinViaInvite(carol.page, roomUrl, 'Carol')
    await expectCard("ROOM FULL — YOU'LL WATCH")
    await expect(waiting).toBeHidden()
    await completeOnboarding(bob.page, 'Bobby', 'JOIN GAME')
    await expect(bob.page.getByText('SPECTATING', { exact: true })).toBeVisible()
  })

  expectNoPageErrors(alice, bob, carol)
  for (const { context } of [alice, bob, carol]) await context.close()
})
