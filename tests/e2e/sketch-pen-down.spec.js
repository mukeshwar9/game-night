// SKETCH, what the artist's pen saves in the room while it is down: a pen held
// still is one point, and one still drawing when the round ends sends nothing
// more, so the round goes on to the reveal and the next artist.
import { test, expect } from '@playwright/test'
import { createRoom, databaseLine, expectNoPageErrors, joinViaInvite, newPlayer, onboard } from './helpers.js'
import { DB_ORIGIN } from './emulator.js'

const ANSWER_MS = 1000 // how late the artist hears back from the room
const stage = (page, phase) => page.locator(`[data-testid="sketch-stage"][data-phase="${phase}"]`)
const words = (page) => page.getByRole('button').filter({ hasText: /(EASY|MEDIUM|HARD) ·/ })

// Kai made the room, so Kai draws first and Kai's phone moves the round on.
async function kaiDraws(browser) {
  const kai = await newPlayer(browser)
  const gus = await newPlayer(browser)
  const line = await databaseLine(kai.page)
  await onboard(kai.page, 'Kai')
  const roomUrl = await createRoom(kai.page, 'SKETCH')
  await joinViaInvite(gus.page, roomUrl, 'Gus')
  await kai.page.getByRole('button', { name: 'START ROUND' }).click()
  await words(kai.page).first().click()
  await expect(stage(kai.page, 'drawing')).toBeVisible()
  await expect(stage(gus.page, 'drawing')).toBeVisible()

  const saved = async (key) => {
    const res = await fetch(`${DB_ORIGIN}/games/${roomUrl.split('/').pop()}/round/${key}.json?ns=demo-game-night-default-rtdb`, {
      headers: { Authorization: 'Bearer owner' },
    })
    return Object.values(await res.json() ?? {})
  }
  const box = await kai.page.getByTestId('sketch-canvas').boundingBox()
  const penTo = (x, y) => kai.page.mouse.move(box.x + box.width * x, box.y + box.height * y)
  const done = async () => {
    expectNoPageErrors(kai, gus)
    await kai.context.close()
    await gus.context.close()
  }
  return { kai, gus, line, saved, penTo, done }
}

test('a pen held still is saved as one point', async ({ browser }) => {
  test.setTimeout(120_000)
  const { kai, saved, penTo, done } = await kaiDraws(browser)
  await penTo(0.4, 0.6)
  await kai.page.mouse.down()
  for (let i = 0; i < 10; i++) {
    await penTo(0.4 + (i % 2) * 0.001, 0.6) // a hand is never quite still: a quarter of a grid step
    await kai.page.waitForTimeout(100)
  }
  await kai.page.mouse.up()
  // The same spot on the drawing's 0-255 grid.
  await expect.poll(async () => (await saved('strokes')).map(s => s.p)).toEqual([[102, 153]])
  await done()
})

test('a pen still drawing when the round ends sends nothing more, and the next artist gets their turn', async ({ browser }) => {
  test.setTimeout(120_000)
  const { kai, gus, line, saved, penTo, done } = await kaiDraws(browser)
  const word = (await kai.page.getByTestId('sketch-word').innerText()).trim()
  const marks = async () => (await saved('strokes')).length

  await penTo(0.3, 0.4)
  await kai.page.mouse.down()
  let penDown = true
  const drawing = (async () => {
    for (let i = 1; penDown; i++) {
      await penTo(0.3 + (i % 20) * 0.02, 0.4 + (i % 2) * 0.2)
      await kai.page.waitForTimeout(30)
    }
  })()

  try {
    await expect.poll(marks).toBeGreaterThan(3)
    // Gus gets the word, then reacts before Kai's phone has heard about either.
    // Kai's phone ends the round without knowing of the reaction, so the room
    // turns its first try down, and it hears that two seconds later.
    line.delayMs = ANSWER_MS
    await gus.page.getByRole('textbox', { name: 'Your guess' }).fill(word)
    await gus.page.getByRole('button', { name: 'GO', exact: true }).click()
    await expect.poll(async () => (await saved('correct')).length).toBe(1)
    line.delayMs = 2 * ANSWER_MS
    await gus.page.getByRole('button', { name: /^Send .* reaction$/ }).first().click()

    await expect(stage(kai.page, 'reveal')).toBeVisible()
    line.delayMs = 0
    const atTheEnd = await marks()

    // Soft: marks that keep coming and a round that stays put are separate faults.
    await expect.soft(stage(gus.page, 'reveal')).toBeVisible()
    await expect.soft(gus.page.getByTestId('sketch-replay')).toHaveCount(0)
    expect.soft(await marks()).toBe(atTheEnd)

    await expect(words(gus.page)).toHaveCount(3)
  } finally {
    penDown = false
    await drawing
  }
  await kai.page.mouse.up()
  await done()
})
