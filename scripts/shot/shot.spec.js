import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { devices, expect, test } from '@playwright/test'
import { createRoom, joinViaInvite, newPlayer, onboard } from '../../tests/e2e/helpers.js'

const options = JSON.parse(process.env.SHOT_OPTIONS)
const SCREENS = {
  phone: devices['Pixel 7'],
  small: { ...devices['Pixel 7'], viewport: { width: 360, height: 640 } },
  desktop: { viewport: { width: 1280, height: 800 } },
  tv: { viewport: { width: 1920, height: 1080 } },
}
const NAMES = ['Maya', 'Arjun', 'Priya', 'Kabir', 'Anya', 'Rohan', 'Isha', 'Dev']
const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'home'

test('take the screenshots', async ({ browser }) => {
  test.setTimeout(180_000)
  mkdirSync(options.out, { recursive: true })
  const players = []
  const open = async () => {
    const player = await newPlayer(browser, SCREENS[options.screen])
    if (options.theme) await player.context.addInitScript((id) => localStorage.setItem('retro-theme', id), options.theme)
    players.push(player)
    return player
  }
  const shot = async (name, page = players[0].page) => {
    const path = join(options.out, `${name}.png`)
    await page.screenshot({ path, animations: 'disabled' })
    console.log(`saved ${path}`)
  }
  const steps = options.steps && (await import(pathToFileURL(options.steps).href)).default

  if (options.room) {
    const host = await open()
    await onboard(host.page, NAMES[0])
    // Game names are written in capitals in the app.
    const url = await createRoom(host.page, options.room.toUpperCase())
    for (let i = 1; i < options.players; i++) await joinViaInvite((await open()).page, url, NAMES[i])
    // The 3·2·1 covers the board for the first seconds of a two-player room.
    for (const { page } of players) await expect(page.getByTestId('arrival-moment')).toBeHidden()
    if (steps) await steps({ players, shot })
    for (const [i, { page }] of players.entries()) await shot(`${slug(options.room)}-${options.screen}-${i + 1}`, page)
  } else {
    const { context, page } = await open()
    await context.addInitScript((name) => {
      localStorage.setItem('onboarded', '1')
      localStorage.setItem('playerName', name)
    }, NAMES[0])
    for (const path of options.paths) {
      await page.goto(path)
      // The splash is gone and the route has painted once the fonts and images settle.
      await page.waitForLoadState('networkidle')
      if (steps) await steps({ players, shot })
      await shot(`${slug(path)}-${options.screen}`)
    }
  }
  for (const [i, { errors }] of players.entries()) for (const error of errors) console.log(`player ${i + 1} page error: ${error.message}`)
})
