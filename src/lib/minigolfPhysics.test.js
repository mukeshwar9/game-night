import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { HOLES } from './minigolfCourses'
import {
  ANGLE_STEPS, BUMPERS, MAX_SPEED, SURFACES, inZone, isHazard, pointInPoly, quantizeShot, shotVelocity, simulateShot, surfaceAt,
} from './minigolfPhysics'
import { mulberry32 } from './detMath'

const byId = (id) => HOLES.find(h => h.id === id)
const tee = (h) => ({ x: h.tee[0], y: h.tee[1] })
const UP = 49152 // a = 3/4 turn: straight up the screen
const DOWN = 16384

describe('quantizeShot / shotVelocity', () => {
  it('maps angles to 1/65536 turns (wrapping negatives) and power to per-mille', () => {
    expect(quantizeShot(-Math.PI / 2, 0.5)).toEqual({ a: UP, p: 500 })
    expect(quantizeShot(0, 2)).toEqual({ a: 0, p: 1000 })
    expect(quantizeShot(Math.PI * 2, 0)).toEqual({ a: 0, p: 1 })
    expect(quantizeShot(Math.PI * 4 + 0.0001, 1).a).toBeLessThan(ANGLE_STEPS)
  })

  it('launches at the quantized angle and speed', () => {
    const v = shotVelocity({ a: UP, p: 1000 })
    expect(v.vx).toBeCloseTo(0, 9)
    expect(v.vy).toBeCloseTo(-MAX_SPEED, 9)
  })
})

describe('simulateShot', () => {
  it('sinks a well-weighted straight putt on hole 1', () => {
    const h = byId('straight')
    const holed = []
    for (let p = 100; p <= 1000; p += 20) if (simulateShot(h, tee(h), { a: UP, p, k: 0 }).holed) holed.push(p)
    expect(holed.length).toBeGreaterThan(0)
    // Too soft stops short; a slow ball rests on the fairway.
    const soft = simulateShot(h, tee(h), { a: UP, p: 60, k: 0 })
    expect(soft.holed).toBe(false)
    expect(soft.y).toBeLessThan(h.tee[1])
    expect(soft.y).toBeGreaterThan(h.cup[1])
  })

  it('a fast ball lips out instead of dropping', () => {
    const h = byId('straight')
    const r = simulateShot(h, { x: 180, y: 200 }, { a: UP, p: 1000, k: 0 })
    expect(r.events.some(e => e[1] === 'lip')).toBe(true)
    expect(r.events.findIndex(e => e[1] === 'lip')).toBe(0)
  })

  it('water resets the ball to where the shot started', () => {
    const h = byId('moat')
    const r = simulateShot(h, tee(h), { a: UP, p: 700, k: 0 })
    expect(r.water).toBe(true)
    expect({ x: r.x, y: r.y }).toEqual(tee(h))
  })

  it('a soft putt up the ramp rolls back below the slope', () => {
    const h = byId('ramp')
    const r = simulateShot(h, tee(h), { a: UP, p: 420, k: 0 })
    expect(r.holed).toBe(false)
    expect(r.y).toBeGreaterThan(370)
  })

  it('sand slows the ball: the same putt stops shorter through the trap', () => {
    const h = byId('sand')
    // Straight up the left side runs through sand; start low in the lane.
    const onSand = simulateShot(h, { x: 100, y: 500 }, { a: UP, p: 600, k: 0 })
    expect(onSand.events.some(e => e[1] === 'sand')).toBe(true)
    const clear = simulateShot(HOLES[0], { x: 180, y: 540 }, { a: UP, p: 600, k: 0 })
    expect(500 - onSand.y).toBeLessThan(540 - clear.y)
  })

  it('portal a warps the ball into the upper chamber', () => {
    const h = byId('portals')
    const from = { x: 240, y: 470 }
    const r = simulateShot(h, from, { a: UP, p: 300, k: 0 })
    expect(r.events.some(e => e[1] === 'portal')).toBe(true)
    expect(r.y).toBeLessThan(270)
  })

  it('moving obstacles make the release tick matter', () => {
    const h = byId('windmill')
    const results = new Set()
    for (let k = 0; k < 600; k += 37) {
      const r = simulateShot(h, tee(h), { a: UP, p: 800, k })
      results.add(`${r.x.toFixed(3)},${r.y.toFixed(3)},${r.holed}`)
    }
    expect(results.size).toBeGreaterThan(1)
  })

  it('is deterministic: same inputs, bit-identical rest', () => {
    for (const h of HOLES) {
      const shot = { a: 51000, p: 730, k: 211 }
      const a = simulateShot(h, tee(h), shot, { path: true })
      const b = simulateShot(h, tee(h), shot, { path: true })
      expect(b.x).toBe(a.x)
      expect(b.y).toBe(a.y)
      expect(b.path).toEqual(a.path)
    }
  })

  it('never lets the ball escape a wall or rest inside a block', () => {
    const rng = mulberry32(99)
    for (let i = 0; i < 400; i++) {
      const h = HOLES[i % HOLES.length]
      const shot = { a: Math.floor(rng() * 65536), p: 1 + Math.floor(rng() * 1000), k: Math.floor(rng() * 5000) }
      const r = simulateShot(h, tee(h), shot)
      expect(h.bounds.some(p => pointInPoly(r.x, r.y, p)), `${h.id} ${JSON.stringify(shot)}`).toBe(true)
      expect((h.blocks || []).some(p => pointInPoly(r.x, r.y, p))).toBe(false)
      expect(r.oob).toBe(false)
    }
  })

  it('ends every stroke within the 12 s cap', () => {
    const h = byId('bumpers')
    const r = simulateShot(h, tee(h), { a: UP, p: 1000, k: 0 })
    expect(r.steps).toBeLessThanOrEqual(1440)
  })

  it('source uses no engine-rounded transcendentals', () => {
    const src = readFileSync(new URL('./minigolfPhysics.js', import.meta.url), 'utf8')
    expect(src).not.toMatch(/Math\.(sin|cos|tan|atan2?|hypot|pow|exp|log)\(/)
  })

  it('down-shots bounce off the bottom wall and stay on the tee side', () => {
    const h = byId('straight')
    const r = simulateShot(h, tee(h), { a: DOWN, p: 300, k: 0 })
    expect(r.events.some(e => e[1] === 'wall')).toBe(true)
    expect(r.y).toBeGreaterThan(300)
  })

})

// A bare test lane: 120 wide, 560 long, ball from the bottom straight up.
const lane = (extra = {}) => ({ id: 'lane', par: 3, tee: [180, 540], cup: [180, -999], bounds: [[[120, 20], [240, 20], [240, 580], [120, 580]]], ...extra })
const rollUp = (hole, p = 450) => simulateShot(hole, { x: 180, y: 540 }, { a: UP, p, k: 0 })

describe('surfaces', () => {
  it('turf is the reference: multipliers of exactly 1', () => {
    expect(SURFACES.turf).toEqual({ dec: 1, drag: 1 })
  })

  it('surfaceAt: the last zone painted wins, slopes never set a surface, base is the fallback', () => {
    const h = lane({
      base: 'links',
      zones: [
        { t: 'tide', r: [120, 20, 120, 560] },
        { t: 'boards', r: [160, 200, 40, 380] },
        { t: 'slope', r: [120, 20, 120, 560], ax: 0, ay: 10 },
        { t: 'dune', c: [180, 100, 20] },
      ],
    })
    expect(surfaceAt(h, 180, 400)).toBe('boards')
    expect(surfaceAt(h, 130, 400)).toBe('tide')
    expect(surfaceAt(h, 180, 100)).toBe('dune')
    expect(surfaceAt(lane({ base: 'links' }), 180, 300)).toBe('links')
    expect(surfaceAt(lane(), 180, 300)).toBe('turf')
    expect(isHazard('tide')).toBe(true)
    expect(isHazard('water')).toBe(true)
    expect(isHazard('boards')).toBe(false)
    expect(isHazard('nope')).toBe(false)
  })

  it('circle zones include their rim and nothing past it', () => {
    const z = { t: 'dune', c: [100, 100, 10] }
    expect(inZone(110, 100, z)).toBe(true)
    expect(inZone(107, 107, z)).toBe(true)
    expect(inZone(108, 108, z)).toBe(false)
    expect(inZone(100, 100, { t: 'sand', r: [90, 90, 20, 20] })).toBe(true)
  })

  it('the same putt rolls further on faster surfaces: boards > links > turf > wet sand > dune', () => {
    const dist = (base) => 540 - rollUp(lane({ base }), 300).y
    const d = ['boards', 'links', 'turf', 'wetsand', 'dune'].map(dist)
    for (let i = 1; i < d.length; i++) expect(d[i - 1]).toBeGreaterThan(d[i])
    // Dune sand plays exactly like the shipped bunker sand.
    expect(rollUp(lane({ base: 'dune' }), 300)).toEqual(rollUp(lane({ base: 'sand' }), 300))
  })

  it('wet and dune sand fire the sand event on entry', () => {
    const r = rollUp(lane({ zones: [{ t: 'wetsand', c: [180, 400, 30] }] }), 600)
    expect(r.events.filter(e => e[1] === 'sand')).toHaveLength(1)
  })

  it('a tide circle is a hazard: +1 and back to the start', () => {
    const r = rollUp(lane({ zones: [{ t: 'tide', c: [180, 400, 30] }] }), 600)
    expect(r.water).toBe(true)
    expect({ x: r.x, y: r.y }).toEqual({ x: 180, y: 540 })
  })

  it('a later surface zone bridges a hazard (the pier over the sea)', () => {
    const h = lane({ zones: [{ t: 'tide', r: [120, 300, 120, 100] }, { t: 'boards', r: [160, 280, 40, 140] }] })
    expect(rollUp(h, 600).water).toBe(false)
    expect(simulateShot(h, { x: 130, y: 540 }, { a: UP, p: 600, k: 0 }).water).toBe(true)
  })
})

describe('bumper materials', () => {
  const headOn = (kind) => {
    const bp = kind ? [180, 300, 14, kind] : [180, 300, 14]
    const r = simulateShot(lane({ bumpers: [bp] }), { x: 180, y: 540 }, { a: UP, p: 500, k: 0 })
    const bump = r.events.find(e => e[1] === 'bump')
    return { r, bump }
  }

  it('an untyped bumper is the shipped pinball pin', () => {
    expect(BUMPERS.pin).toEqual({ e: 1, kick: 120 })
    expect(headOn(undefined).r).toEqual(headOn('pin').r)
  })

  it('a rock rebounds harder than a barrel; both bounce the ball back down the lane', () => {
    const rock = headOn('rock'), barrel = headOn('barrel')
    expect(rock.bump).toBeTruthy()
    expect(barrel.bump).toBeTruthy()
    expect(rock.r.y).toBeGreaterThan(300)
    expect(barrel.r.y).toBeGreaterThan(300)
    expect(rock.r.y).toBeGreaterThan(barrel.r.y)
  })

  it('an unknown kind falls back to the pin', () => {
    expect(headOn('nope').r).toEqual(headOn(undefined).r)
  })
})

describe('shipped holes replay unchanged', () => {
  // Rest spots recorded before the surface table and bumper materials existed.
  // Stored rooms replay their strokes, so these must never drift.
  const GOLDEN = [
    ["straight",  49152,  420,  0,  180,  334.8390218562378,  false],
    ["straight",  52000,  900,  100,  201.44187315514137,  68.81047640615085,  false],
    ["straight",  49152,  650,  0,  180,  202.25303622804898,  false],
    ["dogleg",  50052,  460,  37,  112.02196022150183,  318.2170696517717,  false],
    ["dogleg",  50700,  900,  101,  130.60695507994976,  68.66171024110074,  false],
    ["dogleg",  49152,  650,  0,  95,  207.25303622804904,  false],
    ["bumpers",  50952,  500,  74,  217.81409053902166,  303.05996418778716,  false],
    ["bumpers",  49400,  900,  102,  276.61489055043,  479.84908995212345,  false],
    ["bumpers",  49152,  650,  0,  180,  540.2683416876984,  false],
    ["ramp",  51852,  540,  111,  239.1358844424596,  408.1256550830619,  false],
    ["ramp",  48100,  900,  103,  139.45396843167697,  201.25450891596637,  false],
    ["ramp",  49152,  650,  0,  180,  428.57372140618105,  false],
    ["windmill",  52752,  580,  148,  267.88765923732234,  341.33761920052257,  false],
    ["windmill",  46800,  900,  104,  82.27955260753238,  471.8966690892245,  false],
    ["windmill",  49152,  650,  0,  139.33037067359663,  353.4440307272982,  false],
    ["sand",  53652,  620,  185,  286.2063381109755,  289.29494011373157,  false],
    ["sand",  45500,  900,  105,  77.83019936647308,  240.21847976622666,  false],
    ["sand",  49152,  650,  0,  180,  479.36683040433627,  false],
    ["moat",  54552,  660,  222,  90,  515,  false],
    ["moat",  44200,  900,  106,  90,  515,  false],
    ["moat",  49152,  650,  0,  90,  515,  false],
    ["sliders",  55452,  700,  259,  227.12635385216367,  484.26736943171574,  false],
    ["sliders",  42900,  900,  107,  178.52542033284666,  550.438991002825,  false],
    ["sliders",  49152,  650,  0,  80.38293960754443,  547.6079459670078,  false],
    ["portals",  56352,  740,  296,  260.0510029523963,  399.554219891772,  false],
    ["portals",  41600,  900,  108,  232.5563239659504,  440.34730362485567,  false],
    ["portals",  49152,  650,  0,  120,  416.9541269509901,  false],
  ]
  it('matches the recorded rest spots bit for bit', () => {
    for (const [id, a, p, k, x, y, holed] of GOLDEN) {
      const h = byId(id)
      const r = simulateShot(h, tee(h), { a, p, k })
      expect([r.x, r.y, r.holed], `${id} ${a} ${p} ${k}`).toEqual([x, y, holed])
    }
  })
})
