// Intent: the v1 line-up. The list offers no hidden game, a hidden game's link
// still opens it, and folded games are reached through their card.
import { test, expect } from '@playwright/test'
import { ROOM_URL, expectNoPageErrors, joinViaInvite, newPlayer, onboard } from './helpers.js'

test('a hidden game is not listed or found, and its link still opens a room', async ({ browser }) => {
  const host = await newPlayer(browser)
  await onboard(host.page, 'Asha')
  await host.page.goto('/games')
  await host.page.getByPlaceholder('Search 66 games').fill('sumo')
  await expect(host.page.getByTestId('catalog-search-empty')).toBeVisible()

  await host.page.goto('/games?game=sumo')
  await host.page.getByRole('dialog', { name: /^SUMO ARENA\b/ }).getByRole('button', { name: /^INVITE FRIEND/ }).click()
  await host.page.waitForURL(ROOM_URL)
  const guest = await newPlayer(browser)
  await joinViaInvite(guest.page, host.page.url(), 'Ben')
  await expect(guest.page.getByText('SUMO ARENA').first()).toBeVisible()
  expectNoPageErrors(host, guest)
  await host.context.close()
  await guest.context.close()
})

test('the MEMORY card asks which game, then offers the ways to play it', async ({ browser }) => {
  const player = await newPlayer(browser)
  await onboard(player.page, 'Asha')
  await player.page.goto('/games')
  await player.page.getByRole('button', { name: /^MEMORY(?! \d)/ }).first().click()
  await player.page.getByRole('dialog', { name: 'MEMORY — pick a mode' }).getByRole('button', { name: /^CHIMP TEST/ }).click()
  const sheet = player.page.getByRole('dialog', { name: /^CHIMP TEST\b/ })
  await sheet.getByRole('button', { name: /^INVITE FRIEND/ }).click()
  await player.page.waitForURL(ROOM_URL)
  expectNoPageErrors(player)
  await player.context.close()
})

test('a party host reaches a folded game through its card', async ({ browser }) => {
  const host = await newPlayer(browser)
  const guest = await newPlayer(browser)
  await onboard(host.page, 'Asha')
  await host.page.getByTestId('start-party').click()
  await host.page.waitForURL(ROOM_URL)
  await joinViaInvite(guest.page, host.page.url(), 'Ben')
  await expect(guest.page.getByTestId('party-lobby')).toBeVisible()

  await host.page.getByTestId('party-search').fill('dust kick')
  await host.page.getByRole('button', { name: 'Play SIDE KICK' }).click()
  await host.page.getByRole('dialog', { name: 'SIDE KICK — pick a mode' }).getByRole('button', { name: /^DUST KICK/ }).click()
  await expect(guest.page.getByTestId('sidekick-start')).toContainText('DUST KICK', { timeout: 30_000 })
  expectNoPageErrors(host, guest)
  await host.context.close()
  await guest.context.close()
})
