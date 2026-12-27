// "A finished race never shows a winner that is then replaced." On a slow
// connection a phone can see the bell before it hears its rival's last points; it
// must not name a winner the room then takes back.
import { test, expect } from '@playwright/test'
import { createRoom, databaseLine, expectNoPageErrors, joinViaInvite, newPlayer, onboard } from './helpers.js'
import { DB_ORIGIN } from './emulator.js'

test.describe.configure({ timeout: 90_000 })

const ANSWER_MS = 1500 // how late Ana hears from the room
const LAST_HITS_MS = 900 // Ben's last hits land this long before the bell: in the room, not yet on Ana's phone

const room = async (url, path = '', init = {}) => {
  const res = await fetch(`${DB_ORIGIN}/games/${url.split('/').pop()}${path}.json?ns=demo-game-night-default-rtdb`, {
    headers: { Authorization: 'Bearer owner' }, ...init,
  })
  return res.json()
}

// Every winner line a page shows, in order, however short a time it is up.
const recordWinners = (page) => page.addInitScript(() => {
  window.winnersSeen = []
  new MutationObserver(() => {
    const line = document.body?.innerText.match(/YOU WIN!|(ANA|BEN) WINS|TIED FOR FIRST!/)?.[0]
    if (line && line !== window.winnersSeen.at(-1)) window.winnersSeen.push(line)
  }).observe(document, { childList: true, subtree: true, characterData: true })
})
const winnersSeen = (page) => page.evaluate(() => window.winnersSeen)

test('Aim Trainer: points that land just before the bell never turn a shown winner into a loser', async ({ browser }) => {
  const ana = await newPlayer(browser)
  const ben = await newPlayer(browser)
  const players = [ana, ben]
  const line = await databaseLine(ana.page)
  for (const { page } of players) await recordWinners(page)
  const hit = (page) => page.getByRole('button', { name: /^Target \d+$/ }).click()

  await onboard(ana.page, 'Ana')
  const url = await createRoom(ana.page, 'AIM TRAINER')
  await joinViaInvite(ben.page, url, 'Ben')
  await expect(ana.page.getByText(/^PLAYERS \(2\)/)).toBeVisible()
  // Ben's arrival is two writes, and a START NOW that crosses the second one can be lost.
  await expect.poll(async () => Object.values((await room(url)).players).filter(p => p.conns).length).toBe(2)
  await ana.page.getByRole('button', { name: 'START NOW' }).click()

  // Ana leads by a point on both phones.
  await hit(ana.page)
  const standing = (page, name) => page.getByRole('list', { name: 'Live standings' }).getByRole('listitem').filter({ hasText: name })
  for (const { page } of players) await expect(standing(page, 'ANA')).toHaveAttribute('aria-label', /^1 Ana/)

  line.delayMs = ANSWER_MS
  const bell = Date.now() + ANSWER_MS + 2000
  await room(url, '/round', { method: 'PATCH', body: JSON.stringify({ endsAt: bell }) })
  await ben.page.waitForTimeout(bell - LAST_HITS_MS - Date.now())
  await hit(ben.page)
  await hit(ben.page)
  expect(Date.now()).toBeLessThan(bell)

  await expect(ana.page.getByText('BEN WINS')).toBeVisible()
  await expect(ben.page.getByText('YOU WIN!')).toBeVisible()
  expect(await winnersSeen(ana.page)).toEqual(['BEN WINS'])
  expect(await winnersSeen(ben.page)).toEqual(['YOU WIN!'])

  expectNoPageErrors(ana, ben)
  for (const { context } of players) await context.close()
})
