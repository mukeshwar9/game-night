// UPDRAFT across two real players on the emulators. Versus: the host picks
// PURE in the lobby, both climbers go live together after the shared
// countdown, each sees the other's height arrive, and when both fall (a tab
// hidden for 3 s counts as a fall) the one guarded transaction settles the
// round on both screens; PLAY AGAIN keeps the host's mode. Co-op: both see
// the gate that waits on the partner's key, and one fall costs the team a
// shared life on both screens.
import { test, expect } from '@playwright/test'
import { createRoom, expectNoPageErrors, joinViaInvite, newPlayer, onboard, ROOM_URL } from './helpers.js'
import { DB_ORIGIN } from './emulator.js'
import { COOP_GOAL_Y, COOP_LIMIT_MS, STEP_DT, createRun, generateTower, stepRun } from '../../src/lib/updraftLogic.js'

// Nobody steers in these specs, and on many random towers an unsteered climber
// soon falls by itself: both fall at the same height and the round is over, or
// the co-op lives are gone, before a hidden tab costs anything. On a calm tower
// it bounces on the start platform for a whole round, so every fall is one the
// spec caused. `towerOpts` must match the page's own generateTower call.
function calmSeed(towerOpts) {
  for (let seed = 1; seed <= 500; seed++) {
    const tower = generateTower(seed, towerOpts)
    const onStart = (run) => !run.dead && (!run.land || run.land.id === tower.platforms[0].id)
    let run = createRun()
    while (run.t < COOP_LIMIT_MS / 1000 && onStart(run)) run = stepRun(run, tower, 0, STEP_DT).run
    if (onStart(run)) return seed
  }
  throw new Error('no calm tower in 500 seeds')
}

// Swaps the open room's random tower for `seed`. Call it before the second
// player joins: their arrival starts the climb.
async function pinTower(page, seed) {
  const url = `${DB_ORIGIN}/games/${page.url().split('/').pop()}/updraft/seed.json?ns=demo-game-night-default-rtdb`
  const headers = { Authorization: 'Bearer owner' }
  await expect.poll(async () => (await fetch(url, { headers })).json()).not.toBeNull()
  const res = await fetch(url, { method: 'PUT', headers, body: JSON.stringify(seed) })
  expect(res.ok).toBe(true)
}

// A hidden tab can't run the climb, so after 3 s the page counts it as a fall.
async function hideTab(page) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

const arena = (page) => page.getByRole('img', { name: /^Updraft/ })

test('two players race an UPDRAFT round to a result and rematch in the host\'s mode', async ({ browser }) => {
  test.setTimeout(90_000)
  const alice = await newPlayer(browser)
  const bob = await newPlayer(browser)

  await test.step('the host picks PURE in the lobby and a rival joins', async () => {
    await onboard(alice.page, 'Alice')
    await createRoom(alice.page, 'UPDRAFT')
    await alice.page.getByRole('button', { name: /^PURE/ }).click()
    await expect(alice.page.getByRole('button', { name: /^PURE/ })).toHaveAttribute('aria-pressed', 'true')
    await pinTower(alice.page, calmSeed())
    await joinViaInvite(bob.page, alice.page.url(), 'Bob')
  })

  await test.step('both go live together and see each other climb', async () => {
    for (const { page } of [alice, bob]) {
      await expect(page.getByText(/^PURE · \d+s$/)).toBeVisible({ timeout: 20_000 })
    }
    // Each screen shows the other climber's height as it arrives.
    await expect(arena(alice.page)).toHaveAccessibleName(/O [1-9]\d* metres/, { timeout: 10_000 })
    await expect(arena(bob.page)).toHaveAccessibleName(/X [1-9]\d* metres/, { timeout: 10_000 })
  })

  await test.step('falls reach the rival and the round settles the same on both screens', async () => {
    await hideTab(alice.page)
    await expect(bob.page.getByText(/^ALICE FELL AT \d+m$/)).toBeVisible({ timeout: 10_000 })
    await hideTab(bob.page)
    const result = /REACHED THE SUMMIT|CLIMBED HIGHER|SAME HEIGHT — DRAW/
    for (const { page } of [alice, bob]) {
      await expect(page.getByText(result)).toBeVisible({ timeout: 10_000 })
    }
    // Each screen names the winner from its own seat ("YOU" / "BOB"), so compare the verdict.
    const verdict = async (page) => (await page.getByText(result).textContent()).replace(/^\S+ (?=REACHED|CLIMBED)/, '')
    expect(await verdict(alice.page)).toBe(await verdict(bob.page))
  })

  await test.step('PLAY AGAIN starts a new tower in the same mode', async () => {
    await alice.page.getByRole('button', { name: 'PLAY AGAIN' }).click()
    await bob.page.getByRole('button', { name: 'ACCEPT' }).click()
    for (const { page } of [alice, bob]) {
      await expect(page.getByText(/^PURE · \d+s$/)).toBeVisible({ timeout: 20_000 })
    }
  })

  expectNoPageErrors(alice, bob)
})

test('UPDRAFT CO-OP: gates wait on the partner and a fall costs a shared life', async ({ browser }) => {
  test.setTimeout(90_000)
  const alice = await newPlayer(browser)
  const bob = await newPlayer(browser)

  await test.step('create the co-op mode from MORE MODES and join', async () => {
    await onboard(alice.page, 'Alice')
    await alice.page.goto('/games?intent=friend')
    await alice.page.getByRole('button', { name: /^UPDRAFT\b/ }).first().click()
    await alice.page.getByRole('button', { name: 'MORE MODES' }).click()
    await alice.page.getByRole('dialog', { name: /pick a mode/i }).getByRole('button', { name: /^CO-OP/ }).click()
    await alice.page.waitForURL(ROOM_URL)
    await pinTower(alice.page, calmSeed({ coop: true, top: COOP_GOAL_Y }))
    await joinViaInvite(bob.page, alice.page.url(), 'Bob')
  })

  await test.step('each sees the first gate waiting on the other', async () => {
    // The label tracks how far the partner is from that gate's key.
    await expect(alice.page.getByText(/^GATE 1 · BOB (\d+m FROM KEY|AT THE KEY)$/)).toBeVisible({ timeout: 15_000 })
    await expect(bob.page.getByText(/^GATE 1 · ALICE (\d+m FROM KEY|AT THE KEY)$/)).toBeVisible({ timeout: 15_000 })
    await expect(alice.page.getByLabel('3 lives', { exact: true })).toBeVisible()
  })

  await test.step('a fall costs the team a life on both screens', async () => {
    // Wait for the run clock to start (the countdown is over).
    await expect(alice.page.getByText(/^1:\d\d$/)).toBeVisible({ timeout: 20_000 })
    await hideTab(alice.page)
    for (const { page } of [alice, bob]) {
      await expect(page.getByLabel('2 lives', { exact: true })).toBeVisible({ timeout: 10_000 })
    }
  })

  expectNoPageErrors(alice, bob)
})
