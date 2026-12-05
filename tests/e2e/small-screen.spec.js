// Small-screen leftovers from the phone sweep (L3, L4, L5): at 360 px a game
// name stays whole on its card, the Chomp poison cell is not clipped, and the
// Mental Math setup chips keep their text inside the button.
import { test, expect } from '@playwright/test'
import { createRoom, onboard } from './helpers.js'

test.use({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true })

// True when no single word of the element is wider than the element itself,
// i.e. the browser had no reason to split a word across two lines.
const wordsFit = (el) => {
  const probe = document.createElement('span')
  probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;' + getComputedStyle(el).font
  document.body.appendChild(probe)
  const widest = Math.max(...el.textContent.trim().split(/\s+/).map((w) => { probe.textContent = w; return probe.getBoundingClientRect().width }))
  probe.remove()
  return widest <= el.getBoundingClientRect().width + 0.5
}

test('long game names fit in the switch-game sheet without splitting a word', async ({ page }) => {
  await page.setViewportSize({ width: 411, height: 800 }) // a Pixel 7a
  await onboard(page, 'Alice')
  await createRoom(page, 'TIC TAC TOE')
  await page.getByRole('button', { name: /^switch game$/i }).first().click()
  const sheet = page.getByRole('dialog', { name: 'Play another game' })
  for (const name of ['BREAKTHROUGH', 'CONNECT FOUR', 'CHAIN REACTION']) {
    await sheet.getByRole('textbox').first().fill(name.toLowerCase())
    const label = sheet.locator('span.font-pixel', { hasText: new RegExp(`^${name}$`) }).first()
    await expect(label).toBeVisible()
    expect(await label.evaluate(wordsFit), `${name} fits on one line`).toBe(true)
  }
})

test('the Chomp poison cell shows its skull inside the cell', async ({ page }) => {
  await onboard(page, 'Alice')
  await page.goto('/solo/chomp')
  const cell = page.locator('[data-testid$="-poison"]')
  await expect(cell).toBeVisible()
  const clipped = await cell.evaluate((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
  expect(clipped).toBe(false)
})

test('Mental Math setup chips keep their text inside the button', async ({ page }) => {
  await onboard(page, 'Alice')
  await createRoom(page, 'MENTAL MATH')
  const setup = page.getByRole('region', { name: 'Mental Math setup' })
  await expect(setup).toBeVisible()
  const overflowing = await setup.evaluate((root) => [...root.querySelectorAll('button, span')]
    .filter((el) => el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0)
    .map((el) => el.textContent.trim()))
  expect(overflowing).toEqual([])
  // No word of a chip label is split: each label's widest word fits its box.
  const split = await setup.evaluate((root) => [...root.querySelectorAll('button')].flatMap((b) => {
    const leaf = [...b.querySelectorAll('span')].filter((el) => el.textContent.trim() && !el.querySelector('span'))
    return (leaf.length ? leaf : [b]).filter((el) => {
      const probe = document.createElement('span')
      probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;font:' + getComputedStyle(el).font
      document.body.appendChild(probe)
      const widest = Math.max(...el.textContent.trim().split(/\s+/).map((w) => { probe.textContent = w; return probe.getBoundingClientRect().width }))
      probe.remove()
      return widest > b.getBoundingClientRect().width - 2
    }).map((el) => el.textContent.trim())
  }))
  expect(split).toEqual([])
  const box = await setup.boundingBox()
  expect(box.x + box.width).toBeLessThanOrEqual(360)
})
