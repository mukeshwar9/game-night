// A party host switches games after a race round: the guest's phone follows.
// Sweep finding F1: a guest left on "RACE 1 OF 3 DONE" while the host moved on.
import { test, expect } from '@playwright/test'
import { completeOnboarding, expectNoPageErrors, newPlayer, onboard, ROOM_URL } from './helpers.js'
import { DB_ORIGIN } from './emulator.js'

test.describe.configure({ timeout: 240_000 })

const NS = 'demo-game-night-default-rtdb'
const admin = { Authorization: 'Bearer owner' }

async function readRoom(request, gameId) {
  const res = await request.get(`${DB_ORIGIN}/games/${gameId}.json?ns=${NS}`, { headers: admin })
  expect(res.ok()).toBe(true)
  return res.json()
}

async function patchRoom(request, gameId, data) {
  const res = await request.patch(`${DB_ORIGIN}/games/${gameId}.json?ns=${NS}`, { headers: admin, data })
  expect(res.ok()).toBe(true)
}

test('the guest follows the host\'s game switch after a Side Kick race', async ({ browser, request }) => {
  const alice = await newPlayer(browser)
  const bob = await newPlayer(browser)
  let url, gameId

  await test.step('Alice starts a party, Bob joins, Alice picks Side Kick', async () => {
    await onboard(alice.page, 'Alice')
    await alice.page.getByTestId('start-party').click()
    await alice.page.waitForURL(ROOM_URL)
    url = alice.page.url()
    gameId = url.split('/').pop()
    await onboard(bob.page, 'Bob')
    await bob.page.goto(url)
    const invited = bob.page.getByRole('heading', { name: /YOU.RE INVITED/ })
    const lobby = bob.page.getByTestId('party-lobby')
    await expect(invited.or(lobby)).toBeVisible()
    if (await invited.isVisible()) await completeOnboarding(bob.page, 'Bob', 'JOIN GAME')
    await expect(lobby).toBeVisible()
    await alice.page.getByTestId('party-search').fill('side kick')
    await alice.page.getByRole('button', { name: 'Play SIDE KICK' }).click()
    // SIDE KICK's card holds DUST KICK, so the lobby asks which to play.
    await alice.page.getByRole('dialog', { name: 'SIDE KICK — pick a mode' }).getByRole('button', { name: /^SIDE KICK/ }).click()
    await expect.poll(async () => (await readRoom(request, gameId)).gameType).toBe('sidekick')
  })

  await test.step('both ready, the road goes live, the deadline passes', async () => {
    await alice.page.getByRole('button', { name: 'READY', exact: true }).click()
    await expect(alice.page.getByRole('button', { name: '✓ READY' })).toBeVisible()
    await expect.poll(async () => {
      if (await bob.page.getByTestId('sidekick-arena').count()) return true
      const ready = bob.page.getByRole('button', { name: 'READY', exact: true })
      if (await ready.count()) await ready.click({ timeout: 2000 }).catch(() => {})
      return false
    }, { timeout: 30_000, intervals: [1000] }).toBe(true)
    await expect(alice.page.getByTestId('sidekick-time')).not.toHaveText('0:00.00', { timeout: 20_000 })
    await patchRoom(request, gameId, { 'round/endsAt': Date.now() - 1000 })
    await expect.poll(async () => (await readRoom(request, gameId)).status, { timeout: 90_000 }).toBe('finished')
    for (const { page } of [alice, bob]) await expect(page.getByTestId('sidekick-final')).toBeVisible()
  })

  await test.step('the host switches to Row Row: the guest leaves the Side Kick result for the new lobby', async () => {
    await alice.page.getByRole('button', { name: /^switch game$/i }).first().click()
    const sheet = alice.page.getByRole('dialog', { name: 'Play another game' })
    await sheet.getByRole('button', { name: /^ROW ROW\b/ }).first().click()
    await expect.poll(async () => (await readRoom(request, gameId)).gameType).toBe('chopchop')
    await expect(bob.page.getByTestId('sidekick-final')).toHaveCount(0, { timeout: 10_000 })
    await expect(bob.page.getByText(/ROW ROW · 2–8 RACERS/)).toBeVisible({ timeout: 10_000 })
    await expect(bob.page.getByRole('button', { name: 'READY', exact: true })).toBeVisible()
  })

  expectNoPageErrors(alice, bob)
  await alice.context.close()
  await bob.context.close()
})
