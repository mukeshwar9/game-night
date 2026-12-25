// Ports for an emulator run beside another checkout's: the usual ones when they
// are free, otherwise a block of its own.

import { createHash } from 'node:crypto'
import net from 'node:net'

// firebase.json, the Firebase CLI's own hub and logging, and playwright.config.js.
export const USUAL_PORTS = { database: 9000, auth: 9099, hub: 4400, logging: 4500, app: 5190 }

// Below the range Linux and macOS hand out for outgoing connections, so nothing
// takes a port between this check and the emulator's start.
const FIRST = 20_000
const BLOCK = 10
const BLOCKS = 1_200

const canListen = (port, host) => new Promise((resolve) => {
  const server = net.createServer()
  // A machine without IPv6 fails with another code, and nothing can hold the port there.
  server.once('error', ({ code }) => resolve(code !== 'EADDRINUSE' && code !== 'EACCES'))
  server.listen({ port, host }, () => server.close(() => resolve(true)))
})

// Both loopbacks: Vite may listen on ::1 alone, and macOS lets a wildcard
// listener share a port that a specific address already holds.
export const isFree = async (port) => (await canListen(port, '127.0.0.1')) && (await canListen(port, '::1'))

async function allFree(ports, free) {
  for (const port of Object.values(ports)) if (!(await free(port))) return false
  return true
}

// The block starts from the checkout's path, so a checkout keeps its ports from
// run to run: they are baked into the emulator build of the app.
export async function pickPorts(root, { usual = USUAL_PORTS, free = isFree } = {}) {
  if (await allFree(usual, free)) return usual
  const start = parseInt(createHash('sha256').update(root).digest('hex').slice(0, 8), 16) % BLOCKS
  for (let i = 0; i < BLOCKS; i++) {
    const first = FIRST + ((start + i) % BLOCKS) * BLOCK
    const ports = Object.fromEntries(Object.keys(usual).map((name, offset) => [name, first + offset]))
    if (await allFree(ports, free)) return ports
  }
  throw new Error('no free block of ports for the emulators')
}

// firebase.json with these ports. The CLI resolves the rules path against the
// config file's folder, so the copy has to sit beside the original.
export const configWithPorts = (config, { database, auth, hub, logging }) => ({
  ...config,
  emulators: { ...config.emulators, database: { port: database }, auth: { port: auth }, hub: { port: hub }, logging: { port: logging } },
})

// What the tests (tests/e2e/emulator.js, playwright.config.js) and the app
// under test (src/lib/firebase.js, .env.emulator) read.
export const portEnv = ({ database, auth, app }) => ({
  E2E_DB_PORT: String(database),
  E2E_AUTH_PORT: String(auth),
  E2E_PORT: String(app),
  VITE_EMULATOR_DB_PORT: String(database),
  VITE_EMULATOR_AUTH_PORT: String(auth),
  VITE_FIREBASE_DATABASE_URL: `http://127.0.0.1:${database}/?ns=demo-game-night-default-rtdb`,
})
