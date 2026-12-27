// One-step join: an invited guest is seated straight from the invite screen,
// two guests can never both take the last seat, and the look left off the
// invite is offered in the room. When the database gives no answer, the invite
// screen says so and offers another try, and the guest still gets one seat.
import { test, expect } from '@playwright/test'
import { createRoom, databaseLine, expectNoPageErrors, newPlayer, onboard, recordToasts, ROOM_URL, toastsSeen, uidOf } from './helpers.js'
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

const ROOMS = {
  'a duel': {
    create: (page) => createRoom(page, 'TIC TAC TOE'),
    places: '1 SEAT LEFT',
    joined: (guest) => expect(guest.getByTestId('arrival-title')).toHaveText("YOU'RE IN!"),
  },
  'a party': {
    create: async (page) => {
      await page.getByTestId('start-party').click()
      await page.waitForURL(ROOM_URL)
      return page.url()
    },
    places: '1/4 PLAYERS · 3 SEATS LEFT',
    joined: (guest) => expect(guest.getByTestId('party-count')).toHaveText('2 / 4'),
  },
}

for (const [kind, { create, places, joined }] of Object.entries(ROOMS)) {
  const guestSeats = async (request, gameId, uid) => {
    const players = await readNode(request, `games/${gameId}/players`)
    return Object.values(players).filter(p => p.playerId === uid).map(p => p.name)
  }

  const pressWithNoAnswer = async (browser, lost) => {
    const [alice, bob] = [await newPlayer(browser), await newPlayer(browser)]
    await onboard(alice.page, 'Alice')
    const roomUrl = await create(alice.page)
    const line = await databaseLine(bob.page)
    await recordToasts(bob.page)
    await openInvite(bob, roomUrl, 'Bobby')
    const uid = await uidOf(bob.page)
    line.lost = lost
    await join(bob)
    await expect(bob.page.getByRole('alert')).toContainText('CHECK YOUR CONNECTION', { timeout: 8000 })
    // The unanswered claim is the guest's own: the card still offers that place.
    await expect(bob.page.getByText(places, { exact: true })).toBeVisible()
    return { alice, bob, line, uid, gameId: roomUrl.split('/').pop() }
  }

  // No SEAT TAKEN or A SEAT OPENED on the way in: those are for someone who
  // came to watch. Alice's reaction reaches the guest after every answer to the
  // join, so a toast that such an answer brings has been drawn by then.
  const expectNoToasts = async (alice, bob) => {
    await alice.page.getByRole('button', { name: 'Send 😂 reaction' }).click()
    await expect(bob.page.locator('[data-float-kind="emote"]')).toHaveCount(1)
    expect(await toastsSeen(bob.page)).toEqual([])
  }

  test(`a guest whose JOIN GAME for ${kind} gets no answer is told, and TRY AGAIN seats them once`, async ({ browser, request }) => {
    const { alice, bob, line, uid, gameId } = await pressWithNoAnswer(browser, 'everything')
    expect(await guestSeats(request, gameId, uid)).toEqual([])

    // A name changed in the meantime is the one the room shows.
    line.lost = null
    await bob.page.getByRole('textbox', { name: 'Your name' }).fill('Bob the Second')
    await bob.page.getByRole('button', { name: 'TRY AGAIN', exact: true }).click()
    await joined(bob.page)
    await expect.poll(() => guestSeats(request, gameId, uid)).toEqual(['Bob the Second'])
    await expectNoToasts(alice, bob)

    expectNoPageErrors(alice, bob)
    for (const p of [alice, bob]) await p.context.close()
  })

  test(`a guest who got a seat in ${kind} without hearing of it is let in when the connection is back`, async ({ browser, request }) => {
    const { alice, bob, line, uid, gameId } = await pressWithNoAnswer(browser, 'answers')
    expect(await guestSeats(request, gameId, uid)).toEqual(['Bobby'])
    const startsAt = await readNode(request, `games/${gameId}/startsAt`)

    line.lost = null
    await line.socket.close()
    await expect(bob.page.getByRole('heading', { name: /YOU.RE INVITED/ })).toBeHidden()
    await expect(alice.page.getByText('Bobby', { exact: true })).toBeVisible()
    expect(await guestSeats(request, gameId, uid)).toEqual(['Bobby'])
    expect(await readNode(request, `games/${gameId}/startsAt`)).toBe(startsAt)
    await expectNoToasts(alice, bob)

    expectNoPageErrors(alice, bob)
    for (const p of [alice, bob]) await p.context.close()
  })
}
