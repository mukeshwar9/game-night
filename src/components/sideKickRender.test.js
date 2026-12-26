import { readFileSync } from 'fs'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { parseThemes } from '../lib/themeContrast'
import { createWorld, step, DT, SEG, MAXSPD, TRACK_IDS, TRACK_ORDER, DUST_TRACK_ORDER, tryKick, knockOff } from '../lib/sideKickLogic'
import { encodeAvatar, randomLook } from '../lib/avatarKit'

// The renderer needs a canvas. This is a recording stand-in (every call is a
// no-op that is counted), enough to run the whole scene code for many frames in
// every theme and catch a ReferenceError, a NaN into a gradient stop or a bad
// call before a phone does. It cannot say how the scene looks.
const themes = parseThemes(readFileSync(new URL('../index.css', import.meta.url), 'utf8'))

let calls = 0
let edges = 0 // straight edges only: nearly all of them are road strips
const texts = []
const fills = []
const noop = () => { calls++ }
const gradient = () => ({ addColorStop: noop })
function makeCtx() {
  const store = {}
  return new Proxy(store, {
    get(t, k) {
      if (k in t) return t[k]
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return gradient
      if (k === 'lineTo') return () => { calls++; edges++ }
      if (k === 'canvas') return { width: 720, height: 940 }
      if (k === 'getTransform') return () => ({ a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 })
      if (k === 'measureText') return () => ({ width: 24 })
      if (k === 'fillText') return (t) => { calls++; texts.push(String(t)) }
      if (k === 'createImageData') return (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) })
      return noop
    },
    set(t, k, v) {
      t[k] = v
      if (k === 'fillStyle') fills.push(v)
      return true
    },
  })
}
const makeCanvas = () => ({ width: 0, height: 0, getContext: () => makeCtx(), addEventListener() {} })

let data = 'glass'
const saved = {}
beforeAll(() => {
  for (const k of ['document', 'getComputedStyle', 'devicePixelRatio']) saved[k] = globalThis[k]
  globalThis.document = {
    createElement: () => makeCanvas(),
    documentElement: { getAttribute: () => data },
  }
  globalThis.getComputedStyle = () => ({
    getPropertyValue: (name) => {
      if (name === '--font-pixel') return '"Press Start 2P"'
      const k = name.replace(/^--c-/, '')
      const t = themes[data]?.[k]
      return t ? t.join(' ') : ''
    },
  })
  globalThis.devicePixelRatio = 2
})
afterAll(() => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete globalThis[k]
    else globalThis[k] = v
  }
  vi.restoreAllMocks()
})

const riders = () => [
  { id: 'a', name: 'AAA' },
  { id: 'b', name: 'BBB', bot: true },
  { id: 'c', name: 'CCC', bot: true },
  { id: 'd', name: 'DDD', bot: true },
]
const looks = () => [11, 29, 47, 83].map((s) => {
  let a = s
  const rnd = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296 }
  return encodeAvatar({ ...randomLook(rnd), pet: 'none' })
})

async function rendererFor(themeId, opts) {
  data = themeId
  const { createSideKickRenderer } = await import('./sideKickRender')
  const r = createSideKickRenderer(makeCanvas(), opts)
  r.setAvatars(looks())
  return r
}

// Put the world through every pose the artist drew: riding, kicking, staggered,
// boosting, down, shielded, finished.
function staged(world) {
  const [a, b, c, d] = world.riders
  tryKick(world, a, 1)
  b.stag = 0.4; b.boosting = true; b.boost = 0.4; b.boostLen = 2; b.boostT = 1
  b.oil = 0.9
  b.x = a.x + 0.25; b.z = a.z // level with the player, one lane over: in kick reach for the first-person cue
  c.shield = 1
  knockOff(world, d, 'car')
  d.t = d.tMax * 0.5
  world.events.length = 0
}

describe('the kick target and the rear warnings', () => {
  const lab = () => {
    const w = createWorld({ riders: riders(), phase: 'race', trackId: TRACK_ORDER[0] })
    w.cars = []
    for (const r of w.riders) { r.speed = MAXSPD * 0.8; r.z = 3000; r.x = 0.9 }
    w.riders[0].x = 0
    return w
  }
  const drawOnce = async (world, ui = { camera: 'chase' }) => {
    const r = await rendererFor('glass')
    texts.length = 0
    r.draw(world, 0, DT, ui)
    r.dispose()
    return [...texts]
  }
  it('brackets the rider a kick would land on and says which way the swing goes', async () => {
    const w = lab()
    w.riders[1].x = 0.25; w.riders[1].z = 3000 + 150
    expect(await drawOnce(w)).toContain('KICK ▶')
    const v = lab()
    v.riders[1].x = -0.25; v.riders[1].z = 3000 + 150
    expect(await drawOnce(v)).toContain('◀ KICK')
  })
  it('draws no kick label when nobody is in reach, while the kick is cooling is dimmed but still shown, and not in first person', async () => {
    const w = lab()
    w.riders[1].x = 0.9; w.riders[1].z = 3000 + 150
    expect((await drawOnce(w)).some((t) => t.includes('KICK'))).toBe(false)
    const v = lab()
    v.riders[1].x = 0.25; v.riders[1].z = 3000 + 150
    v.riders[0].cd = 0.5
    expect(await drawOnce(v)).toContain('KICK ▶')
    expect((await drawOnce(v, { camera: 'first' })).includes('KICK ▶')).toBe(false)
  })
  it('lights a rear warning only while somebody closes in from behind', async () => {
    const w = lab()
    expect(await drawOnce(w)).not.toContain('REAR')
    w.riders[1].x = 0.25; w.riders[1].z = 3000 - 600
    expect(await drawOnce(w)).toContain('REAR')
  })
})

describe('the road scene', () => {
  it.each(['glass', 'glass-night', 'synthwave', 'mono', 'phosphor', 'shoreline'])('%s: draws many frames of a staged race without throwing', async (id) => {
    const r = await rendererFor(id)
    const world = createWorld({ riders: riders(), phase: 'race', trackId: TRACK_ORDER[0] })
    staged(world)
    calls = 0
    for (let i = 0; i < 240; i++) {
      step(world, { 0: { steer: i % 120 < 60 ? 1 : -1, kick: i % 50 === 0 ? 1 : 0, boost: i % 90 < 30 } }, DT)
      for (const ev of world.events.splice(0)) r.event(ev, world, 0)
      if (!r.tickHitStop(DT)) r.draw(world, 0, DT, { pixel: i % 2 === 0, avatars: i < 200, reduced: i % 3 === 0, camera: i % 4 < 2 ? 'first' : 'chase' })
    }
    expect(calls).toBeGreaterThan(5000)
    expect(r.ready).toBe(true)
    r.dispose()
  })

  it.each(['glass', 'glass-night', 'synthwave', 'mono', 'phosphor', 'shoreline'])('%s: the first-person view draws the cockpit, the kick cue, boost and oil', async (id) => {
    const r = await rendererFor(id)
    const world = createWorld({ riders: riders(), phase: 'race', trackId: TRACK_ORDER[1] })
    staged(world)
    const me = world.riders[0]
    me.boost = 0.7; me.oil = 0.8
    r.event({ t: 'boost', by: 0 }, world, 0)
    r.event({ t: 'nearmiss', to: 0, side: -1, fill: 0.2 }, world, 0)
    r.event({ t: 'oil', to: 0 }, world, 0)
    calls = 0
    for (let i = 0; i < 180; i++) {
      step(world, { 0: { steer: i % 60 < 30 ? 1 : -1, kick: i % 45 === 0 ? (i % 90 ? 1 : -1) : 0 } }, DT)
      for (const ev of world.events.splice(0)) r.event(ev, world, 0)
      if (i === 90) { me.boosting = true; me.boostLen = 2; me.boostT = 1.5 }
      if (!r.tickHitStop(DT)) r.draw(world, 0, DT, { camera: 'first', avatars: i % 2 === 0, pixel: i % 5 === 0, reduced: i === 100 })
    }
    expect(calls).toBeGreaterThan(5000)
    // Back to the chase view mid-race without a hiccup.
    r.draw(world, 0, DT, { camera: 'chase' })
    r.draw(world, 0, DT, { camera: 'first' })
    r.dispose()
  })

  it('draws every road, the finish, and the view from any seat', async () => {
    const r = await rendererFor('glass')
    for (const trackId of ['meadow', 'pass', 'rush', 'random']) {
      const world = createWorld({ riders: riders(), phase: 'race', trackId, seed: 77 })
      for (const view of [0, 1, 2, 3]) {
        for (let i = 0; i < 30; i++) { step(world, {}, DT); world.events.length = 0; r.draw(world, view, DT, {}) }
      }
      // At the line and past it.
      for (const rider of world.riders) rider.z = world.track.finish - 200
      for (let i = 0; i < 40; i++) { step(world, {}, DT); world.events.length = 0; r.draw(world, 0, DT, {}) }
    }
  })

  // From a bug report: in a room, a rider who finished well ahead of a friend rolled off the end of the road about
  // 11 s later, and every frame from there to the results threw. The friend here never arrives, so the wait is the
  // longest the rules allow.
  it.each([
    ...TRACK_IDS.flatMap((trackId) => [[trackId, 'chase', false], [trackId, 'first', false]]),
    ...DUST_TRACK_ORDER.map((trackId) => [trackId, 'chase', true]),
  ])('%s, %s camera: a finished rider sees the road go on until the results', async (trackId, camera, dust) => {
    const r = await rendererFor('glass', { dust })
    const crew = riders()
    crew[1] = { id: 'b', name: 'BBB', local: false }
    const world = createWorld({ riders: crew, phase: 'race', trackId, dust })
    const me = world.riders[0]
    me.z = world.track.finish - MAXSPD
    me.speed = MAXSPD
    world.t = 60
    const edgesDrawn = () => { edges = 0; r.draw(world, 0, DT, { camera }); return edges }
    const beforeTheLine = edgesDrawn()
    for (let i = 0; world.phase !== 'done' && i < 40 / DT; i++) {
      step(world, {}, DT)
      world.events.length = 0
      if (i % 30 === 0) expect(edgesDrawn()).toBeGreaterThan(beforeTheLine * 0.8)
    }
    expect(world.phase).toBe('done')
    expect(edgesDrawn()).toBeGreaterThan(beforeTheLine * 0.8)
    expect(me.z).toBeGreaterThan(world.track.segs.length * SEG)
    r.dispose()
  })

  it('works with plain riders (no avatars), a lone rider and during the countdown', async () => {
    const r = await rendererFor('synthwave')
    r.setAvatars([])
    const world = createWorld({ riders: riders().slice(0, 2) })
    for (let i = 0; i < 30; i++) { step(world, {}, DT); r.draw(world, 1, DT, { avatars: false }) }
    expect(world.phase).toBe('count')
    world.riders[0].speed = MAXSPD
    r.reset()
    r.draw(world, 0, 0.5, {})
  })

  it('rebuilds its colours when the theme changes under it', async () => {
    const r = await rendererFor('glass')
    const world = createWorld({ riders: riders(), phase: 'race' })
    const nightGround = `rgb(${themes['glass-night'].deep.join(',')})`
    fills.length = 0
    r.draw(world, 0, DT, {})
    expect(fills).not.toContain(nightGround)
    data = 'glass-night'
    fills.length = 0
    r.draw(world, 0, DT, {})
    expect(fills).toContain(nightGround)
    data = 'glass'
  })

  it('holds the sim for a freeze-frame after a landed kick, then lets go', async () => {
    const r = await rendererFor('glass')
    const world = createWorld({ riders: riders(), phase: 'race' })
    r.event({ t: 'hit', by: 0, to: 1, side: 1, ko: false }, world, 0)
    expect(r.tickHitStop(0.03)).toBe(true)
    expect(r.tickHitStop(0.05)).toBe(true)
    expect(r.tickHitStop(0.05)).toBe(false)
  })

})
