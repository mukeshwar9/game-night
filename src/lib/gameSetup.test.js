import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { readFileSync } from 'node:fs'

// Golden record of what every game starts from: freshGameState for a new room
// and for a rematch (previous = the same game), each registry startRound, and
// the registry entry itself once its setup has loaded. The snapshot was written
// before the per-game setup moved out of games.js into lazily loaded
// src/lib/gameSetup/ modules, so a passing run proves creation, rematch, solo
// and room starts still produce the same state for every game.

if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = { getItem: () => null, setItem: () => {} }
}

let registry

// Same generator as detMath's mulberry32, inlined so the test owns its stream.
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

let next = rng(1)
const reseed = (seed) => { next = rng(seed) }

beforeAll(async () => {
  vi.spyOn(Math, 'random').mockImplementation(() => next())
  vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation((buf) => {
    for (let i = 0; i < buf.length; i++) buf[i] = Math.floor(next() * 256)
    return buf
  })
  vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000)
  registry = await import('./games')
  await Promise.all(registry.GAME_TYPES.map(t => registry.loadGameSetup(t.type)))
})

afterAll(() => { vi.restoreAllMocks() })

const PLAYERS = {
  u3: { name: 'C', playerId: 'u3', joinedAt: 30, online: true },
  u1: { name: 'A', playerId: 'u1', joinedAt: 10, online: true },
  u4: { name: 'D', playerId: 'u4', joinedAt: 30, online: true },
  u2: { name: 'B', playerId: 'u2', joinedAt: 20, online: true },
}

// A finished room of `type` carrying every lobby pick a rematch may keep.
function previousRoom(type, fresh) {
  return {
    ...fresh,
    gameType: type,
    status: 'finished',
    scores: { X: 1, O: 0 },
    round: { ...(fresh.round || {}), dCfg: { mode: 'x01', start: 301, ctrl: 'one', nerves: false, legs: 3 }, best: 7, roundNum: 2, usedRacks: ['RACK'] },
    archeryFormat: 'marathon',
    matchLength: 5,
    pongMode: 'chaos',
    bsFort: 2,
    arrowsDifficulty: 'hard',
    timerScale: 1.5,
    seen: { wavelength: { 3: 1, 4: 1 } },
  }
}

// One line per game: keys sorted (Firebase ignores key order), arrays inline.
function canon(value) {
  if (Array.isArray(value)) return value.map(canon)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(k => [k, canon(value[k])]))
  }
  return value
}
const line = (value) => JSON.stringify(canon(value))

// Every fresh state nulls the ~250 per-match keys (FIELD_NULLS). The record
// keeps that common set once and, per state, only what differs from it.
let commonNulls = null
function compact(state) {
  const nulls = Object.keys(state).filter(k => state[k] === null)
  const set = Object.fromEntries(Object.entries(state).filter(([, v]) => v !== null))
  return {
    set,
    extraNulls: nulls.filter(k => !commonNulls.has(k)),
    missingNulls: [...commonNulls].filter(k => !(k in state) || state[k] !== null),
  }
}

// Functions and components can't be compared, so the record keeps their
// presence; `setup` / `fresh` are the loader and the moved fresh-state hook.
function describeEntry(cfg) {
  const out = {}
  for (const key of Object.keys(cfg).sort()) {
    if (key === 'setup' || key === 'fresh') continue
    const v = cfg[key]
    out[key] = typeof v === 'function' ? '[function]'
      : v && typeof v === 'object' && v.$$typeof ? '[component]'
        : v
  }
  return out
}

describe('game setup (golden)', () => {
  const types = () => [...registry.GAME_TYPES.map(t => t.type), registry.PARTY_LOBBY.type]

  it('freshGameState matches the recorded state for every game, new and rematch', () => {
    const party = registry.freshGameState(registry.PARTY_LOBBY.type)
    commonNulls = new Set(Object.keys(party).filter(k => party[k] === null))
    const record = { commonNulls: [...commonNulls].sort().join(' ') }
    for (const type of types()) {
      reseed(7)
      const fresh = registry.freshGameState(type)
      reseed(11)
      const rematch = registry.freshGameState(type, previousRoom(type, fresh))
      record[type] = line({ fresh: compact(fresh), rematch: compact(rematch) })
    }
    expect(record).toMatchSnapshot()
  })

  it('startRound matches the recorded round for every game that has one', () => {
    const record = {}
    for (const cfg of registry.GAME_TYPES) {
      if (!cfg.startRound) continue
      reseed(13)
      const prev = previousRoom(cfg.type, registry.freshGameState(cfg.type))
      reseed(17)
      record[cfg.type] = line(cfg.startRound(PLAYERS, prev, { now: 1_800_000_123_456 }) ?? null)
    }
    expect(record).toMatchSnapshot()
  })

  it('every registry entry keeps its fields and hooks once its setup has loaded', () => {
    const record = {}
    for (const cfg of registry.GAME_TYPES) record[cfg.type] = line(describeEntry(cfg))
    expect(record).toMatchSnapshot()
  })
})

describe('game setup loading', () => {
  it('keeps game logic out of games.js: it imports only icons, lazy loading, feature switches and motion tokens', () => {
    const src = readFileSync(new URL('./games.js', import.meta.url), 'utf8')
    const imports = [...src.matchAll(/^import[^'"]*from\s+'([^']+)'/gm)].map(m => m[1])
    expect([...new Set(imports)].sort()).toEqual(['../components/GameIcons', './features', './lazyWithRetry', './motion'])
  })

  it('points every setup loader at a module with an entry for that game', async () => {
    for (const cfg of registry.GAME_TYPES.filter(t => t.setup)) {
      const mod = await cfg.setup()
      expect(mod.default[cfg.type], cfg.type).toBeTruthy()
    }
  })

  it('resolves to the registry entry itself, once', async () => {
    const cfg = registry.getGameConfig('reversi')
    expect(await registry.loadGameSetup('reversi')).toBe(cfg)
    expect(registry.loadGameSetup('hangwoman')).toBeInstanceOf(Promise)
    expect(registry.isGameSetupLoaded('reversi')).toBe(true)
    expect(registry.isGameSetupLoaded('hangwoman')).toBe(true) // no setup module
  })

  it('refuses to build a starting state before the setup loads', async () => {
    vi.resetModules()
    const fresh = await import('./games')
    expect(fresh.isGameSetupLoaded('reversi')).toBe(false)
    expect(() => fresh.freshGameState('reversi')).toThrow(/not loaded/)
    expect(fresh.freshGameState('hangwoman').round).toEqual({ setter: 'X', phase: 'setting', wrongCount: 0 })
    await fresh.loadGameSetup('reversi')
    expect(fresh.freshGameState('reversi').board).toHaveLength(64)
  })

  // A render that waits on a setup must get the same failed load back: a new one
  // on every retry would ask for the file again instead of reaching the error
  // boundary. An action (switch, rematch) may still try again.
  it('keeps a failed load for renders, and lets the next action retry it', async () => {
    vi.resetModules()
    const fresh = await import('./games')
    const cfg = fresh.getGameConfig('reversi')
    const real = cfg.setup
    cfg.setup = vi.fn(() => Promise.reject(new Error('setup chunk is broken')))
    const landed = vi.fn()
    fresh.onGameSetupLoaded(landed)

    await expect(fresh.gameSetupLoad('reversi')).rejects.toThrow('setup chunk is broken')
    await expect(fresh.gameSetupLoad('reversi')).rejects.toThrow('setup chunk is broken')
    expect(cfg.setup).toHaveBeenCalledTimes(1)

    cfg.setup = real
    await fresh.loadGameSetup('reversi')
    expect(fresh.isGameSetupLoaded('reversi')).toBe(true)
    expect(landed).toHaveBeenCalledTimes(1)
  })

  it('agrees with the logic constants the registry metadata now spells out', async () => {
    const [darts, yacht, susan, updraft, birdseye] = await Promise.all([
      import('./dartsLogic'), import('./yachtLogic'), import('./lazySusanRound'),
      import('./updraftConfig'), import('./birdseyeCore'),
    ])
    const cfg = registry.getGameConfig
    expect([cfg('darts').minPlayers, cfg('darts').maxPlayers]).toEqual([darts.MIN_PLAYERS, darts.MAX_PLAYERS])
    expect([cfg('yacht').minPlayers, cfg('yacht').maxPlayers]).toEqual([yacht.MIN_PLAYERS, yacht.MAX_PLAYERS])
    expect([cfg('lazysusan').minPlayers, cfg('lazysusan').maxPlayers, cfg('lazysusan').localMaxPlayers])
      .toEqual([susan.MIN_PLAYERS, susan.MAX_PLAYERS, susan.MAX_PLAYERS])
    expect(cfg('updraft').matchTarget).toBe(updraft.MATCH_TARGET)
    expect(cfg('birdseye').soloBlurb.startsWith(`${birdseye.FORTS.length} farm forts`)).toBe(true)
  })
})
