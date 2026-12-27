// R1: a friend arriving. The host sees SOMEONE OPENED YOUR LINK while the
// guest is still on the invite screen, then NAME IS HERE! and a shared 3·2·1
// when the guest joins; moves wait for the countdown on both phones, which read
// one server timestamp. Two browser contexts = two uids.
import { test, expect } from '@playwright/test'
import { completeOnboarding, createRoom, databaseLine, expectNoPageErrors, joinViaInvite, newPlayer, onboard, ROOM_URL } from './helpers.js'
import { DB_ORIGIN } from './emulator.js'

const NS = 'demo-game-night-default-rtdb'

async function readNode(request, path) {
  const res = await request.get(`${DB_ORIGIN}/${path}.json?ns=${NS}`, { headers: { Authorization: 'Bearer owner' } })
  expect(res.ok()).toBe(true)
  return res.json()
}

const cell = (page, row, col) => page.getByRole('button', { name: new RegExp(`^Row ${row}, column ${col}, `) })
const occupiedBy = (symbol) => new RegExp(`^Row \\d, column \\d, ${symbol}(,|$)`)

test('a friend arrives: link-opened signal, IS HERE banner, shared countdown', async ({ browser, request }) => {
  const alice = await newPlayer(browser)
  const bob = await newPlayer(browser)
  let roomUrl, gameId

  await test.step('the host waits with a seat saved for a friend', async () => {
    await onboard(alice.page, 'Alice')
    roomUrl = await createRoom(alice.page, 'TIC TAC TOE')
    gameId = roomUrl.split('/').pop()
    await expect(alice.page.getByText('SAVING THIS SEAT')).toBeVisible()
    await expect(alice.page.getByTestId('waiting-status')).toHaveText('WAITING FOR OPPONENT')
  })

  await test.step('the guest opens the link: the host hears someone is on the way, with no name', async () => {
    await bob.page.goto(roomUrl)
    await expect(bob.page.getByRole('heading', { name: /YOU.RE INVITED/ })).toBeVisible()
    await expect(bob.page.getByTestId('invite-host-waiting')).toHaveText('ALICE IS WAITING · PICKED TIC TAC TOE')
    await expect(alice.page.getByTestId('waiting-status')).toHaveText('SOMEONE OPENED YOUR LINK…')
    const arriving = await readNode(request, `games/${gameId}/arriving`)
    expect(Object.keys(arriving)).toHaveLength(1)
    expect(typeof Object.values(arriving)[0]).toBe('number')
  })

  await test.step('the guest joins: both phones show the banner and the same countdown', async () => {
    await completeOnboarding(bob.page, 'Bob', 'JOIN GAME')
    await expect(alice.page.getByTestId('arrival-title')).toHaveText('BOB IS HERE!')
    await expect(bob.page.getByTestId('arrival-title')).toHaveText("YOU'RE IN!")
    await expect(alice.page.getByTestId('arrival-count')).toBeVisible()
    await expect(bob.page.getByTestId('arrival-count')).toBeVisible()
    // The stamp is gone and one server timestamp starts the match.
    await expect.poll(async () => readNode(request, `games/${gameId}/arriving`)).toBeNull()
    expect(typeof (await readNode(request, `games/${gameId}/startsAt`))).toBe('number')
    // Moves wait: the host's board is idle while the numbers run.
    await expect(cell(alice.page, 2, 2)).toBeDisabled()
  })

  await test.step('after 3·2·1 the first turn is playable and the board still works', async () => {
    await expect(alice.page.getByTestId('arrival-moment')).toBeHidden({ timeout: 8000 })
    await expect(bob.page.getByTestId('arrival-moment')).toBeHidden({ timeout: 8000 })
    await expect(alice.page.getByText('YOUR TURN')).toBeVisible()
    await cell(alice.page, 2, 2).click()
    await expect(cell(alice.page, 2, 2)).toHaveAccessibleName(occupiedBy('X'))
    await expect(cell(bob.page, 2, 2)).toHaveAccessibleName(occupiedBy('X'))
  })

  await test.step('a reload after the countdown does not replay it', async () => {
    await bob.page.reload()
    await expect(cell(bob.page, 2, 2)).toHaveAccessibleName(occupiedBy('X'))
    await expect(bob.page.getByTestId('arrival-moment')).toHaveCount(0)
  })

  expectNoPageErrors(alice, bob)
  await alice.context.close()
  await bob.context.close()
})

test('alone in a party: a warm-up while friends arrive, and a clear cue when one does', async ({ browser, request }) => {
  const alice = await newPlayer(browser)
  const bob = await newPlayer(browser)
  let url

  await test.step('the host alone sees the waiting panel, not an empty game list', async () => {
    await onboard(alice.page, 'Alice')
    await alice.page.getByTestId('start-party').click()
    await alice.page.waitForURL(ROOM_URL)
    url = alice.page.url()
    await expect(alice.page.getByTestId('party-alone')).toContainText('WHILE YOUR FRIENDS ARRIVE')
    await expect(alice.page.getByTestId('party-progress')).toHaveText('1 OF 2 · WAITING FOR A FRIEND')
    // One invite button (its sheet holds friends, the link and the QR) and the
    // room code in big type; the seats are the header's, not repeated in the body.
    await expect(alice.page.getByRole('button', { name: 'INVITE FRIENDS' })).toHaveCount(1)
    await expect(alice.page.getByTestId('party-code')).toHaveText(url.split('/').pop())
    await expect(alice.page.getByTestId('party-member')).toHaveCount(0)
    await expect(alice.page.getByRole('button', { name: 'LINK', exact: true })).toHaveCount(0)
    await alice.page.getByRole('button', { name: 'INVITE FRIENDS' }).click()
    const invite = alice.page.getByRole('dialog', { name: 'Invite a friend' })
    await expect(invite.getByTestId('party-invite-link')).toContainText(url.split('/').pop())
    await expect(invite.getByRole('button', { name: 'SHARE LINK' })).toBeVisible()
    await invite.getByRole('button', { name: 'SHOW QR' }).click()
    await expect(invite.getByRole('img').first()).toBeVisible()
    await invite.getByRole('button', { name: 'Close' }).click()
    // The game list is still reachable, just tucked away.
    await expect(alice.page.getByTestId('party-group-all')).toBeHidden()
    await alice.page.getByTestId('party-browse').getByText('BROWSE GAMES ANYWAY').click()
    await expect(alice.page.getByTestId('party-group-all')).toBeVisible()
  })

  await test.step('a solo warm-up opens in a sheet without leaving the room', async () => {
    await alice.page.getByRole('button', { name: /^WARM UP SOLO/ }).click()
    const sheet = alice.page.getByRole('dialog', { name: 'Solo warm-up' })
    await expect(sheet).toBeVisible()
    await expect(alice.page).toHaveURL(url)
  })

  await test.step('a friend opens the link: the host hears about it, anonymously', async () => {
    await bob.page.goto(url)
    await expect(bob.page.getByRole('heading', { name: /YOU.RE INVITED/ })).toBeVisible()
    // The sheet covers the panel, so look at the data the panel reads.
    const gameId = url.split('/').pop()
    await expect.poll(async () => readNode(request, `games/${gameId}/arriving`)).not.toBeNull()
  })

  await test.step('the friend joins: the warm-up closes and the host is told who is here', async () => {
    await completeOnboarding(bob.page, 'Bob', 'JOIN GAME')
    await expect(alice.page.getByRole('dialog', { name: 'Solo warm-up' })).toBeHidden()
    await expect(alice.page.getByTestId('party-arrived')).toHaveText('BOB IS HERE!')
    await expect(alice.page.getByTestId('party-count')).toHaveText('2 / 4')
    await expect(alice.page.getByTestId('party-alone')).toHaveCount(0)
    await expect(alice.page.getByTestId('party-progress')).toHaveCount(0)
    await expect(alice.page.getByTestId('party-group-all')).toBeVisible()
  })

  expectNoPageErrors(alice, bob)
  await alice.context.close()
  await bob.context.close()
})

// Intent: a friend joining, stepping away or returning never moves what
// the party lobby's host is aiming at, and NAME IS HERE! covers the title row.
test('a party lobby stays still as friends join, step away and return', async ({ browser, request }) => {
  test.setTimeout(180_000)
  const phone = { viewport: { width: 393, height: 851 }, hasTouch: true, isMobile: true }
  const players = await Promise.all([1, 2, 3, 4].map(() => newPlayer(browser, phone)))
  const [host, ...friends] = players
  // Long names, so that two people away need the line's second row.
  const names = ['Mighty Otter', 'Brave Gecko', 'Sleepy Panda']
  const lobby = host.page
  const banner = lobby.getByTestId('party-arrived')
  const away = lobby.getByTestId('party-away')
  const tops = async () => [
    (await lobby.locator('[data-card]').first().boundingBox()).y,
    (await lobby.getByTestId('party-group-all').locator('[data-game]').first().boundingBox()).y,
  ]
  let url, still
  const expectStill = () => expect.poll(tops).toEqual(still)

  await onboard(lobby, 'Alice')
  await lobby.getByTestId('start-party').click()
  await lobby.waitForURL(ROOM_URL)
  url = lobby.url()

  await test.step('the banner covers the title row whole, and clearing it moves nothing', async () => {
    await joinViaInvite(friends[0].page, url, names[0])
    await expect(banner).toHaveText('MIGHTY OTTER IS HERE!')
    // A random deal can swap in a card a description line taller, which moves the
    // list on its own. These three fit two to four people and are one height, so
    // no deal happens again and only the lobby's own rows are under test.
    await expect(lobby.locator('[data-card]')).toHaveCount(3)
    const cards = ['minesweeper', 'pulprush', 'reaction']
    const seeded = await request.put(`${DB_ORIGIN}/games/${url.split('/').pop()}/vote/cards.json?ns=${NS}`, { headers: { Authorization: 'Bearer owner' }, data: JSON.stringify(cards) })
    expect(seeded.ok()).toBe(true)
    await expect.poll(() => lobby.locator('[data-card]').evaluateAll(els => els.map(e => e.dataset.card))).toEqual(cards)
    // seat-pop scales the banner, so wait for it to settle at full size.
    await banner.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
    const cover = await banner.boundingBox()
    const title = await lobby.getByTestId('party-count').locator('..').boundingBox()
    expect(cover.y).toBeLessThanOrEqual(title.y)
    expect(cover.y + cover.height).toBeGreaterThanOrEqual(title.y + title.height)
    still = await tops()
    await expect(banner).toBeHidden()
    await expectStill()
  })

  await test.step('two more friends join', async () => {
    for (const i of [1, 2]) {
      await joinViaInvite(friends[i].page, url, names[i])
      await expect(banner).toBeVisible()
      await expectStill()
      await expect(banner).toBeHidden()
      await expectStill()
    }
  })

  await test.step('one friend leaves, then a second', async () => {
    await friends[0].page.goto('/')
    await expect(away).toHaveText('MIGHTY OTTER STEPPED AWAY')
    await expectStill()
    await friends[1].page.goto('/')
    await expect(away).toHaveText('MIGHTY OTTER & BRAVE GECKO STEPPED AWAY')
    await expectStill()
  })

  await test.step('they return', async () => {
    await friends[0].page.goto(url)
    await expect(away).toHaveText('BRAVE GECKO STEPPED AWAY')
    await expectStill()
    await friends[1].page.goto(url)
    await expect(away).toHaveCount(0)
    await expectStill()
  })

  expectNoPageErrors(...players)
  for (const { context } of players) await context.close()
})

// Intent: a friend who leaves a page before the database has answered still
// comes back to the party. The client then starts its next page on long polling,
// which the served policy has to allow, as the live site's does.
test('a friend who leaves Home as its database line opens is seen back', async ({ browser }) => {
  const alice = await newPlayer(browser)
  const bob = await newPlayer(browser)
  const away = alice.page.getByTestId('party-away')
  // The client's own note that a websocket has not proved itself yet.
  const marker = () => localStorage.getItem('firebase:previous_websocket_failure')
  const line = await databaseLine(bob.page)
  await bob.page.addInitScript(`window.markerAtStart = (${marker})()`)

  await onboard(alice.page, 'Alice')
  await alice.page.getByTestId('start-party').click()
  await alice.page.waitForURL(ROOM_URL)
  const url = alice.page.url()
  await joinViaInvite(bob.page, url, 'Bob')
  await expect(alice.page.getByTestId('party-count')).toHaveText('2 / 4')
  // With the note still there, Home would open no websocket at all.
  await expect.poll(() => bob.page.evaluate(marker)).toBeNull()

  // Unanswered, the note cannot clear before the page is left.
  line.lost = 'answers'
  line.socket = null
  await bob.page.goto('/', { waitUntil: 'commit' })
  await expect.poll(() => line.socket).not.toBeNull()
  await expect(away).toHaveText('BOB STEPPED AWAY')

  line.lost = null
  await bob.page.goto(url)
  expect(await bob.page.evaluate(() => window.markerAtStart)).not.toBeNull()
  await expect(away).toHaveCount(0)

  expectNoPageErrors(alice, bob)
  await alice.context.close()
  await bob.context.close()
})
