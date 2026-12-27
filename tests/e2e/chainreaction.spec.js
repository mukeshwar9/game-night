// CHAIN REACTION 2–4P: one card, CPU players in the empty seats, and a finished
// match that stays on screen (SCR-351 audit B05-05).
import { test, expect } from '@playwright/test'
import { createChainPartyRoom, expectNoPageErrors, newPlayer, onboard } from './helpers.js'
import { DB_ORIGIN } from './emulator.js'

// `Bearer owner` is the RTDB emulator's admin token, used to skip to the last move.
const roomData = (roomUrl) => `${DB_ORIGIN}/games/${roomUrl.split('/').pop()}.json?ns=demo-game-night-default-rtdb`
const admin = { Authorization: 'Bearer owner' }

test('one player against a CPU: the CPU moves, the winner shows, the next match keeps the CPU', async ({ browser }) => {
  const host = await newPlayer(browser)
  const { page } = host
  await onboard(page, 'Hana')
  const roomUrl = await createChainPartyRoom(page)

  await test.step('a CPU fills the second seat', async () => {
    await expect(page.getByText(/^PLAYERS \(1\/4\)/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'START MATCH' })).toHaveCount(0)
    await page.getByRole('button', { name: 'ADD CPU' }).click()
    await expect(page.getByText(/^PLAYERS \(2\/4\)/)).toBeVisible()
    await page.getByRole('button', { name: 'START MATCH' }).click()
  })

  await test.step('the CPU takes its turn and hands it back', async () => {
    await page.getByTestId('cr-cell-0-0').click()
    await expect.poll(async () => (await (await page.request.get(roomData(roomUrl), { headers: admin })).json()).crMoves).toBe(2)
    await expect(page.getByText(/^YOUR TURN — PLACE ● P1$/)).toBeVisible()
  })

  await test.step('the winning move leaves the result on screen', async () => {
    const board = Array(80).fill('')
    board[0] = 'X1'
    board[1] = 'O1'
    const res = await page.request.patch(roomData(roomUrl), { headers: admin, data: { board, crMoves: 4 } })
    expect(res.ok()).toBe(true)
    await page.getByTestId('cr-cell-0-0').click()
    await expect(page.getByText('YOU WIN!')).toBeVisible()
  })

  await test.step('NEW MATCH returns to a lobby that still has the CPU', async () => {
    await page.getByRole('button', { name: 'NEW MATCH' }).click()
    await expect(page.getByText(/^PLAYERS \(2\/4\)/)).toBeVisible()
    await expect(page.getByText('CPU 1', { exact: true })).toBeVisible()
  })

  expectNoPageErrors(host)
  await host.context.close()
})
