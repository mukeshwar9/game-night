import { describe, it, expect } from 'vitest'
import {
  createRttEstimator, hostInputDelayMs, delaySteps, createDelayLine,
  latestInput, mergeTapInput, isInputStale, HOST_DELAY_CAP_MS, STALE_INPUT_MS,
  isFreshSnapshot, snapshotEverySteps, createSendClock, createSnapshotBuffer, createInputGate, histPercentile,
  createNetMeter, meterSnapshot, selectedPairTypes, deviceFamily, SEQ_RESET_GAP, MAX_EXTRAPOLATE_MS,
} from './netLogic'

describe('createRttEstimator', () => {
  it('is null until the first sample, which it adopts directly', () => {
    const r = createRttEstimator()
    expect(r.value()).toBeNull()
    expect(r.add(80)).toBe(80)
    expect(r.value()).toBe(80)
  })

  it('smooths rising samples with alpha 1/8', () => {
    const r = createRttEstimator()
    r.add(80)
    expect(r.add(160)).toBe(90)       // 80 + (160-80)/8
    expect(r.add(90)).toBe(90)
  })

  it('falls faster than it rises (alpha 1/4), shedding a one-off spike', () => {
    const r = createRttEstimator()
    r.add(200)                         // slow first echo
    expect(r.add(0)).toBe(150)         // 200 - 200/4
    for (let i = 0; i < 12; i++) r.add(4)
    expect(r.value()).toBeLessThan(10)
  })

  it('converges toward a new steady RTT', () => {
    const r = createRttEstimator()
    r.add(20)
    for (let i = 0; i < 60; i++) r.add(100)
    expect(r.value()).toBeGreaterThan(99)
  })

  it('ignores invalid and absurd samples', () => {
    const r = createRttEstimator()
    r.add(50)
    r.add(-5); r.add(NaN); r.add(Infinity); r.add(60_000)
    expect(r.value()).toBe(50)
  })

  it('reset forgets the estimate (new attempt = new path)', () => {
    const r = createRttEstimator()
    r.add(50)
    r.reset()
    expect(r.value()).toBeNull()
  })

  it('accepts custom alphas', () => {
    const r = createRttEstimator({ alpha: 0.5, alphaDown: 1 })
    r.add(0)
    expect(r.add(100)).toBe(50)
    expect(r.add(10)).toBe(10)
  })
})

describe('hostInputDelayMs', () => {
  it('is zero with no measurement', () => {
    expect(hostInputDelayMs(null)).toBe(0)
    expect(hostInputDelayMs(undefined)).toBe(0)
    expect(hostInputDelayMs(0)).toBe(0)
    expect(hostInputDelayMs(NaN)).toBe(0)
  })

  it('is half the RTT', () => {
    expect(hostInputDelayMs(40)).toBe(20)
    expect(hostInputDelayMs(100)).toBe(50)
  })

  it('is capped', () => {
    expect(hostInputDelayMs(400)).toBe(HOST_DELAY_CAP_MS)
    expect(hostInputDelayMs(400, 30)).toBe(30)
  })
})

describe('delaySteps', () => {
  it('rounds to whole fixed steps', () => {
    expect(delaySteps(0, 1 / 120)).toBe(0)
    expect(delaySteps(25, 1 / 120)).toBe(3)       // 25 / 8.33
    expect(delaySteps(60, 1 / 120)).toBe(7)
  })

  it('guards bad inputs', () => {
    expect(delaySteps(-10, 1 / 120)).toBe(0)
    expect(delaySteps(30, 0)).toBe(0)
    expect(delaySteps(NaN, 1 / 120)).toBe(0)
  })
})

describe('merge helpers', () => {
  it('latestInput prefers the newer non-null sample', () => {
    expect(latestInput(1, -1)).toBe(-1)
    expect(latestInput(1, null)).toBe(1)
    expect(latestInput(1, undefined)).toBe(1)
  })

  it('mergeTapInput sums presses and never loses a tap', () => {
    expect(mergeTapInput({ press: 1 }, { press: 2 })).toEqual({ press: 3 })
    expect(mergeTapInput({ press: 1 }, null)).toEqual({ press: 1 })
    expect(mergeTapInput(null, { press: 1 })).toEqual({ press: 1 })
    expect(mergeTapInput('up', 'left')).toBe('left')
  })
})

describe('createDelayLine', () => {
  const feed = (line, inputs, target) => inputs.map(i => line.push(i, target))

  it('is a pass-through at zero delay', () => {
    const line = createDelayLine()
    expect(feed(line, [1, 2, 3], 0)).toEqual([1, 2, 3])
    expect(line.size()).toBe(0)
  })

  it('delays by exactly targetSteps once filled (latched holds the last value)', () => {
    const line = createDelayLine({ latched: true })
    expect(feed(line, ['a', 'b', 'c', 'd', 'e'], 2)).toEqual([null, null, 'a', 'b', 'c'])
    expect(line.size()).toBe(2)
  })

  it('while growing, latched lines repeat the last released value', () => {
    const line = createDelayLine({ latched: true })
    feed(line, [1, 2], 0)                           // released 1, 2
    expect(feed(line, [3, 4, 5], 2)).toEqual([2, 2, 3])
  })

  it('while growing, tap lines release nothing (never apply a tap twice)', () => {
    const line = createDelayLine({ latched: false, merge: mergeTapInput })
    feed(line, [{ press: 1 }], 0)
    expect(feed(line, [{ press: 0 }, { press: 0 }, { press: 0 }], 2)).toEqual([null, null, { press: 0 }])
  })

  it('shrinks one step per push, merging instead of dropping', () => {
    const line = createDelayLine({ latched: false, merge: mergeTapInput })
    feed(line, [{ press: 1 }, { press: 1 }, { press: 1 }], 3)   // all held
    expect(line.size()).toBe(3)
    const out = feed(line, [{ press: 0 }, { press: 0 }, { press: 0 }], 0)
    expect(line.size()).toBe(0)
    const total = out.reduce((n, i) => n + (i?.press || 0), 0)
    expect(total).toBe(3)                          // every tap survives the shrink
  })

  it('conserves every tap across arbitrary target changes', () => {
    const line = createDelayLine({ latched: false, merge: mergeTapInput })
    const targets = [0, 3, 3, 7, 7, 7, 2, 0, 5, 5, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    let pushed = 0, released = 0
    targets.forEach((t, i) => {
      const p = i % 3 === 0 ? 1 : 0
      pushed += p
      released += line.push({ press: p }, t)?.press || 0
    })
    expect(released).toBe(pushed)
  })

  it('custom merge + hold keep an edge-triggered flag exactly once', () => {
    // Space Duel: { turn, fire } where fire is a one-frame edge.
    const line = createDelayLine({
      merge: (a, b) => ({ ...b, fire: a?.fire || b?.fire ? 1 : 0 }),
      hold: (last) => (last ? { ...last, fire: 0 } : null),
    })
    const out = []
    out.push(line.push({ turn: 1, fire: 1 }, 0))      // released at once
    out.push(line.push({ turn: 1, fire: 0 }, 2))      // growing: hold, fire cleared
    out.push(line.push({ turn: 1, fire: 1 }, 2))      // growing: hold
    out.push(line.push({ turn: 0, fire: 0 }, 0))      // shrinking: merges the pending fire
    out.push(line.push({ turn: 0, fire: 0 }, 0))
    const fired = out.reduce((n, i) => n + (i?.fire || 0), 0)
    expect(fired).toBe(2)
    expect(out[1]).toEqual({ turn: 1, fire: 0 })
    expect(line.size()).toBe(0)
  })

  it('reset empties the line', () => {
    const line = createDelayLine()
    feed(line, [1, 2, 3], 5)
    line.reset()
    expect(line.size()).toBe(0)
    expect(line.push(9, 0)).toBe(9)
  })

  it('clamps negative / fractional targets', () => {
    const line = createDelayLine()
    expect(line.push(1, -3)).toBe(1)
    expect(line.push(2, 0.7)).toBe(2)
  })
})

describe('isInputStale', () => {
  it('treats never-received input as stale', () => {
    expect(isInputStale(0, 1000)).toBe(true)
  })

  it('expires after STALE_INPUT_MS', () => {
    expect(isInputStale(1000, 1000 + STALE_INPUT_MS)).toBe(false)
    expect(isInputStale(1000, 1000 + STALE_INPUT_MS + 1)).toBe(true)
  })

  it('accepts a custom window', () => {
    expect(isInputStale(1000, 1100, 50)).toBe(true)
  })
})

describe('isFreshSnapshot', () => {
  it('applies newer snapshots and drops older or repeated ones', () => {
    expect(isFreshSnapshot(5, 4)).toBe(true)
    expect(isFreshSnapshot(4, 5)).toBe(false)
    expect(isFreshSnapshot(5, 5)).toBe(false)
  })

  it('accepts anything without a sequence number (an older host) and the first snapshot', () => {
    expect(isFreshSnapshot(undefined, 9)).toBe(true)
    expect(isFreshSnapshot(0, null)).toBe(true)
  })

  it('treats a far smaller number as a restarted stream, not a stale frame', () => {
    expect(isFreshSnapshot(0, SEQ_RESET_GAP + 1)).toBe(true)
    expect(isFreshSnapshot(0, SEQ_RESET_GAP)).toBe(false)
  })
})

describe('snapshotEverySteps', () => {
  it('turns a 33 ms cadence into 4 sim steps at 120 Hz (30 snapshots a second)', () => {
    expect(snapshotEverySteps(33, 1 / 120)).toBe(4)
    expect(snapshotEverySteps(16, 1 / 120)).toBe(2)
  })

  it('never goes below one step', () => {
    expect(snapshotEverySteps(1, 1 / 120)).toBe(1)
    expect(snapshotEverySteps(0, 1 / 120)).toBe(1)
  })
})

describe('createSnapshotBuffer', () => {
  // Host sends every 33 ms of sim time; each arrives 40 ms later on the guest's clock.
  const feed = (buf, n, { jitter = () => 0, start = 0 } = {}) => {
    for (let i = 0; i < n; i++) buf.push({ i }, start + i * 33, 1000 + start + i * 33 + 40 + jitter(i))
  }

  it('is empty until the first snapshot', () => {
    expect(createSnapshotBuffer().sample(1000)).toBeNull()
  })

  it('draws delayMs behind the stream, between the two bracketing snapshots', () => {
    const buf = createSnapshotBuffer({ delayMs: 50 })
    feed(buf, 10)
    // Snapshot 9 (st 297) arrived at 1337. Drawing at 1337 means st 297 - 50 = 247: between 7 (231) and 8 (264).
    const s = buf.sample(1337)
    expect(s.a).toEqual({ i: 7 })
    expect(s.b).toEqual({ i: 8 })
    expect(s.t).toBeCloseTo((247 - 231) / 33, 5)
    expect(s.ageMs).toBe(0)
  })

  it('anchors on the fastest arrival, so a late snapshot does not push the view back', () => {
    const buf = createSnapshotBuffer({ delayMs: 50 })
    feed(buf, 10, { jitter: (i) => (i % 2 ? 30 : 0) })
    const s = buf.sample(1337)
    expect(s.a).toEqual({ i: 7 })
  })

  it('extrapolates past the newest snapshot only briefly, then holds', () => {
    const buf = createSnapshotBuffer({ delayMs: 50 })
    feed(buf, 4)                                   // newest st 99, arrived 1139
    expect(buf.sample(1139 + 50 + 30)).toMatchObject({ a: { i: 3 }, ageMs: 30 })
    expect(buf.sample(1139 + 50 + 1000)).toMatchObject({ a: { i: 3 }, ageMs: MAX_EXTRAPOLATE_MS })
  })

  it('ignores stale and repeated snapshots', () => {
    const buf = createSnapshotBuffer()
    feed(buf, 3)
    expect(buf.push({ i: 'old' }, 33, 2000)).toBe(false)
    expect(buf.push({ i: 'dup' }, 66, 2000)).toBe(false)
    expect(buf.size()).toBe(3)
  })

  it('re-anchors after a pause (the host clock froze while ours ran on)', () => {
    const buf = createSnapshotBuffer({ delayMs: 50 })
    feed(buf, 5)                                   // st 0..132, arrived 1040..1172
    buf.push({ i: 'after' }, 165, 5000)            // 4 s pause, then the stream resumes
    buf.push({ i: 'next' }, 198, 5033)
    expect(buf.size()).toBe(2)                     // nothing from before the pause is blended in
    expect(buf.sample(5033)).toMatchObject({ a: { i: 'after' }, t: 0, ageMs: 0 })
    const s = buf.sample(5033 + 20)
    expect(s.a).toEqual({ i: 'after' })
    expect(s.b).toEqual({ i: 'next' })
  })

  it('starts over when a new stream begins far behind the old one', () => {
    const buf = createSnapshotBuffer()
    feed(buf, 5, { start: 10_000 })
    expect(buf.push({ i: 'new' }, 0, 20_000)).toBe(true)
    expect(buf.size()).toBe(1)
  })
})

describe('createInputGate', () => {
  it('sends a changed payload at once and holds an unchanged one', () => {
    const g = createInputGate({ keepaliveMs: 100 })
    expect(g.next({ x: 1 }, 0)).toEqual({ x: 1 })
    expect(g.next({ x: 1 }, 16)).toBeNull()
    expect(g.next({ x: 2 }, 32)).toEqual({ x: 2 })
  })

  it('repeats an unchanged payload as a keepalive, well inside the host stale-input window', () => {
    const g = createInputGate({ keepaliveMs: 100 })
    g.next({ x: 1 }, 0)
    expect(g.next({ x: 1 }, 99)).toBeNull()
    expect(g.next({ x: 1 }, 100)).toEqual({ x: 1 })
    expect(100).toBeLessThan(STALE_INPUT_MS)
  })

  it('never sends null', () => {
    expect(createInputGate().next(null, 0)).toBeNull()
  })
})

describe('histPercentile', () => {
  it('reads percentiles from a 1 ms histogram', () => {
    const h = new Uint32Array(10)
    h[2] = 50; h[5] = 45; h[9] = 5
    expect(histPercentile(h, 100, 0.5)).toBe(2)
    expect(histPercentile(h, 100, 0.95)).toBe(5)
    expect(histPercentile(h, 100, 0.99)).toBe(9)
    expect(histPercentile(h, 0, 0.5)).toBeNull()
  })
})

describe('createNetMeter', () => {
  it('summarises frame rate, snapshot gaps, reorders and long tasks', () => {
    const m = createNetMeter()
    for (let i = 0; i < 95; i++) m.frame(16.7)
    for (let i = 0; i < 5; i++) m.frame(50)
    m.frame(5000)                                  // a backgrounded tab: left out
    let at = 0
    for (let i = 0; i < 20; i++) { at += i === 10 ? 120 : 33; m.snapshot(at) }
    m.reorder(); m.reorder()
    m.longTask()
    const s = m.summary()
    expect(s.frames).toBe(100)
    expect(s.fps_p50).toBe(59)                     // 1000 / 17
    expect(s.fps_p5).toBe(59)
    expect(s.gap_p50_ms).toBe(33)
    expect(s.snaps).toBe(19)
    expect(s.reorders).toBe(2)
    expect(s.long_tasks).toBe(1)
    expect(s.play_s).toBe(2)
  })

  it('does not count the time across a pause as a snapshot gap', () => {
    const m = createNetMeter()
    m.snapshot(0); m.snapshot(33)
    m.pause()
    m.snapshot(9000); m.snapshot(9033)
    expect(m.summary().gap_p95_ms).toBe(33)
  })

  it('reports null rates before any frame', () => {
    expect(createNetMeter().summary()).toMatchObject({ fps_p50: null, fps_p5: null, gap_p95_ms: null })
  })
})

describe('selectedPairTypes', () => {
  const stats = (pair, local, remote, extra = []) => [
    { id: 'T1', type: 'transport', selectedCandidatePairId: 'P1' },
    { id: 'P1', type: 'candidate-pair', state: 'succeeded', localCandidateId: 'L1', remoteCandidateId: 'R1', ...pair },
    { id: 'L1', type: 'local-candidate', candidateType: local },
    { id: 'R1', type: 'remote-candidate', candidateType: remote },
    ...extra,
  ]

  it('reads the transport-selected pair and reports the most indirect side as the path', () => {
    expect(selectedPairTypes(stats({}, 'host', 'host'))).toEqual({ local: 'host', remote: 'host', path: 'host' })
    expect(selectedPairTypes(stats({}, 'srflx', 'host'))).toEqual({ local: 'srflx', remote: 'host', path: 'srflx' })
    expect(selectedPairTypes(stats({}, 'host', 'relay'))).toEqual({ local: 'host', remote: 'relay', path: 'relay' })
    expect(selectedPairTypes(stats({}, 'prflx', 'host')).path).toBe('srflx')
  })

  it('falls back to a succeeded, nominated pair when the transport names none (Firefox)', () => {
    const s = stats({ nominated: true }, 'relay', 'srflx').filter((r) => r.type !== 'transport')
    expect(selectedPairTypes(s)).toEqual({ local: 'relay', remote: 'srflx', path: 'relay' })
  })

  it('is null before any pair is selected', () => {
    expect(selectedPairTypes([{ id: 'P1', type: 'candidate-pair', state: 'in-progress' }])).toBeNull()
  })
})

describe('deviceFamily', () => {
  it('names the browser and OS family only', () => {
    expect(deviceFamily('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'))
      .toEqual({ browser: 'safari', os: 'ios' })
    expect(deviceFamily('Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'))
      .toEqual({ browser: 'chrome', os: 'android' })
    expect(deviceFamily('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1'))
      .toEqual({ browser: 'chrome', os: 'ios' })
    expect(deviceFamily('Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0 Mobile Safari/537.36'))
      .toEqual({ browser: 'samsung', os: 'android' })
    expect(deviceFamily('Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0'))
      .toEqual({ browser: 'firefox', os: 'windows' })
    expect(deviceFamily('')).toEqual({ browser: 'other', os: 'other' })
  })
})

describe('createSendClock', () => {
  const run = (stepsPerFrame, every = 4) => {
    const c = createSendClock(every)
    let sends = 0
    for (const n of stepsPerFrame) {
      for (let i = 0; i < n; i++) c.step()
      if (c.take()) sends++
    }
    return sends
  }

  it('sends on the first frame, then once per `every` steps', () => {
    expect(run([2, 2, 2, 2, 2, 2])).toBe(3)      // frames 1, 3, 5
  })

  it('holds the average rate when frames carry an uneven number of steps', () => {
    // 60 Hz display, 120 Hz sim with jitter: 1-3 steps a frame, 240 steps in all.
    const frames = Array.from({ length: 120 }, (_, i) => [2, 1, 3, 2][i % 4])
    expect(run(frames)).toBe(60)                   // 240 / 4: no sends lost to the jitter
  })

  it('sends every frame when frames are slower than the cadence, never in bursts', () => {
    expect(run(Array(20).fill(6))).toBe(20)
    const c = createSendClock(4)
    for (let i = 0; i < 40; i++) c.step()          // a long stall
    expect(c.take()).toBe(true)
    expect(c.take()).toBe(false)                   // only one owed after it
  })
})

describe('the lag report of a round that waits for a touch', () => {
  it('leaves the wait and the countdown out of the snapshot gaps', () => {
    const meter = createNetMeter()
    meterSnapshot(meter, { q: 0, w: [0, 0], c: 0 }, 0, true)
    meterSnapshot(meter, { q: 1, w: [1, 0], c: 0 }, 100, true)
    meterSnapshot(meter, { q: 2, w: null, c: 2 }, 200, true)
    meterSnapshot(meter, { q: 3, w: null, c: 1 }, 1200, true)
    expect(meter.summary().snaps).toBe(0)
    meterSnapshot(meter, { q: 4 }, 2200, true)
    meterSnapshot(meter, { q: 5 }, 2233, true)
    // Only the 33 ms between the two played snapshots counts.
    expect(meter.summary().snaps).toBe(1)
    expect(meter.summary().gap_p95_ms).toBeLessThan(50)
  })
  it('keeps every gap of a game that never waits, whatever its w and c mean', () => {
    const meter = createNetMeter()
    // Bonk Buggies and Sticky Fingers send w: -1 until someone wins; Quiver numbers its wheel in w.
    meterSnapshot(meter, { q: 0, w: -1 }, 0, false)
    meterSnapshot(meter, { q: 1, w: -1 }, 33, false)
    meterSnapshot(meter, { q: 2, w: 2, c: 7 }, 66, false)
    expect(meter.summary().snaps).toBe(2)
  })
})
