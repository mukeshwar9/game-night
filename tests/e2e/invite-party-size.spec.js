// Asked for: a friend invited to a party of four reads the party's own size and
// free places on the invite screen, never the game's maximum (2/8) or that the
// room is full while a place is free, and what it says is what they then get.
import { test, expect } from '@playwright/test'
import { completeOnboarding, expectNoPageErrors, joinViaInvite, newPlayer, onboard, ROOM_URL } from './helpers.js'

test('the invite screen counts a party by its own size in every game', async ({ browser }) => {
  test.setTimeout(240_000)
  const alice = await newPlayer(browser)
  const bob = await newPlayer(browser)
  const cara = await newPlayer(browser)
  const dan = await newPlayer(browser)
  const eve = await newPlayer(browser)
  let url
  const picks = (label) => alice.page.getByTestId('party-lobby').getByRole('button', { name: `Play ${label}` }).first()

  // Reads the invite without joining, like a friend who has not picked a name yet.
  const expectInvite = async ({ page }, line) => {
    await page.goto(url)
    await expect(page.getByRole('heading', { name: /YOU.RE INVITED/ })).toBeVisible()
    await expect(page.getByText(line, { exact: true })).toBeVisible()
  }

  await test.step('two of a party of four pick Trivia Blitz', async () => {
    await onboard(alice.page, 'Alice')
    await alice.page.getByTestId('start-party').click()
    await alice.page.waitForURL(ROOM_URL)
    url = alice.page.url()
    await joinViaInvite(bob.page, url, 'Bob')
    await expect(alice.page.getByTestId('party-count')).toHaveText('2 / 4')
    await alice.page.getByTestId('party-search').fill('TRIVIA BLITZ')
    await picks('TRIVIA BLITZ').click()
    await expect(alice.page.getByTestId('back-to-party')).toBeVisible()
    await expectInvite(cara, '2/4 PLAYERS · 2 SEATS LEFT')
  })

  await test.step('they play Connect Four: the next friend is offered the line and gets it', async () => {
    await alice.page.getByTestId('back-to-party').click()
    await alice.page.getByTestId('party-search').fill('CONNECT FOUR')
    await picks('CONNECT FOUR').click()
    await expect(bob.page.getByTestId('night-panel')).toBeVisible()
    await expectInvite(cara, "2/4 PLAYERS · TWO PLAY AT A TIME — YOU'LL JOIN THE LINE")
    await completeOnboarding(cara.page, 'Cara', 'JOIN GAME')
    await expect(cara.page.getByRole('button', { name: /YOU.RE #1 · LEAVE LINE/ })).toBeVisible()
  })

  await test.step('a fourth fills the party; a fifth is told they will watch', async () => {
    await joinViaInvite(dan.page, url, 'Dan')
    await expect(dan.page.getByRole('button', { name: /YOU.RE #2 · LEAVE LINE/ })).toBeVisible()
    await expectInvite(eve, "4/4 PLAYERS · FULL — YOU'LL WATCH")
    await completeOnboarding(eve.page, 'Eve', 'JOIN GAME')
    await expect(eve.page.getByTestId('party-full')).toBeVisible()
  })

  const players = [alice, bob, cara, dan, eve]
  expectNoPageErrors(...players)
  for (const { context } of players) await context.close()
})
