// Intent (party vote): "Between party games the lobby deals three covers that
// fit the people present and avoid the last few played. Everyone taps one and
// their face lands on the card; the host starts the winner or breaks a tie.
// SUGGEST A GAME adds a card and DEAL 3 MORE swaps them. The host keeps the
// full list below."
// Intent (steady list): a vote must not move the host's full list, "so a tap
// opens the game it was aimed at". Nor must a new deal: "the host's game list
// keeps its height when the three vote cards are dealt again, after someone
// joins or stays away, or on DEAL 3 MORE." Nor "when someone leaves a party and
// a suggested game no longer fits the people left".
import { test, expect } from '@playwright/test'
import { completeOnboarding, expectNoPageErrors, newPlayer, onboard, ROOM_URL } from './helpers.js'
import { DB_ORIGIN } from './emulator.js'

const NS = 'demo-game-night-default-rtdb'
const PIXEL_4A = { width: 393, height: 851 }

async function readRoom(request, gameId) {
  const res = await request.get(`${DB_ORIGIN}/games/${gameId}.json?ns=${NS}`, { headers: { Authorization: 'Bearer owner' } })
  expect(res.ok()).toBe(true)
  return res.json()
}

async function joinParty(page, url, name) {
  await onboard(page, name)
  await page.goto(url)
  const invited = page.getByRole('heading', { name: /YOU.RE INVITED/ })
  const lobby = page.getByTestId('party-lobby')
  await expect(invited.or(lobby)).toBeVisible()
  if (await invited.isVisible()) await completeOnboarding(page, name, 'JOIN GAME')
  await expect(lobby).toBeVisible()
}

const cards = (page) => page.locator('[data-card]')
const card = (page, type) => page.locator(`[data-card="${type}"]`)
const types = (page) => cards(page).evaluateAll(els => els.map(el => el.dataset.card))
// How far the host's first game sits below the top of the vote. Measured inside
// the lobby, so neither scrolling nor a line above the vote changes it.
const listOffset = (page) => page.evaluate(() => {
  const top = (selector) => document.querySelector(selector).getBoundingClientRect().top
  return top('[data-testid="party-group-all"] [data-game]') - top('[data-testid="party-vote"]')
})
const faces = (page, type) => card(page, type).locator('[data-voter]').evaluateAll(els => els.map(el => el.dataset.voter).sort())

test('three players vote on the next game', async ({ browser, request }) => {
  test.setTimeout(240_000)
  const alice = await newPlayer(browser, { viewport: PIXEL_4A })
  const bob = await newPlayer(browser)
  const carol = await newPlayer(browser)
  const all = [alice, bob, carol]
  let gameId, dealt, restingList

  await test.step('a party of three is dealt the same three cards; only the host has the list', async () => {
    await onboard(alice.page, 'Alice')
    await alice.page.getByTestId('start-party').click()
    await alice.page.waitForURL(ROOM_URL)
    const url = alice.page.url()
    gameId = url.split('/').pop()
    await joinParty(bob.page, url, 'Bob')
    await joinParty(carol.page, url, 'Carol')
    for (const p of all) {
      await expect(cards(p.page)).toHaveCount(3)
      for (let i = 0; i < 3; i++) await expect(cards(p.page).nth(i)).toContainText('all 3 play')
    }
    dealt = await types(alice.page)
    for (const p of [bob, carol]) {
      expect(await types(p.page)).toEqual(dealt)
      await expect(p.page.getByTestId('party-search')).toHaveCount(0)
      await expect(p.page.getByTestId('party-group-all')).toHaveCount(0)
    }
    await expect(alice.page.getByTestId('party-group-all')).toBeVisible()
    await expect(alice.page.getByTestId('party-vote-start')).toHaveCount(0)
    restingList = await listOffset(alice.page)
  })

  await test.step("a friend's first vote gives the host START and leaves the list where it was", async () => {
    await card(bob.page, dealt[1]).click()
    await expect(alice.page.getByTestId('party-vote-start')).toHaveCount(1)
    await expect.poll(() => faces(alice.page, dealt[1])).toEqual(['Bob'])
    expect(await listOffset(alice.page)).toBeCloseTo(restingList, 0)
  })

  await test.step('faces land on the tapped cards, and three different votes tie', async () => {
    for (const [i, p] of all.entries()) await card(p.page, dealt[i]).click()
    for (const p of all) {
      await expect.poll(() => faces(p.page, dealt[1])).toEqual(['Bob'])
      await expect(p.page.getByTestId('party-vote-count')).toHaveText('everyone voted')
    }
    await expect(alice.page.getByText("IT'S A TIE · PICK ONE")).toBeVisible()
    await expect(alice.page.getByTestId('party-vote-start')).toHaveCount(3)
    await expect(bob.page.getByTestId('party-vote-start')).toHaveCount(0)
    expect(await listOffset(alice.page)).toBeCloseTo(restingList, 0)
  })

  await test.step('a changed vote moves the face and makes a winner', async () => {
    await card(carol.page, dealt[1]).click()
    await expect.poll(() => faces(alice.page, dealt[1])).toEqual(['Bob', 'Carol'])
    await expect.poll(() => faces(alice.page, dealt[2])).toEqual([])
    await expect(alice.page.getByTestId('party-vote-start')).toHaveCount(1)
    expect(await listOffset(alice.page)).toBeCloseTo(restingList, 0)
  })

  await test.step('a player who drops for a moment finds the same cards and votes', async () => {
    const asOwner = { headers: { Authorization: 'Bearer owner' } }
    const at = (path) => `${DB_ORIGIN}/games/${gameId}/${path}.json?ns=${NS}`
    // HERD MIND needs three, so a re-deal for two would have to drop it.
    // The card nobody voted for, so no vote is left on a card that is gone. A
    // string body is sent as written, so it has to be JSON already.
    if (!dealt.includes('herd')) expect((await request.put(at('vote/cards/2'), { ...asOwner, data: '"herd"' })).ok()).toBe(true)
    await expect(card(alice.page, 'herd')).toBeVisible()
    const table = await types(alice.page)
    const players = (await readRoom(request, gameId)).players
    const carolId = Object.keys(players).find(uid => players[uid].name === 'Carol')
    // Marked as having left, or Carol's own app would put the connection
    // straight back, sometimes before the host had seen it go.
    expect((await request.patch(at(`players/${carolId}`), { ...asOwner, data: { conns: null, online: false, leftAt: Date.now() } })).ok()).toBe(true)
    await expect(card(alice.page, 'herd')).toHaveCount(0)
    expect((await request.put(at(`players/${carolId}`), { ...asOwner, data: players[carolId] })).ok()).toBe(true)
    await expect(cards(alice.page)).toHaveCount(3)
    expect(await types(alice.page)).toEqual(table)
    await expect.poll(() => faces(alice.page, table[1])).toEqual(['Bob', 'Carol'])
    dealt = table
  })

  await test.step('a guest deals three more: new cards, no votes', async () => {
    await bob.page.getByRole('button', { name: 'DEAL 3 MORE' }).click()
    await expect.poll(async () => (await types(alice.page)).filter(t => dealt.includes(t))).toEqual([])
    await expect(cards(alice.page)).toHaveCount(3)
    await expect(alice.page.getByTestId('party-vote-count')).toHaveText('tap one to vote')
  })

  await test.step('a guest suggests a two-player game and everyone votes for it', async () => {
    await carol.page.getByRole('button', { name: 'SUGGEST A GAME' }).click()
    const sheet = carol.page.getByRole('dialog', { name: 'Suggest a game' })
    await sheet.getByTestId('suggest-search').fill('connect four')
    await sheet.getByRole('button', { name: 'Suggest CONNECT FOUR', exact: true }).click()
    await expect(sheet).toBeHidden()
    await expect(card(alice.page, 'connectfour')).toContainText('Carol suggested this')
    await expect(card(alice.page, 'connectfour')).toContainText('2 play · winner stays')
    for (const p of all) await card(p.page, 'connectfour').click()
    await expect.poll(() => faces(alice.page, 'connectfour')).toEqual(['Alice', 'Bob', 'Carol'])
  })

  // A party duel starts playing at once, which hides BACK TO PARTY until the
  // match is over. A dealt game that opens in a lobby already shows it.
  const backToParty = async () => {
    if ((await readRoom(request, gameId)).status === 'playing') {
      const over = { status: 'finished', winner: 'X', scores: { X: 3, O: 0 } }
      const res = await request.patch(`${DB_ORIGIN}/games/${gameId}.json?ns=${NS}`, { headers: { Authorization: 'Bearer owner' }, data: over })
      expect(res.ok()).toBe(true)
    }
    await alice.page.getByTestId('back-to-party').click()
  }

  await test.step('the host starts the winner', async () => {
    await alice.page.getByRole('button', { name: 'START CONNECT FOUR' }).click()
    await expect.poll(async () => (await readRoom(request, gameId)).gameType).toBe('connectfour')
    const room = await readRoom(request, gameId)
    expect(room.vote.recent).toEqual(['connectfour'])
    expect(room.vote.picks).toBeUndefined()
    expect(room.vote.extra).toBeUndefined()
  })

  await test.step('back at the party: a fresh table, and a dealt winner is remembered too', async () => {
    await backToParty()
    for (const p of all) {
      await expect(cards(p.page)).toHaveCount(3)
      await expect(p.page.getByTestId('party-vote-count')).toHaveText('tap one to vote')
      expect(await types(p.page)).not.toContain('connectfour')
    }
    // A 2–4P mode is remembered as its base game (partyVoteLogic.test.js), so start one that is its own.
    const first = (await types(alice.page)).find(t => t !== 'chainreaction4')
    await card(bob.page, first).click()
    await alice.page.getByTestId('party-vote-start').click()
    await expect.poll(async () => (await readRoom(request, gameId)).gameType).toBe(first)
    expect((await readRoom(request, gameId)).vote.recent).toEqual([first, 'connectfour'])
    await backToParty()
    await expect(cards(carol.page)).toHaveCount(3)
    expect(await types(carol.page)).not.toContain(first)
  })

  expectNoPageErrors(...all)
  for (const p of all) await p.context.close()
})

test("neither a new deal nor a suggestion that stops fitting moves the host's list", async ({ browser, request }) => {
  const alice = await newPlayer(browser, { viewport: PIXEL_4A })
  const bob = await newPlayer(browser)
  const carol = await newPlayer(browser)
  const page = alice.page
  await onboard(page, 'Alice')
  await page.getByTestId('start-party').click()
  await page.waitForURL(ROOM_URL)
  const url = page.url()
  await joinParty(bob.page, url, 'Bob')
  await expect(cards(page)).toHaveCount(3)

  // The next deal is random, so each step starts from cards that make it move the
  // list unless the lobby holds it.
  const table = async (dealt) => {
    const at = `${DB_ORIGIN}/games/${url.split('/').pop()}/vote/cards.json?ns=${NS}`
    expect((await request.put(at, { headers: { Authorization: 'Bearer owner' }, data: JSON.stringify(dealt) })).ok()).toBe(true)
    await expect.poll(() => types(page)).toEqual(dealt)
  }
  const goneFrom = (dealt) => expect.poll(async () => {
    const now = await types(page)
    return now.length === 3 && !now.some(t => dealt.includes(t))
  }).toBe(true)
  // Every place the list has been in, frame by frame: a card that is gone until
  // the next deal moves it for three seconds only.
  await page.evaluate(() => {
    const top = (selector) => document.querySelector(selector).getBoundingClientRect().top
    window.listPlaces = new Set()
    const look = () => {
      window.listPlaces.add(Math.round(top('[data-testid="party-group-all"] [data-game]') - top('[data-testid="party-vote"]')))
      requestAnimationFrame(look)
    }
    look()
  })
  const places = () => page.evaluate(() => [...window.listPlaces])
  const still = await places()
  expect(still).toHaveLength(1)

  await test.step('a third friend joins, and three games for two are replaced', async () => {
    const forTwo = ['quiver', 'onitama', 'stickyfingers'] // descriptions of two lines
    await table(forTwo)
    await joinParty(carol.page, url, 'Carol')
    await goneFrom(forTwo)
    expect(await places()).toEqual(still)
  })

  await test.step('DEAL 3 MORE', async () => {
    const dealt = ['chopchop', 'darts', 'bamboozle'] // two lines again
    await table(dealt)
    await bob.page.getByRole('button', { name: 'DEAL 3 MORE' }).click()
    await goneFrom(dealt)
    expect(await places()).toEqual(still)
  })

  await test.step('she stays away, and two games for three are replaced', async () => {
    await table(['reaction', 'herd', 'fibbage'])
    await carol.page.goto('/')
    await expect(page.getByText('DEALING…')).toHaveCount(2)
    await goneFrom(['herd', 'fibbage'])
    expect(await places()).toEqual(still)
  })

  await test.step('she comes back, suggests a game for three, and leaves again', async () => {
    await carol.page.goto(url)
    await expect(page.getByTestId('party-away')).toBeHidden()
    await table(['reaction', 'trivia', 'sketch']) // two can play all of these, so nothing is dealt again
    await carol.page.getByRole('button', { name: 'SUGGEST A GAME' }).click()
    const sheet = carol.page.getByRole('dialog', { name: 'Suggest a game' })
    await sheet.getByTestId('suggest-search').fill('herd mind')
    await sheet.getByRole('button', { name: 'Suggest HERD MIND', exact: true }).click()
    await expect(card(page, 'herd')).toContainText('all 3 play')
    await page.evaluate(() => window.listPlaces.clear())
    await expect.poll(async () => (await places()).length).toBe(1)
    const withSuggestion = await places()

    await carol.page.goto('/')
    await expect(page.getByTestId('party-away')).toBeVisible()
    expect(await places()).toEqual(withSuggestion)
    await expect(card(page, 'herd')).toContainText('needs 1 more player')
    await expect(card(page, 'herd')).toContainText('Carol suggested this')
    await expect(card(page, 'herd')).toBeDisabled()
  })

  expectNoPageErrors(alice, bob, carol)
  for (const { context } of [alice, bob, carol]) await context.close()
})

// Intent (speed hunt): a deal the database refuses is not retried in a tight loop.
test('a refused deal waits before it tries again, and deals once it can', async ({ browser, request }) => {
  const host = await newPlayer(browser)
  const friend = await newPlayer(browser)
  let writes = 0
  host.page.on('websocket', (ws) => ws.on('framesent', ({ payload }) => {
    if (/"a":"p".*\/vote"/.test(String(payload))) writes += 1
  }))
  await onboard(host.page, 'Alice')
  await host.page.getByTestId('start-party').click()
  await host.page.waitForURL(ROOM_URL)
  const gameId = host.page.url().split('/').pop()
  await joinParty(friend.page, host.page.url(), 'Bob')
  await expect(cards(host.page)).toHaveCount(3)

  // The rules take a vote only in a party room: without the mark every deal is refused.
  const room = (data) => request.patch(`${DB_ORIGIN}/games/${gameId}.json?ns=${NS}`, { headers: { Authorization: 'Bearer owner' }, data })
  writes = 0
  expect((await room({ partyRoom: null, vote: null })).ok()).toBe(true)
  await expect.poll(() => writes).toBeGreaterThan(0)
  await host.page.waitForTimeout(3000)
  expect(writes).toBeLessThan(3)

  expect((await room({ partyRoom: true })).ok()).toBe(true)
  await expect(cards(host.page)).toHaveCount(3, { timeout: 20_000 })

  expectNoPageErrors(host, friend)
  for (const { context } of [host, friend]) await context.close()
})
