import { describe, expect, it } from 'vitest'
import {
  HARMONY_EVERY,
  HIT_STOP_MS,
  LAUNCH_MS_PER_CELL,
  PULL_BACK_CELLS,
  PULL_MS,
  SQUASH,
  SQUASH_FRAMES,
  TRAIL_FADE_MS,
  TRAIL_OPACITY,
  bumpPlan,
  bumpProgress,
  burstAngles,
  fanAngles,
  harmonyNote,
  isHarmonyClear,
  lanePassed,
  launchPose,
  launchTimeToTravel,
  sparkLines,
  trailOpacity,
} from './arrowsMotionLogic'

describe('bumpPlan', () => {
  it('has no distance cap', () => {
    expect(bumpPlan(15).cells).toBeCloseTo(15.3)
    expect(bumpPlan(0).cells).toBeCloseTo(0.3)
  })
  it('treats bad gaps as 0', () => {
    expect(bumpPlan(NaN).cells).toBeCloseTo(0.3)
    expect(bumpPlan(-4).cells).toBeCloseTo(0.3)
  })
  it('keeps short bumps close to the old timing', () => {
    expect(bumpPlan(0).outMs).toBe(90)
    const near = bumpPlan(3) // old: 3.3 * 38 = 125.4 out, 220 back
    expect(near.outMs).toBeGreaterThan(125.4 * 0.8)
    expect(near.outMs).toBeLessThan(125.4 * 1.2)
    expect(near.backMs).toBe(220)
  })
  it('scales with distance but stays bounded', () => {
    let prev = bumpPlan(0)
    for (let g = 1; g <= 80; g += 1) {
      const p = bumpPlan(g)
      expect(p.outMs).toBeGreaterThanOrEqual(prev.outMs)
      expect(p.outMs).toBeLessThanOrEqual(650)
      expect(p.backMs).toBeGreaterThanOrEqual(220)
      expect(p.backMs).toBeLessThanOrEqual(650)
      prev = p
    }
    expect(bumpPlan(15).outMs).toBeGreaterThan(bumpPlan(4).outMs)
    expect(bumpPlan(15).backMs).toBeGreaterThan(220)
  })
})

describe('bumpProgress', () => {
  const plan = bumpPlan(15)
  it('starts at rest', () => {
    expect(bumpProgress(0, plan)).toEqual({ fraction: 0, done: false })
  })
  it('reaches the full distance at outMs', () => {
    expect(bumpProgress(plan.outMs, plan).fraction).toBe(1)
    expect(bumpProgress(plan.outMs - 1, plan).fraction).toBeLessThan(1)
  })
  it('rests on the blocker for the hit-stop, then recoils', () => {
    expect(plan.holdMs).toBe(HIT_STOP_MS)
    expect(bumpProgress(plan.outMs + HIT_STOP_MS - 1, plan).fraction).toBe(1)
    expect(bumpProgress(plan.outMs + HIT_STOP_MS + 20, plan).fraction).toBeLessThan(1)
  })
  it('returns to 0 and is done after outMs + hold + backMs', () => {
    const end = plan.outMs + plan.holdMs + plan.backMs
    expect(bumpProgress(end, plan)).toEqual({ fraction: 0, done: true })
    expect(bumpProgress(end - 1, plan).done).toBe(false)
  })
  it('plans without a hold are still valid', () => {
    const legacy = { cells: 3, outMs: 100, backMs: 200 }
    expect(bumpProgress(100, legacy).fraction).toBe(1)
    expect(bumpProgress(101, legacy).fraction).toBeLessThan(1)
  })
  it('is monotonic out and back, within 0..1', () => {
    for (const gap of [0, 2, 15, 60]) {
      const p = bumpPlan(gap)
      let prev = 0
      for (let t = 0; t <= p.outMs; t += 4) {
        const f = bumpProgress(t, p).fraction
        expect(f).toBeGreaterThanOrEqual(prev)
        expect(f).toBeLessThanOrEqual(1)
        prev = f
      }
      prev = 1
      for (let t = p.outMs; t < p.outMs + p.holdMs + p.backMs; t += 4) {
        const f = bumpProgress(t, p).fraction
        expect(f).toBeLessThanOrEqual(prev)
        expect(f).toBeGreaterThanOrEqual(0)
        prev = f
      }
    }
  })
  it('has no jump between consecutive 16 ms frames', () => {
    for (const gap of [0, 3, 15, 60]) {
      const p = bumpPlan(gap)
      let prev = 0
      for (let t = 0; t <= p.outMs + p.holdMs + p.backMs + 16; t += 16) {
        const f = bumpProgress(t, p).fraction
        // peak slope is 2x average on the out phase: <= 2 * 16 / 90 of the route
        expect(Math.abs(f - prev)).toBeLessThan(0.4)
        prev = f
      }
    }
  })
})

describe('launchPose', () => {
  const CELL = 10
  it('starts at rest', () => {
    expect(launchPose(0, CELL)).toEqual({ back: 0, travel: 0 })
    expect(launchPose(-5, CELL)).toEqual({ back: 0, travel: 0 })
  })
  it('pulls back by PULL_BACK_CELLS before it moves forward', () => {
    const end = launchPose(PULL_MS - 0.001, CELL)
    expect(end.travel).toBe(0)
    expect(end.back).toBeCloseTo(PULL_BACK_CELLS * CELL, 1)
    const mid = launchPose(PULL_MS / 2, CELL)
    expect(mid.back).toBeGreaterThan(0)
    expect(mid.back).toBeLessThan(PULL_BACK_CELLS * CELL)
  })
  it('only moves forward once launched', () => {
    let prev = -Infinity
    for (let t = PULL_MS; t <= 600; t += 4) {
      const p = launchPose(t, CELL)
      const pos = p.travel - p.back
      expect(pos).toBeGreaterThanOrEqual(prev)
      prev = pos
    }
  })
  it('is continuous across the pull-back / launch seam', () => {
    const a = launchPose(PULL_MS - 0.01, CELL)
    const b = launchPose(PULL_MS + 0.01, CELL)
    expect(Math.abs((a.travel - a.back) - (b.travel - b.back))).toBeLessThan(0.05)
  })
  it('settles at LAUNCH_MS_PER_CELL per cell', () => {
    const a = launchPose(PULL_MS + 400, CELL)
    const b = launchPose(PULL_MS + 500, CELL)
    expect((b.travel - a.travel) / 100).toBeCloseTo(CELL / LAUNCH_MS_PER_CELL, 5)
  })
  it('starts slower than its cruise speed (ease-in)', () => {
    const early = launchPose(PULL_MS + 20, CELL).travel
    expect(early).toBeLessThan((CELL / LAUNCH_MS_PER_CELL) * 20)
  })
})

describe('trailOpacity', () => {
  it('starts at 30% and is gone after the fade', () => {
    expect(trailOpacity(0)).toBe(TRAIL_OPACITY)
    expect(TRAIL_OPACITY).toBe(0.3)
    expect(trailOpacity(TRAIL_FADE_MS / 2)).toBeCloseTo(0.15)
    expect(trailOpacity(TRAIL_FADE_MS)).toBe(0)
    expect(trailOpacity(TRAIL_FADE_MS * 3)).toBe(0)
  })
})

describe('harmony streak', () => {
  it('fires on every 5th clear in a row', () => {
    const hits = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter(isHarmonyClear)
    expect(HARMONY_EVERY).toBe(5)
    expect(hits).toEqual([4, 9])
  })
  it('treats bad streaks as the first clear', () => {
    expect(isHarmonyClear(NaN)).toBe(false)
    expect(isHarmonyClear(-3)).toBe(false)
  })
  it('sits a fifth above the melodic note', () => {
    expect(harmonyNote(660)).toBe(990)
    expect(harmonyNote(523)).toBe(785)
  })
})

describe('lanePassed', () => {
  it('counts whole cells the head has crossed, capped at the route length', () => {
    expect(lanePassed(0, 10, 5)).toBe(0)
    expect(lanePassed(4, 10, 5)).toBe(0)
    expect(lanePassed(5, 10, 5)).toBe(1)
    expect(lanePassed(24, 10, 5)).toBe(2)
    expect(lanePassed(900, 10, 5)).toBe(5)
    expect(lanePassed(NaN, 10, 5)).toBe(0)
  })
})

describe('sparks', () => {
  it('fans spokes evenly around a direction', () => {
    const a = fanAngles(0, 3, 100)
    expect(a).toHaveLength(3)
    expect(a[1]).toBeCloseTo(0)
    expect(a[2] - a[1]).toBeCloseTo(a[1] - a[0])
    expect(fanAngles(1.2, 1, 90)).toEqual([1.2])
  })
  it('bursts into evenly spaced spokes', () => {
    const b = burstAngles(4)
    expect(b).toHaveLength(4)
    expect(b[1] - b[0]).toBeCloseTo(Math.PI / 2)
  })
  it('lays each spoke between the inner and outer radius', () => {
    const lines = sparkLines(10, 20, burstAngles(4, 0), 1, 3)
    expect(lines).toHaveLength(4)
    expect(lines[0]).toEqual({ x1: 11, y1: 20, x2: 13, y2: 20 })
    for (const l of lines) expect(Math.hypot(l.x2 - 10, l.y2 - 20)).toBeCloseTo(3, 1)
  })
})

describe('squash', () => {
  it('dips 6% along the travel axis and springs back to rest', () => {
    expect(SQUASH).toBe(0.06)
    const offsets = SQUASH_FRAMES.map((f) => f.offset)
    expect(offsets).toEqual([...offsets].sort((a, b) => a - b))
    expect(SQUASH_FRAMES[0].scale).toBe(1)
    expect(Math.min(...SQUASH_FRAMES.map((f) => f.scale))).toBeCloseTo(0.94)
    expect(SQUASH_FRAMES[SQUASH_FRAMES.length - 1]).toEqual({ offset: 1, scale: 1 })
  })
})

describe('launchTimeToTravel', () => {
  const CELL = 10
  it('inverts launchPose', () => {
    for (const d of [1, 5, 10, 33, 120]) {
      const t = launchTimeToTravel(d, CELL)
      expect(launchPose(t, CELL).travel).toBeCloseTo(d, 3)
    }
  })
  it('is the end of the pull-back at no distance', () => {
    expect(launchTimeToTravel(0, CELL)).toBe(PULL_MS)
  })
})
