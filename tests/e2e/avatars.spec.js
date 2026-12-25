// The character avatar kit end to end: pick a look in onboarding (a premium item is
// selectable), see both players' avatars drawn in a room, and confirm that avatar
// strings saved before the redesign still render, never blank.
import { test, expect } from '@playwright/test'
import { createRoom, expectNoPageErrors, newPlayer, uidOf } from './helpers.js'
import { DB_ORIGIN } from './emulator.js'
import { decodeAvatar, encodeAvatar } from '../../src/lib/avatarKit/catalog.js'

const NS = 'demo-game-night-default-rtdb'
const headers = { Authorization: 'Bearer owner' }

async function readNode(request, path) {
  const res = await request.get(`${DB_ORIGIN}/${path}.json?ns=${NS}`, { headers })
  expect(res.ok()).toBe(true)
  return res.json()
}

// A drawn avatar is a canvas with painted pixels, or an SVG for the classic critters.
async function paintedCanvases(page) {
  return page.evaluate(() => [...document.querySelectorAll('canvas[aria-label="avatar"]')].map((c) => {
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let painted = 0
    for (let i = 3; i < data.length; i += 4) if (data[i] > 0) painted++
    return { painted, total: c.width * c.height, width: c.width, cssWidth: c.offsetWidth }
  }))
}

test('players pick a character, a premium item is selectable, and rooms draw both avatars', async ({ browser, request }) => {
  const alice = await newPlayer(browser)
  const bob = await newPlayer(browser)
  let roomUrl

  await test.step('Alice builds a look with a premium headwear item (open while monetization is off)', async () => {
    const { page } = alice
    // The emulators default monetization on (docs/MONETIZATION.md); switch it off to see the launch state.
    await alice.context.addInitScript(() => localStorage.setItem('gn-monetization', 'off'))
    await page.goto('/')
    await page.getByRole('textbox', { name: 'Your name' }).fill('Alice')
    await page.getByRole('button', { name: /^NEXT: PICK A LOOK/ }).click()
    await expect(page.getByRole('heading', { name: 'PICK YOUR LOOK' })).toBeVisible()
    await page.getByRole('tab', { name: 'STYLE' }).click()
    await page.getByRole('tab', { name: 'HEADWEAR' }).click()
    const halo = page.getByRole('radio', { name: /^HALO/ })
    // With monetization off (docs/MONETIZATION.md), paid items are plain, unbadged and open.
    await expect(halo).not.toHaveAccessibleName(/PASS ITEM|locked/)
    await halo.click()
    await expect(halo).toBeChecked()
    await page.getByRole('button', { name: 'Show full body' }).click()
    await page.getByRole('button', { name: "LET'S PLAY", exact: true }).click()
    await expect(page.getByRole('heading', { name: 'PICK YOUR LOOK' })).toBeHidden()
    roomUrl = await createRoom(page, 'CONNECT FOUR')
  })

  await test.step('Bob joins, then shuffles his look from the room', async () => {
    const { page } = bob
    await page.goto(roomUrl)
    await page.getByRole('textbox', { name: 'Your name' }).fill('Bobby')
    await page.getByRole('button', { name: 'JOIN GAME', exact: true }).click()
    await expect(alice.page.getByText('Bobby', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'PICK YOUR LOOK', exact: true }).click()
    const studio = page.getByRole('dialog')
    await studio.getByRole('button', { name: /^Shuffle/ }).click()
    await studio.getByRole('button', { name: 'SAVE', exact: true }).click()
    await expect(studio).toBeHidden()
    await expect(page.getByTestId('look-offer')).toHaveCount(0)
  })

  const gameId = roomUrl.split('/').pop()

  await test.step('both seats store a compact kit string and Alice kept her halo', async () => {
    const x = await readNode(request, `games/${gameId}/players/X/avatar`)
    const o = await readNode(request, `games/${gameId}/players/O/avatar`)
    expect(x).toMatch(/^K1[0-9a-z]{23}$/)
    expect(o).toMatch(/^K1[0-9a-z]{23}$/)
    expect(x).not.toBe(o)
    // The look picked in the room is on Bob's seat and his profile.
    const bobUid = await readNode(request, `games/${gameId}/players/O/playerId`)
    await expect.poll(() => readNode(request, `users/${bobUid}/avatar`)).toBe(o)
    const uid = await readNode(request, `games/${gameId}/players/X/playerId`)
    expect(await readNode(request, `users/${uid}/avatar`)).toBe(x)
  })

  await test.step('each page draws both avatars, on whole-pixel sizes, with ink on them', async () => {
    for (const { page } of [alice, bob]) {
      await expect.poll(async () => (await paintedCanvases(page)).filter((c) => c.painted > c.total * 0.4).length).toBeGreaterThanOrEqual(2)
      for (const c of await paintedCanvases(page)) expect([24, 48, 72, 96]).toContain(Math.round(c.cssWidth))
    }
  })

  expectNoPageErrors(alice, bob)
  await alice.context.close()
  await bob.context.close()
})

test('avatars saved before the redesign still render', async ({ browser, request }) => {
  const alice = await newPlayer(browser)
  const { page } = alice
  const legacyPerson = 'girl.cta-p2-dim-text-s2-curly-av4-crown'

  await test.step('a returning player has an old person avatar', async () => {
    await page.goto('/')
    await page.getByRole('textbox', { name: 'Your name' }).fill('Oldie')
    await page.getByRole('button', { name: /^NEXT: PICK A LOOK/ }).click()
    await page.getByRole('button', { name: "LET'S PLAY", exact: true }).click()
    await expect(page.getByRole('heading', { name: 'PICK YOUR LOOK' })).toBeHidden()
  })

  await test.step('the profile draws the migrated person as a character, not a blank', async () => {
    const me = await uidOf(page)
    for (const p of ['users', 'profiles']) {
      const res = await request.put(`${DB_ORIGIN}/${p}/${me}/avatar.json?ns=${NS}`, { headers, data: JSON.stringify(legacyPerson) })
      expect(res.ok()).toBe(true)
    }
    await page.evaluate((id) => localStorage.setItem('playerAvatar', id), legacyPerson)
    await page.goto('/profile')
    await expect.poll(async () => (await paintedCanvases(page)).some((c) => c.painted > c.total * 0.4)).toBe(true)
  })

  await test.step('a classic critter keeps its sprite', async () => {
    const me = await uidOf(page)
    for (const p of ['users', 'profiles']) {
      const res = await request.put(`${DB_ORIGIN}/${p}/${me}/avatar.json?ns=${NS}`, { headers, data: JSON.stringify('ghost.p2') })
      expect(res.ok()).toBe(true)
    }
    await page.evaluate(() => localStorage.setItem('playerAvatar', 'ghost.p2'))
    await page.reload()
    await expect(page.getByRole('img', { name: 'ghost avatar' }).first()).toBeVisible()
  })

  expectNoPageErrors(alice)
  await alice.context.close()
})

test('the pet has its own picker and saving it keeps the rest of the look', async ({ browser, request }) => {
  const player = await newPlayer(browser)
  const { page } = player

  await page.goto('/')
  await page.getByRole('textbox', { name: 'Your name' }).fill('Petra')
  await page.getByRole('button', { name: /^NEXT: PICK A LOOK/ }).click()
  await page.getByRole('button', { name: "LET'S PLAY", exact: true }).click()
  await expect(page.getByRole('heading', { name: 'PICK YOUR LOOK' })).toBeHidden()
  const me = await uidOf(page)
  const before = decodeAvatar(await readNode(request, `users/${me}/avatar`))

  await test.step('the look editor has no pet tab', async () => {
    await page.goto('/profile')
    await page.getByRole('button', { name: 'EDIT AVATAR' }).click()
    const studio = page.getByRole('dialog', { name: 'EDIT AVATAR' })
    await expect(studio).toBeVisible()
    for (const group of ['FACE', 'HAIR', 'STYLE', 'SCENE']) {
      await studio.getByRole('tab', { name: group, exact: true }).click()
      await expect(studio.getByRole('tab', { name: 'PET' })).toHaveCount(0)
    }
    await studio.getByRole('button', { name: 'CANCEL' }).click()
    await expect(studio).toBeHidden()
  })

  // A new guest's seeded look sometimes already has a pet.
  const want = before.pet === 'kitten' ? { id: 'duck', label: 'DUCK' } : { id: 'kitten', label: 'KITTEN' }

  await test.step('the profile pet button opens the pet sheet, and a pet saves', async () => {
    await page.getByRole('button', { name: /^(Pick a pet|Pet: )/ }).click()
    const sheet = page.getByRole('dialog', { name: 'Pick a pet' })
    await sheet.getByRole('radio', { name: new RegExp(`^${want.label}`) }).click()
    await sheet.getByRole('button', { name: 'SAVE', exact: true }).click()
    await expect(sheet).toBeHidden()
    await expect(page.getByRole('button', { name: new RegExp(`^Pet: ${want.label}`) })).toBeVisible()
  })

  await test.step('only the pet changed in the saved string', async () => {
    await expect.poll(async () => decodeAvatar(await readNode(request, `users/${me}/avatar`)).pet).toBe(want.id)
    const after = decodeAvatar(await readNode(request, `users/${me}/avatar`))
    expect({ ...after, pet: before.pet }).toEqual(before)
  })

  expectNoPageErrors(player)
  await player.context.close()
})

test('the studio: one Tab stop per option grid, same-page deep links, and a save from another device keeps edits', async ({ browser, request }) => {
  const player = await newPlayer(browser)
  const { page } = player

  await page.goto('/')
  await page.getByRole('textbox', { name: 'Your name' }).fill('Keys')
  await page.getByRole('button', { name: /^NEXT: PICK A LOOK/ }).click()
  await page.getByRole('button', { name: "LET'S PLAY", exact: true }).click()
  await expect(page.getByRole('heading', { name: 'PICK YOUR LOOK' })).toBeHidden()
  const me = await uidOf(page)
  await page.goto('/profile')
  const studio = page.getByRole('dialog', { name: 'EDIT AVATAR' })

  await test.step('a same-page link to #look opens the studio, and again after closing it', async () => {
    for (let i = 0; i < 2; i++) {
      await page.evaluate(() => { location.hash = 'look' })
      await expect(studio).toBeVisible()
      await expect(page).not.toHaveURL(/#look/)
      await studio.getByRole('button', { name: 'CANCEL' }).click()
      await expect(studio).toBeHidden()
      // The closed overlay still has a history step back to take, which would undo the next link.
      await page.waitForFunction(() => !window.history.state?.modalHistory)
    }
    await page.evaluate(() => { location.hash = 'pet' })
    const sheet = page.getByRole('dialog', { name: 'Pick a pet' })
    await expect(sheet).toBeVisible()
    await sheet.getByRole('button', { name: 'CLOSE', exact: true }).click()
    await expect(sheet).toBeHidden()
  })

  await test.step('an option grid is one Tab stop and arrow keys move and pick', async () => {
    await page.getByRole('button', { name: 'EDIT AVATAR' }).click()
    await studio.getByRole('tab', { name: 'HAIR', exact: true }).click()
    const grid = studio.getByRole('radiogroup', { name: 'HAIR', exact: true })
    const radios = grid.getByRole('radio')
    await expect(radios.first()).toBeVisible()
    const stops = await radios.evaluateAll(els => els.filter(el => el.tabIndex === 0).length)
    expect(stops).toBe(1)
    const checked = grid.getByRole('radio', { checked: true })
    await checked.focus()
    const from = await checked.getAttribute('aria-label')
    await page.keyboard.press('ArrowRight')
    await expect(grid.getByRole('radio', { checked: true })).not.toHaveAttribute('aria-label', from)
    await expect(grid.getByRole('radio', { checked: true })).toBeFocused()
    await expect(studio.getByText('UNSAVED CHANGES')).toBeVisible()
  })

  await test.step('a save from another device does not wipe the draft', async () => {
    const draftHair = await studio.getByRole('radiogroup', { name: 'HAIR', exact: true }).getByRole('radio', { checked: true }).getAttribute('aria-label')
    const saved = await readNode(request, `users/${me}/avatar`)
    const look = decodeAvatar(saved)
    const other = encodeAvatar({ ...look, bg: look.bg === 'dots' ? 'stripes' : 'dots' })
    for (const p of ['users', 'profiles']) {
      const res = await request.put(`${DB_ORIGIN}/${p}/${me}/avatar.json?ns=${NS}`, { headers, data: JSON.stringify(other) })
      expect(res.ok()).toBe(true)
    }
    await expect(studio.getByText(/SAVED ON ANOTHER DEVICE/)).toBeVisible()
    await expect(studio.getByRole('radiogroup', { name: 'HAIR', exact: true }).getByRole('radio', { checked: true })).toHaveAttribute('aria-label', draftHair)
    await studio.getByRole('button', { name: 'USE SAVED' }).click()
    await expect(studio.getByText('NO CHANGES YET')).toBeVisible()
    await studio.getByRole('button', { name: 'CANCEL' }).click()
    await expect(studio).toBeHidden()
  })

  expectNoPageErrors(player)
  await player.context.close()
})
