// Side Kick: one rider against three bots on /solo/sidekick, and a two-client
// room where both phones sim their own bike, the coordinator drives the bots, a
// kick written by one rider lands on the other, and a finished race scores the
// cup (src/lib/sideKickLogic.js, src/pages/SideKickGame.jsx, RaceShell).
import { test, expect } from '@playwright/test'
import { createRoom, expectNoPageErrors, joinViaInvite, newPlayer, onboard } from './helpers.js'
import { DB_ORIGIN } from './emulator.js'
import { MAXSPD } from '../../src/lib/sideKickLogic.js'

test.describe.configure({ timeout: 180_000 })

const NS = 'demo-game-night-default-rtdb'
const roomId = (url) => url.split('/').pop()
const api = async (url, path = '', init = {}) => {
  const res = await fetch(`${DB_ORIGIN}/games/${roomId(url)}${path}.json?ns=${NS}`, { headers: { Authorization: 'Bearer owner' }, ...init })
  return res.json()
}
const readRoom = (url) => api(url)
const patch = (url, path, body) => api(url, path, { method: 'PATCH', body: JSON.stringify(body) })
const uidOf = (room, name) => Object.values(room.players).find((p) => p.name === name).playerId

test('Side Kick solo: a cup starts, the countdown runs, the bike answers and focus mode opens', async ({ page }) => {
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.goto('/solo/sidekick')
  await expect(page.getByTestId('sidekick-start')).toBeVisible()
  await expect(page.getByTestId('sidekick-arena')).toBeVisible()

  await test.step('it opens with one RACE button and the last setup; CHANGE holds the settings', async () => {
    const summary = page.getByTestId('sidekick-setup-summary')
    await expect(page.getByTestId('sidekick-go')).toHaveText('RACE')
    await expect(summary).toHaveText('CUP TOUR · NORMAL BOTS · SMOOTH ART')
    await expect(page.getByRole('button', { name: 'HARD', exact: true })).toHaveCount(0)
    await page.getByTestId('sidekick-change').click()
    await page.getByRole('button', { name: 'HARD', exact: true }).click()
    await expect(page.getByRole('button', { name: 'HARD', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await page.getByTestId('sidekick-done').click()
    await expect(summary).toHaveText('CUP TOUR · HARD BOTS · SMOOTH ART')
    await page.reload()
    await expect(summary).toHaveText('CUP TOUR · HARD BOTS · SMOOTH ART')
  })

  await test.step('RACE begins the countdown', async () => {
    await page.getByTestId('sidekick-go').click()
    await expect(page.getByTestId('sidekick-start')).toHaveCount(0)
    await expect(page.getByTestId('sidekick-count')).toBeVisible()
    await expect(page.getByTestId('sidekick-place')).toContainText('/4')
  })

  await test.step('after GO the clock runs and a kick into thin air is a whiff', async () => {
    await expect(page.getByTestId('sidekick-time')).not.toHaveText('0:00.00', { timeout: 15_000 })
    await page.keyboard.press('a')
    await expect(page.getByRole('status')).toContainText('WHIFF')
    await page.keyboard.down('ArrowRight')
    await page.waitForTimeout(400)
    await page.keyboard.up('ArrowRight')
  })

  await test.step('focus mode puts the road and the pad on the stage and Escape leaves it', async () => {
    await page.getByTestId('focus-enter').click()
    const stage = page.locator('[data-focus-stage]')
    await expect(stage).toBeVisible()
    await expect(stage.getByTestId('sidekick-arena')).toBeVisible()
    await expect(stage.getByTestId('sidekick-pad')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(stage).toHaveCount(0)
    await expect(page.getByTestId('sidekick-arena')).toBeVisible()
  })

  expect(errors).toEqual([])
})

test.describe('Side Kick thumb cockpit on a phone', () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true })

  test('RACE is on screen without scrolling, one KICK aims itself, and the setting brings KICK L / KICK R back', async ({ page }) => {
    const errors = []
    page.on('pageerror', (err) => errors.push(err.message))
    const prefs = () => page.evaluate(() => JSON.parse(localStorage.getItem('sidekick-prefs') || 'null'))
    // A choice saved before the kick setting existed keeps working and reads as the one-button default.
    await page.addInitScript(() => { if (!localStorage.getItem('sidekick-prefs')) localStorage.setItem('sidekick-prefs', JSON.stringify({ cam: 'chase', steer: 'touch' })) })
    await page.goto('/solo/sidekick')
    await expect(page.getByTestId('sidekick-start')).toBeVisible()

    await test.step('RACE and CHANGE are inside the viewport on a 375x667 phone', async () => {
      await expect(page.getByTestId('sidekick-go')).toBeInViewport({ ratio: 1 })
      await expect(page.getByTestId('sidekick-change')).toBeInViewport({ ratio: 1 })
      await page.getByTestId('sidekick-change').click()
      await expect(page.getByTestId('sidekick-pref-kick-auto')).toHaveAttribute('aria-pressed', 'true')
      await page.getByTestId('sidekick-done').click()
    })

    await test.step('in play: one big KICK, BOOST and the steer halves, all above the 44 px touch minimum', async () => {
      await page.getByTestId('sidekick-go').click()
      await expect(page.getByTestId('sidekick-count')).toBeVisible()
      const kick = page.getByRole('button', { name: 'KICK', exact: true })
      await expect(kick).toBeVisible()
      await expect(page.getByRole('button', { name: 'KICK L', exact: true })).toHaveCount(0)
      for (const btn of [kick, page.getByTestId('sidekick-boost-btn'), page.getByRole('button', { name: 'STEER L', exact: true }), page.getByRole('button', { name: 'STEER R', exact: true })]) {
        await expect(btn).toBeInViewport({ ratio: 1 })
        const box = await btn.boundingBox()
        expect(box.width).toBeGreaterThanOrEqual(44)
        expect(box.height).toBeGreaterThanOrEqual(44)
      }
    })

    await test.step('after GO a tap on KICK swings: a hit or a whiff, never nothing', async () => {
      await expect(page.getByTestId('sidekick-time')).not.toHaveText('0:00.00', { timeout: 15_000 })
      await page.getByRole('button', { name: 'KICK', exact: true }).click()
      await expect(page.getByRole('status')).toContainText(/WHIFF|KICKED|UNSEATED|OFF THE BIKE/)
    })

    await test.step('KICK L / R is a setting: choose it on the setup sheet and the pair replaces the one button', async () => {
      await page.reload()
      await page.getByTestId('sidekick-change').click()
      await page.getByTestId('sidekick-pref-kick-two').click()
      await expect(page.getByTestId('sidekick-pref-kick-two')).toHaveAttribute('aria-pressed', 'true')
      expect((await prefs()).kick).toBe('two')
      await page.getByTestId('sidekick-done').click()
      await page.getByTestId('sidekick-go').click()
      await expect(page.getByRole('button', { name: 'KICK L', exact: true })).toBeVisible()
      await expect(page.getByRole('button', { name: 'KICK R', exact: true })).toBeVisible()
      await expect(page.getByRole('button', { name: 'KICK', exact: true })).toHaveCount(0)
    })

    expect(errors).toEqual([])
  })
})

test('Side Kick camera: the HUD switch and the settings flip between chase and first person, and the choice is remembered', async ({ page }) => {
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('sidekick-prefs') || 'null'))
  await page.goto('/solo/sidekick')
  await expect(page.getByTestId('sidekick-start')).toBeVisible()
  await page.getByTestId('sidekick-change').click()
  const chase = page.getByTestId('sidekick-pref-cam-chase')
  const first = page.getByTestId('sidekick-pref-cam-first')

  await test.step('settings start on the chase camera and switch to first person', async () => {
    await expect(chase).toHaveAttribute('aria-pressed', 'true')
    await expect(first).toHaveAttribute('aria-pressed', 'false')
    await first.click()
    await expect(first).toHaveAttribute('aria-pressed', 'true')
    expect((await stored()).cam).toBe('first')
  })

  await test.step('the meter starts empty at GO and a tap on it says so (only near misses and wakes fill it)', async () => {
    await page.getByTestId('sidekick-done').click()
    await page.getByTestId('sidekick-go').click()
    await expect(page.getByTestId('sidekick-time')).not.toHaveText('0:00.00', { timeout: 15_000 })
    const meter = page.getByTestId('sidekick-boost')
    await expect(meter).toHaveAttribute('aria-valuenow', '0')
    await page.keyboard.press('Space')
    await expect(page.getByRole('status')).toContainText('BOOST EMPTY')
  })

  await test.step('the race opened in first person and the HUD switch flips it back', async () => {
    const cam = page.getByTestId('sidekick-cam')
    await expect(cam).toHaveAttribute('aria-pressed', 'true')
    await expect(cam).toHaveText('1ST PERSON')
    const arena = page.getByTestId('sidekick-arena')
    const firstShot = await arena.screenshot()
    await cam.click()
    await expect(cam).toHaveAttribute('aria-pressed', 'false')
    await expect(cam).toHaveText('CHASE CAM')
    expect((await stored()).cam).toBe('chase')
    await page.waitForTimeout(300)
    // A different camera paints a different picture.
    expect((await arena.screenshot()).equals(firstShot)).toBe(false)
    // The C key switches too.
    await page.keyboard.press('c')
    await expect(cam).toHaveAttribute('aria-pressed', 'true')
  })

  await test.step('the choice survives a reload', async () => {
    await page.reload()
    await page.getByTestId('sidekick-change').click()
    await expect(page.getByTestId('sidekick-pref-cam-first')).toHaveAttribute('aria-pressed', 'true')
  })

  expect(errors).toEqual([])
})

test('Side Kick online: both phones race, a kick lands, and a finished race scores the cup', async ({ browser }) => {
  const alice = await newPlayer(browser)
  const bob = await newPlayer(browser)

  await test.step('two players ready up, the road goes live and bots fill the grid', async () => {
    await onboard(alice.page, 'Alice')
    await createRoom(alice.page, 'SIDE KICK')
    await joinViaInvite(bob.page, alice.page.url(), 'Bob')
    // One at a time, each tap confirmed, so neither toggle is lost to the other's transaction.
    await alice.page.getByRole('button', { name: 'READY', exact: true }).click()
    await expect(alice.page.getByRole('button', { name: '✓ READY' })).toBeVisible()
    await expect(bob.page.getByRole('listitem').filter({ hasText: 'Alice' }).getByText('✓ READY')).toBeVisible()
    // A tap can land while the lobby re-renders, so tap again until the road is up.
    await expect.poll(async () => {
      if (await bob.page.getByTestId('sidekick-arena').count()) return true
      const ready = bob.page.getByRole('button', { name: 'READY', exact: true })
      if (await ready.count()) await ready.click({ timeout: 2000 }).catch(() => {})
      return false
    }, { timeout: 30_000, intervals: [1000] }).toBe(true)
    for (const { page } of [alice, bob]) {
      await expect(page.getByTestId('sidekick-arena')).toBeVisible({ timeout: 20_000 })
      await expect(page.getByTestId('sidekick-count')).toBeVisible()
      await expect(page.getByTestId('sidekick-time')).not.toHaveText('0:00.00', { timeout: 20_000 })
    }
  })

  let room = await readRoom(alice.page.url())
  const aliceUid = uidOf(room, 'Alice')
  const bobUid = uidOf(room, 'Bob')
  const rid = room.round.id

  await test.step('each phone reports its own bike and the coordinator reports the bots', async () => {
    await expect.poll(async () => Object.keys((await readRoom(alice.page.url())).round.stats?.[rid] ?? {}).sort(), { timeout: 20_000 })
      .toEqual([aliceUid, bobUid, 'bot1', 'bot2'].sort())
    room = await readRoom(alice.page.url())
    expect(room.round.track).toBe('meadow')
    for (const id of [aliceUid, bobUid]) expect(room.round.stats[rid][id].z).toBeGreaterThan(1000)
  })

  await test.step('every rider on the rail has left the grid on both screens (a rider may already be down at the first car)', async () => {
    for (const { page } of [alice, bob]) {
      const dots = page.getByTestId('sidekick-rail').locator('span.rounded-full')
      await expect(dots).toHaveCount(4)
      // Chrome folds the inline calc() into a percentage plus pixels, so measure where the dots sit.
      const offsets = () => dots.evaluateAll((els) => {
        const rail = els[0].parentElement.getBoundingClientRect()
        return els.map((el) => Math.round(el.getBoundingClientRect().left - rail.left))
      })
      await expect.poll(async () => (await offsets()).every((v) => v > 2), { timeout: 20_000, message: 'rail offsets (px)' }).toBe(true)
    }
  })

  await test.step('a kick Alice sends to Bob is applied on Bob\'s phone', async () => {
    // After the steps that need the race still running: on a slow runner the tries below can outlast it.
    // The victim's phone only applies a kick from a rider level with it (its ghost of the kicker
    // must be within a bike length or two), and the first seconds after GO are the only time two
    // real bikes are level: a slower phone (Alice also drives the bots) is left behind within
    // seconds, so a spec that waits for them to meet depends on CI speed. Instead Alice's report
    // and her kick go in ONE write: Bob's phone snaps its ghost of her onto the reported spot in
    // the same frame it reads the kick, exactly as it would had she been riding beside him.
    const stats = async () => (await readRoom(alice.page.url())).round.stats[rid]
    let landed = false
    // Bob's phone is ahead of his last report by the sync delay, which is longer on a slow runner
    // and worth thousands of units at speed. Carry the report forward by its age at his speed, and
    // try a few spots around it.
    const JITTER = [0, 400, -400, 800, -800]
    const ahead = (b) => (b.v / 1000) * MAXSPD * Math.max(0, Date.now() + 100 - b.at) / 1000
    const tries = []
    for (let n = 901; n < 926 && !landed; n++) {
      const all = await stats()
      const a = all[aliceUid]
      const b = all[bobUid]
      if (!a || !b || a.s || b.s || b.sh) { tries.push({ n, a: a && [a.z, a.s], b: b && [b.z, b.s, b.sh] }); await alice.page.waitForTimeout(100); continue }
      await patch(alice.page.url(), `/round/stats/${rid}/${aliceUid}`, { z: Math.round(b.z + ahead(b) + JITTER[n % JITTER.length]), x: b.x, v: b.v, at: Date.now(), [`k/${n}`]: `${bobUid}|1` })
      for (let t = 0; t < 8 && !landed; t++) {
        await alice.page.waitForTimeout(150)
        const now = (await stats())[bobUid]
        landed = now.pp < b.pp || now.dn > b.dn
        if (t === 7) tries.push({ n, b: { z: b.z, x: b.x, pp: b.pp }, after: { pp: now.pp, dn: now.dn, z: now.z } })
      }
    }
    expect(landed, JSON.stringify(tries)).toBe(true)
  })

  await test.step('the deadline passes: the road is ranked with the bots in it and the cup has points and a count', async () => {
    await patch(alice.page.url(), '/round', { endsAt: Date.now() - 1000 })
    await expect.poll(async () => (await readRoom(alice.page.url())).status, { timeout: 90_000 }).toBe('finished')
    room = await readRoom(alice.page.url())
    expect(room.cupRaces).toBe(1)
    expect(room.raceResult.order).toHaveLength(2)
    expect(room.raceResult.grid).toHaveLength(4)
    expect(Object.keys(room.raceResult.points).sort()).toEqual([aliceUid, bobUid].sort())
    const pts = room.raceResult.points
    expect(pts[aliceUid] + pts[bobUid]).toBeLessThanOrEqual(5)
    expect(room.scores[aliceUid]).toBe(pts[aliceUid])
    for (const { page } of [alice, bob]) {
      await expect(page.getByTestId('sidekick-final')).toBeVisible()
      await expect(page.getByRole('button', { name: /^NEXT RACE/ })).toBeVisible()
    }
  })

  await test.step('NEXT RACE rides the second road with last place at the front of the grid', async () => {
    await expect.poll(async () => {
      if ((await readRoom(alice.page.url())).round?.track === 'pass') return true
      for (const { page } of [alice, bob]) {
        const next = page.getByRole('button', { name: /^NEXT RACE/ })
        if (await next.count()) await next.click({ timeout: 2000 }).catch(() => {})
      }
      return false
    }, { timeout: 40_000, intervals: [1500] }).toBe(true)
    room = await readRoom(alice.page.url())
    expect(room.round.grid).toHaveLength(4)
    for (const { page } of [alice, bob]) await expect(page.getByTestId('sidekick-arena')).toBeVisible({ timeout: 20_000 })
  })

  await test.step('the shared full-screen mode opens from the room page too', async () => {
    await alice.page.getByTestId('focus-enter').click()
    const stage = alice.page.locator('[data-focus-stage]')
    await expect(stage.getByTestId('sidekick-pad')).toBeVisible()
    await alice.page.keyboard.press('Escape')
    await expect(stage).toHaveCount(0)
  })

  expectNoPageErrors(alice, bob)
  await alice.context.close()
  await bob.context.close()
})

// Intent (speed hunt): the lens vignette never turns, so its gradient is not filled again every frame.
test('Side Kick: the soft light is painted once, and again only when the theme changes', async ({ page }) => {
  // The vignette is the one gradient from 150 to 340 scene units, so it counts repaints.
  await page.addInitScript(() => {
    window.__vignette = 0
    const radial = CanvasRenderingContext2D.prototype.createRadialGradient
    CanvasRenderingContext2D.prototype.createRadialGradient = function (...args) {
      if (args[2] === 150 && args[5] === 340) window.__vignette += 1
      return radial.apply(this, args)
    }
  })
  await page.setViewportSize({ width: 412, height: 915 })
  await page.goto('/solo/sidekick')
  await page.getByTestId('sidekick-go').click()
  const vignettesInOneSecond = () => page.evaluate(() => new Promise((done) => {
    const before = window.__vignette
    setTimeout(() => done(window.__vignette - before), 1000)
  }))
  await expect.poll(() => page.evaluate(() => window.__vignette)).toBeGreaterThan(0)
  // Speed deepens the vignette by fading the one layer, not by painting it again.
  await expect.poll(vignettesInOneSecond, { timeout: 20_000 }).toBe(0)

  const painted = await page.evaluate(() => window.__vignette)
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'midnight'))
  await expect.poll(() => page.evaluate(() => window.__vignette)).toBeGreaterThan(painted)
})
