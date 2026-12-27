// ROW ROW (Chop Chop's river, ROW_ROW switch) across three clients: both
// racers paddle the same seeded river, one who reads it goes clean while one
// who ignores it hits a boom, neither screen ever shows a hint (no BEAM! and
// no "!" tag), each sees the other through the screen-reader racer list, both
// rank the same at the bell, and a third visitor who joins mid-race gets the
// spectator river. The switch is on by default; a VITE_ROW_ROW=0 build skips this.
// (src/lib/chopLogic.js, src/pages/RowRowRacer.jsx, src/components/RowRowScene.jsx).
import { test, expect } from '@playwright/test'
import { createRoom, expectNoPageErrors, joinViaInvite, newPlayer, onboard } from './helpers.js'
import { DB_ORIGIN } from './emulator.js'
import { firstBeam } from './chopchop.js'
import { applyStroke, sideDanger } from '../../src/lib/chopLogic.js'

test.skip(process.env.VITE_ROW_ROW === '0', 'the crates build (VITE_ROW_ROW=0) has no river')
test.describe.configure({ timeout: 180_000 })

const NS = 'demo-game-night-default-rtdb'
const readRoom = async (url) => {
  const id = url.split('/').pop()
  const res = await fetch(`${DB_ORIGIN}/games/${id}.json?ns=${NS}`, { headers: { Authorization: 'Bearer owner' } })
  return res.json()
}
const lengths = (page, n) => page.getByRole('status').filter({ hasText: new RegExp(`^${n} lengths$`) })
const racerList = (page) => page.getByRole('list', { name: 'Racers on the river' }).first()

// Record every string the canvas draws, so the test can prove no hint is drawn.
async function watchCanvasText(page) {
  await page.addInitScript(() => {
    window.__drawn = new Set()
    const orig = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (str, ...rest) {
      window.__drawn.add(String(str))
      return orig.call(this, str, ...rest)
    }
  })
}
async function expectNoHints(page) {
  await expect(page.getByText('BEAM!')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Chop from the/ })).toHaveCount(0)
  const drawn = await page.evaluate(() => [...(window.__drawn || [])])
  expect(drawn.length).toBeGreaterThan(0)
  expect(drawn.filter((s) => s.trim() === '!' || /BEAM/.test(s))).toEqual([])
}

test('ROW ROW: the same river for both racers, no hints, one shared ranking, a spectator river', async ({ browser }) => {
  const alice = await newPlayer(browser)
  const bob = await newPlayer(browser)
  const carol = await newPlayer(browser)
  for (const p of [alice, bob, carol]) await watchCanvasText(p.page)

  await test.step('two players ready up and the race starts on the river', async () => {
    await onboard(alice.page, 'Alice')
    await createRoom(alice.page, 'ROW ROW')
    await joinViaInvite(bob.page, alice.page.url(), 'Bob')
    for (const { page } of [alice, bob]) {
      await page.getByRole('button', { name: 'READY', exact: true }).click()
      await expect(page.getByRole('button', { name: '✓ READY' })).toBeVisible().catch(() => { /* the last tap starts the race */ })
    }
    for (const { page } of [alice, bob]) await expect(lengths(page, 0)).toBeAttached({ timeout: 20_000 })
  })

  const room = await readRoom(alice.page.url())
  const seed = room.round.seed
  expect(Number.isFinite(seed)).toBe(true)
  const beam = firstBeam(seed)
  const goal = beam.row + 12

  await test.step('a third visitor joining mid-race gets the spectator river', async () => {
    await joinViaInvite(carol.page, alice.page.url(), 'Carol')
    await expect(carol.page.getByLabel('Spectator river')).toBeVisible({ timeout: 20_000 })
    await expect(racerList(carol.page)).toBeAttached()
  })

  await test.step('Alice reads the river and paddles 12 clean lengths past the first boom with the arrow keys', async () => {
    let stats = null
    for (let i = 0; i < goal; i++) {
      const side = sideDanger(seed, stats, 'L') ? 'R' : 'L'
      await alice.page.keyboard.press(side === 'L' ? 'ArrowLeft' : 'ArrowRight')
      stats = applyStroke(seed, stats, side).stats
      await expect(lengths(alice.page, i + 1)).toBeAttached()
    }
    expect(stats).toMatchObject({ chops: goal, bonks: 0 })
  })

  await test.step('Bob keeps tapping one half until he hits the first boom', async () => {
    const river = bob.page.getByTestId('river')
    const box = await river.boundingBox()
    const position = { x: beam.side === 'L' ? 20 : box.width - 20, y: box.height * 0.6 }
    for (let i = 0; i < beam.row; i++) await river.click({ position })
    await expect(lengths(bob.page, beam.row)).toBeAttached()
    await expect.poll(async () => bob.page.evaluate(() => window.__drawn.has('SPLASH!'))).toBe(true)
  })

  await test.step('each sees the other through the racer list; no hint anywhere', async () => {
    await expect(racerList(alice.page).getByRole('listitem')).toHaveText(['Bob, 12 lengths behind, off screen'])
    await expect(racerList(bob.page).getByRole('listitem')).toHaveText([/^Alice, 12 lengths ahead, (on|off) screen$/])
    for (const { page } of [alice, bob, carol]) await expectNoHints(page)
  })

  await test.step('time runs out: both screens rank Alice first, and the room records her lengths', async () => {
    await expect.poll(async () => (await readRoom(alice.page.url())).status, { timeout: 60_000 }).toBe('finished')
    const final = await readRoom(alice.page.url())
    const aliceUid = Object.values(final.players).find((p) => p.name === 'Alice').playerId
    expect(final.raceResult.order[0]).toBe(aliceUid)
    expect(final.raceResult.scores[aliceUid]).toBe(goal)
    expect(final.round.stats[final.round.id][aliceUid]).toMatchObject({ chops: goal, side: expect.stringMatching(/^[LR]$/) })
    for (const { page } of [alice, bob]) {
      const rows = page.getByRole('list', { name: 'Race results' }).getByRole('listitem')
      await expect(rows).toHaveCount(2)
      await expect(rows.first()).toHaveAttribute('aria-label', /alice/i)
      await expect(rows.first()).toHaveAttribute('aria-label', new RegExp(`\\b${goal}\\b`))
    }
  })

  expectNoPageErrors(alice, bob, carol)
  for (const p of [alice, bob, carol]) await p.context.close()
})
