// Each game's setup (src/lib/gameSetup/) downloads when the game opens. A
// download that fails must end on the error screen with RELOAD, and one that is
// slow during a game switch must not write the room as it was before it.
import { test, expect } from '@playwright/test'
import { createRoom, ERROR_BOUNDARY_TEXT, expectNoPageErrors, joinViaInvite, newPlayer, onboard, roomMenuPick } from './helpers.js'
import { DB_ORIGIN } from './emulator.js'

// The setup chunk as the production build and the dev server name it.
const REVERSI_SETUP = /\/(assets\/reversi-[\w-]+|src\/lib\/gameSetup\/reversi)\.js/

// A service worker would answer the chunk itself, past page.route.
test.use({ serviceWorkers: 'block' })

test('a game whose setup cannot download shows the error screen', async ({ page }) => {
  await page.route(REVERSI_SETUP, route => route.abort())
  await onboard(page, 'Alice')
  await page.goto('/solo/reversi')
  await expect(page.getByText(ERROR_BOUNDARY_TEXT)).toBeVisible()
  await expect(page.getByRole('button', { name: 'RELOAD' })).toBeVisible()
})

test('a friend who joins while the new game downloads keeps their seat', async ({ browser, request }) => {
  const alice = await newPlayer(browser, { serviceWorkers: 'block' })
  const bob = await newPlayer(browser)
  let release
  const held = new Promise(resolve => { release = resolve })
  let asked = false
  await alice.page.route(REVERSI_SETUP, async route => { asked = true; await held; await route.continue() })

  await onboard(alice.page, 'Alice')
  const url = await createRoom(alice.page, 'TIC TAC TOE')
  const gameId = url.split('/').pop()
  const readRoom = async () => (await request.get(`${DB_ORIGIN}/games/${gameId}.json?ns=demo-game-night-default-rtdb`, { headers: { Authorization: 'Bearer owner' } })).json()

  await roomMenuPick(alice.page, 'SWITCH GAME')
  await alice.page.getByRole('button', { name: /^REVERSI\b/ }).first().click()
  await expect.poll(() => asked).toBe(true)

  await joinViaInvite(bob.page, url, 'Bob')
  await expect.poll(async () => (await readRoom()).players?.O?.name).toBe('Bob')
  // Alice's page has the join before the switch is written.
  await expect(alice.page.getByText('Bob').first()).toBeVisible()
  release()

  await expect.poll(async () => (await readRoom()).gameType).toBe('reversi')
  const room = await readRoom()
  expect(room.players.O?.name).toBe('Bob')
  expect(room.status).toBe('playing')
  for (const { page } of [alice, bob]) await expect(page.getByText(ERROR_BOUNDARY_TEXT)).toBeHidden()
  expectNoPageErrors(alice, bob)
})
