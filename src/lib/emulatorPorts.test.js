import net from 'node:net'
import { describe, expect, it } from 'vitest'
import { configWithPorts, isFree, pickPorts, portEnv } from '../../scripts/emulator-ports.mjs'

const usual = { database: 9000, auth: 9099, hub: 4400, logging: 4500, app: 5190 }
const taken = (...ports) => async (port) => !ports.includes(port)

describe('pickPorts', () => {
  it('keeps the usual ports while they are all free', async () => {
    expect(await pickPorts('/a', { usual, free: taken() })).toBe(usual)
  })

  it('moves every port when one is taken, to the same block each time', async () => {
    const free = taken(4400)
    const ports = await pickPorts('/checkout/a', { usual, free })
    const list = Object.values(ports)
    expect(Object.keys(ports)).toEqual(Object.keys(usual))
    expect(new Set(list).size).toBe(5)
    expect(list.every(port => port >= 20_000 && port < 32_768)).toBe(true)
    expect(await pickPorts('/checkout/a', { usual, free })).toEqual(ports)
    expect(await pickPorts('/checkout/b', { usual, free })).not.toEqual(ports)
  })

  it('skips a block another run is using', async () => {
    const first = await pickPorts('/checkout/a', { usual, free: taken(9000) })
    const second = await pickPorts('/checkout/a', { usual, free: taken(9000, first.logging) })
    const held = Object.values(first)
    expect(Object.values(second).some(port => held.includes(port))).toBe(false)
  })
})

describe('isFree', () => {
  it.each(['127.0.0.1', '::1'])('sees a listener on %s', async (host) => {
    const server = net.createServer()
    const listening = await new Promise(resolve => {
      server.once('error', () => resolve(false))
      server.listen(0, host, () => resolve(true))
    })
    if (!listening) return // no IPv6 on this machine
    const { port } = server.address()
    expect(await isFree(port)).toBe(false)
    await new Promise(resolve => server.close(resolve))
    expect(await isFree(port)).toBe(true)
  })
})

it('points the emulators, the tests and the app at the same ports', () => {
  const ports = { database: 20_010, auth: 20_011, hub: 20_012, logging: 20_013, app: 20_014 }
  const config = configWithPorts({ database: { rules: 'r.json' }, emulators: { ui: { enabled: false }, database: { port: 9000 } } }, ports)
  expect(config.database).toEqual({ rules: 'r.json' })
  expect(config.emulators.ui).toEqual({ enabled: false })
  const env = portEnv(ports)
  expect(env.E2E_DB_PORT).toBe(String(config.emulators.database.port))
  expect(env.E2E_AUTH_PORT).toBe(String(config.emulators.auth.port))
  expect(env.VITE_EMULATOR_DB_PORT).toBe(env.E2E_DB_PORT)
  expect(env.VITE_EMULATOR_AUTH_PORT).toBe(env.E2E_AUTH_PORT)
  expect(new URL(env.VITE_FIREBASE_DATABASE_URL).port).toBe(env.E2E_DB_PORT)
})
