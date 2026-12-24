// One-step join: an invited guest is seated straight from the invite screen,
// two guests can never both take the last seat, and the look left off the
// invite is offered in the room.
import { test, expect } from '@playwright/test'
import { createRoom, expectNoPageErrors, newPlayer, onboard } from './helpers.js'
import { DB_ORIGIN } from './emulator.js'

const NS = 'demo-game-night-default-rtdb'

async function readNode(request, path) {
  const res = await request.get(`${DB_ORIGIN}/${path}.json?ns=${NS}`, { headers: { Authorization: 'Bearer owner' } })
  expect(res.ok()).toBe(true)
  return res.json()
}

async function openInvite(player, roomUrl, name) {
  await player.page.goto(roomUrl)
  await expect(player.page.getByRole('heading', { name: /YOU.RE INVITED/ })).toBeVisible()
  await player.page.getByRole('textbox', { name: 'Your name' }).fill(name)
}

const join = (player) => player.page.getByRole('button', { name: 'JOIN GAME', exact: true }).click()

test('two guests press JOIN GAME for one seat: one plays, one watches', async ({ browser, request }) => {
  const [alice, bob, carol] = [await newPlayer(browser), await newPlayer(browser), await newPlayer(browser)]
  await onboard(alice.page, 'Alice')
  const roomUrl = await createRoom(alice.page, 'TIC TAC TOE')
  const gameId = roomUrl.split('/').pop()
  await openInvite(bob, roomUrl, 'Bobby')
  await openInvite(carol, roomUrl, 'Carol')

  await Promise.all([join(bob), join(carol)])

  for (const { page } of [bob, carol]) await expect(page.getByRole('heading', { name: /YOU.RE INVITED/ })).toBeHidden()
  await expect.poll(async () => (await readNode(request, `games/${gameId}/players/O`))?.name).toMatch(/^(Bobby|Carol)$/)
  const winner = (await readNode(request, `games/${gameId}/players/O`)).name
  const loser = winner === 'Bobby' ? carol : bob
  // The panel, not the toast: the toast is gone after a few seconds.
  await expect(loser.page.getByText('SPECTATING', { exact: true })).toBeVisible()
  await expect(alice.page.getByText(winner, { exact: true })).toBeVisible()
  expect(await readNode(request, `games/${gameId}/status`)).toBe('playing')

  expectNoPageErrors(alice, bob, carol)
  for (const p of [alice, bob, carol]) await p.context.close()
})

test('a guest who keeps the look they arrived with can dismiss the offer', async ({ browser, request }) => {
  const [alice, bob] = [await newPlayer(browser), await newPlayer(browser)]
  await onboard(alice.page, 'Alice')
  const roomUrl = await createRoom(alice.page, 'CONNECT FOUR')
  const gameId = roomUrl.split('/').pop()
  await openInvite(bob, roomUrl, 'Bobby')
  await join(bob)

  await expect(bob.page.getByTestId('look-offer')).toBeVisible()
  const before = await readNode(request, `games/${gameId}/players/O/avatar`)
  await bob.page.getByRole('button', { name: 'Keep this look' }).click()
  await expect(bob.page.getByTestId('look-offer')).toHaveCount(0)
  expect(await readNode(request, `games/${gameId}/players/O/avatar`)).toBe(before)

  expectNoPageErrors(alice, bob)
  for (const p of [alice, bob]) await p.context.close()
})

test('a room that is gone by the time of JOIN GAME says so', async ({ browser, request }) => {
  const [alice, bob] = [await newPlayer(browser), await newPlayer(browser)]
  await onboard(alice.page, 'Alice')
  const roomUrl = await createRoom(alice.page, 'TIC TAC TOE')
  await openInvite(bob, roomUrl, 'Bobby')
  const res = await request.delete(`${DB_ORIGIN}/games/${roomUrl.split('/').pop()}.json?ns=${NS}`, { headers: { Authorization: 'Bearer owner' } })
  expect(res.ok()).toBe(true)
  await join(bob)

  await expect(bob.page.getByText('ROOM NOT FOUND', { exact: true })).toBeVisible()

  expectNoPageErrors(bob)
  for (const p of [alice, bob]) await p.context.close()
})
