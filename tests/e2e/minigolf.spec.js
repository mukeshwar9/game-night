// Minigolf from behind the ball, solo. Intent: "a drag starting in the lower
// part of the screen aims; higher up it looks around", a MAP toggle for the
// whole hole, and keyboard aim kept.
import { test, expect } from '@playwright/test'
import { expectNoPageErrors, newPlayer } from './helpers.js'

test('Minigolf: a low drag putts, a high drag only looks, MAP toggles and the keyboard still putts', async ({ browser }) => {
  const player = await newPlayer(browser, { viewport: { width: 390, height: 844 }, hasTouch: true })
  const { context, page } = player
  await context.addInitScript(() => {
    localStorage.setItem('onboarded', '1')
    localStorage.setItem('playerName', 'Maya')
  })
  await page.goto('/solo/minigolf')
  await page.getByRole('button', { name: 'TEE OFF' }).click()
  const canvas = page.locator('canvas')
  await expect(canvas).toBeVisible()
  const strokes = (n) => page.getByRole('img', { name: `stroke ${n} of 6` })
  await expect(strokes(0)).toBeVisible()
  // A first press ends the fly-in from the cup and takes no stroke.
  await canvas.click()

  const drag = async (from, during) => {
    const box = await canvas.boundingBox()
    const x = box.x + box.width / 2, y = box.y + box.height * from
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y + box.height * 0.12, { steps: 6 })
    await during?.()
    await page.mouse.up()
  }
  const power = page.getByText('% POWER')

  await test.step('a drag high on the course shows no pull and takes no stroke', async () => {
    await drag(0.2, () => expect(power).toBeHidden())
    await expect(strokes(0)).toBeVisible()
  })

  await test.step('MAP switches the whole-hole view on and off', async () => {
    const map = page.getByRole('button', { name: 'MAP' })
    await expect(map).toHaveAttribute('aria-pressed', 'false')
    await map.click()
    await expect(map).toHaveAttribute('aria-pressed', 'true')
    await map.click()
    await expect(map).toHaveAttribute('aria-pressed', 'false')
  })

  await test.step('a drag low on the course pulls back and putts', async () => {
    await drag(0.65, () => expect(power).toBeVisible())
    await expect(strokes(1)).toBeVisible()
  })

  await test.step('Space putts from the keyboard once the ball rests', async () => {
    await expect(page.getByText('DRAG LOW TO AIM · HIGH TO LOOK')).toBeVisible()
    // The arrow is only taken while a putt is allowed, so the ring shows the ball has stopped.
    await expect(async () => {
      await page.keyboard.press('ArrowLeft')
      await expect(power).toBeVisible({ timeout: 500 })
    }).toPass()
    await page.keyboard.press('Space')
    await expect(strokes(2)).toBeVisible()
  })

  expectNoPageErrors(player)
})
