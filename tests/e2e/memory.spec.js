// Memory shelf flows that only show up in a real browser: the pass-and-play
// handoff gate, the pause after a slip in a solo run, and the Simon pad identity.
import { test, expect } from '@playwright/test'
import { createRoom, databaseLine, expectNoPageErrors, joinViaInvite, newPlayer, onboard, openLevel } from './helpers.js'
import { LEVEL_COUNTDOWN_MS } from '../../src/lib/levelRaceLogic.js'
import { showMsForLevel } from '../../src/lib/numberMemoryLogic.js'

const litLabels = page => page.locator('button[aria-label$=", lit"]').evaluateAll(els => els.map(e => e.getAttribute('aria-label')))

test('pass-and-play Simon hides the next flash until the next player taps ready', async ({ page }) => {
  await page.goto('/local/simon')
  // Player 1 is gated too, so nobody's reveal starts on a phone that is still being passed.
  await expect(page.getByText('PASS THE DEVICE')).toBeVisible()
  await page.getByRole('button', { name: "I'M READY" }).click()

  // The first turn only adds a pad.
  await page.getByRole('button', { name: /^green pad, top left/ }).click()

  // The turn passes: the board is replaced by the gate, so player 2's flash cannot
  // play in player 1's hands (it used to start 150 ms after the pad).
  await expect(page.getByText('PASS THE DEVICE')).toBeVisible()
  await expect(page.getByText('PLAYER 2', { exact: true }).last()).toBeVisible()
  await expect(page.getByText('WATCH CAREFULLY')).toHaveCount(0)

  await page.getByRole('button', { name: "I'M READY" }).click()
  await expect(page.getByText('WATCH CAREFULLY')).toBeVisible()
})

test('Simon pads are named by colour and corner, and light up on your own press', async ({ page }) => {
  await page.goto('/solo/simon')
  await page.getByRole('button', { name: 'TAP TO START' }).click()
  for (const name of ['green pad, top left', 'red pad, top right', 'yellow pad, bottom left', 'blue pad, bottom right']) {
    await expect(page.getByRole('button', { name: new RegExp(`^${name}`) })).toBeVisible()
  }
  // Watch the one-pad sequence, then repeat it: the pressed pad lights.
  await page.getByRole('button', { name: 'WATCH AGAIN (1)' }).click()
  let first = null
  await expect.poll(async () => { const l = await litLabels(page); if (l.length) first = l[0]; return first }, { timeout: 5000 }).not.toBeNull()
  await expect(page.getByText(/REPEAT FROM MEMORY/)).toBeVisible()
  const name = first.replace(', lit', '')
  const pad = page.getByRole('button', { name: new RegExp(`^${name}`) })
  await pad.click()
  await expect(page.getByRole('button', { name: `${name}, lit` })).toBeVisible()
})

test('a Visual Memory slip holds the board on the mistake until TRY AGAIN', async ({ page }) => {
  await page.goto('/solo/visualmemory')
  const tiles = page.locator('button[aria-label^="row "]')
  // Nothing is revealed until the player taps start.
  await expect(tiles).toHaveCount(0)
  await page.getByRole('button', { name: 'TAP TO START' }).click()
  let lit = []
  await expect.poll(async () => {
    lit = await tiles.evaluateAll(els => els.map((e, i) => (e.getAttribute('aria-label').endsWith(', lit') ? i : -1)).filter(i => i >= 0))
    return lit.length
  }, { timeout: 5000 }).toBeGreaterThan(0)
  await expect(page.getByText(/TAP THE TILES YOU SAW/)).toBeVisible()
  const count = await tiles.count()
  const wrong = [...Array(count).keys()].find(i => !lit.includes(i))
  await tiles.nth(wrong).click()

  await expect(page.getByText('WRONG TILE — DASHED TILES WERE THE PATTERN')).toBeVisible()
  const tryAgain = page.getByRole('button', { name: 'TRY AGAIN · 2 LIVES LEFT' })
  await expect(tryAgain).toBeVisible()
  // The same pattern is still on the board (nothing re-dealt behind the message).
  await expect(page.locator('button[aria-label$="was in the pattern"]')).toHaveCount(lit.length)
  await tryAgain.click()
  await expect(page.getByText('MEMORIZE THE LIT TILES')).toBeVisible()
})

test('a Chimp solo run starts at 0 numbers and the tab says solo run', async ({ page }) => {
  await page.goto('/solo/chimp')
  await expect(page.getByText(/^NUMBERS\s*0$/)).toBeVisible()
  await expect(page).toHaveTitle('Chimp test — solo run — Game Night')
  await expect(page.getByText('BEAT YOUR BEST')).toBeVisible()
})

test('tapping a catalog chip keeps that chip lit, also on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await onboard(page, 'Chip Tester')
  await page.goto('/games')
  for (const chip of ['MEMORY', 'WORD', 'REFLEX', 'MEMORY']) {
    await page.getByRole('button', { name: new RegExp(`^${chip} \\d+$`) }).click()
    // The chip used to flip back to the section above once the smooth scroll ended.
    await page.waitForTimeout(1500)
    await expect(page.getByRole('button', { name: new RegExp(`^${chip} \\d+$`) })).toHaveAttribute('aria-pressed', 'true')
  }
})

// Lit tiles (Visual Memory) or numbered tiles (Chimp) by their aria-labels, as a player sees them.
const litTiles = page => page.locator('button[aria-label^="row "]').evaluateAll(els =>
  els.map((e, i) => (e.getAttribute('aria-label').endsWith(', lit') ? i : -1)).filter(i => i >= 0))
const numberedTiles = page => page.locator('button[aria-label^="row "]').evaluateAll(els =>
  els.map((e, i) => { const m = e.getAttribute('aria-label').match(/tile (\d+)$/); return m ? [Number(m[1]), i] : null })
    .filter(Boolean).sort((a, b) => a[0] - b[0]).map(([, i]) => i))

// For reading a pattern off both phones. Each phone draws on its own timer, so
// the second can show it after the first, and some patterns go dark within two
// seconds: poll each phone, often.
const PATTERN_POLL = { timeout: 10_000, intervals: [100] }

async function duel(browser, label) {
  const alice = await newPlayer(browser)
  const bob = await newPlayer(browser)
  await onboard(alice.page, 'Alice')
  await createRoom(alice.page, label)
  await joinViaInvite(bob.page, alice.page.url(), 'Bob')
  return { alice, bob }
}

test('Visual Memory duel: both see the same pattern, and a slip waits for the other player', async ({ browser }) => {
  const { alice, bob } = await duel(browser, 'VISUAL MEMORY')
  // A shared 3-2-1, then the same lit tiles on both screens.
  await expect(alice.page.getByText('GET READY')).toBeVisible()
  let litA = []
  await expect.poll(async () => (litA = await litTiles(alice.page)).length, PATTERN_POLL).toBeGreaterThan(0)
  await expect.poll(() => litTiles(bob.page), PATTERN_POLL).toEqual(litA)
  await expect(alice.page.getByText(/TAP THE TILES YOU SAW/)).toBeVisible()

  // Bob slips: the round is NOT over yet.
  const tilesB = bob.page.locator('button[aria-label^="row "]')
  const wrong = [...Array(await tilesB.count()).keys()].find(i => !litA.includes(i))
  await tilesB.nth(wrong).click()
  await expect(bob.page.getByText('YOU SLIPPED — ALICE MUST CLEAR LEVEL 3 TO WIN')).toBeVisible()
  await expect(alice.page.getByText(/BOB SLIPPED — CLEAR IT TO WIN/)).toBeVisible()

  // Alice clears the level and takes the round.
  const tilesA = alice.page.locator('button[aria-label^="row "]')
  for (const i of litA) await tilesA.nth(i).click()
  await expect(alice.page.getByText('YOU WIN!')).toBeVisible()
  await expect(bob.page.getByText('ALICE WINS!')).toBeVisible()
  expectNoPageErrors(alice, bob)
  await alice.context.close()
  await bob.context.close()
})

test('Chimp duel: a slip only loses once the opponent clears the level', async ({ browser }) => {
  const { alice, bob } = await duel(browser, 'CHIMP TEST')
  await expect(alice.page.getByText('GET READY')).toBeVisible()
  let order = []
  await expect.poll(async () => (order = await numberedTiles(alice.page)).length, PATTERN_POLL).toBe(4)
  await expect.poll(() => numberedTiles(bob.page), PATTERN_POLL).toEqual(order)

  // Bob taps the wrong tile first.
  await bob.page.locator('button[aria-label^="row "]').nth(order[1]).click()
  await expect(bob.page.getByText('YOU SLIPPED — ALICE MUST CLEAR LEVEL 4 TO WIN')).toBeVisible()
  await expect(alice.page.getByText('BOB SLIPPED — CLEAR THIS LEVEL TO WIN')).toBeVisible()
  await expect(alice.page.getByText(/WINS!|YOU WIN/)).toHaveCount(0)

  for (const i of order) await alice.page.locator('button[aria-label^="row "]').nth(i).click()
  await expect(alice.page.getByText('YOU WIN!')).toBeVisible()
  await expect(bob.page.getByText('ALICE WINS!')).toBeVisible()
  expectNoPageErrors(alice, bob)
  await alice.context.close()
  await bob.context.close()
})

test('Number Memory solo: GOT IT ends the reveal and the answer is marked digit by digit', async ({ page }) => {
  await page.goto('/solo/numbermemory')
  await expect(page.getByRole('button', { name: 'TAP TO START' })).toBeVisible()
  await page.keyboard.press('Enter') // Space/Enter starts a run too
  await expect(page.getByText('MEMORIZE THIS NUMBER')).toBeVisible()
  await page.getByRole('button', { name: 'GOT IT' }).click()
  const answer = page.getByRole('textbox', { name: 'Your answer' })
  await expect(answer).toBeFocused()
  await answer.fill('0')
  await page.getByRole('button', { name: 'SUBMIT' }).click()
  await expect(page.getByText('THE NUMBER WAS')).toBeVisible()
  await expect(page.getByLabel(/^0, 0 of 1 digits in the right place$/)).toBeVisible()
})

test('Number Memory duel: a shared 3-2-1, then GOT IT from both players skips to recall', async ({ browser }) => {
  const { alice, bob } = await duel(browser, 'NUMBER MEMORY')
  await expect(alice.page.getByText('GET READY')).toBeVisible()
  await expect(alice.page.getByText('MEMORIZE THIS NUMBER')).toBeVisible({ timeout: 10_000 })
  await alice.page.getByRole('button', { name: /^GOT IT/ }).click()
  await expect(alice.page.getByText('READY — WAITING FOR OPPONENT…')).toBeVisible()
  await expect(bob.page.getByRole('button', { name: 'GOT IT · OPPONENT IS READY' })).toBeVisible()
  await bob.page.getByRole('button', { name: /^GOT IT/ }).click()
  await expect(alice.page.getByRole('textbox', { name: /answer/i })).toBeVisible()
  await expect(bob.page.getByRole('textbox', { name: /answer/i })).toBeVisible()
  expectNoPageErrors(alice, bob)
  await alice.context.close()
  await bob.context.close()
})

test('Pairs vs CPU offers three levels, and PAIRS 4×4 deals 16 cards', async ({ page }) => {
  await page.goto('/solo/pairs')
  const slider = (await openLevel(page)).getByRole('slider')
  await expect(slider).toHaveAttribute('max', '2')
  for (const [i, level] of ['easy', 'normal', 'hard'].entries()) {
    await slider.fill(String(i))
    await expect(slider).toHaveAttribute('aria-valuetext', level)
  }
  await expect(page.locator('button[aria-label$="face down"]')).toHaveCount(36)
  await page.goto('/solo/pairs4')
  await expect(page.locator('button[aria-label$="face down"]')).toHaveCount(16)
  await page.locator('button[aria-label$="face down"]').first().click()
  await expect(page.locator('button[aria-label*="first pick"]')).toHaveCount(1)
})

// Plays whatever today's DAILY MEMORY game is until the run ends, by tapping the
// first enabled board control (a slip comes soon enough) and answering 0 to numbers.
async function endTheRun(page) {
  for (let i = 0; i < 300; i++) {
    if (await page.getByText(/RUN OVER|OUT OF LIVES|MISSED AT/).count()) return
    const tryAgain = page.getByRole('button', { name: /^TRY AGAIN/ })
    if (await tryAgain.count()) { await tryAgain.click(); continue }
    const gotIt = page.getByRole('button', { name: 'GOT IT' })
    if (await gotIt.count()) { await gotIt.click(); continue }
    const answer = page.getByRole('textbox', { name: 'Your answer' })
    if (await answer.count()) { await answer.fill('0'); await answer.press('Enter'); continue }
    const control = page.locator('button[aria-label^="row "]:enabled, button[aria-label*=" pad, "]:enabled').first()
    if (await control.count()) await control.click({ timeout: 2000 }).catch(() => {})
    else await page.waitForTimeout(150)
  }
  throw new Error('the daily run never ended')
}

test('DAILY MEMORY: one try, saved to today\'s board, and a reload cannot replay it', async ({ page }) => {
  await onboard(page, 'Daisy')
  await page.goto('/daily/memory')
  await expect(page.getByRole('heading', { name: /^DAILY MEMORY #\d+$/ })).toBeVisible()
  await page.getByRole('button', { name: "PLAY TODAY'S RUN" }).click()
  await expect(page.getByText(/· ONE TRY$/)).toBeVisible()
  await endTheRun(page)
  // One attempt: no PLAY AGAIN inside the daily run.
  await expect(page.getByRole('button', { name: 'PLAY AGAIN' })).toHaveCount(0)
  await page.getByRole('button', { name: "SEE TODAY'S BOARD" }).click()
  await expect(page.getByRole('region', { name: "Today's board" }).getByText(/^1\. YOU$/)).toBeVisible()

  await page.reload()
  await expect(page.getByText('YOUR SCORE')).toBeVisible()
  await expect(page.getByRole('button', { name: "PLAY TODAY'S RUN" })).toHaveCount(0)
  await expect(page.getByRole('region', { name: "Today's board" }).getByText(/^1\. YOU$/)).toBeVisible()
})

test('Cup Shuffle duel: the same shuffle on both screens; a wrong cup waits on the other player', async ({ browser }) => {
  const { alice, bob } = await duel(browser, 'CUP SHUFFLE')
  const cups = page => page.locator('button[aria-label^="cup "]')
  const ballAt = page => cups(page).evaluateAll(els => els.findIndex(e => /ball here/.test(e.getAttribute('aria-label'))))
  let ballA = -1
  await expect.poll(async () => (ballA = await ballAt(alice.page)), PATTERN_POLL).toBeGreaterThan(-1)
  await expect.poll(() => ballAt(bob.page), PATTERN_POLL).toBe(ballA)
  await expect(alice.page.getByText('TAP THE CUP WITH THE BALL')).toBeVisible({ timeout: 15_000 })
  await cups(bob.page).nth((ballA + 1) % 3).click()
  await expect(bob.page.getByText(/YOU SLIPPED — ALICE MUST CLEAR LEVEL 1 TO WIN/)).toBeVisible()
  await cups(alice.page).nth(ballA).click()
  await expect(alice.page.getByText('YOU WIN!')).toBeVisible()
  await expect(bob.page.getByText('ALICE WINS!')).toBeVisible()
  expectNoPageErrors(alice, bob)
  await alice.context.close()
  await bob.context.close()
})

test('Verbal Memory duel: the same words for both, and the higher score wins once both are out', async ({ browser }) => {
  const { alice, bob } = await duel(browser, 'VERBAL MEMORY')
  // Answers by tracking every word this player has been shown.
  const play = async (page, rightFirst) => {
    const seen = new Set()
    let right = rightFirst
    for (let i = 0; i < 12; i++) {
      if (await page.getByText(/^LAST WORD/).count()) return
      if (!(await page.locator('p.text-2xl').count())) return // the round already ended
      const word = (await page.locator('p.text-2xl').first().innerText()).trim()
      const repeat = seen.has(word)
      seen.add(word)
      const answer = right > 0 ? (repeat ? 'SEEN' : 'NEW') : (repeat ? 'NEW' : 'SEEN')
      right -= 1
      await page.getByRole('button', { name: answer, exact: true }).click()
      await page.waitForTimeout(120)
    }
  }
  await expect(alice.page.getByRole('button', { name: 'SEEN', exact: true })).toBeVisible({ timeout: 10_000 })
  expect((await alice.page.locator('p.text-2xl').first().innerText()).trim()).toBe((await bob.page.locator('p.text-2xl').first().innerText()).trim())
  await play(bob.page, 0)
  await expect(bob.page.getByText(/OUT — WAITING FOR ALICE/)).toBeVisible()
  await play(alice.page, 2)
  await expect(alice.page.getByText('YOU WIN!')).toBeVisible()
  await expect(bob.page.getByText('ALICE WINS!')).toBeVisible()
  expectNoPageErrors(alice, bob)
  await alice.context.close()
  await bob.context.close()
})

test('Split Signal: each player sees only their half; clearing together scores for both', async ({ browser }) => {
  const { alice, bob } = await duel(browser, 'SPLIT SIGNAL')
  const lit = page => page.locator('button[aria-label^="row "]').evaluateAll(els => els.map((e, i) => (e.getAttribute('aria-label').endsWith(', lit') ? i : -1)).filter(i => i >= 0))
  let a = [], b = []
  await expect.poll(async () => (a = await lit(alice.page)).length, PATTERN_POLL).toBeGreaterThan(0)
  await expect.poll(async () => a.length + (b = await lit(bob.page)).length, PATTERN_POLL).toBe(4)
  expect(a.filter(i => b.includes(i))).toEqual([])
  await expect(alice.page.getByText(/TAP THE TILES YOU SAW/)).toBeVisible({ timeout: 10_000 })
  for (const i of a) await alice.page.locator('button[aria-label^="row "]').nth(i).click()
  for (const i of b) await bob.page.locator('button[aria-label^="row "]').nth(i).click()
  await expect(alice.page.getByText('LEVEL 2', { exact: true })).toBeVisible()
  await expect(bob.page.getByText('LEVEL 2', { exact: true })).toBeVisible()
  expectNoPageErrors(alice, bob)
  await alice.context.close()
  await bob.context.close()
})

test('Lost & Found solo: a wrong pick shows what was missing and waits on TRY AGAIN', async ({ page }) => {
  await page.goto('/solo/kimsgame')
  await page.getByRole('button', { name: 'TAP TO START' }).click()
  await expect(page.getByText('WHICH ONE IS MISSING?')).toBeVisible({ timeout: 15_000 })
  // The hint names the missing object only after a slip, so tap choices until one is wrong.
  const choices = page.locator('.grid.grid-cols-3 button')
  for (let i = 0; i < 6; i++) {
    await choices.nth(i).click()
    if (await page.getByText(/WAS MISSING$/).count()) break
    if (await page.getByText('FOUND IT!').count()) { await expect(page.getByText(/LEVEL 1 CLEARED/)).toBeVisible(); return }
  }
  await expect(page.getByRole('button', { name: 'TRY AGAIN · 2 LIVES LEFT' })).toBeVisible()
  await page.getByRole('button', { name: 'TRY AGAIN · 2 LIVES LEFT' }).click()
  await expect(page.getByText(/^REMEMBER ALL \d+$/)).toBeVisible()
})

// Two players in a memory room, each with a database line a test can slow.
async function slowRoom(browser, label) {
  const host = await newPlayer(browser)
  const guest = await newPlayer(browser)
  const lines = [await databaseLine(host.page), await databaseLine(guest.page)]
  await onboard(host.page, 'Ada')
  const roomUrl = await createRoom(host.page, label)
  await joinViaInvite(guest.page, roomUrl, 'Bo')
  return { host, guest, lines, roomUrl }
}

async function closeDuel(...players) {
  expectNoPageErrors(...players)
  for (const player of players) await player.context.close()
}

// B06-05: a cleared CHIMP TEST level leads to the next one, however slowly the
// database answers.
test('clearing a Chimp Test duel level moves both players up exactly one', async ({ browser }) => {
  const { host, guest, lines } = await slowRoom(browser, 'CHIMP TEST')
  const cells = []
  for (let n = 1; n <= 4; n++) {
    const label = await host.page.getByRole('button', { name: new RegExp(`, tile ${n}$`) }).getAttribute('aria-label')
    cells.push(label.replace(/, tile \d+$/, ''))
  }
  const tap = (page, cell) => page.getByRole('button', { name: new RegExp(`^${cell}, (hidden )?tile`) }).click()
  for (const player of [host, guest]) {
    await expect(player.page.getByRole('button', { name: /, tile 1$/ })).toBeEnabled()
  }
  for (const cell of cells) await tap(host.page, cell)
  for (const cell of cells.slice(0, 3)) await tap(guest.page, cell)
  await expect(host.page.getByText('OP 3/4')).toBeVisible()
  for (const line of lines) line.delayMs = 1000
  await tap(guest.page, cells[3])

  for (const { page } of [host, guest]) {
    await expect(page.getByText(/^MEMORIZE/)).toBeVisible()
    await expect(page.getByText('LEVEL 5', { exact: true })).toBeVisible()
  }
  await closeDuel(host, guest)
})

const answerBox = page => page.getByRole('textbox', { name: 'Your answer' })
const skipReveal = async (...players) => {
  for (const { page } of players) await page.getByRole('button', { name: /^GOT IT/ }).click()
}

// B15-01: a tie replays the level, and both players can answer the new number.
test('a tied Number Memory round can be answered again', async ({ browser }) => {
  const { host, guest } = await slowRoom(browser, 'NUMBER MEMORY')
  await skipReveal(host, guest)
  // No number starts with 0, so both miss at the first digit.
  for (const { page } of [host, guest]) {
    await answerBox(page).fill('0')
    await page.getByRole('button', { name: 'SUBMIT' }).click()
  }
  await expect(host.page.getByText(/^TIE/)).toBeVisible()
  await skipReveal(host, guest)

  for (const { page } of [host, guest]) {
    await expect(answerBox(page)).toBeEditable()
    await expect(page.getByText(/SUBMITTED/)).toHaveCount(0)
  }
  await closeDuel(host, guest)
})

// B15-02: both players put the phone down during the reveal and come back late.
test('opening a Number Memory duel after the reveal ran out goes to the answer', async ({ browser }) => {
  const { host, guest, roomUrl } = await slowRoom(browser, 'NUMBER MEMORY')
  // The reveal's deadline is stored once the number is on screen.
  await expect(host.page.getByText('MEMORIZE THIS NUMBER')).toBeVisible()
  await host.page.goto('about:blank')
  await guest.page.goto('about:blank')
  // Past the deadline: the 3-2-1 and then the reveal.
  await host.page.waitForTimeout(LEVEL_COUNTDOWN_MS + showMsForLevel(1) + 500)
  await host.page.goto(roomUrl)

  await expect(answerBox(host.page)).toBeEditable()
  await closeDuel(host, guest)
})
