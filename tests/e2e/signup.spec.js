// Two ways a first run could stay on PICK YOUR LOOK after LET'S PLAY.
// - The database stops answering. The SDK leaves such a save pending for good,
//   neither resolved nor rejected, so LET'S PLAY may not depend on it: the
//   player gets into the game, and the name and look they chose reach the
//   profile afterwards, whether the connection comes back or they reopen the
//   page first.
// - The button moves between press and release, which makes the tap no click.
import { test, expect } from '@playwright/test'
import { expectNoPageErrors, newPlayer, uidOf } from './helpers.js'
import { DB_ORIGIN } from './emulator.js'

const NS = 'demo-game-night-default-rtdb'

async function readNode(request, path) {
  const res = await request.get(`${DB_ORIGIN}/${path}.json?ns=${NS}`, { headers: { Authorization: 'Bearer owner' } })
  expect(res.ok()).toBe(true)
  return res.json()
}

// Passes the database's websocket through until `answering` is false, then
// loses every message both ways while the socket stays open.
async function databaseLine(page) {
  const line = { answering: true, socket: null }
  await page.routeWebSocket(/\/\.ws\?/, (socket) => {
    const server = socket.connectToServer()
    line.socket = socket
    socket.onMessage((m) => { if (line.answering) server.send(m) })
    server.onMessage((m) => { if (line.answering) socket.send(m) })
  })
  return line
}

const COMEBACKS = {
  'the connection comes back': async (page, line) => { line.answering = true; await line.socket.close() },
  'they reopen the page': async (page, line) => { line.answering = true; await page.reload() },
}

for (const [when, comeBack] of Object.entries(COMEBACKS)) {
  test(`a sign-up the database never answers gets into the game, and is saved once ${when}`, async ({ browser, request }) => {
    const player = await newPlayer(browser)
    const { page } = player
    const line = await databaseLine(page)
    let uid, look

    await test.step('a new player gets as far as PICK YOUR LOOK and shuffles', async () => {
      await page.goto('/')
      uid = await uidOf(page)
      await expect.poll(() => readNode(request, `users/${uid}/displayName`)).toMatch(/^Guest-/)
      await page.getByRole('textbox', { name: 'Your name' }).fill('Nova')
      await page.getByRole('button', { name: /^NEXT: PICK A LOOK/ }).click()
      await page.getByRole('button', { name: /^Shuffle/ }).click()
    })

    await test.step("LET'S PLAY leads Home although nothing answers", async () => {
      line.answering = false
      await page.getByRole('button', { name: "LET'S PLAY", exact: true }).click()
      await expect(page.getByText('HI, NOVA!')).toBeVisible()
      await expect(page.getByRole('heading', { name: 'PICK YOUR LOOK' })).toBeHidden()
      look = await page.evaluate(() => localStorage.getItem('playerAvatar'))
      expect(await readNode(request, `users/${uid}/displayName`)).toMatch(/^Guest-/)
      expect(await readNode(request, `users/${uid}/avatar`)).not.toBe(look)
    })

    await test.step(`the name and look are saved once ${when}`, async () => {
      await comeBack(page, line)
      for (const node of ['users', 'profiles']) {
        await expect.poll(async () => {
          const saved = await readNode(request, `${node}/${uid}`)
          return [saved?.displayName, saved?.avatar]
        }).toEqual(['Nova', look])
      }
      await expect(page.getByText('HI, NOVA!')).toBeVisible()
    })

    expectNoPageErrors(player)
    await player.context.close()
  })
}

test("LET'S PLAY stays where it is from the first frame of its step", async ({ browser }) => {
  const player = await newPlayer(browser)
  const { page } = player
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'WHAT SHOULD WE CALL YOU?' })).toBeVisible()

  const places = await page.evaluate(async () => {
    const button = (label) => [...document.querySelectorAll('button')].find(b => b.textContent.startsWith(label))
    button('NEXT').click()
    const seen = new Set()
    const until = performance.now() + 500
    while (performance.now() < until) {
      await new Promise(requestAnimationFrame)
      const box = button("LET'S PLAY")?.getBoundingClientRect()
      if (box) seen.add(`${Math.round(box.x)},${Math.round(box.y)} ${Math.round(box.width)}x${Math.round(box.height)}`)
    }
    return [...seen]
  })
  expect(places).toHaveLength(1)

  expectNoPageErrors(player)
  await player.context.close()
})
