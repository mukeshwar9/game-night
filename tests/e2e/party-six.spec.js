// Asked for: six people who meet in a party game's own room, switch to a
// two-player game and press BACK TO PARTY all stay in, and each always finds
// their own face in the party header.
import { test, expect } from '@playwright/test'
import { DB_ORIGIN } from './emulator.js'
import { createRoom, expectNoPageErrors, joinViaInvite, newPlayer, onboard } from './helpers.js'

const NAMES = ['Asha', 'Ben', 'Caro', 'Dev', 'Eli', 'Fay']

// Keeps the words of every toast a page shows: one that came and went between
// two checks still counts.
const recordToasts = (page) => page.addInitScript(() => {
  window.toastsSeen = []
  new MutationObserver((records) => {
    for (const node of records.flatMap(r => [...r.addedNodes])) {
      if (!(node instanceof Element)) continue
      // The first toast arrives inside its list, later ones on their own.
      const toasts = node.matches('[data-sonner-toast]') ? [node] : node.querySelectorAll('[data-sonner-toast]')
      for (const toast of toasts) window.toastsSeen.push(toast.textContent)
    }
  }).observe(document, { childList: true, subtree: true })
})

// Asked for: a member waiting while two others play is told their place in
// line, in view below the party's faces, and never that the room is full.
async function expectPlaceInLine(page, words) {
  const notice = page.getByTestId('line-place')
  await expect(notice).toHaveText(words)
  const faces = await page.getByTestId('shell-header').boundingBox()
  expect((await notice.boundingBox()).y).toBeGreaterThanOrEqual(faces.y + faces.height)
}
const roomFullToasts = (page) => page.evaluate(() => window.toastsSeen.filter(words => /ROOM'S FULL/.test(words)))

test('six friends stay together through a two-player game and BACK TO PARTY', async ({ browser }) => {
  test.setTimeout(300_000)
  const players = []
  for (const name of NAMES) players.push({ name, ...await newPlayer(browser, { viewport: { width: 390, height: 844 } }) })
  for (const { page } of players) await recordToasts(page)
  const [host, ...guests] = players
  const ownFace = (page) => page.getByTestId('shell-tile').filter({ hasText: 'YOU' })

  await test.step('six meet in a Herd Mind room', async () => {
    await onboard(host.page, host.name)
    const url = await createRoom(host.page, 'HERD MIND')
    for (const g of guests) await joinViaInvite(g.page, url, g.name)
    await expect(host.page.getByText(/^PLAYERS \(6\)/)).toBeVisible()
  })

  await test.step('the host switches the room to Tic Tac Toe', async () => {
    await host.page.getByRole('button', { name: 'SWITCH GAME', exact: true }).click()
    const sheet = host.page.getByRole('dialog', { name: 'Play another game' })
    await sheet.getByRole('button', { name: /^BOARD\b/ }).click()
    await sheet.getByRole('button', { name: /^TIC TAC TOE\b/ }).first().click()
    for (const { page } of players) {
      await expect(page.getByTestId('party-shell')).toBeVisible()
      await expect(ownFace(page)).toHaveCount(1)
      await expect(page.getByTestId('party-full')).toHaveCount(0)
    }
  })

  await test.step('the four who wait read their place in line', async () => {
    const [, ben, caro, dev, eli, fay] = players
    await expectPlaceInLine(caro.page, "YOU'RE NEXT IN LINE")
    await expectPlaceInLine(dev.page, "YOU'RE #2 IN LINE")
    await expectPlaceInLine(eli.page, "YOU'RE #3 IN LINE")
    await expectPlaceInLine(fay.page, "YOU'RE #4 IN LINE")
    for (const { page } of [host, ben]) await expect(page.getByTestId('line-place')).toHaveCount(0)
  })

  await test.step('BACK TO PARTY keeps all six', async () => {
    await host.page.getByTestId('back-to-party').click()
    for (const { page } of players) {
      await expect(page.getByTestId('party-lobby')).toBeVisible()
      await expect(page.getByTestId('party-lobby')).toContainText('6 / 6')
      await expect(ownFace(page)).toHaveCount(1)
      await expect(page.getByTestId('party-full')).toHaveCount(0)
      await expect(page.getByTestId('line-place')).toHaveCount(0)
      expect(await roomFullToasts(page)).toEqual([])
    }
  })

  await test.step('a friend who had scrolled the party screen down still sees their place in the next game', async () => {
    const fay = players[5].page
    // On a phone this short the party screen needs scrolling once its three cards are dealt.
    await fay.setViewportSize({ width: 375, height: 667 })
    await expect(fay.locator('[data-card]')).toHaveCount(3)
    const stage = fay.getByTestId('shell-stage')
    expect(await stage.evaluate(el => { el.scrollTop = el.scrollHeight; return el.scrollTop })).toBeGreaterThan(0)
    await host.page.getByTestId('party-search').fill('CONNECT FOUR')
    await host.page.locator('[data-game="connectfour"]').first().click()
    await expect(fay.getByTestId('line-place')).toBeVisible()
    expect(await stage.evaluate(el => el.scrollTop)).toBe(0)
    await expectPlaceInLine(fay, "YOU'RE #4 IN LINE")
  })

  expectNoPageErrors(...players)
})

// Asked for: friends who arrive after the room has switched still get in.
test('two friends who arrive after the switch are kept through BACK TO PARTY', async ({ browser, request }) => {
  test.setTimeout(300_000)
  const players = []
  const add = async (name) => {
    const player = { name, ...await newPlayer(browser, { viewport: { width: 390, height: 844 } }) }
    await recordToasts(player.page)
    players.push(player)
    return player
  }
  const host = await add(NAMES[0])
  await onboard(host.page, host.name)
  const url = await createRoom(host.page, 'HERD MIND')
  for (const name of NAMES.slice(1, 3)) await joinViaInvite((await add(name)).page, url, name)
  await expect(host.page.getByText(/^PLAYERS \(3\)/)).toBeVisible()

  await host.page.getByRole('button', { name: 'SWITCH GAME', exact: true }).click()
  const sheet = host.page.getByRole('dialog', { name: 'Play another game' })
  await sheet.getByRole('button', { name: /^BOARD\b/ }).click()
  await sheet.getByRole('button', { name: /^TIC TAC TOE\b/ }).first().click()
  await expect(host.page.getByTestId('party-shell')).toBeVisible()

  for (const [name, words] of [[NAMES[3], "YOU'RE #2 IN LINE"], [NAMES[4], "YOU'RE #3 IN LINE"]]) {
    const late = await add(name)
    await joinViaInvite(late.page, url, name)
    await expect(late.page.getByTestId('shell-tile').filter({ hasText: 'YOU' })).toHaveCount(1)
    await expectPlaceInLine(late.page, words)
  }

  // A friend's own tile shows before the server has their place in line, and a
  // switch made before then would leave them behind.
  const gameId = url.split('/').pop()
  await expect.poll(async () => {
    const res = await request.get(`${DB_ORIGIN}/games/${gameId}.json?ns=demo-game-night-default-rtdb`, { headers: { Authorization: 'Bearer owner' } })
    const room = await res.json()
    return Object.keys(room.players ?? {}).length + Object.keys(room.queue ?? {}).length
  }).toBe(5)
  await host.page.getByTestId('back-to-party').click()
  for (const { page } of players) {
    await expect(page.getByTestId('party-lobby')).toContainText('5 / 5')
    await expect(page.getByTestId('party-full')).toHaveCount(0)
    expect(await roomFullToasts(page)).toEqual([])
  }

  expectNoPageErrors(...players)
})
