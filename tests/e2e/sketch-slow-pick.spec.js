// SKETCH, an artist on a slow connection who draws the moment the canvas opens,
// while a friend's reaction reaches the room ahead of their word: the round
// still starts for the friend, with the whole line in it, and can be won.
import { test, expect } from '@playwright/test'
import { createRoom, databaseLine, expectNoPageErrors, joinViaInvite, newPlayer, onboard } from './helpers.js'
import { DB_ORIGIN } from './emulator.js'

const ANSWER_MS = 800 // how late the artist hears back from the room
const stage = (page, phase) => page.locator(`[data-testid="sketch-stage"][data-phase="${phase}"]`)
const words = (page) => page.getByRole('button').filter({ hasText: /(EASY|MEDIUM|HARD) ·/ })

// The pen's path as fractions of the canvas, and its ends on the drawing's 0-255 grid.
const PATH = Array.from({ length: 9 }, (_, i) => [0.2 + i * 0.07, 0.3 + i * 0.04])
const [PEN_DOWN, PEN_UP] = [[51, 77], [194, 158]]

async function drawLine(page) {
  const box = await page.getByTestId('sketch-canvas').boundingBox()
  const at = ([x, y]) => [box.x + box.width * x, box.y + box.height * y]
  await page.mouse.move(...at(PATH[0]))
  await page.mouse.down()
  for (const point of PATH.slice(1)) {
    await page.mouse.move(...at(point))
    await page.waitForTimeout(30)
  }
  await page.mouse.up()
}

// A line is sent in pieces, each starting on the last point of the one before,
// so a piece that never arrived shows as a gap.
const lineOn = async (page) => {
  const pieces = await page.getByTestId('sketch-canvas').locator('polyline')
    .evaluateAll(els => els.map(el => el.getAttribute('points').split(' ')))
  return {
    from: pieces[0]?.[0].split(',').map(Number),
    to: pieces.at(-1)?.at(-1).split(',').map(Number),
    gaps: pieces.filter((piece, i) => i > 0 && piece[0] !== pieces[i - 1].at(-1)).length,
  }
}
const near = (point) => point.map(n => expect.closeTo(n, -1)) // within 5 of 255

for (const wordsSaved of [true, false]) {
  const when = wordsSaved ? 'a friend reacts as they pick' : 'they pick before the room has their three words'
  test(`a slow artist who draws at once keeps the round and the line: ${when}`, async ({ browser }) => {
    const kai = await newPlayer(browser)
    const gus = await newPlayer(browser)
    const line = await databaseLine(kai.page)
    const react = () => gus.page.getByRole('button', { name: /^Send .* reaction$/ }).first().click()

    await onboard(kai.page, 'Kai')
    const roomUrl = await createRoom(kai.page, 'SKETCH')
    await joinViaInvite(gus.page, roomUrl, 'Gus')
    await expect(kai.page.getByText(/^PLAYERS \(2\)/)).toBeVisible()

    // Kai made the room, so Kai draws first.
    const start = kai.page.getByRole('button', { name: 'START ROUND' })
    if (wordsSaved) {
      await start.click()
      await expect.poll(async () => {
        const res = await fetch(`${DB_ORIGIN}/games/${roomUrl.split('/').pop()}/round/options.json?ns=demo-game-night-default-rtdb`, {
          headers: { Authorization: 'Bearer owner' },
        })
        return (await res.json())?.length
      }).toBe(3)
      await expect(words(kai.page)).toHaveCount(3)
      line.delayMs = ANSWER_MS
      await react()
    } else {
      line.delayMs = ANSWER_MS
      await react()
      await start.click()
    }
    // Not the first word: the choosing clock picks that one by itself when it runs out.
    const tapped = words(kai.page).last()
    const word = (await tapped.innerText()).split('\n')[0].trim()
    await tapped.click()
    await expect(stage(kai.page, 'drawing')).toBeVisible()
    await drawLine(kai.page)

    await expect(stage(gus.page, 'drawing')).toBeVisible()
    await expect.poll(() => lineOn(gus.page)).toEqual({ from: near(PEN_DOWN), to: near(PEN_UP), gaps: 0 })

    await gus.page.getByRole('textbox', { name: 'Your guess' }).fill(word)
    await gus.page.getByRole('button', { name: 'GO', exact: true }).click()
    await expect(stage(gus.page, 'reveal')).toBeVisible()
    await expect(gus.page.getByTestId('sketch-word')).toHaveText(word)

    expectNoPageErrors(kai, gus)
    await kai.context.close()
    await gus.context.close()
  })
}
