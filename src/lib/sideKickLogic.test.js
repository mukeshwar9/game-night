import { describe, it, expect } from 'vitest'
import {
  SEG, MAXSPD, LANEX, DT, PIPS, KICK_T, KICK_CD, KICK_BUFFER, STRAIN_HIT, STRAIN_MISS, SHIELD, DOWN_T, DOWN_T_BEHIND,
  REMOUNT_SPD, REMOUNT_SPD_BEHIND, CATCHUP_MAX, SAME_ATTACKER_GUARD, OIL_T, OIL_TOP, BOOST_TOP, BOOST_SECS, BOOST_MIN, BOOST_START,
  CAR_HIT_X, NEAR_MISS_X, NEAR_MISS_FILL, SLIP_Z_MIN, SLIP_Z_MAX, SLIP_FILL, SLIPSTREAM_AFTER, inWake, tryBoost, RACE_END_AFTER_FIRST, RACE_MAX, CUP_POINTS,
  TRACKS, TRACK_IDS, TRACK_ORDER, DUST_TRACK_ORDER, buildTrack, roadSeg, trackForRace, createWorld, step, tryKick, kickTarget, inReach,
  applyHit, receiveKick, knockOff, raceShouldEnd, standings, placeOf, cupAward, encodeRider, decodeRider,
  applyGhost, GHOST_DELAY_MS, GHOST_EXTRAP_MS, createGhostNet, pushGhostSample, sampleGhost, trackArrivals, promoteBot, demoteBot, kickKey, parseKick, raceEntry, raceIsDone, normalizeStats, formatRaceTime,
  getDifficulty, DIFFICULTY_IDS, isBotId, rosterOf, raceDecided, raceCanEnd, changedFields, decorateRound, gridFor, trackLength, normalizeGrid, roundTrack,
} from './sideKickLogic'

const four = (over = {}) => [
  { id: 'a', name: 'AAA', ...over.a },
  { id: 'b', name: 'BBB', bot: true, ...over.b },
  { id: 'c', name: 'CCC', bot: true, ...over.c },
  { id: 'd', name: 'DDD', bot: true, ...over.d },
]
// An empty straight road with no cars: a test controls every contact.
function lab(riders = four(), opts = {}) {
  const w = createWorld({ riders, phase: 'race', ...opts })
  w.cars = []
  w.track.cars = []
  for (const r of w.riders) { r.speed = MAXSPD * 0.8 }
  return w
}
const run = (w, secs, inputs = {}) => {
  const out = []
  for (let i = 0; i < Math.round(secs / DT); i++) {
    step(w, inputs, DT)
    out.push(...w.events)
    w.events.length = 0
  }
  return out
}
// Park every rider far apart so bots do not interfere, then place two side by side.
const isolate = (w, keep) => {
  w.riders.forEach((r, i) => { if (!keep.includes(i)) { r.z = 1e6 + i * 1e5; r.bot = false; r.done = false } })
}

describe('tracks', () => {
  it('builds every track the same way for the same seed', () => {
    for (const id of TRACK_IDS) {
      const a = buildTrack(7, id)
      const b = buildTrack(7, id)
      expect(a.segs.length).toBe(b.segs.length)
      expect(a.finish).toBe((a.segs.length - 220) * SEG)
      expect(JSON.stringify(a.cars)).toBe(JSON.stringify(b.cars))
      expect(a.segs[500].curve).toBe(b.segs[500].curve)
      expect(a.segs[500].y2).toBe(b.segs[500].y2)
    }
  })
  it('puts the finish gate on a segment boundary with road beyond it', () => {
    for (const id of TRACK_IDS) {
      const t = buildTrack(3, id)
      expect(t.finish % SEG).toBe(0)
      expect(t.segs.length * SEG).toBeGreaterThan(t.finish + 200 * SEG - 1)
      expect(t.segs[t.finish / SEG].spr.some((s) => s.k === 'gate')).toBe(true)
    }
  })
  // Same bug report as the finished rider in sideKickRender.test.js: the road used to have a last segment.
  it('goes on past the last built segment, level, straight and clear of anything to hit, with scenery beside it', () => {
    for (const id of [...TRACK_IDS, ...DUST_TRACK_ORDER]) {
      const t = buildTrack(11, id)
      const n = t.segs.length
      const end = t.segs[n - 1]
      expect(roadSeg(t, n - 1)).toBe(end)
      let roadside = 0
      for (let i = n; i < n + 600; i++) {
        const s = roadSeg(t, i)
        expect([s.z, s.y1, s.y2, s.curve]).toEqual([i * SEG, end.y2, end.y2, 0])
        for (const q of s.spr) expect(Math.abs(q.x)).toBeGreaterThan(1)
        roadside += s.spr.length
      }
      expect(roadside).toBeGreaterThan(100)
    }
  })
  it('keeps the named roads in a sensible length band and the random road close to them', () => {
    const len = (id, seed = 5) => buildTrack(seed, id).finish / SEG
    for (const id of TRACK_ORDER) { expect(len(id)).toBeGreaterThan(2200); expect(len(id)).toBeLessThan(3200) }
    for (let seed = 1; seed <= 12; seed++) { expect(len('random', seed)).toBeGreaterThan(2500); expect(len('random', seed)).toBeLessThan(3300) }
  })
  it('seeds a different random road per seed', () => {
    expect(buildTrack(1, 'random').finish).not.toBe(buildTrack(2, 'random').finish)
  })
  it('has no car in the first 90 segments and no car past the finish run-up', () => {
    const t = buildTrack(9, 'rush')
    expect(t.cars.length).toBeGreaterThan(30)
    for (const c of t.cars) { expect(c.z0).toBeGreaterThanOrEqual(90 * SEG); expect(c.z0).toBeLessThan(t.finish - 60 * SEG) }
    for (const c of t.cars) expect(LANEX).toContain(c.x)
  })
  it('names a track for each race of the cup in turn', () => {
    expect([0, 1, 2, 3, 4].map(trackForRace)).toEqual(['meadow', 'pass', 'rush', 'meadow', 'pass'])
    expect(trackForRace(-1)).toBe('rush')
    for (const id of TRACK_ORDER) expect(TRACKS[id]).toBeTruthy()
  })
})

describe('createWorld', () => {
  it('seats the player last on the grid and the bots ahead, with difficulty tuning on the bots only', () => {
    const w = createWorld({ riders: four(), difficulty: 'hard' })
    expect(w.riders).toHaveLength(4)
    expect(w.riders[0].z).toBeLessThan(w.riders[1].z)
    expect(w.riders[0].base).toBe(1)
    expect(w.riders[1].base).toBe(getDifficulty('hard').base[0])
    expect(w.phase).toBe('count')
    expect(w.riders.every((r) => r.pips === PIPS && r.state === 'ride')).toBe(true)
  })
  it('puts last place in front when a grid order is given', () => {
    const w = createWorld({ riders: four(), gridBackToFront: [2, 0, 3, 1] })
    expect(w.riders[2].z).toBeLessThan(w.riders[0].z)
    expect(w.riders[1].z).toBeGreaterThan(w.riders[3].z)
  })
  it('caps the field at four riders and knows every difficulty', () => {
    const w = createWorld({ riders: [...four(), { id: 'e' }] })
    expect(w.riders).toHaveLength(4)
    for (const id of DIFFICULTY_IDS) expect(getDifficulty(id).base).toHaveLength(4)
    expect(getDifficulty('nonsense')).toBe(getDifficulty('normal'))
  })
})

describe('the race clock', () => {
  it('counts down and then says go', () => {
    const w = createWorld({ riders: four() })
    const ev = run(w, 3.5)
    expect(w.phase).toBe('race')
    expect(ev.filter((e) => e.t === 'go')).toHaveLength(1)
  })
  it('lets the shared clock set the time so traffic agrees across phones', () => {
    const w = lab()
    w.cars = [{ z0: 5000, z: 0, x: 0.25, spd: 1000, col: 0, van: false }]
    step(w, {}, DT, 10)
    expect(w.t).toBe(10)
    expect(w.cars[0].z).toBe(5000 + 1000 * 10)
  })
})

describe('riding', () => {
  it('accelerates to top speed and steers', () => {
    const w = lab()
    isolate(w, [0])
    w.track.segs.forEach((q) => { q.curve = 0 })
    w.riders[0].speed = 0
    run(w, 8)
    expect(w.riders[0].speed).toBeGreaterThan(MAXSPD * 0.95)
    run(w, 0.6, { 0: { steer: 1 } })
    expect(w.riders[0].x).toBeGreaterThan(0.3)
  })
  it('caps speed off the tarmac', () => {
    const w = lab()
    isolate(w, [0])
    w.riders[0].x = 1.4
    run(w, 4)
    expect(w.riders[0].speed).toBeLessThanOrEqual(MAXSPD * 0.42 + 1)
  })
  it('slows a rider on oil for a short time without losing a pip', () => {
    const w = lab()
    isolate(w, [0])
    w.track.segs.forEach((q) => { q.curve = 0 })
    const r = w.riders[0]
    r.base = 0.9; r.speed = MAXSPD * 0.9
    r.x = 0.25; r.z = 150 * SEG - 40
    w.track.segs[150].spr.push({ k: 'oil', x: 0.25 })
    const ev = run(w, 0.1)
    expect(ev.some((e) => e.t === 'oil')).toBe(true)
    expect(r.pips).toBe(PIPS)
    expect(r.state).toBe('ride')
    expect(r.oil).toBeGreaterThan(0)
    run(w, 1)
    expect(r.speed).toBeLessThan(MAXSPD * 0.9 * (OIL_TOP + 0.1))
    run(w, OIL_T + 0.1)
    expect(r.oil).toBe(0)
    run(w, 6)
    expect(r.speed).toBeGreaterThan(MAXSPD * 0.85)
  })
  it('makes the bike wander on oil, and bots get the same slick', () => {
    const w = lab()
    isolate(w, [0, 1])
    w.track.segs.forEach((q) => { q.curve = 0 })
    for (const i of [0, 1]) { w.riders[i].x = i ? -0.25 : 0.25; w.riders[i].z = 150 * SEG - 40 }
    w.riders[1].bot = true; w.riders[1].tx = -0.25
    w.track.segs[150].spr.push({ k: 'oil', x: 0.25 }, { k: 'oil', x: -0.25 })
    let lo = 1; let hi = -1
    for (let i = 0; i < 60; i++) { step(w, {}, DT); lo = Math.min(lo, w.riders[0].lean); hi = Math.max(hi, w.riders[0].lean) }
    expect(hi - lo).toBeGreaterThan(0.2)
    expect(w.riders[1].oil).toBeGreaterThan(0)
  })
  it('a shielded rider rolls over oil untouched', () => {
    const w = lab()
    isolate(w, [0])
    const r = w.riders[0]
    r.x = 0.25; r.z = 150 * SEG - 40; r.shield = 1
    w.track.segs[150].spr.push({ k: 'oil', x: 0.25 })
    run(w, 0.3)
    expect(r.oil).toBe(0)
  })
  it('knocks a rider off on any car, then remounts shielded with full pips', () => {
    const w = lab()
    isolate(w, [0])
    const r = w.riders[0]
    r.z = 20000; r.x = 0.25
    w.cars = [{ z0: 20000, z: 20000, x: 0.25, spd: 0, col: 0, van: false }]
    const ev = run(w, 0.1)
    expect(ev.some((e) => e.t === 'down' && e.why === 'car')).toBe(true)
    run(w, DOWN_T + 0.2)
    expect(r.state).toBe('ride')
    expect(r.shield).toBeGreaterThan(0)
    expect(r.pips).toBe(PIPS)
  })
  it('a shielded rider ignores traffic', () => {
    const w = lab()
    isolate(w, [0])
    const r = w.riders[0]
    r.z = 20000; r.x = 0.25; r.shield = SHIELD
    w.cars = [{ z0: 20000, z: 20000, x: 0.25, spd: 0, col: 0, van: false }]
    const ev = run(w, 0.1)
    expect(ev.some((e) => e.t === 'down')).toBe(false)
  })
})

describe('kicking', () => {
  const pair = (dx = 0.3, dz = 0) => {
    const w = lab()
    isolate(w, [0, 1])
    w.riders[0].z = 30000; w.riders[0].x = 0
    w.riders[1].z = 30000 + dz; w.riders[1].x = dx
    w.riders[1].bot = false
    return w
  }
  it('reaches one lane to the side and about a bike length fore and aft', () => {
    const w = pair(0.3, 100)
    expect(inReach(w.riders[0], w.riders[1], 1)).toBe(true)
    expect(inReach(w.riders[0], w.riders[1], -1)).toBe(false)
    w.riders[1].x = 0.5
    expect(inReach(w.riders[0], w.riders[1], 1)).toBe(false)
    w.riders[1].x = 0.3; w.riders[1].z = 30000 + 400
    expect(inReach(w.riders[0], w.riders[1], 1)).toBe(false)
    expect(kickTarget(w, w.riders[0], 1)).toBe(null)
  })
  it('lands a kick on one frame after the wind-up: shove, stagger, one pip, slower', () => {
    const w = pair()
    const before = w.riders[1].speed
    const ev = run(w, 0.6, { 0: { kick: 1 } })
    const hit = ev.find((e) => e.t === 'hit')
    expect(hit).toMatchObject({ by: 0, to: 1, side: 1 })
    expect(w.riders[1].pips).toBe(PIPS - 1)
    expect(w.riders[1].speed).toBeLessThan(before)
    expect(w.riders[0].hits).toBe(1)
  })
  it('a miss costs a little speed and more balance than a hit', () => {
    const w = pair(0.9)
    const ev = run(w, 0.6, { 0: { kick: 1 } })
    expect(ev.some((e) => e.t === 'miss')).toBe(true)
    expect(w.riders[0].strain).toBeGreaterThan(0)
    expect(STRAIN_MISS).toBeGreaterThan(STRAIN_HIT)
  })
  it('refuses a second kick during the cooldown but buffers a press made just before it ends', () => {
    const w = pair(0.9)
    const r = w.riders[0]
    expect(tryKick(w, r, 1)).toBe(true)
    expect(tryKick(w, r, 1)).toBe(false)
    expect(r.kickCount).toBe(1)
    // Press with 0.1 s of cooldown left: it must still go out.
    run(w, KICK_CD - 0.1)
    const swings0 = r.kickCount
    step(w, { 0: { kick: -1 } }, DT)
    expect(r.kickCount).toBe(swings0)
    run(w, KICK_BUFFER + 0.05)
    expect(r.kickCount).toBe(swings0 + 1)
    expect(r.kickSide).toBe(-1)
  })
  it('a press far inside the cooldown is dropped', () => {
    const w = pair(0.9)
    const r = w.riders[0]
    tryKick(w, r, 1)
    step(w, { 0: { kick: 1 } }, DT)
    run(w, 0.3)
    expect(r.kickCount).toBe(1)
  })
  it('three kicks unseat a rider, and the fall is marked as a kick', () => {
    const w = pair()
    const v = w.riders[1]
    for (let n = 0; n < PIPS; n++) {
      v.sinceHit = 0
      applyHit(w, v, w.riders[0], 1)
      v.hitGuard = 0
    }
    expect(v.state).toBe('down')
    expect(v.lastDownBy).toBe(0)
    expect(w.events.some((e) => e.t === 'down' && e.why === 'kick' && e.by === 0)).toBe(true)
  })
  it('the same attacker cannot take two pips inside a second', () => {
    const w = pair()
    const v = w.riders[1]
    applyHit(w, v, w.riders[0], 1)
    applyHit(w, v, w.riders[0], 1)
    expect(v.pips).toBe(PIPS - 1)
    expect(w.events.filter((e) => e.t === 'hit')[1].soft).toBe(true)
    run(w, SAME_ATTACKER_GUARD + 0.1)
    applyHit(w, v, w.riders[0], 1)
    expect(v.pips).toBe(PIPS - 2)
  })
  it('a different attacker is not guarded', () => {
    const w = pair()
    const v = w.riders[1]
    applyHit(w, v, w.riders[0], 1)
    applyHit(w, v, w.riders[2], 1)
    expect(v.pips).toBe(PIPS - 2)
  })
  it('too many kicks in a row throw the kicker off (four hits are safe, the fifth is not)', () => {
    const w = pair()
    const a = w.riders[0]
    let falls = 0
    for (let n = 1; n <= 6 && a.state === 'ride'; n++) {
      a.x = 0; a.vx = 0; w.riders[1].x = 0.3; w.riders[1].z = a.z; w.riders[1].speed = a.speed; w.riders[1].pips = PIPS; w.riders[1].state = 'ride'; w.riders[1].shield = 0; w.riders[1].hitGuard = 0
      run(w, KICK_CD + 0.05, { 0: { kick: 1 } })
      if (a.state === 'down') falls = n
    }
    expect(falls).toBe(5)
  })
  it('strain drains when you stop kicking', () => {
    const w = pair()
    const a = w.riders[0]
    a.strain = 0.8; a.strainT = 0
    run(w, 4.5)
    expect(a.strain).toBe(0)
  })
  it('a shielded or fallen rider cannot be kicked', () => {
    const w = pair()
    w.riders[1].shield = 1
    expect(inReach(w.riders[0], w.riders[1], 1)).toBe(false)
    w.riders[1].shield = 0; w.riders[1].state = 'down'
    expect(inReach(w.riders[0], w.riders[1], 1)).toBe(false)
  })
})

describe('kicks over the network', () => {
  const setup = () => {
    const w = lab(four({ b: { bot: false }, c: { local: false }, d: { local: false } }))
    isolate(w, [0, 1])
    w.riders[0].z = 40000; w.riders[0].x = 0; w.riders[0].speed = 0
    w.riders[1].z = 40000; w.riders[1].x = 0.3
    w.riders[1].local = false
    return w
  }
  it('sends the kick to the victim instead of judging it, and shows the blow now', () => {
    const w = setup()
    const ev = run(w, 0.6, { 0: { kick: 1 } })
    expect(ev.find((e) => e.t === 'send')).toMatchObject({ kind: 'kick', by: 0, to: 1, side: 1 })
    expect(ev.find((e) => e.t === 'hit')).toMatchObject({ ghost: true })
    expect(w.riders[1].pips).toBe(PIPS) // the ghost's real cost is decided on its own phone
  })
  it('applies a received kick on the local victim', () => {
    const w = lab()
    isolate(w, [0, 1])
    w.riders[0].z = 40000; w.riders[0].x = 0.3
    w.riders[1].z = 40000; w.riders[1].x = 0
    w.riders[1].local = false
    expect(receiveKick(w, 0, 1, -1)).toBe(true)
    expect(w.riders[0].pips).toBe(PIPS - 1)
    expect(w.riders[0].stag).toBeGreaterThan(0)
  })
  it('drops a kick that arrives during the remount shield, and tells the kicker', () => {
    const w = lab()
    isolate(w, [0, 1])
    w.riders[0].z = 40000; w.riders[1].z = 40000; w.riders[1].x = -0.3; w.riders[1].local = false
    w.riders[0].shield = 1
    expect(receiveKick(w, 0, 1, -1)).toBe(false)
    expect(w.riders[0].pips).toBe(PIPS)
    expect(w.events.some((e) => e.t === 'clang')).toBe(true)
  })
  it('drops a forged kick from a rider nowhere near, a bad side, or aimed at a ghost', () => {
    const w = lab()
    isolate(w, [0, 1])
    w.riders[0].z = 40000; w.riders[1].z = 90000; w.riders[1].local = false
    expect(receiveKick(w, 0, 1, 1)).toBe(false)
    w.riders[1].z = 40000
    expect(receiveKick(w, 0, 1, 5)).toBe(false)
    expect(receiveKick(w, 1, 0, 1)).toBe(false)
    expect(receiveKick(w, 9, 0, 1)).toBe(false)
    expect(w.riders[0].pips).toBe(PIPS)
  })
  it('ignores a kick that arrives before the flag or after the race is over', () => {
    const w = lab()
    isolate(w, [0, 1])
    w.riders[0].z = 40000; w.riders[1].z = 40000; w.riders[1].x = -0.3; w.riders[1].local = false
    w.phase = 'count'
    expect(receiveKick(w, 0, 1, -1)).toBe(false)
    w.phase = 'done'
    expect(receiveKick(w, 0, 1, -1)).toBe(false)
    w.phase = 'race'
    expect(receiveKick(w, 0, 1, -1)).toBe(true)
  })
  it('round-trips the wire format of a kick', () => {
    expect(parseKick(kickKey('uid_123', 1))).toEqual({ to: 'uid_123', side: 1 })
    expect(parseKick(kickKey('bot2', -1))).toEqual({ to: 'bot2', side: -1 })
    expect(parseKick('nonsense')).toBe(null)
    expect(parseKick('x|7')).toBe(null)
    expect(parseKick(12)).toBe(null)
  })
})

describe('falling and the catch-up remount', () => {
  it('a rider with someone ahead gets up faster, quicker and with a boost that ends once the gap is closed', () => {
    const w = lab()
    isolate(w, [0, 1])
    const r = w.riders[0]
    r.z = 20000; w.riders[1].z = 21500; w.riders[1].speed = MAXSPD * 0.9
    knockOff(w, r, 'car')
    expect(r.tMax).toBe(DOWN_T_BEHIND)
    expect(r.cuTarget).toBe(1)
    run(w, DOWN_T_BEHIND + 0.05)
    expect(r.state).toBe('ride')
    expect(r.cu).toBeGreaterThan(0)
    expect(r.cu).toBeLessThanOrEqual(CATCHUP_MAX)
    expect(r.speed).toBeGreaterThanOrEqual(MAXSPD * REMOUNT_SPD_BEHIND - 1)
  })
  it('the leader stays down longer and rejoins slowly with no boost', () => {
    const w = lab()
    isolate(w, [0])
    const r = w.riders[0]
    r.z = 2e6
    knockOff(w, r, 'car')
    expect(r.tMax).toBe(DOWN_T)
    run(w, DOWN_T + 0.05)
    expect(r.cu).toBe(0)
    expect(r.speed).toBeLessThan(MAXSPD * (REMOUNT_SPD + 0.1))
  })
  it('the boost cannot be farmed: it ends the moment the gap is what it was', () => {
    const w = lab()
    isolate(w, [0, 1])
    const r = w.riders[0]
    r.z = 20000; w.riders[1].z = 21500; w.riders[1].speed = 0
    knockOff(w, r, 'car')
    run(w, DOWN_T_BEHIND + 0.05)
    run(w, 3)
    expect(r.cu).toBe(0)
  })
})

describe('boost', () => {
  it('starts empty and does not fill by itself', () => {
    const w = lab()
    isolate(w, [0])
    const r = w.riders[0]
    expect(BOOST_START).toBe(0)
    expect(r.boost).toBe(0)
    run(w, 20)
    expect(r.boost).toBe(0)
  })
  it('one tap spends the whole meter at once and the burst lasts as long as the meter was full', () => {
    const w = lab()
    isolate(w, [0])
    const r = w.riders[0]
    r.boost = 1
    const ev = run(w, DT, { 0: { boost: true } })
    expect(ev.some((e) => e.t === 'boost' && e.by === 0)).toBe(true)
    expect(r.boost).toBe(0)
    expect(r.boosting).toBe(true)
    // No input held: the burst runs on its own and ends on time, and the meter stays empty.
    run(w, BOOST_SECS - 0.1)
    expect(r.boosting).toBe(true)
    run(w, 0.3)
    expect(r.boosting).toBe(false)
    expect(r.boost).toBe(0)
  })
  it('a half meter gives half the burst', () => {
    const w = lab()
    isolate(w, [0])
    const r = w.riders[0]
    r.boost = 0.5
    run(w, DT, { 0: { boost: true } })
    expect(r.boostLen).toBeCloseTo(BOOST_SECS / 2, 5)
    run(w, BOOST_SECS / 2 + 0.1)
    expect(r.boosting).toBe(false)
  })
  it('lifts top speed while it lasts', () => {
    const w = lab()
    isolate(w, [0])
    w.track.segs.forEach((q) => { q.curve = 0 })
    const r = w.riders[0]
    run(w, 6)
    const cruise = r.speed
    r.boost = 1
    run(w, 2, { 0: { boost: true } })
    expect(r.speed).toBeGreaterThan(cruise * (1 + (BOOST_TOP - 1) * 0.8))
  })
  it('a held key does not re-fire it, and a tap with an empty meter does nothing', () => {
    const w = lab()
    isolate(w, [0])
    const r = w.riders[0]
    r.boost = 0.5
    const input = { 0: { boost: true } }
    run(w, DT, input)
    expect(input[0].boost).toBe(false)
    expect(r.boosting).toBe(true)
    const ev = run(w, BOOST_SECS, { 0: { boost: true } })
    expect(ev.filter((e) => e.t === 'boost')).toHaveLength(0)
    const dry = run(w, 0.3, { 0: { boost: true } })
    expect(r.boosting).toBe(false)
    expect(dry.some((e) => e.t === 'boostdry' && e.to === 0)).toBe(true)
  })
  it('needs a little in the tank to light', () => {
    const w = lab()
    isolate(w, [0])
    const r = w.riders[0]
    r.boost = BOOST_MIN - 0.02
    run(w, 0.3, { 0: { boost: true } })
    expect(r.boosting).toBe(false)
    expect(r.boost).toBeCloseTo(BOOST_MIN - 0.02, 5)
    expect(tryBoost(w, r)).toBe(false)
  })
  it('a fall ends the burst, and a tap held through a stagger is not lost', () => {
    const w = lab()
    isolate(w, [0])
    const r = w.riders[0]
    r.boost = 1
    run(w, DT, { 0: { boost: true } })
    knockOff(w, r, 'car')
    expect(r.boosting).toBe(false)
    expect(r.boost).toBe(0)
    const v = lab()
    isolate(v, [0])
    const q = v.riders[0]
    q.boost = 1; q.stag = 0.1
    run(v, 0.2, { 0: { boost: true } })
    expect(q.boosting).toBe(true)
  })
  it('a bot taps it once its meter is half full on a straight with someone to chase', () => {
    const w = lab()
    isolate(w, [0, 1])
    w.track.segs.forEach((q) => { q.curve = 0 })
    const bot = w.riders[1]; const lead = w.riders[0]
    bot.bot = true; bot.z = 20000; bot.x = 0.25; lead.z = 23000; lead.x = -0.75
    bot.boost = 0.6
    const ev = run(w, 0.3)
    expect(ev.some((e) => e.t === 'boost' && e.by === 1)).toBe(true)
    expect(bot.boost).toBe(0)
  })
})

describe('near miss', () => {
  const carLab = (carX, riderX, riderSpd = MAXSPD * 0.8) => {
    const w = lab()
    isolate(w, [0])
    w.track.segs.forEach((q) => { q.curve = 0 })
    const r = w.riders[0]
    r.z = 30000; r.x = riderX; r.speed = riderSpd; r.base = 0.8
    w.cars = [{ z0: 31500, z: 31500, x: carX, spd: 0, col: 0, van: false }]
    return { w, r }
  }
  it('fills the meter and says CLOSE when a rider passes a car just outside touching distance', () => {
    const { w, r } = carLab(0.25, 0.25 + CAR_HIT_X + 0.06)
    const ev = run(w, 0.6)
    expect(r.state).toBe('ride')
    const nm = ev.filter((e) => e.t === 'nearmiss')
    expect(nm).toHaveLength(1)
    expect(nm[0]).toMatchObject({ to: 0, fill: NEAR_MISS_FILL })
    expect(r.boost).toBeCloseTo(NEAR_MISS_FILL, 5)
  })
  it('counts the closest approach, not the last frame, and only once per car', () => {
    const { w, r } = carLab(0.25, 0.25 + CAR_HIT_X + 0.04)
    // Drift away while passing: the approach was still close.
    const ev = []
    for (let i = 0; i < 40; i++) {
      step(w, {}, DT)
      if (i > 5) r.x = Math.min(1.1, r.x + 0.02)
      ev.push(...w.events.splice(0))
    }
    expect(ev.filter((e) => e.t === 'nearmiss')).toHaveLength(1)
    run(w, 0.5)
    expect(r.boost).toBeCloseTo(NEAR_MISS_FILL, 5)
  })
  it('gives nothing for a wide pass, a hit, or a shielded or finished rider', () => {
    const wide = carLab(0.25, 0.25 + NEAR_MISS_X + 0.08)
    run(wide.w, 0.8)
    expect(wide.r.boost).toBe(0)
    const hit = carLab(0.25, 0.25 + CAR_HIT_X - 0.05)
    const ev = run(hit.w, 0.8)
    expect(ev.some((e) => e.t === 'down' && e.why === 'car')).toBe(true)
    expect(hit.r.boost).toBe(0)
    const shield = carLab(0.25, 0.25 + CAR_HIT_X + 0.05)
    shield.r.shield = 3
    run(shield.w, 0.8)
    expect(shield.r.boost).toBe(0)
    const done = carLab(0.25, 0.25 + CAR_HIT_X + 0.05)
    done.r.done = true
    run(done.w, 0.8)
    expect(done.r.boost).toBe(0)
  })
  it('a car that overtakes a slow rider is not a near miss, and two cars are two near misses', () => {
    const slow = carLab(0.25, 0.25 + CAR_HIT_X + 0.05, 0)
    slow.r.base = 0
    slow.w.cars[0].z0 = 28500; slow.w.cars[0].spd = MAXSPD * 0.4
    run(slow.w, 3)
    expect(slow.r.boost).toBe(0)
    const { w, r } = carLab(0.25, 0.25 + CAR_HIT_X + 0.05)
    w.cars.push({ z0: 33500, z: 33500, x: 0.25, spd: 0, col: 1, van: true })
    const ev = run(w, 1.4)
    expect(ev.filter((e) => e.t === 'nearmiss')).toHaveLength(2)
    expect(r.boost).toBeCloseTo(NEAR_MISS_FILL * 2, 5)
  })
  it('the meter never goes above full', () => {
    const { w, r } = carLab(0.25, 0.25 + CAR_HIT_X + 0.05)
    r.boost = 0.95
    run(w, 0.8)
    expect(r.boost).toBe(1)
  })
})

describe('slipstream', () => {
  const pair = (dz, dx = 0) => {
    const w = lab()
    isolate(w, [0, 1])
    w.track.segs.forEach((q) => { q.curve = 0 })
    const a = w.riders[0]; const b = w.riders[1]
    a.base = 0.8; b.bot = false
    a.z = 30000; a.x = 0.25; b.z = 30000 + dz; b.x = 0.25 + dx; b.speed = MAXSPD * 0.8; b.base = 0.8
    return { w, a, b }
  }
  it('lifts top speed after half a second in the wake', () => {
    const { w, a } = pair(800)
    run(w, 1.5)
    expect(a.draft).toBeGreaterThan(SLIPSTREAM_AFTER)
    expect(a.speed).toBeGreaterThan(MAXSPD * 0.8)
  })
  it('fills the meter only while it sits in the wake, and only after the delay', () => {
    const { w, a } = pair(800)
    run(w, SLIPSTREAM_AFTER - 0.05)
    expect(a.boost).toBe(0)
    run(w, 1 + 0.05)
    expect(a.boost).toBeGreaterThan(SLIP_FILL * 0.8)
    expect(a.boost).toBeLessThan(SLIP_FILL * 1.1)
    // Leave the wake: it stops filling at once.
    const had = a.boost
    a.x = -0.75
    run(w, 1)
    expect(a.boost).toBe(had)
  })
  it('defines the cone: close behind, narrow at the tail, wider further back, riding opponents only', () => {
    const { w, a, b } = pair(SLIP_Z_MIN + 10)
    expect(inWake(a, b)).toBe(true)
    b.z = a.z + SLIP_Z_MIN - 10; expect(inWake(a, b)).toBe(false)
    b.z = a.z + SLIP_Z_MAX + 10; expect(inWake(a, b)).toBe(false)
    b.z = a.z - 500; expect(inWake(a, b)).toBe(false)
    b.z = a.z + SLIP_Z_MIN + 10; b.x = a.x + 0.15; expect(inWake(a, b)).toBe(false)
    b.z = a.z + SLIP_Z_MAX - 10; expect(inWake(a, b)).toBe(true)
    b.state = 'down'; expect(inWake(a, b)).toBe(false)
    b.state = 'ride'; b.done = true; expect(inWake(a, b)).toBe(false)
    expect(inWake(a, a)).toBe(false)
    expect(w.riders).toHaveLength(4)
  })
  it('does not fill while boosting, and fills in about five seconds from empty', () => {
    const { w, a, b } = pair(800)
    for (let i = 0; i < Math.round((1 / SLIP_FILL + SLIPSTREAM_AFTER + 0.3) * 60); i++) { b.z = a.z + 800; step(w, {}, DT) } // the leader keeps pace, so the wake lasts
    expect(a.boost).toBeGreaterThan(0.95)
    a.boost = 0.5
    run(w, DT, { 0: { boost: true } })
    expect(a.boosting).toBe(true)
    run(w, 1)
    expect(a.boost).toBe(0)
  })
})

describe('bots', () => {
  it('race to the line against each other and kick when level', () => {
    const w = createWorld({ riders: four({ a: { bot: true } }), phase: 'race', difficulty: 'hard' })
    let kicks = 0
    for (let i = 0; i < 70 * 60 && w.phase !== 'done'; i++) {
      step(w, {}, DT)
      for (const e of w.events) if (e.t === 'hit') kicks++
      w.events.length = 0
    }
    expect(w.riders.filter((r) => r.done).length).toBeGreaterThanOrEqual(2)
    expect(kicks).toBeGreaterThan(0)
  })
  it('slow down when far ahead of the people, and the band shrinks on harder levels', () => {
    for (const [difficulty, top] of [['easy', 0.68], ['hard', 0.74]]) {
      const w = lab(four(), { difficulty })
      for (const s of w.track.segs) { s.curve = 0; s.y1 = 0; s.y2 = 0; s.spr = [] }
      const bot = w.riders[1]
      w.riders[0].z = 10000; bot.z = 30000; bot.base = 0.8
      run(w, 0.5)
      // Base 0.8, less the level's band (easy 0.12, hard 0.06).
      expect(bot.speed, difficulty).toBeCloseTo(top * MAXSPD)
    }
  })
  it('is deterministic for a seed', () => {
    const go = () => {
      const w = createWorld({ riders: four({ a: { bot: true } }), phase: 'race', seed: 11, seedRng: 5 })
      for (let i = 0; i < 1800; i++) { step(w, {}, DT); w.events.length = 0 }
      return w.riders.map((r) => Math.round(r.z * 100))
    }
    expect(go()).toEqual(go())
  })
})

describe('ending a race and the cup', () => {
  it('ends when every person is done, 20 s after the first finisher, or at the time limit', () => {
    const w = lab()
    expect(raceShouldEnd(w)).toBe(false)
    w.riders[1].done = true; w.firstFinishAt = 10; w.t = 10 + RACE_END_AFTER_FIRST - 1
    expect(raceShouldEnd(w)).toBe(false)
    w.t = 10 + RACE_END_AFTER_FIRST + 1
    expect(raceShouldEnd(w)).toBe(true)
    const x = lab(); x.t = RACE_MAX + 1
    expect(raceShouldEnd(x)).toBe(true)
    const y = lab(four({ a: { bot: false } })); y.riders[0].done = true
    expect(raceShouldEnd(y)).toBe(true)
  })
  it('finishes, rests the finished rider, and closes the race after the grace', () => {
    const w = lab(four({ a: { bot: false } }))
    isolate(w, [0])
    const r = w.riders[0]
    r.z = w.track.finish - 100
    const ev = run(w, 3)
    expect(ev.some((e) => e.t === 'finish' && e.to === 0)).toBe(true)
    expect(ev.some((e) => e.t === 'results')).toBe(true)
    expect(w.phase).toBe('done')
    expect(r.done).toBe(true)
  })
  it('ranks finishers by time, then the rest by distance', () => {
    const w = lab()
    const [a, b, c, d] = w.riders
    a.done = true; a.time = 50; b.done = true; b.time = 48; c.z = 9000; d.z = 12000
    expect(standings(w)).toEqual([b, a, d, c])
    expect(placeOf(w, a)).toBe(2)
  })
  it('awards 3 / 2 / 1 / 0 and one bonus point for a payback', () => {
    expect(CUP_POINTS).toEqual([3, 2, 1, 0])
    expect(cupAward(['a', 'b', 'c', 'd'])).toEqual({ a: 3, b: 2, c: 1, d: 0 })
    expect(cupAward(['a', 'b', 'c', 'd'], { d: 2 })).toEqual({ a: 3, b: 2, c: 1, d: 1 })
    expect(cupAward(['a', 'b'], { a: 1 })).toEqual({ a: 4, b: 2 })
  })
  it('a payback is a knock-off of the rider who knocked you off', () => {
    const w = lab()
    isolate(w, [0, 1])
    const [a, b] = w.riders
    a.z = b.z = 30000; b.x = 0.3
    // b knocked a off earlier, so a has marked b.
    a.mark = 1
    b.pips = 1
    applyHit(w, b, a, 1)
    expect(b.state).toBe('down')
    expect(a.paybacks).toBe(1)
    expect(a.mark).toBe(-1)
    expect(w.events.some((e) => e.t === 'payback' && e.by === 0 && e.to === 1)).toBe(true)
    expect(b.mark).toBe(0)
  })
})

describe('ghost buffer', () => {
  const snap = (z, at, extra = {}) => decodeRider({ z, x: 0, v: 500, at, ...extra })
  it('drops a duplicate and an out-of-order report, and keeps a newer one', () => {
    const net = createGhostNet()
    expect(pushGhostSample(net, snap(100, 1000, { sq: 1 }), 1050)).toBe(true)
    expect(pushGhostSample(net, snap(100, 1000, { sq: 1 }), 1060)).toBe(false)
    expect(pushGhostSample(net, snap(300, 1200, { sq: 3 }), 1250)).toBe(true)
    expect(pushGhostSample(net, snap(200, 1100, { sq: 2 }), 1260)).toBe(false)
    expect(net.buf.map((b) => b.z)).toEqual([100, 300])
  })
  it('takes two reports with the same at as separate when the sequence number grew', () => {
    const net = createGhostNet()
    pushGhostSample(net, snap(100, 1000, { sq: 1 }), 1050)
    expect(pushGhostSample(net, snap(150, 1000, { sq: 2 }), 1051)).toBe(true)
  })
  it('keeps the newest eight and times them by the smallest arrival delay in the window', () => {
    const net = createGhostNet()
    for (let i = 0; i < 12; i++) pushGhostSample(net, snap(i, 1000 + i * 100, { sq: i + 1 }), 1000 + i * 100 + (i === 5 ? 20 : 90 - (i % 3) * 10))
    expect(net.buf).toHaveLength(8)
    // i = 5 arrived with only 20 ms of delay; that stays the minimum while it is inside the 40-report window.
    expect(net.buf[7].t).toBe(1000 + 11 * 100 + 20)
  })
  it('times reports with no clock stamp by their arrival and drops identical repeats', () => {
    const net = createGhostNet()
    expect(pushGhostSample(net, snap(100, 0), 5000)).toBe(true)
    expect(pushGhostSample(net, snap(100, 0), 5016)).toBe(false)
    expect(pushGhostSample(net, snap(200, 0), 5100)).toBe(true)
    expect(net.buf.map((b) => b.t)).toEqual([5000, 5100])
  })
  it('never lets sample time run backwards', () => {
    const net = createGhostNet()
    pushGhostSample(net, snap(100, 1000, { sq: 1 }), 1100)
    pushGhostSample(net, snap(200, 1100, { sq: 2 }), 1150) // a smaller delay than the first report
    pushGhostSample(net, snap(300, 1101, { sq: 3 }), 1102)
    for (let i = 1; i < net.buf.length; i++) expect(net.buf[i].t).toBeGreaterThan(net.buf[i - 1].t)
  })
  it('interpolates, holds before the oldest and extrapolates only briefly after the newest', () => {
    const net = createGhostNet()
    pushGhostSample(net, decodeRider({ z: 1000, x: 0, v: 1000, vx: 500, at: 0 }), 100)
    pushGhostSample(net, decodeRider({ z: 2000, x: 100, v: 1000, vx: 500, at: 0 }), 200)
    expect(sampleGhost(net, 50)).toEqual({ z: 1000, x: 0 })
    const mid = sampleGhost(net, 150)
    expect(mid.z).toBeCloseTo(1500, 5)
    expect(mid.x).toBeCloseTo(0.05, 5)
    const after = sampleGhost(net, 200 + 100)
    expect(after.z).toBeCloseTo(2000 + MAXSPD * 0.1, 3)
    expect(after.x).toBeCloseTo(0.1 + 0.5 * 0.1, 5)
    const far = sampleGhost(net, 200 + 5000)
    expect(far.z).toBeCloseTo(2000 + MAXSPD * (GHOST_EXTRAP_MS / 1000), 3)
  })
  it('does not carry a fallen rider forward and snaps across a teleport', () => {
    const net = createGhostNet()
    pushGhostSample(net, decodeRider({ z: 1000, x: 0, v: 800, s: 1, at: 0 }), 100)
    expect(sampleGhost(net, 300).z).toBe(1000)
    pushGhostSample(net, decodeRider({ z: 90000, x: 0, v: 800, at: 0 }), 400)
    expect(sampleGhost(net, 250).z).toBe(1000)
    expect(sampleGhost(net, 400).z).toBe(90000)
  })
  it('stays smooth when one report arrives late at full speed', () => {
    // Reports every 100 ms at top speed, one held back 250 ms; sampled per frame
    // the way applyGhost does (push on arrival, draw GHOST_DELAY_MS in the past).
    const net = createGhostNet()
    const sends = [0, 100, 200, 300, 400, 650, 700, 800, 900, 1000]
    let prev = null; let maxStep = 0; let backward = 0; let next = 0
    for (let now = 0; now <= 1100; now += 16) {
      while (next < sends.length && sends[next] <= now) {
        const t = sends[next++]
        pushGhostSample(net, decodeRider({ z: MAXSPD * t / 1000, x: 0, v: 1000, at: t, sq: next }), t)
      }
      const at = sampleGhost(net, now - GHOST_DELAY_MS)
      if (at && prev) {
        const step = at.z - prev.z
        if (step < 0) backward++
        maxStep = Math.max(maxStep, step)
      }
      if (at) prev = at
    }
    expect(backward).toBe(0)
    expect(maxStep).toBeLessThan(MAXSPD * 0.016 * 2)
  })
  it('has nothing to sample before a first report', () => {
    expect(sampleGhost(createGhostNet(), 100)).toBe(null)
  })
})

describe('trackArrivals', () => {
  it('stamps a report when it changes and reuses the entry while it does not', () => {
    const a = trackArrivals({}, { r1: { z: 100, x: 0, at: 1000, sq: 1 } }, 1050)
    expect(a.r1.at).toBe(1050)
    expect(a.r1.snap.z).toBe(100)
    const b = trackArrivals(a, { r1: { z: 100, x: 0, at: 1000, sq: 1 }, r2: { z: 5, at: 1010, sq: 1 } }, 1100)
    expect(b.r1).toBe(a.r1)
    expect(b.r2.at).toBe(1100)
    const c = trackArrivals(b, { r1: { z: 160, x: 0, at: 1100, sq: 2 } }, 1160)
    expect(c.r1.at).toBe(1160)
    expect(c.r2).toBeUndefined()
  })
  it('copes with no stats', () => {
    expect(trackArrivals({}, null, 5)).toEqual({})
  })
})

describe('the wire format', () => {
  it('round-trips a rider through the codec within rounding', () => {
    const w = lab()
    const r = w.riders[0]
    r.z = 12345.6; r.x = -0.4321; r.speed = MAXSPD * 0.7; r.lean = 0.5; r.pips = 2; r.kickCount = 4; r.kickSide = -1
    r.offs = 3; r.lastDownBy = 2; r.hits = 5; r.paybacks = 1; r.boosting = true; r.stag = 0.2
    const raw = encodeRider(r, 1234567)
    for (const v of Object.values(raw)) expect(Number.isInteger(v)).toBe(true)
    const d = decodeRider(raw)
    expect(d.z).toBe(12346)
    expect(d.x).toBeCloseTo(-0.432, 3)
    expect(d.v).toBeCloseTo(0.7, 3)
    expect(d).toMatchObject({ pp: 2, kn: 4, ks: 0, dn: 3, dw: 3, hk: 5, pb: 1, bo: 1, sg: 1, s: 0, fin: 0, at: 1234567, ol: 0, bm: 0 })
  })
  it('carries the oil flag and the boost meter', () => {
    const w = lab()
    const r = w.riders[0]
    r.oil = 0.5; r.boost = 0.63
    const raw = encodeRider(r, 5)
    expect(raw).toMatchObject({ ol: 1, bm: 63 })
    expect(decodeRider(raw)).toMatchObject({ ol: 1, bm: 0.63 })
    expect(decodeRider({ z: 1, bm: 900 }).bm).toBe(1)
    expect(decodeRider({ z: 1, bm: -4 }).bm).toBe(0)
  })
  it('carries the sideways speed and a sequence number, and still reads a report without them', () => {
    const w = lab()
    const r = w.riders[0]
    r.xv = -0.8
    const raw = encodeRider(r, 9, 41)
    expect(raw).toMatchObject({ vx: -800, sq: 41 })
    expect(decodeRider(raw)).toMatchObject({ vx: -0.8, sq: 41 })
    r.xv = 50
    expect(encodeRider(r, 9, 1).vx).toBe(2000)
    expect(decodeRider({ z: 5 })).toMatchObject({ vx: 0, sq: 0 })
    expect(decodeRider({ z: 5, vx: 99999, sq: -3 })).toMatchObject({ vx: 2, sq: 0 })
  })
  it('a local rider measures its own sideways speed while steering', () => {
    const w = lab()
    const r = w.riders[0]
    r.speed = MAXSPD * 0.8
    for (let i = 0; i < 10; i++) step(w, { 0: { steer: 1, kick: 0, boost: false } })
    expect(r.xv).toBeGreaterThan(0.5)
    expect(encodeRider(r, 1, 1).vx).toBeGreaterThan(500)
  })
  it('marks a finished rider with its time', () => {
    const w = lab()
    w.riders[0].done = true; w.riders[0].time = 51.234
    expect(decodeRider(encodeRider(w.riders[0], 1)).fin).toBe(51234)
  })
  it('sanitises hostile or broken input', () => {
    expect(decodeRider(null)).toBe(null)
    expect(decodeRider([1, 2])).toBe(null)
    expect(decodeRider({ x: 1 })).toBe(null)
    expect(decodeRider({ z: 'abc' })).toBe(null)
    const d = decodeRider({ z: 1e12, x: 99999, v: -5, pp: 77, kn: -3, ln: 500, fin: 'x', at: NaN })
    expect(d.z).toBe(1e7)
    expect(d.x).toBe(2)
    expect(d.v).toBe(0)
    expect(d.pp).toBe(PIPS)
    expect(d.kn).toBe(0)
    expect(d.ln).toBe(1)
    expect(d.fin).toBe(0)
    expect(d.at).toBe(0)
  })
  it('needs only the changed fields to keep the room\'s copy of a whole race exact', () => {
    const w = createWorld({ riders: four(), phase: 'race' })
    const room = {}
    let reports = 0
    let fields = 0
    for (let i = 0; i < 40 / DT; i++) {
      step(w, {}, DT)
      w.events.length = 0
      if (i % 6) continue
      for (const r of w.riders) {
        const report = JSON.parse(JSON.stringify(encodeRider(r, i))) // as the database stores it: -0 is 0
        const patch = changedFields(report, room[r.id])
        room[r.id] = { ...room[r.id], ...patch }
        expect(room[r.id]).toEqual(report)
        if (i > 0) { reports++; fields += Object.keys(patch).length }
      }
    }
    expect(fields / reports).toBeLessThan(Object.keys(encodeRider(w.riders[0], 0)).length / 3)
  })
  it('puts right a field another phone wrote, and leaves the kicks alone', () => {
    const report = encodeRider(lab().riders[0], 7)
    expect(changedFields(report, null)).toEqual(report)
    expect(changedFields(report, { ...report, fin: 70_000, k: { 1: 'b|1' } })).toEqual({ fin: 0 })
  })
  it('keeps the kicks map alongside normalised stats', () => {
    const s = normalizeStats({ z: 10, k: { 1: 'b|1' } })
    expect(s.k).toEqual({ 1: 'b|1' })
    expect(normalizeStats(undefined)).toBe(null)
  })
})

describe('ghosts', () => {
  const ghostWorld = () => {
    const w = lab(four({ b: { bot: false, local: false } }))
    w.riders[1].bot = false
    return w
  }
  it('shows another phone\'s oil wobble and boost from its report', () => {
    const w = ghostWorld()
    const g = w.riders[1]
    applyGhost(w, g, decodeRider({ z: 50000, x: 300, v: 800, at: 1000, ol: 1, bo: 1 }), 1000)
    expect(g.oil).toBeGreaterThan(0)
    expect(g.boosting).toBe(true)
    applyGhost(w, g, decodeRider({ z: 50100, x: 300, v: 800, at: 1100, ol: 0, bo: 0 }), 1100)
    expect(g.oil).toBe(0)
    expect(g.boosting).toBe(false)
  })
  it('draws a ghost a little in the past and interpolates between the reports around that moment', () => {
    const w = ghostWorld()
    const g = w.riders[1]
    // Reports every 100 ms of server time, delivered with a steady 30 ms of delay.
    for (let i = 0; i < 4; i++) applyGhost(w, g, decodeRider({ z: 50000 + i * 1000, x: 300, v: 800, at: 1000 + i * 100 }), 1030 + i * 100)
    // A sample is timed at its `at` plus the smallest arrival delay seen (30 ms), so the reports sit at 1030, 1130, ... and 1110 lies 80% of the way from the first to the second.
    const now = 1110 + GHOST_DELAY_MS
    applyGhost(w, g, decodeRider({ z: 53000, x: 300, v: 800, at: 1300 }), 1330)
    applyGhost(w, g, decodeRider({ z: 53000, x: 300, v: 800, at: 1300 }), now)
    expect(g.z).toBeCloseTo(50000 + 1000 * (1110 - 1030) / 100, 0)
    expect(g.x).toBeCloseTo(0.3, 5)
  })
  it('does not jump when a burst of reports arrives at once', () => {
    const w = ghostWorld()
    const g = w.riders[1]
    const reports = []
    // A rider at 12 000 z/s sending every 100 ms; the connection stalls from 1200 to 1500 and then delivers all of it.
    for (let at = 1000; at <= 1700; at += 100) reports.push({ z: 10000 + (at - 1000) * 12, at })
    let latest = null
    let prev = null
    let worst = 0
    for (let now = 1030; now <= 1700; now += 16) {
      const delivered = reports.filter((r) => r.at + 30 <= now && (r.at < 1200 || now >= 1500))
      const newest = delivered[delivered.length - 1]
      if (newest && newest !== latest) {
        for (const r of delivered) applyGhost(w, g, decodeRider({ z: r.z, x: 0, v: 1000, at: r.at }), now, -1, now)
        latest = newest
      }
      applyGhost(w, g, decodeRider({ z: latest.z, x: 0, v: 1000, at: latest.at }), now, -1, now)
      if (prev != null) worst = Math.max(worst, Math.abs(g.z - prev))
      prev = g.z
    }
    // A frame is 16 ms = 192 z at that speed; a jump to a late report would be well over 1000.
    expect(worst).toBeLessThan(450)
  })
  it('moves a ghost sideways between reports from the reported sideways speed', () => {
    const w = ghostWorld()
    const g = w.riders[1]
    applyGhost(w, g, decodeRider({ z: 10000, x: 0, v: 500, vx: 1000, at: 1000 }), 1000)
    // Newest report is at t 1000; render 100 ms past it.
    applyGhost(w, g, decodeRider({ z: 10000, x: 0, v: 500, vx: 1000, at: 1000 }), 1000 + GHOST_DELAY_MS + 100)
    expect(g.x).toBeCloseTo(0.1, 5)
  })
  it('holds a ghost still sideways when the report has no vx (older build)', () => {
    const w = ghostWorld()
    const g = w.riders[1]
    applyGhost(w, g, decodeRider({ z: 10000, x: 200, v: 500, at: 1000 }), 1000)
    applyGhost(w, g, decodeRider({ z: 10000, x: 200, v: 500, at: 1000 }), 1000 + GHOST_DELAY_MS + 100)
    expect(g.x).toBeCloseTo(0.2, 5)
  })
  it('does not let a phone whose clock is far off change where the ghost is drawn', () => {
    const run = (skew) => {
      const w = ghostWorld()
      const g = w.riders[1]
      for (let i = 0; i < 6; i++) applyGhost(w, g, decodeRider({ z: 10000 + i * 1000, x: 0, v: 800, at: 1000 + i * 100 }), 1040 + skew + i * 100)
      applyGhost(w, g, decodeRider({ z: 15000, x: 0, v: 800, at: 1500 }), 1540 + skew + GHOST_DELAY_MS)
      return g.z
    }
    expect(run(0)).toBeCloseTo(run(-900), 0)
    expect(run(0)).toBeCloseTo(run(2500), 0)
  })
  it('caps extrapolation of a stale report', () => {
    const w = ghostWorld()
    const g = w.riders[1]
    applyGhost(w, g, decodeRider({ z: 1000, x: 0, v: 1000, at: 0 }), 10000)
    expect(g.z).toBeLessThanOrEqual(1000 + MAXSPD * 0.4 + 1)
  })
  it('animates a new swing but not the first sighting of an old one', () => {
    const w = ghostWorld()
    const g = w.riders[1]
    applyGhost(w, g, decodeRider({ z: 1000, x: 0, v: 800, kn: 5, ks: 1, at: 10 }), 20)
    expect(g.kickT).toBe(0)
    applyGhost(w, g, decodeRider({ z: 1100, x: 0, v: 800, kn: 6, ks: 1, at: 110 }), 120)
    expect(g.kickT).toBe(KICK_T)
    expect(g.kickSide).toBe(1)
  })
  it('follows a fall and a recovery', () => {
    const w = ghostWorld()
    const g = w.riders[1]
    applyGhost(w, g, decodeRider({ z: 1000, x: 0, v: 800, at: 10 }), 20)
    applyGhost(w, g, decodeRider({ z: 1000, x: 0, v: 0, s: 1, dn: 1, at: 110 }), 120)
    expect(g.state).toBe('down')
    expect(g.t).toBeGreaterThan(0)
    applyGhost(w, g, decodeRider({ z: 1100, x: 0, v: 300, s: 0, dn: 1, at: 2200 }), 2210)
    expect(g.state).toBe('ride')
  })
  it('credits a payback when the ghost I kicked off had knocked me off', () => {
    const w = ghostWorld()
    const me = w.riders[0]
    const g = w.riders[1]
    me.mark = 1
    applyGhost(w, g, decodeRider({ z: 1000, x: 0, v: 800, dn: 0, at: 10 }), 20, 0)
    applyGhost(w, g, decodeRider({ z: 1100, x: 0, v: 0, s: 1, dn: 1, dw: 1, at: 110 }), 120, 0)
    expect(me.paybacks).toBe(1)
    expect(w.events.some((e) => e.t === 'payback')).toBe(true)
  })
  it('does not credit a payback for a stranger\'s knock-off', () => {
    const w = ghostWorld()
    const me = w.riders[0]
    const g = w.riders[1]
    me.mark = 2
    applyGhost(w, g, decodeRider({ z: 1000, x: 0, v: 800, dn: 0, at: 10 }), 20, 0)
    applyGhost(w, g, decodeRider({ z: 1100, x: 0, v: 0, s: 1, dn: 1, dw: 1, at: 110 }), 120, 0)
    expect(me.paybacks).toBe(0)
  })
  it('does not step a ghost with the rider sim (it only settles its springs)', () => {
    const w = ghostWorld()
    const g = w.riders[1]
    g.z = 5000; g.speed = MAXSPD
    run(w, 1)
    expect(g.z).toBe(5000)
  })
  it('hands a bot to a new coordinator and back', () => {
    const w = lab(four({ b: { local: false } }))
    const b = w.riders[1]
    expect(b.local).toBe(false)
    promoteBot(b)
    expect(b.local).toBe(true)
    demoteBot(b)
    expect(b.local).toBe(false)
    expect(b.netAt).toBe(0)
  })
})

describe('race entries for the room', () => {
  it('ranks a finisher by time and a rider still going by distance, and a missing report last', () => {
    const fin = raceEntry({ z: 1e5, fin: 50000 })
    const slow = raceEntry({ z: 1e5, fin: 51000 })
    const far = raceEntry({ z: 90000 })
    const near = raceEntry({ z: 40000 })
    expect(fin.sortKey).toEqual([0, 50000])
    expect(fin.sortKey[1]).toBeLessThan(slow.sortKey[1])
    expect(far.sortKey[0]).toBe(1)
    expect(far.sortKey[1]).toBeLessThan(near.sortKey[1])
    expect(raceEntry(null).sortKey).toBe(null)
    expect(raceIsDone({ z: 1, fin: 1 })).toBe(true)
    expect(raceIsDone({ z: 1 })).toBe(false)
  })
  it('formats times', () => {
    expect(formatRaceTime(61.5)).toBe('1:01.50')
    expect(formatRaceTime(9.05)).toBe('0:09.05')
    expect(formatRaceTime(NaN)).toBe('-:--.--')
  })
})

describe('the room\'s riders', () => {
  it('lists the racers in sorted order and fills the empty seats with bots up to four', () => {
    expect(rosterOf(['uid_b', 'uid_a'])).toEqual(['uid_a', 'uid_b', 'bot1', 'bot2'])
    expect(rosterOf(['a', 'b', 'c'])).toEqual(['a', 'b', 'c', 'bot1'])
    expect(rosterOf(['a', 'b', 'c', 'd'])).toEqual(['a', 'b', 'c', 'd'])
    expect(rosterOf(['a', 'b', 'c', 'd', 'e'])).toHaveLength(4)
    expect(rosterOf(null)).toEqual(['bot1', 'bot2', 'bot3', 'bot4'])
  })
  it('knows a bot id from a person', () => {
    expect(isBotId('bot2')).toBe(true)
    expect(isBotId('bot12')).toBe(false)
    expect(isBotId('abc123')).toBe(false)
    expect(isBotId(undefined)).toBe(false)
  })
  it('ends the race 20 s after the first rider finishes, bots included', () => {
    const round = { startedAt: 1000 }
    const goAt = 1000 + 3000
    const stats = { a: { z: 5, fin: 50000 }, bot1: { z: 9 } }
    expect(raceDecided(stats, ['a'], { now: goAt + 50000 + RACE_END_AFTER_FIRST * 1000 - 1, round })).toBe(false)
    expect(raceDecided(stats, ['a'], { now: goAt + 50000 + RACE_END_AFTER_FIRST * 1000 + 1, round })).toBe(true)
    expect(raceDecided({ bot1: { z: 9, fin: 40000 } }, ['a'], { now: goAt + 40000 + 21000, round })).toBe(true)
    expect(raceDecided({ a: { z: 5 } }, ['a'], { now: 1e12, round })).toBe(false)
    expect(raceDecided(null, [], { now: 1e12, round })).toBe(false)
  })
  it('tells phones to stop reporting at the deadline, or 20 s after the first finisher', () => {
    const round = { startedAt: 1000, endsAt: 134_000, racers: ['a', 'b'] }
    const goAt = 1000 + 3000
    const riding = { a: { z: 5 }, b: { z: 6 }, bot1: { z: 9 } }
    expect(raceCanEnd(riding, round, 133_999)).toBe(false)
    expect(raceCanEnd(riding, round, 134_000)).toBe(true)
    const botHome = { ...riding, bot1: { z: 9, fin: 70_000 } }
    expect(raceCanEnd(botHome, round, goAt + 70_000 + RACE_END_AFTER_FIRST * 1000 - 1)).toBe(false)
    expect(raceCanEnd(botHome, round, goAt + 70_000 + RACE_END_AFTER_FIRST * 1000 + 1)).toBe(true)
    expect(raceCanEnd(null, { racers: ['a'] }, 1e12)).toBe(false)
  })
  it('places everyone, bots too, and gives each person the points for their place', () => {
    const round = {
      racers: ['a', 'b'],
      stats: {
        a: { z: 10, fin: 52000, pb: 0 },
        b: { z: 10, fin: 50000, pb: 1 },
        bot1: { z: 10, fin: 49000 },
        bot2: { z: 5000 },
      },
    }
    const { points, grid } = decorateRound(round, {})
    expect(grid).toEqual(['bot1', 'b', 'a', 'bot2'])
    expect(points).toEqual({ a: 1, b: 2 + 1 }) // b is 2nd (2) plus a payback (1); a is 3rd (1)
  })
  it('a rider with no report is last', () => {
    const { grid, points } = decorateRound({ racers: ['a', 'b'], stats: { a: { z: 10, fin: 60000 } } }, {})
    expect(grid[0]).toBe('a')
    expect(points.a).toBe(3)
    expect(points.b).toBe(0)
  })
  it('turns the last order into a back-to-front grid, tolerating strangers and gaps', () => {
    const roster = ['a', 'b', 'bot1', 'bot2']
    expect(gridFor(roster, ['bot1', 'a', 'b', 'bot2'])).toEqual([2, 0, 1, 3])
    expect(gridFor(roster, ['zz', 'b'])).toEqual([1, 0, 2, 3])
    expect(gridFor(roster, null)).toBe(null)
  })
})

describe('round helpers', () => {
  it('measures a named road once', () => {
    for (const id of TRACK_ORDER) expect(trackLength(id)).toBe(buildTrack(20261010, id).finish)
    expect(trackLength('nope')).toBe(trackLength('meadow'))
  })
  it('reads a grid whichever way Firebase returned it', () => {
    expect(normalizeGrid(['a', 'b'])).toEqual(['a', 'b'])
    expect(normalizeGrid({ 1: 'b', 0: 'a' })).toEqual(['a', 'b'])
    expect(normalizeGrid(null)).toBe(null)
    expect(normalizeGrid('x')).toBe(null)
  })
  it('only trusts a named road id from a round', () => {
    expect(roundTrack('pass')).toBe('pass')
    expect(roundTrack('random')).toBe('meadow')
    expect(roundTrack(undefined)).toBe('meadow')
    expect(roundTrack('<script>')).toBe('meadow')
  })
})
