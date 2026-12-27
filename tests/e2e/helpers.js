// Shared player flows for the e2e specs. Each player is its own browser
// context, so it has its own localStorage/IndexedDB and therefore its own
// anonymous Auth-emulator uid — exactly like two people on two devices.
import { expect } from '@playwright/test'
import { readGameTypes } from './registry.js'

export const ROOM_URL = /\/game\/[A-Z0-9]{6}$/
// ErrorBoundary.jsx's heading — seeing it means a render crashed.
export const ERROR_BOUNDARY_TEXT = 'SOMETHING BROKE'

// Opens a fresh player and records uncaught page errors on `player.errors`.
export async function newPlayer(browser, contextOptions = {}) {
  const context = await browser.newContext(contextOptions)
  const page = await context.newPage()
  const errors = []
  const cspViolations = []
  page.on('pageerror', (err) => errors.push(err))
  // Chrome logs a blocked request as a console error; with E2E_CSP=1 the app
  // runs under the production policy, so any of these is a real regression.
  page.on('console', (msg) => {
    if (msg.type() === 'error' && /Content Security Policy/i.test(msg.text())) cspViolations.push(msg.text())
  })
  return { context, page, errors, cspViolations }
}

// First run. On Home, two steps: NAME (pre-filled with a suggestion) → LOOK →
// LET'S PLAY. An invite link (`finalButton` 'JOIN GAME') is one screen: the
// name, then JOIN GAME.
export async function completeOnboarding(page, name, finalButton) {
  const invite = finalButton === 'JOIN GAME'
  const heading = page.getByRole('heading', { name: invite ? /YOU.RE INVITED/ : 'WHAT SHOULD WE CALL YOU?' })
  await expect(heading).toBeVisible()
  await page.getByRole('textbox', { name: 'Your name' }).fill(name)
  if (!invite) {
    await page.getByRole('button', { name: /^NEXT: PICK A LOOK/ }).click()
    await expect(page.getByRole('heading', { name: 'PICK YOUR LOOK' })).toBeVisible()
  }
  await page.getByRole('button', { name: finalButton, exact: true }).click()
  await expect(invite ? heading : page.getByRole('heading', { name: 'PICK YOUR LOOK' })).toBeHidden()
}

// First visit to `/`: the two-step first-run flow.
export async function onboard(page, name) {
  await page.goto('/')
  await completeOnboarding(page, name, "LET'S PLAY")
}

// GAMES (friend intent) → game card → INVITE FRIEND: a single-game room, the
// path Home's PLAY WITH FRIENDS used before START A PARTY. Returns the room URL.
// A game with no card of its own (hidden or folded) opens by its link.
export async function createRoom(page, gameLabel) {
  const entry = readGameTypes().find(g => g.label === gameLabel)
  const link = entry?.offCard ? `&game=${entry.type}` : ''
  await page.goto(`/games?intent=friend${link}`)
  await expect(page.getByRole('heading', { name: 'CHOOSE YOUR GAME' })).toBeVisible()
  if (!link) await page.getByRole('button', { name: new RegExp(`^${gameLabel}\\b`) }).first().click()
  const sheet = page.getByRole('dialog', { name: new RegExp(`^${gameLabel}\\b`) })
  await sheet.getByRole('button', { name: /^INVITE FRIEND/ }).click()
  await page.waitForURL(ROOM_URL)
  return page.url()
}

// A brand-new visitor opening an invite link: YOU'RE INVITED! → name → JOIN GAME.
export async function joinViaInvite(page, roomUrl, name) {
  await page.goto(roomUrl)
  await completeOnboarding(page, name, 'JOIN GAME')
}

export function expectNoPageErrors(...players) {
  for (const { errors, cspViolations = [] } of players) {
    expect(errors.map(e => e.message)).toEqual([])
    expect(cspViolations).toEqual([])
  }
}

// The signed-in anonymous user ({ uid, token }), read from the Auth SDK's
// IndexedDB record. Specs run against a production build (E2E_PREVIEW=1), where
// `import('/src/…')` inside the page does not exist, so they cannot ask the app.
export async function authOf(page) {
  let found = null
  await expect.poll(async () => {
    found = await page.evaluate(() => new Promise((resolve) => {
      const open = indexedDB.open('firebaseLocalStorageDb')
      open.onerror = () => resolve(null)
      open.onsuccess = () => {
        const db = open.result
        if (!db.objectStoreNames.contains('firebaseLocalStorage')) return resolve(null)
        const all = db.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAll()
        all.onerror = () => resolve(null)
        all.onsuccess = () => {
          const row = all.result.find((r) => String(r.fbase_key).startsWith('firebase:authUser:'))
          resolve(row?.value?.uid ? { uid: row.value.uid, token: row.value.stsTokenManager?.accessToken ?? null } : null)
        }
      }
    }))
    return Boolean(found)
  }).toBe(true)
  return found
}

export const uidOf = async (page) => (await authOf(page)).uid

// A solo or one-phone game keeps SWITCH GAME, HOW TO PLAY and SETTINGS behind
// the ⋯ in its header row, and its CPU level behind the header's level chip.
export async function openGameMenu(page) {
  await page.getByRole('button', { name: 'Game menu' }).click()
  const menu = page.getByRole('dialog', { name: 'Game menu' })
  await expect(menu).toBeVisible()
  return menu
}

export async function openLevel(page) {
  await page.getByTestId('level-chip').click()
  const sheet = page.getByRole('dialog', { name: 'CPU difficulty' })
  await expect(sheet).toBeVisible()
  return sheet
}

// The room header keeps the same choices behind its own ⋯.
export async function roomMenuPick(page, name) {
  await page.getByRole('button', { name: 'Room menu' }).click()
  await page.getByRole('dialog', { name: 'Room menu' }).getByRole('button', { name }).click()
}

// The page's websocket to the database, able to lose messages while it stays
// open, as a phone that drops off the network does: 'everything' both ways, or
// only the 'answers', so that a write lands without the page hearing of it.
// `delayMs` holds every answer back that long, in order, as a slow network does.
// Call before the page navigates.
export async function databaseLine(page) {
  const line = { lost: null, delayMs: 0, socket: null }
  await page.routeWebSocket(/\/\.ws\?/, (socket) => {
    const server = socket.connectToServer()
    line.socket = socket
    let last = Promise.resolve()
    socket.onMessage((m) => { if (line.lost !== 'everything') server.send(m) })
    server.onMessage((m) => {
      if (line.lost) return
      const due = new Promise(resolve => setTimeout(resolve, line.delayMs))
      last = Promise.all([last, due]).then(() => { try { socket.send(m) } catch { /* page closed */ } })
    })
  })
  return line
}

// Keeps the words of every toast a page shows: one that came and went between
// two checks still counts. Call before the page navigates.
export const recordToasts = (page) => page.addInitScript(() => {
  window.toastsSeen = []
  new MutationObserver((records) => {
    for (const node of records.flatMap(r => [...r.addedNodes])) {
      if (!(node instanceof Element)) continue
      // The first toast arrives inside its list, later ones on their own.
      const toasts = node.matches('[data-sonner-toast]') ? [node] : node.querySelectorAll('[data-sonner-toast]')
      for (const toast of toasts) window.toastsSeen.push(toast.textContent)
    }
  }).observe(document, { childList: true, subtree: true })
})
export const toastsSeen = (page) => page.evaluate(() => window.toastsSeen)

// CHAIN REACTION card → MORE MODES → 2–4 PLAYERS. Returns the room URL.
export async function createChainPartyRoom(page) {
  await page.goto('/games?intent=friend')
  await page.getByRole('button', { name: /^CHAIN REACTION\b/ }).first().click()
  await page.getByRole('dialog').getByRole('button', { name: /MORE MODES/ }).click()
  await page.getByRole('button', { name: /2–4 PLAYERS/ }).click()
  await page.waitForURL(ROOM_URL)
  return page.url()
}
