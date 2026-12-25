// Asked for: six people who meet in a party game's own room, switch to a
// two-player game and press BACK TO PARTY all stay in, and each always finds
// their own face in the party header.
import { test, expect } from '@playwright/test'
import { DB_ORIGIN } from './emulator.js'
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

// Asked for: friends who arrive after the room has switched still get in.
test('two friends who arrive after the switch are kept through BACK TO PARTY', async ({ browser, request }) => {
  test.setTimeout(300_000)
  const players = []
  const add = async (name) => {
    const player = { name, ...await newPlayer(browser, { viewport: { width: 390, height: 844 } }) }
    players.push(player)
    return player
  }
  const host = await add(NAMES[0])
  await onboard(host.page, host.name)
  const url = await createRoom(host.page, 'HERD MIND')
  for (const name of NAMES.slice(1, 3)) await joinViaInvite((await add(name)).page, url, name)
  await expect(host.page.getByText(/^PLAYERS \(3\)/)).toBeVisible()

  await host.page.getByRole('button', { name: 'SWITCH GAME', exact: true }).click()
  const sheet = host.page.getByRole('dialog', { name: 'Play another game' })
  await sheet.getByRole('button', { name: /^BOARD\b/ }).click()
  await sheet.getByRole('button', { name: /^TIC TAC TOE\b/ }).first().click()
  await expect(host.page.getByTestId('party-shell')).toBeVisible()

  for (const name of NAMES.slice(3, 5)) {
    const late = await add(name)
    await joinViaInvite(late.page, url, name)
    await expect(late.page.getByTestId('shell-tile').filter({ hasText: 'YOU' })).toHaveCount(1)
  }

  // A friend's own tile shows before the server has their place in line, and a
  // switch made before then would leave them behind.
  const gameId = url.split('/').pop()
  await expect.poll(async () => {
    const res = await request.get(`${DB_ORIGIN}/games/${gameId}.json?ns=demo-game-night-default-rtdb`, { headers: { Authorization: 'Bearer owner' } })
    const room = await res.json()
    return Object.keys(room.players ?? {}).length + Object.keys(room.queue ?? {}).length
  }).toBe(5)
  await host.page.getByTestId('back-to-party').click()
  for (const { page } of players) {
    await expect(page.getByTestId('party-lobby')).toContainText('5 / 5')
    await expect(page.getByTestId('party-full')).toHaveCount(0)
  }

  expectNoPageErrors(...players)
})
