// SKETCH, a tap on the canvas (an eye, a full stop): it leaves a round dot in
// the picked colour and brush size for the artist and the guesser, the replay
// shows each dot at its turn, and the gallery keeps them.
import { test, expect, devices } from '@playwright/test'
import { BRUSH_WIDTHS, PALETTE } from '../../src/lib/sketchPalette.js'
import { createRoom, expectNoPageErrors, joinViaInvite, newPlayer, onboard } from './helpers.js'
import { DB_ORIGIN } from './emulator.js'

const NS = 'ns=demo-game-night-default-rtdb'
const owner = { Authorization: 'Bearer owner' }
const stage = (page, phase) => page.locator(`[data-testid="sketch-stage"][data-phase="${phase}"]`)
const canvas = (page) => page.getByTestId('sketch-canvas')

// Where each tap lands, as fractions of the canvas, and what it is drawn with.
const TAPS = [
  { at: [0.3, 0.4], color: PALETTE.indexOf('#e0393c'), size: 3 },
  { at: [0.7, 0.6], color: PALETTE.indexOf('#3a7bd5'), size: 1 },
]
// A circle fills 79% of the square around it; a square dot would fill it all.
const DOTS = TAPS.map(({ color, size }) => ({
  color,
  across: expect.closeTo(BRUSH_WIDTHS[size], 0),
  down: expect.closeTo(BRUSH_WIDTHS[size], 0),
  round: true,
}))

// The dots a picture of the drawing shows at the taps, in canvas units (256 to a side).
async function dotsOn(drawing) {
  const png = (await drawing.screenshot({ animations: 'disabled' })).toString('base64')
  return drawing.page().evaluate(async ({ png, places, palette }) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), c => c.charCodeAt(0))]))
    const pixels = new OffscreenCanvas(image.width, image.height).getContext('2d')
    pixels.drawImage(image, 0, 0)
    const inks = palette.map(hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)))
    const unit = image.width / 256
    return places.map(([fx, fy]) => {
      const reach = Math.round(12 * unit)
      const [left, top, side] = [Math.round(fx * image.width) - reach, Math.round(fy * image.height) - reach, reach * 2 + 1]
      const { data } = pixels.getImageData(left, top, side, side)
      // The nearest palette colour: a theme may lay faint scanlines over the page.
      const inkAt = (i) => {
        const far = inks.map(ink => ink.reduce((sum, v, k) => sum + (v - data[i * 4 + k]) ** 2, 0))
        return far.indexOf(Math.min(...far))
      }
      const color = inkAt(reach * side + reach)
      const own = Array.from({ length: side * side }, (_, i) => i).filter(i => inkAt(i) === color)
      const spread = (values) => Math.max(...values) - Math.min(...values) + 1
      const [w, h] = [spread(own.map(i => i % side)), spread(own.map(i => Math.floor(i / side)))]
      const filled = own.length / (w * h)
      return { color, across: w / unit, down: h / unit, round: filled > 0.65 && filled < 0.9 }
    })
  }, { png, places: TAPS.map(t => t.at), palette: PALETTE })
}

// Notes which dots the replay has painted, every time that changes. The browser
// itself says what is painted at each tap, on the same frames the replay draws.
const recordReplay = (page) => page.evaluate((places) => {
  window.replaySeen = []
  const look = () => {
    if (document.querySelector('[data-testid="sketch-replay"]')) {
      const box = document.querySelector('[data-testid="sketch-canvas"]').getBoundingClientRect()
      const seen = places.map(([x, y]) => document
        .elementsFromPoint(box.left + box.width * x, box.top + box.height * y).some(el => el.matches('polyline')))
      if (String(seen) !== String(window.replaySeen.at(-1))) window.replaySeen.push(seen)
    }
    requestAnimationFrame(look)
  }
  look()
}, TAPS.map(t => t.at))

test('a tap leaves a dot for the artist, the guesser, the replay and the gallery', async ({ browser }) => {
  test.setTimeout(120_000)
  const gus = await newPlayer(browser, devices['Pixel 7'])
  const ivy = await newPlayer(browser, devices['Pixel 7'])
  let word = ''

  await test.step('Ivy has the last drawing of the match', async () => {
    await onboard(gus.page, 'Gus')
    const roomUrl = await createRoom(gus.page, 'SKETCH')
    await joinViaInvite(ivy.page, roomUrl, 'Ivy')
    await gus.page.getByRole('button', { name: 'START ROUND' }).click()
    const round = `${DB_ORIGIN}/games/${roomUrl.split('/').pop()}/round`
    let order = null
    await expect.poll(async () => {
      order = await (await fetch(`${round}/order.json?${NS}`, { headers: owner })).json()
      return order?.length
    }).toBe(2)
    // Skip ahead (test data only): the gallery comes after the last drawing.
    const res = await fetch(`${round}.json?${NS}`, {
      method: 'PATCH', headers: owner, body: JSON.stringify({ cycle: 3, artist: order[1], options: null, endsAt: Date.now() + 15_000 }),
    })
    expect(res.ok).toBe(true)
    await ivy.page.getByRole('button').filter({ hasText: /(EASY|MEDIUM|HARD) ·/ }).first().click()
    await expect(stage(ivy.page, 'drawing')).toBeVisible()
    await expect(stage(gus.page, 'drawing')).toBeVisible()
    word = (await ivy.page.getByTestId('sketch-word').innerText()).trim()
  })

  await test.step('she taps twice, with two colours and brushes: both screens show both dots', async () => {
    const { width, height } = await canvas(ivy.page).boundingBox()
    for (const { at: [x, y], color, size } of TAPS) {
      await ivy.page.getByRole('button', { name: `Color swatch ${color + 1}`, exact: true }).tap()
      await ivy.page.getByRole('button', { name: `Brush size ${size}`, exact: true }).tap()
      await canvas(ivy.page).tap({ position: { x: width * x, y: height * y } })
    }
    await expect.poll(() => dotsOn(canvas(ivy.page))).toEqual(DOTS)
    await expect.poll(() => dotsOn(canvas(gus.page))).toEqual(DOTS)
  })

  await test.step('the replay shows the first dot, then the second', async () => {
    await recordReplay(gus.page)
    await gus.page.getByRole('textbox', { name: 'Your guess' }).fill(word)
    await gus.page.getByRole('button', { name: 'GO', exact: true }).click()
    await expect(gus.page.getByTestId('sketch-replay')).toBeVisible()
    await expect(gus.page.getByTestId('sketch-replay')).toHaveCount(0)
    expect(await gus.page.evaluate(() => window.replaySeen)).toEqual([[false, false], [true, false], [true, true]])
  })

  await test.step('the gallery keeps both dots', async () => {
    const card = gus.page.getByTestId('sketch-gallery-card')
    await expect(card).toBeVisible({ timeout: 20_000 })
    await expect.poll(() => dotsOn(card.locator('svg').first())).toEqual(DOTS)
  })

  expectNoPageErrors(gus, ivy)
  await gus.context.close()
  await ivy.context.close()
})
