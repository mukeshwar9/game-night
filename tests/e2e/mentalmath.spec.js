// Solo MENTAL MATH against the bot.
import { test, expect } from '@playwright/test'
import { expectNoPageErrors, newPlayer, openLevel } from './helpers.js'

// The first questions are plain sums, differences and products of two numbers.
const solve = (text) => {
  const [, a, op, b] = text.match(/^(\d+) ([+−×]) (\d+)$/)
  return op === '+' ? +a + +b : op === '−' ? a - b : a * b
}

// B13-01: a wrong answer costs that question only.
test('a right answer after a wrong one still counts', async ({ browser }) => {
  const player = await newPlayer(browser)
  const { page } = player
  await page.goto('/solo/math')
  // The easy bot is the slowest, so the player answers first.
  const sheet = await openLevel(page)
  await sheet.getByRole('slider').fill('0')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'PLAY', exact: true }).click()

  const question = page.locator('p.text-3xl').filter({ hasText: /\d/ })
  const answer = async (value) => {
    for (const digit of String(value)) await page.getByRole('button', { name: digit, exact: true }).click()
    await page.getByRole('button', { name: '✓', exact: true }).click()
  }
  await expect(page.getByText('Q1', { exact: true })).toBeVisible()
  await answer(solve(await question.textContent()) + 1)
  await expect(page.getByText(/WRONG/)).toBeVisible()
  await expect(page.getByText('Q2', { exact: true })).toBeVisible()
  await answer(solve(await question.textContent()))

  await expect(page.getByText(/^✓ YOU/)).toBeVisible()
  expectNoPageErrors(player)
  await player.context.close()
})
