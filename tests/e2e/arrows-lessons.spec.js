// Arrows solo levels 21–170 and the new-arrow lessons: the first board with a
// kind the player has not been taught opens a three-tap practice lesson
// (playable, skippable, shown once), and the "?" in the level header reopens
// any reached kind's lesson from the arrow types list.
import { test, expect } from '@playwright/test'

const PROGRESS_KEY = 'arrows-solo-v1'
const SEEN_KEY = 'arrows-twists-seen'
const REWARD_SEEN_KEY = 'gn-arrows-reward-seen'

// Cleared through `upTo` with three stars each, and taught `seen`. The reward
// announcements for those stars count as already shown: their sheet would
// otherwise open over the hub and cover the level tiles.
async function seed(page, upTo, seen) {
  await page.evaluate(({ upTo, seen, PROGRESS_KEY, SEEN_KEY, REWARD_SEEN_KEY }) => {
    const levels = {}
    for (let n = 1; n <= upTo; n += 1) levels[`l${n}`] = 3
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({ levels, endless: { easy: 0, medium: 0, hard: 0 } }))
    localStorage.setItem(SEEN_KEY, JSON.stringify(Object.fromEntries(seen.map((k) => [k, true]))))
    localStorage.setItem(REWARD_SEEN_KEY, String(upTo * 3))
  }, { upTo, seen, PROGRESS_KEY, SEEN_KEY, REWARD_SEEN_KEY })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'ARROWS' })).toBeVisible()
}

// The hub opens first: CHAPTERS, then the level's chapter card, then its tile.
async function openLevel(page, n, suffix = ', new arrow type') {
  const tile = page.getByRole('button', { name: `Level ${n}${suffix}` })
  if (!(await tile.isVisible())) {
    const chapter = page.getByRole('region', { name: new RegExp(`^Chapter ${Math.ceil(n / 10)},`) })
    if (!(await chapter.isVisible())) await page.getByRole('button', { name: /CHAPTERS/ }).click()
    const head = chapter.getByRole('button').first()
    if ((await head.getAttribute('aria-expanded')) === 'false') await head.click()
  }
  await tile.click()
}

const tapArrow = (scope, n) => scope.getByRole('button', { name: new RegExp(`^Arrow ${n},`) }).press('Enter')

test('level 21 opens the sleeping-arrow lesson once; it plays through to the level', async ({ page }) => {
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.goto('/solo/arrows')
  await expect(page.getByRole('heading', { name: 'ARROWS' })).toBeVisible()
  await seed(page, 20, ['diag', 'bend', 'curve'])

  await openLevel(page, 21)
  const lesson = page.getByRole('dialog', { name: 'SLEEPING ARROWS lesson' })
  await expect(lesson).toBeVisible()
  await expect(lesson.getByText(/A HOLLOW ARROW IS ASLEEP/)).toBeVisible()
  await lesson.getByRole('button', { name: 'SHOW ME · 3 TAPS' }).click()

  // An off-target tap only nudges.
  await expect(lesson.getByText('TAP THE HOLLOW ARROW')).toBeVisible()
  await tapArrow(lesson, 3)
  await expect(lesson.getByText('TRY THE GLOWING ARROW')).toBeVisible()
  // 1: the sleeper is blocked although its path is clear.
  await tapArrow(lesson, 1)
  await expect(lesson.getByText(/^ASLEEP — /)).toBeVisible()
  // 2: the arrow touching it leaves and wakes it.
  await expect(lesson.getByText('SEND OFF THE ARROW TOUCHING IT')).toBeVisible()
  await tapArrow(lesson, 2)
  await expect(lesson.getByText('IT WAKES UP AND FILLS IN.')).toBeVisible()
  // 3: it leaves.
  await expect(lesson.getByText('NOW SEND IT')).toBeVisible()
  await tapArrow(lesson, 1)
  await expect(lesson.getByText('GOT IT!')).toBeVisible()
  await lesson.getByRole('button', { name: 'PLAY LEVEL 21' }).click()

  await expect(lesson).toHaveCount(0)
  await expect(page.getByText('LEVEL 21', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /asleep until an arrow touching it leaves/ }).first()).toBeAttached()
  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).sleep, SEEN_KEY)).toBe(true)

  // Shown once: reopening the level goes straight to the board.
  // Closing the lesson sheet steps history back after it has gone; a reload that
  // overlaps that step is aborted.
  await page.waitForFunction(() => !window.history.state?.modalHistory)
  await page.reload()
  await openLevel(page, 21)
  await expect(page.getByText('LEVEL 21', { exact: true })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // "?" lists the arrow types; reached kinds replay their lesson, later ones stay hidden.
  await page.getByRole('button', { name: 'Arrow types' }).click()
  const types = page.getByRole('dialog', { name: 'Arrow types' })
  await expect(types.getByText('ARROW TYPES')).toBeVisible()
  await expect(types.getByText('MEET IT AT LEVEL 31')).toBeVisible()
  await types.getByRole('button', { name: 'Try the sleeping arrows lesson' }).click()
  await expect(types.getByRole('button', { name: 'SHOW ME · 3 TAPS' })).toBeVisible()
  await types.getByRole('button', { name: '‹ ARROW TYPES' }).click()
  await types.getByRole('button', { name: 'BACK TO THE BOARD' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('level 31 opens the double-arrow lesson, and SKIP goes straight to the board', async ({ page }) => {
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.goto('/solo/arrows')
  await expect(page.getByRole('heading', { name: 'ARROWS' })).toBeVisible()
  await seed(page, 30, ['diag', 'bend', 'curve', 'sleep'])

  await openLevel(page, 31)
  const lesson = page.getByRole('dialog', { name: 'DOUBLE ARROWS lesson' })
  await expect(lesson.getByText(/ONE CURVED BODY, TWO HEADS/)).toBeVisible()
  await lesson.getByRole('button', { name: 'SKIP', exact: true }).click()
  await expect(lesson).toHaveCount(0)
  await expect(page.getByText('LEVEL 31', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /double, two heads pointing/ }).first()).toBeAttached()
  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).double, SEEN_KEY)).toBe(true)
  expect(errors).toEqual([])
})

test('HOW TO PLAY lists the arrow types and replays a reached lesson', async ({ page }) => {
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.addInitScript(() => {
    localStorage.setItem('onboarded', '1')
    localStorage.setItem('music', 'off')
  })
  await page.goto('/games?game=arrows')
  await page.evaluate((k) => {
    const levels = {}
    for (let n = 1; n <= 12; n += 1) levels[`l${n}`] = 2
    localStorage.setItem(k, JSON.stringify({ levels, endless: { easy: 0, medium: 0, hard: 0 } }))
  }, PROGRESS_KEY)
  await page.reload()
  await page.getByRole('button', { name: 'HOW TO PLAY', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: / rules$/ })
  await expect(sheet.getByText('ARROW TYPES')).toBeVisible()
  await expect(sheet.getByText('HOOKED ARROWS', { exact: true })).toBeVisible()
  await expect(sheet.getByText('MEET IT AT LEVEL 21')).toBeVisible()
  await expect(sheet.getByText('MEET IT AT LEVEL 31')).toBeVisible()
  await sheet.getByRole('button', { name: 'Try the hooked arrows lesson' }).click()
  await sheet.getByRole('button', { name: 'SHOW ME · 3 TAPS' }).click()
  await tapArrow(sheet, 1)
  await expect(sheet.getByText(/^BLOCKED AFTER THE TURN/)).toBeVisible()
  expect(errors).toEqual([])
})

test('level 41 teaches mirrors and level 51 crates; both pieces sit on their boards', async ({ page }) => {
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.goto('/solo/arrows')
  await expect(page.getByRole('heading', { name: 'ARROWS' })).toBeVisible()
  await seed(page, 40, ['diag', 'bend', 'curve', 'sleep', 'double'])

  await openLevel(page, 41)
  const mirror = page.getByRole('dialog', { name: 'MIRRORS lesson' })
  await expect(mirror.getByText(/A MIRROR TURNS ANY STRAIGHT ARROW/)).toBeVisible()
  await mirror.getByRole('button', { name: 'SHOW ME · 3 TAPS' }).click()
  // 1: the mirror bounces it up into an arrow; 2: clear that arrow; 3: out.
  await tapArrow(mirror, 1)
  await expect(mirror.getByText('THE MIRROR SENT IT UP — INTO AN ARROW.')).toBeVisible()
  await expect(mirror.getByText('CLEAR THE ARROW ABOVE THE MIRROR')).toBeVisible()
  await tapArrow(mirror, 2)
  await expect(mirror.getByText('THE BOUNCE PATH IS CLEAR.')).toBeVisible()
  await expect(mirror.getByText('SEND IT THROUGH THE MIRROR')).toBeVisible()
  await tapArrow(mirror, 1)
  await expect(mirror.getByText('GOT IT!')).toBeVisible()
  await mirror.getByRole('button', { name: 'PLAY LEVEL 41' }).click()
  await expect(page.getByText('LEVEL 41', { exact: true })).toBeVisible()
  await expect(page.getByRole('img', { name: /^Mirror at column/ })).toHaveCount(1)
  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).mirror, SEEN_KEY)).toBe(true)

  await page.getByRole('region', { name: 'Arrows board' }).getByRole('button', { name: /^Back/ }).click()
  await seed(page, 50, ['diag', 'bend', 'curve', 'sleep', 'double', 'mirror'])
  await openLevel(page, 51)
  const crate = page.getByRole('dialog', { name: 'CRATES lesson' })
  await crate.getByRole('button', { name: 'SHOW ME · 3 TAPS' }).click()
  await expect(crate.getByRole('img', { name: /breaks after 1 more clear$/ })).toBeVisible()
  // 1: held by the crate; 2: any clear breaks it; 3: the first arrow leaves.
  await tapArrow(crate, 1)
  await expect(crate.getByText('THE CRATE NEEDS 1 MORE CLEAR.')).toBeVisible()
  await expect(crate.getByText('CLEAR ANY OTHER ARROW')).toBeVisible()
  await tapArrow(crate, 2)
  await expect(crate.getByText('COUNT HIT 0 — THE CRATE BREAKS.')).toBeVisible()
  await expect(crate.getByRole('img', { name: 'Broken crate' })).toBeAttached()
  await expect(crate.getByText('NOW SEND THE FIRST ARROW')).toBeVisible()
  await tapArrow(crate, 1)
  await expect(crate.getByText('GOT IT!')).toBeVisible()
  await crate.getByRole('button', { name: 'PLAY LEVEL 51' }).click()
  await expect(page.getByText('LEVEL 51', { exact: true })).toBeVisible()
  await expect(page.getByRole('img', { name: /^Crate at column .*breaks after \d+ more clears$/ })).toHaveCount(1)
  expect(errors).toEqual([])
})

test('level 101 teaches tunnel floors: the wall first, then a crossing; the tile sits on the board', async ({ page }) => {
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.goto('/solo/arrows')
  await expect(page.getByRole('heading', { name: 'ARROWS' })).toBeVisible()
  await seed(page, 100, ['diag', 'bend', 'curve', 'sleep', 'double', 'mirror', 'crate', 'portal', 'letters', 'oneway', 'turning'])

  await openLevel(page, 101)
  const lesson = page.getByRole('dialog', { name: 'TUNNEL FLOORS lesson' })
  await expect(lesson.getByText(/^A TUNNEL FLOOR LETS A PIECE CROSS ONLY THE WAY ITS CHEVRONS POINT/)).toBeVisible()
  await expect(lesson.getByRole('img', { name: /^Tunnel floor at column 3, row 2, pieces cross it only heading right/ })).toBeVisible()
  await lesson.getByRole('button', { name: 'SHOW ME · 3 TAPS' }).click()
  // 1: the side-on arrow hits the wall; 2: clear the arrow beyond the tunnel; 3: cross it.
  await tapArrow(lesson, 3)
  await expect(lesson.getByText(/^A WALL — THE TUNNEL ONLY OPENS ALONG ITS CHEVRONS/)).toBeVisible()
  await expect(lesson.getByText('CLEAR THE ARROW BEYOND THE TUNNEL')).toBeVisible()
  await tapArrow(lesson, 2)
  await expect(lesson.getByText('THE LANE THROUGH THE TUNNEL IS OPEN.')).toBeVisible()
  await expect(lesson.getByText('SEND THE ARROW THROUGH THE TUNNEL')).toBeVisible()
  await tapArrow(lesson, 1)
  await expect(lesson.getByText('GOT IT!')).toBeVisible()
  await lesson.getByRole('button', { name: 'PLAY LEVEL 101' }).click()
  await expect(page.getByText('LEVEL 101', { exact: true })).toBeVisible()
  await expect(page.getByRole('img', { name: /^Tunnel floor at column/ })).toHaveCount(1)
  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).tunnel, SEEN_KEY)).toBe(true)
  expect(errors).toEqual([])
})
