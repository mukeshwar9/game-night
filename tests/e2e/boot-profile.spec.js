import { test, expect } from '@playwright/test'
import { onboard, uidOf } from './helpers.js'

// A returning player's own node, match history included, is downloaded once at
// boot (cost and speed audit): the listener delivers it, and nothing asks the
// database for it again.
test('a returning player boots without asking for their own node twice', async ({ page }) => {
  await onboard(page, 'ANA')
  const uid = await uidOf(page)

  const sent = []
  page.on('websocket', ws => ws.on('framesent', ({ payload }) => sent.push(String(payload))))
  await page.reload()
  // Presence is published after the profile subscription, so boot is over.
  await expect.poll(() => sent.some(f => f.includes(`/presence/${uid}`))).toBe(true)

  const asked = action => sent.filter(f => f.includes(`"a":"${action}"`) && f.includes(`"/users/${uid}`)).length
  expect({ listens: asked('q'), gets: asked('g') }).toEqual({ listens: 1, gets: 0 })
})
