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

// Holds back what the database sends a page, so the page acts on a room whose
// latest change it has not heard. Call before the page navigates.
async function holdable(page) {
  let held = null
  await page.routeWebSocket(/\/\.ws\?/, (socket) => {
    const server = socket.connectToServer()
    server.onMessage(message => held ? held.push(() => socket.send(message)) : socket.send(message))
  })
  return {
    hold: () => { held = [] },
    release: () => { const queued = held; held = null; queued.forEach(send => send()) },
  }
}

test('a guest who presses JOIN GAME for a seat just taken watches instead', async ({ browser, request }) => {
  const [alice, bob, carol] = [await newPlayer(browser), await newPlayer(browser), await newPlayer(browser)]
  await onboard(alice.page, 'Alice')
  const roomUrl = await createRoom(alice.page, 'TIC TAC TOE')
  const gameId = roomUrl.split('/').pop()
  await openInvite(bob, roomUrl, 'Bobby')
  const network = await holdable(carol.page)
  await openInvite(carol, roomUrl, 'Carol')

  // Carol's screen still shows a free seat when she presses.
  network.hold()
  await join(bob)
  await expect.poll(async () => (await readNode(request, `games/${gameId}/players/O`))?.name).toBe('Bobby')
  await join(carol)
  network.release()

  await expect(carol.page.getByText("SEAT TAKEN — YOU'RE SPECTATING")).toBeVisible()
  await expect(carol.page.getByText('SPECTATING', { exact: true })).toBeVisible()
  await expect(alice.page.getByText('Bobby', { exact: true })).toBeVisible()
  expect((await readNode(request, `games/${gameId}/players/O`)).name).toBe('Bobby')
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
  // A refused one-step write falls back to two steps and still seats the guest;
  // the database client's warning is the only sign.
  const refused = []
  bob.page.on('console', msg => { if (msg.text().includes(`update at /games/${gameId} failed`)) refused.push(msg.text()) })
  await join(bob)

  await expect(bob.page.getByTestId('look-offer')).toBeVisible()
  expect(refused).toEqual([])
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
