// TRIVIA BLITZ flows past the first question, solo and in a room.
import { test, expect } from '@playwright/test'
import { createRoom, expectNoPageErrors, joinViaInvite, newPlayer, onboard } from './helpers.js'

const options = page => page.locator('button.press-card')

// B23-05: every question of a solo match takes an answer.
test('solo Trivia accepts an answer on the second question', async ({ browser }) => {
  const player = await newPlayer(browser)
  const { page } = player
  await page.goto('/solo/trivia')
  await page.getByRole('button', { name: 'START', exact: true }).click()
  await options(page).first().click()
  // The bots answer within 8 s, then the reveal holds for 4 s.
  await expect(page.getByText('Q2/10', { exact: true })).toBeVisible()
  await options(page).first().click()

  await expect(page.getByText(/^LOCKED IN/)).toBeVisible()
  expectNoPageErrors(player)
  await player.context.close()
})

// B23-06: a seated player who reloads is still in the match.
test('reloading during a Trivia match keeps the player in it', async ({ browser }) => {
  const host = await newPlayer(browser)
  const guest = await newPlayer(browser)
  await onboard(host.page, 'Ada')
  const roomUrl = await createRoom(host.page, 'TRIVIA BLITZ')
  await joinViaInvite(guest.page, roomUrl, 'Bo')
  await host.page.getByRole('button', { name: 'START MATCH' }).click()
  for (const { page } of [host, guest]) await options(page).first().click()
  await expect(guest.page.getByText('QUESTION 2/10', { exact: true })).toBeVisible()
  await guest.page.reload()

  await expect(guest.page.getByText('QUESTION 2/10', { exact: true })).toBeVisible()
  await options(guest.page).first().click()
  await expect(guest.page.getByText(/^LOCKED IN/)).toBeVisible()
  await expect(guest.page.getByText('JOINED MID-MATCH')).toHaveCount(0)
  expectNoPageErrors(host, guest)
  await host.context.close()
  await guest.context.close()
})
