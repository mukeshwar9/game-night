// SIDE KICK: a four-rider motorbike sprint where you can kick the rider beside
// you. Pure rules: no DOM, no Firebase, no React. The renderer is
// components/sideKickRender.js, the pages are SideKickDemo (solo) and
// SideKickGame (online, inside RaceShell).
//
// The world is a fixed 60 Hz step over a seeded pseudo-3D road. Every rider is
// either LOCAL (this phone simulates it: the player, the solo bots, the room
// coordinator's bots) or a GHOST (another phone's rider, placed from its last
// report). A kick is judged by the kicker's phone against the ghost it sees;
// the shove, the pip and the stagger are then applied by the victim's own phone
// (`receiveKick`), so a rider's state is only ever changed by its own sim.
//
// Every number below is a starting value chosen by playtest-free design; see
// docs/SIDE-KICK.md for what to move first.

import { mulberry32, detCos } from './detMath'
import { rankRace, RACE_COUNTDOWN_MS } from './raceLogic'
import {
  DUST_ORDER, DUST_KICK_SLOW, SPOOK_T, SPOOK_TOP, KICK_FILL, HAY_FILL, HAY_SURGE_T, HAY_SURGE_TOP, HAY_GRAB_X, COIL_GRAB_X,
  LASSO_WIND, LASSO_RANGE_Z, LASSO_RANGE_X, ROPED_T, ROPED_TOP, REEL_T, REEL_TOP, WEED_HIT_X, WEED_HIT_Z, WEED_SLOW, WEED_WOBBLE,
  ROCK_HIT_X, ROCK_SLOW, CACTUS_HIT_X, CACTUS_SLOW, LOG_HIT_X, buildDustFeatures, weedAt,
} from './dustKickLogic'

// ── Road ─────────────────────────────────────────────────────────────────
export const SEG = 200
export const MAXSPD = SEG * 60
export const LANEX = [-0.75, -0.25, 0.25, 0.75]
export const DT = 1 / 60
export const RIDERS = 4
export const MAX_X = 1.55

// ── Combat ───────────────────────────────────────────────────────────────
export const KICK_T = 0.3
export const KICK_HIT_AT = 0.09
export const KICK_CD = 0.7
export const KICK_BUFFER = 0.12
export const REACH_X = 0.37
export const REACH_MIN_X = 0.03
export const REACH_Z = 250
export const PIPS = 3
export const PIP_REGEN = 4
export const STAGGER = 0.5
// Oil: a slick slows the bike and makes it wander for a moment. Never a pip, never a fall.
export const OIL_T = 1.5
export const OIL_TOP = 0.6
export const OIL_GRAB = 0.85
export const OIL_WOBBLE = 0.6
export const DOWN_T = 1.9
export const SHIELD = 1.5
export const SAME_ATTACKER_GUARD = 1
// Kicking costs balance: strain builds per kick, holds, then drains. Past 1.0 you fall.
export const STRAIN_HIT = 0.3
export const STRAIN_MISS = 0.4
export const STRAIN_HOLD = 0.4
export const STRAIN_DECAY = 0.25
// Boost: one tap spends the whole meter at once for a burst that is longer the fuller the meter was.
// The meter starts empty and fills from exactly two things: a near miss with traffic and a slipstream.
export const BOOST_TOP = 1.25
export const BOOST_SECS = 2.6
export const BOOST_MIN = 0.12
export const BOOST_START = 0
export const BOOST_BUFFER = 0.15
// Near miss: pass a traffic vehicle without touching it. A car is hit inside CAR_HIT_X of its centre
// and CAR_HIT_Z along the road; a near miss is the closest approach in the band just outside that.
export const CAR_HIT_X = 0.235
export const CAR_HIT_Z = 300
export const NEAR_MISS_X = 0.36
export const NEAR_MISS_FILL = 0.2
// Catch-up remount: only for a rider who falls with someone ahead of them.
export const DOWN_T_BEHIND = 1.2
export const CATCHUP_MAX = 6
export const CATCHUP_TOP = 1.14
export const CATCHUP_ACCEL = 2.2
export const REMOUNT_SPD = 0.28
export const REMOUNT_SPD_BEHIND = 0.55
export const SLIPSTREAM_TOP = 1.1
export const SLIPSTREAM_AFTER = 0.5
// Slipstream: the wake is a cone behind a riding opponent, narrow at their tail and wider further back.
// Stay in it for SLIPSTREAM_AFTER seconds and the meter fills at SLIP_FILL a second while you remain.
export const SLIP_Z_MIN = 150
export const SLIP_Z_MAX = 1000
export const SLIP_X_NEAR = 0.1
export const SLIP_X_FAR = 0.2
export const SLIP_FILL = 0.2
// Race flow.
export const COUNTDOWN = 3.2
export const RACE_END_AFTER_FIRST = 20
export const RACE_MAX = 120
export const FINISH_GRACE = 1.6
export const CUP_POINTS = [3, 2, 1, 0]
export const CUP_RACES = 3
export const PAYBACK_BONUS = 1

export const SOLO_NAMES = ['YOU', 'PLUM', 'RUBY', 'TEAL']
export const BOT_NAMES = ['PLUM', 'RUBY', 'TEAL', 'MOSS']
export const DUST_BOT_NAMES = ['SADIE', 'CLINT', 'ROSA', 'HANK']

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const lerp = (a, b, t) => a + (b - a) * t
const easeIn = (a, b, t) => a + (b - a) * t * t
const easeInOut = (a, b, t) => a + (b - a) * (-detCos(t * Math.PI) / 2 + 0.5)

// ── Tracks ───────────────────────────────────────────────────────────────
// A track is data: road pieces [enter, hold, leave, curve, hill] plus how busy
// and how wooded it is. RANDOM builds its pieces from the race seed.
const mirror = (list) => list.concat(list.map((q) => [q[0], q[1], q[2], -q[3], -q[4]]))

export const TRACKS = {
  meadow: {
    name: 'MEADOW RUN', gap: [70, 90], oil: [95, 80], trees: 0.34, houses: 0.035,
    pieces: () => [[20, 50, 20, 0, 0], [40, 60, 40, 2.2, 0], [30, 50, 30, 0, 22], [40, 90, 40, -3.6, -22], [25, 60, 25, 0, 12], [30, 40, 30, 3, -12], [30, 40, 30, -3, 0], [40, 150, 40, 0, 0], [30, 60, 30, 5, 18], [30, 80, 30, -2, -30], [25, 40, 25, 0, 26], [25, 40, 25, 0, -26], [40, 100, 40, -4.6, 0], [30, 50, 30, 2.6, 14], [30, 50, 30, -2.6, -14], [40, 160, 40, 0, 0], [30, 70, 30, 4, 0], [40, 90, 40, 0, 0]],
  },
  pass: {
    name: 'SWITCHBACK PASS', gap: [120, 120], oil: [150, 90], trees: 0.55, houses: 0.01,
    pieces: () => [[20, 40, 20, 0, 0]].concat(
      mirror([[30, 50, 30, 4.6, 26], [30, 50, 30, -5.2, 20], [20, 30, 20, 0, -34], [30, 60, 30, 5.6, -16], [30, 40, 30, -4.2, 30], [25, 40, 25, 3.6, -30], [30, 70, 30, -5.6, 4]]),
      mirror([[30, 60, 30, 4.8, 22], [30, 50, 30, -4.4, -22], [20, 60, 20, 0, 0]]),
      [[40, 80, 40, 0, 0]],
    ),
  },
  rush: {
    name: 'RUSH HOUR', gap: [30, 34], oil: [60, 50], trees: 0.14, houses: 0.14,
    pieces: () => [[20, 80, 20, 0, 0]].concat(
      mirror([[40, 120, 40, 1.2, 0], [40, 200, 40, 0, 0], [40, 100, 40, -1.6, 6], [40, 220, 40, 0, -6], [40, 100, 40, 1.4, 0]]),
      [[40, 120, 40, 0, 0]],
    ),
  },
  random: {
    name: 'RANDOM ROAD', gap: [60, 90], oil: [90, 80], trees: 0.34, houses: 0.05,
    pieces: (rnd) => {
      const out = [[20, 50, 20, 0, 0]]
      let total = 90
      let up = 0
      // The total length and the corner strength are clamped so a random road
      // is never much longer or harder than the named ones.
      while (total < 2750) {
        const hill = Math.round((rnd() - 0.5 - up * 0.004) * 56)
        up += hill
        const q = rnd() < 0.4
          ? [30, 60 + Math.floor(rnd() * 130), 30, 0, hill]
          : [30, 40 + Math.floor(rnd() * 60), 30, (rnd() < 0.5 ? -1 : 1) * (1.6 + rnd() * 3.4), hill]
        out.push(q)
        total += q[0] + q[1] + q[2]
      }
      out.push([40, 90, 40, 0, 0])
      return out
    },
  },
}
export const TRACK_IDS = Object.keys(TRACKS)
/** DUST KICK's roads borrow SIDE KICK's pieces; the look decides roadside, hazards and palette. */
export const DUST_TRACKS = {
  // The pass's switchbacks with a short straight after every other bend, where hay and logs can sit.
  canyon: { name: 'RED CANYON', dust: true, pieces: () => TRACKS.pass.pieces().flatMap((q, n) => (n % 2 ? [q, [20, 40, 20, 0, 0]] : [q])) },
  prairie: { name: 'PRAIRIE LINE', dust: true, pieces: TRACKS.meadow.pieces },
  town: { name: 'MAIN STREET', dust: true, pieces: TRACKS.rush.pieces },
}
export const DUST_TRACK_ORDER = DUST_ORDER
export const dustTrackForRace = (raceIndex) => DUST_ORDER[((raceIndex | 0) % DUST_ORDER.length + DUST_ORDER.length) % DUST_ORDER.length]
/** The online cup rides these three in turn (RANDOM ROAD is solo only). */
export const TRACK_ORDER = ['meadow', 'pass', 'rush']
export const TRACK_SEED = 20261010

export const trackForRace = (raceIndex) => TRACK_ORDER[((raceIndex | 0) % TRACK_ORDER.length + TRACK_ORDER.length) % TRACK_ORDER.length]

/**
 * Build a road. Scenery and traffic are seeded, so every phone grows the same
 * roadside and the same cars; a car's position is a pure function of race time.
 * @returns {{ id: string, name: string, segs: any[], finish: number, cars: any[] }}
 */
export function buildTrack(seed, trackId = 'meadow') {
  const def = TRACKS[trackId] || DUST_TRACKS[trackId] || TRACKS.meadow
  const rnd = mulberry32(seed)
  const segs = []
  const lastY = () => (segs.length ? segs[segs.length - 1].y2 : 0)
  const add = (curve, y) => { const n = segs.length; segs.push({ i: n, z: n * SEG, y1: lastY(), y2: y, curve, spr: [], dark: false }) }
  const road = (enter, hold, leave, curve, hill) => {
    const sy = lastY()
    const ey = sy + hill * SEG
    const total = enter + hold + leave
    for (let n = 0; n < enter; n++) add(easeIn(0, curve, n / enter), easeInOut(sy, ey, n / total))
    for (let n = 0; n < hold; n++) add(curve, easeInOut(sy, ey, (enter + n) / total))
    for (let n = 0; n < leave; n++) add(easeInOut(curve, 0, n / leave), easeInOut(sy, ey, (enter + hold + n) / total))
  }
  for (const q of def.pieces(rnd)) road(q[0], q[1], q[2], q[3], q[4])
  const finish = segs.length * SEG
  road(40, 140, 40, 0, 0)
  for (const s of segs) s.dark = Math.floor(s.i / 3) % 2 === 0
  if (def.dust) {
    const feat = buildDustFeatures(segs, { SEG, LANEX, finish, look: trackId, rnd })
    segs[9].spr.push({ k: 'gate', x: 0, v: 0 })
    segs[finish / SEG].spr.push({ k: 'gate', x: 0, v: 1 })
    return { id: trackId, name: def.name, segs, finish, cars: [], dust: true, ...feat }
  }
  for (let i = 4; i < segs.length; i++) {
    const s = segs[i]
    const side = rnd() < 0.5 ? -1 : 1
    if (rnd() < def.trees) s.spr.push({ k: rnd() < 0.5 ? 'pine' : (rnd() < 0.6 ? 'tree' : 'bush'), x: side * (1.4 + rnd() * 2.6), v: rnd() })
    if (rnd() < 0.22) s.spr.push({ k: 'tuft', x: -side * (1.14 + rnd() * 0.5), v: rnd() })
    if (rnd() < def.houses) s.spr.push({ k: 'house', x: side * (3.2 + rnd() * 2.2), v: rnd() })
    if (i % 24 === 0) { s.spr.push({ k: 'flag', x: -1.18, v: (i / 24) % 4 }); s.spr.push({ k: 'flag', x: 1.18, v: (i / 24 + 2) % 4 }) }
    if (i % 24 === 12) s.spr.push({ k: 'lamp', x: (i / 12) % 4 < 2 ? -1.2 : 1.2, v: (i / 12) % 4 < 2 ? 1 : -1 })
    if (i % 170 === 85) s.spr.push({ k: 'board', x: (i % 340 < 170 ? -1 : 1) * 1.75, v: (i / 85) % 4 })
    if (Math.abs(s.curve) > 2.9 && i % 10 === 0) s.spr.push({ k: 'chev', x: s.curve > 0 ? -1.22 : 1.22, v: s.curve > 0 ? 1 : -1 })
  }
  for (let i = 130; i < segs.length - 260; i += def.oil[0] + Math.floor(rnd() * def.oil[1])) {
    segs[i].spr.push({ k: 'oil', x: LANEX[Math.floor(rnd() * 4)] + (rnd() - 0.5) * 0.1 })
  }
  for (let i = 40; i < segs.length - 40; i += 23 + Math.floor(rnd() * 50)) segs[i].spr.push({ k: 'patch', x: (rnd() - 0.5) * 1.7, v: rnd() })
  segs[9].spr.push({ k: 'gate', x: 0, v: 0 })
  segs[finish / SEG].spr.push({ k: 'gate', x: 0, v: 1 })
  const cars = []
  for (let z = 90 * SEG; z < finish - 60 * SEG; z += (def.gap[0] + rnd() * def.gap[1]) * SEG) {
    cars.push({ z0: z, z, x: LANEX[Math.floor(rnd() * 4)], spd: MAXSPD * (0.3 + rnd() * 0.12), col: Math.floor(rnd() * 6), van: rnd() < 0.3 })
  }
  return { id: trackId, name: def.name, segs, finish, cars }
}

export const segAt = (track, z) => track.segs[clamp(Math.floor(z / SEG), 0, track.segs.length - 1)]

// The stretch of roadside the run-off repeats. Longer than the view is deep, so nothing is seen
// twice at once, short enough to start past the finish gate, and a whole number of flag, lamp and
// kerb-stripe periods so the seam does not show.
const RUNOFF_LOOP = 192

/**
 * Segment `i` of the road for drawing, with no last one. A finished rider keeps rolling until the
 * results, for longer than the built road lasts, so past its end the road goes on flat and straight
 * between the last roadside again, with nothing on the tarmac. The built road itself must not grow:
 * its length feeds the seeded scenery, and every phone in a room has to grow the same one.
 */
export function roadSeg(track, i) {
  const { segs } = track
  if (i < segs.length) return segs[i]
  const last = segs[segs.length - 1]
  const from = segs[segs.length - RUNOFF_LOOP + ((i - segs.length) % RUNOFF_LOOP)]
  return { i, z: i * SEG, y1: last.y2, y2: last.y2, curve: 0, spr: from.spr.filter((q) => Math.abs(q.x) > 1), dark: from.dark }
}

export const roadY = (track, z) => {
  const s = segAt(track, z)
  return lerp(s.y1, s.y2, clamp((z - s.z) / SEG, 0, 1))
}

// ── Difficulty ───────────────────────────────────────────────────────────
// Per bot (k = 0, 1, 2): top speed as a share of MAXSPD, and how eagerly it
// hunts and kicks. NORMAL is the prototype's tuning.
export const DIFFICULTY = {
  easy: { label: 'EASY', base: [0.86, 0.88, 0.9, 0.9], aggr: [0.5, 0.7, 0.8, 0.8], band: 0.12 },
  normal: { label: 'NORMAL', base: [0.905, 0.925, 0.945, 0.945], aggr: [0.8, 1.1, 1.3, 1.3], band: 0.1 },
  hard: { label: 'HARD', base: [0.95, 0.97, 0.99, 0.99], aggr: [1.1, 1.4, 1.7, 1.7], band: 0.06 },
}
export const DIFFICULTY_IDS = Object.keys(DIFFICULTY)
export const getDifficulty = (id) => DIFFICULTY[id] || DIFFICULTY.normal

// ── World ────────────────────────────────────────────────────────────────
const GRID_X = [-0.45, 0.45, -0.15, 0.15]

function newRider(i, desc, slot, tune) {
  return {
    i, id: desc.id ?? `r${i}`, name: desc.name ?? `R${i + 1}`, avatar: desc.avatar ?? null,
    bot: !!desc.bot, local: desc.local !== false,
    x: GRID_X[slot % 4], z: 1500 + (slot % 4) * 250,
    vx: 0, xv: 0, speed: 0, lean: 0, state: 'ride', t: 0, tMax: DOWN_T, stag: 0, shield: 0, pips: PIPS, sinceHit: 0,
    kickT: 0, kickSide: 0, kicked: false, cd: 0, draft: 0, done: false, time: 0, hits: 0, offs: 0,
    kickCount: 0, buf: null,
    base: tune.base, aggr: tune.aggr, tx: GRID_X[slot % 4], think: 0, hunt: 0, flash: 0,
    mark: -1, lastDownBy: -1, lastHitBy: -1, hitGuard: 0, paybacks: 0, finishedAt: 0,
    strain: 0, strainT: 0, boost: BOOST_START, boosting: false, boostT: 0, boostLen: 0, bbuf: 0, wantBoost: false, oil: 0, oilPh: 0, nm: {},
    cu: 0, cuTarget: -1, cuGap: 0, rec: 0, recV: 0, sq: 0, susp: 0, suspV: 0, slope: 0, brk: false, look: 0,
    // Ghost bookkeeping (only used while `local` is false).
    seenKick: 0, seenDown: 0, gnet: null, netAt: 0, netState: 0, netLean: 0, netCu: 0,
    // DUST KICK: spooked / hay surge / mud-less wobble, the coil in hand, the lasso in flight, roped and reeling.
    spook: 0, surge: 0, wob: 0, rope: 0, lassoT: 0, lassoN: 0, lastLasso: false, roped: 0, reel: 0, got: new Set(), lassos: 0,
  }
}

/**
 * A fresh race.
 * @param {{ seed?: number, trackId?: string, riders: { id?: string, name?: string, avatar?: string|null, bot?: boolean, local?: boolean }[],
 *   difficulty?: string, gridBackToFront?: number[], phase?: 'count'|'race', seedRng?: number, dust?: boolean }} o
 */
export function createWorld({ seed = TRACK_SEED, trackId = 'meadow', riders, difficulty = 'normal', gridBackToFront = null, phase = 'count', seedRng = seed, dust = false }) {
  const track = buildTrack(seed, dust && !DUST_TRACKS[trackId] ? 'canyon' : trackId)
  const diff = getDifficulty(difficulty)
  const count = Math.min(RIDERS, riders.length)
  let botK = 0
  const slotOf = (i) => {
    if (!gridBackToFront) return i
    const at = gridBackToFront.indexOf(i)
    return at < 0 ? i : at
  }
  const list = riders.slice(0, count).map((d, i) => {
    const tune = d.bot ? { base: diff.base[botK], aggr: diff.aggr[botK++] } : { base: 1, aggr: 1 }
    return newRider(i, d, slotOf(i), tune)
  })
  return {
    track, difficulty: diff, riders: list, cars: track.cars, t: 0, dust: !!track.dust,
    weeds: track.dust ? track.weeds.map((w) => ({ ...w })) : [],
    phase, countT: phase === 'count' ? COUNTDOWN : 0, firstFinishAt: null,
    events: [], rng: mulberry32(seedRng ^ 0x5bd1e995), uiSeed: seed,
  }
}

const humans = (world) => world.riders.filter((r) => !r.bot)

/** A kick lands only on a rider beside the kicker, one lane away at most. */
export function inReach(r, o, side) {
  if (o === r || o.state !== 'ride' || o.shield > 0 || o.done) return false
  const dx = (o.x - r.x) * side
  return Math.abs(o.z - r.z) < REACH_Z && dx > REACH_MIN_X && dx < REACH_X
}

/** The rider a kick would land on right now, or null. Used for the aim cue. */
export function kickTarget(world, r, side) {
  return world.riders.filter((q) => inReach(r, q, side)).sort((a, b) => Math.abs(a.z - r.z) - Math.abs(b.z - r.z))[0] ?? null
}

/** True when `r` sits in the wake of `o`: behind a riding opponent, close, inside the cone. */
export function inWake(r, o) {
  if (o === r || o.state !== 'ride' || o.done) return false
  const dz = o.z - r.z
  if (dz < SLIP_Z_MIN || dz > SLIP_Z_MAX) return false
  const half = SLIP_X_NEAR + (SLIP_X_FAR - SLIP_X_NEAR) * ((dz - SLIP_Z_MIN) / (SLIP_Z_MAX - SLIP_Z_MIN))
  return Math.abs(o.x - r.x) <= half
}

/** The only ways the boost meter grows: a near miss and a slipstream. */
function fillBoost(r, amount) {
  r.boost = Math.min(1, r.boost + amount)
}

/**
 * One tap: spend the whole meter on a burst. Its length is the meter times BOOST_SECS, so a
 * fuller meter lasts longer and the meter reads empty at once. Not while down, finished,
 * already bursting or under BOOST_MIN.
 */
export function tryBoost(world, r) {
  if (r.state !== 'ride' || r.done || r.boosting || r.boost < BOOST_MIN) return false
  r.boostLen = r.boostT = r.boost * BOOST_SECS
  r.boost = 0
  r.boosting = true
  world.events.push({ t: 'boost', by: r.i, secs: r.boostLen })
  return true
}

export function tryKick(world, r, side) {
  if (r.cd > 0 || r.state !== 'ride' || r.stag > 0 || r.done || r.lassoT > 0) return false
  r.kickT = KICK_T; r.kickSide = side; r.kicked = false; r.cd = KICK_CD
  r.kickCount++; r.lastLasso = false
  world.events.push({ t: 'swing', by: r.i })
  return true
}

export function knockOff(world, r, why, by = -1) {
  const lead = world.riders.filter((o) => o !== r && !o.done && o.z > r.z).sort((a, b) => a.z - b.z)[0]
  r.cuTarget = lead ? lead.i : -1
  r.cuGap = lead ? lead.z - r.z : 0
  r.cu = 0
  r.boosting = false; r.boostT = 0; r.oil = 0; r.nm = {}; r.strain = 0
  r.spook = 0; r.surge = 0; r.wob = 0; r.lassoT = 0; r.roped = 0; r.reel = 0
  r.state = 'down'
  r.t = r.tMax = lead ? DOWN_T_BEHIND : DOWN_T
  r.offs++
  r.kickT = 0; r.stag = 0; r.draft = 0; r.buf = null
  r.lastDownBy = why === 'kick' ? by : -1
  world.events.push({ t: 'down', to: r.i, why, by })
}

/**
 * The victim's side of a landed kick: the shove, the stagger and the pip. A
 * second pip from the same attacker inside a second is not taken (the shove
 * still happens), so one rider cannot chain a victim off the bike.
 */
export function applyHit(world, o, from, side) {
  o.vx += side * 1.35
  o.speed *= world.dust ? DUST_KICK_SLOW : 0.82
  if (world.dust) o.spook = SPOOK_T
  o.stag = STAGGER
  o.flash = 0.18
  o.recV += side * 7
  o.sq = 1
  o.sinceHit = 0
  const guarded = o.lastHitBy === from.i && o.hitGuard > 0
  o.lastHitBy = from.i
  o.hitGuard = SAME_ATTACKER_GUARD
  if (!guarded) o.pips--
  world.events.push({ t: 'hit', by: from.i, to: o.i, side, ko: o.pips <= 0, soft: guarded })
  if (o.pips <= 0) {
    // Hitting back the rider who last knocked you off is a payback (bonus cup point).
    knockOff(world, o, 'kick', from.i)
    if (from.local && from.mark === o.i) { from.paybacks++; from.mark = -1; world.events.push({ t: 'payback', by: from.i, to: o.i }) }
    o.mark = from.i
  }
}

/**
 * A kick arriving over the network, addressed to local rider `to`. Dropped if
 * the victim is shielded, down or done (the kicker sees a clang), or if the
 * kicker's ghost is nowhere near (a forged or very stale event). The slack is wide on
 * purpose: a legitimate kick was judged against a view that is a few hundred ms old, and
 * riders move sideways at about 1.5 road half-widths a second.
 */
export function receiveKick(world, to, byIdx, side) {
  const o = world.riders[to]
  const k = world.riders[byIdx]
  if (!o || !k || !o.local || o === k || (side !== 1 && side !== -1) || world.phase === 'count' || world.phase === 'done') return false
  if (Math.abs(k.z - o.z) > REACH_Z * 3 || Math.abs(k.x - o.x) > REACH_X * 4) return false
  if (o.state !== 'ride' || o.shield > 0 || o.done) { world.events.push({ t: 'clang', by: byIdx, to }); return false }
  applyHit(world, o, k, side)
  return true
}

/** The rider a lasso thrown now would catch: the nearest one ahead, close, riding and unshielded. */
export function lassoTarget(world, r) {
  return world.riders
    .filter((o) => o !== r && !o.done && o.state === 'ride' && o.shield <= 0 && o.z > r.z && o.z - r.z <= LASSO_RANGE_Z && Math.abs(o.x - r.x) <= LASSO_RANGE_X)
    .sort((a, b) => a.z - b.z)[0] ?? null
}

/** Tap LASSO: needs a coil in hand. A wind-up everyone can see, then the rope aims itself (`releaseLasso`). */
export function tryLasso(world, r) {
  if (!world.dust || r.rope <= 0 || r.lassoT > 0 || r.kickT > 0 || r.state !== 'ride' || r.stag > 0 || r.done) return false
  r.rope = 0; r.lassoT = LASSO_WIND
  r.kickCount++; r.lassoN = r.kickCount; r.lastLasso = true
  world.events.push({ t: 'lasso', by: r.i })
  return true
}

function releaseLasso(world, r) {
  const o = lassoTarget(world, r)
  if (!o) { world.events.push({ t: 'lassomiss', by: r.i }); return }
  r.reel = REEL_T; r.lassos++
  if (o.local) applyRope(world, o, r)
  else {
    o.flash = 0.18; o.recV += 5
    world.events.push({ t: 'roped', by: r.i, to: o.i, ghost: true })
    world.events.push({ t: 'send', kind: 'lasso', by: r.i, to: o.i, n: r.lassoN })
  }
}

/** The victim's side of a caught rope: a pull back, then ROPED_T at ROPED_TOP of top speed. */
export function applyRope(world, o, from) {
  o.roped = ROPED_T
  o.flash = 0.18; o.recV += 5; o.sq = 1
  world.events.push({ t: 'roped', by: from.i, to: o.i })
}

/**
 * A lasso arriving over the network, addressed to local rider `to`. Judged like a kick: the thrower's
 * phone aimed it at a ghost, and this phone only checks it with wide slack (the thrower must be behind
 * and not far). A shielded, fallen or finished rider slips the loop.
 */
export function receiveLasso(world, to, byIdx) {
  const o = world.riders[to]
  const k = world.riders[byIdx]
  if (!world.dust || !o || !k || !o.local || o === k || world.phase === 'count' || world.phase === 'done') return false
  if (o.z - k.z < -REACH_Z || o.z - k.z > LASSO_RANGE_Z * 3 || Math.abs(k.x - o.x) > LASSO_RANGE_X * 4) return false
  if (o.state !== 'ride' || o.shield > 0 || o.done) { world.events.push({ t: 'clang', by: byIdx, to }); return false }
  applyRope(world, o, k)
  return true
}

function botDrive(world, r) {
  const { riders, cars } = world
  r.think -= DT; r.hunt -= DT
  if (r.think <= 0) {
    r.think = 0.16 + world.rng() * 0.1
    const danger = world.dust
      ? (x) => world.track.haz.some((h) => { const dz = h.z - r.z; return dz > -250 && dz < 4800 && Math.abs(h.x - x) < h.hw + 0.17 })
        || world.weeds.some((w) => { const dz = w.z - r.z; return dz > -250 && dz < 2400 && Math.abs(w.x - x) < 0.3 })
      : (x) => cars.some((c) => { const dz = c.z - r.z; return dz > -250 && dz < 2400 && Math.abs(c.x - x) < 0.31 })
    // In the west a bot also goes for the nearest hay (or a coil when its hand is empty) that is ahead and clear.
    const loot = world.dust ? world.track.hay.find((q) => q.z - r.z > 300 && q.z - r.z < 4800 && Math.abs(q.x - r.x) < 0.8 && !r.got.has(q.id) && (q.k === 'hay' || r.rope <= 0) && !danger(q.x)) : null
    if (danger(r.x) || danger(r.tx)) {
      const free = LANEX.filter((l) => !danger(l)).sort((a, b) => Math.abs(a - r.x) - Math.abs(b - r.x))
      if (free.length) r.tx = free[0]
    } else if (loot && world.rng() < 0.8) {
      r.tx = clamp(loot.x, -0.95, 0.95)
    } else if (r.hunt <= 0) {
      const prey = riders.find((o) => o !== r && o.state === 'ride' && !o.done && Math.abs(o.z - r.z) < 800 && Math.abs(o.x - r.x) < 0.8)
      if (prey && world.rng() < 0.45 * r.aggr) { r.tx = clamp(prey.x + (Math.sign(r.x - prey.x) || 1) * 0.22, -0.85, 0.85); r.hunt = 1.1 }
      else if (world.rng() < 0.06) r.tx = LANEX[Math.floor(world.rng() * 4)]
    }
  }
  for (const side of [-1, 1]) {
    const o = riders.find((q) => inReach(r, q, side))
    if (o && r.strain < 0.55 && world.rng() < (o.bot ? 0.9 : 0.85) * r.aggr * DT) tryKick(world, r, side)
  }
  if (world.dust && r.rope > 0 && r.lassoT <= 0 && lassoTarget(world, r) && world.rng() < 1.4 * r.aggr * DT) tryLasso(world, r)
  // A bot taps boost once the meter is half full, on a straight, with someone to chase.
  if (!r.boosting && r.boost >= 0.5 && Math.abs(segAt(world.track, r.z).curve) < 1.2 && riders.some((o) => o.z > r.z && o.z - r.z < 6000)) r.wantBoost = true
  return clamp((r.tx - r.x) * 7, -1, 1)
}

/** Mean position of the people still riding: bots slow down when they are far ahead of it. */
function humanFocus(world) {
  const hs = humans(world).filter((r) => !r.done)
  if (!hs.length) return null
  return hs.reduce((a, r) => a + r.z, 0) / hs.length
}

/**
 * Everything the rider crossed this step on a Western road: hay and coils are picked up (personal, so
 * nothing goes over the network), mud slows, a rock or cactus costs a horseshoe, a log throws the
 * rider, and a tumbleweed rolling across the trail costs a little speed. A remount shield ignores
 * the hazards but still takes hay.
 */
function dustHazards(world, r, zi) {
  const { track } = world
  const last = Math.floor(r.z / SEG)
  const hurt = () => { r.pips = Math.max(1, r.pips - 1); r.sinceHit = 0; r.flash = 0.18; r.sq = 1 }
  for (let si = zi + 1; si <= last && r.state === 'ride'; si++) {
    const seg = track.segs[si]
    if (!seg) break
    for (const q of seg.spr) {
      const dx = Math.abs(q.x - r.x)
      if (q.k === 'hay' && dx < HAY_GRAB_X && !r.got.has(q.id)) {
        r.got.add(q.id); fillBoost(r, HAY_FILL); r.surge = HAY_SURGE_T
        world.events.push({ t: 'hay', to: r.i, fill: HAY_FILL })
      } else if (q.k === 'coil' && dx < COIL_GRAB_X && !r.got.has(q.id) && r.rope <= 0) {
        r.got.add(q.id); r.rope = 1
        world.events.push({ t: 'coil', to: r.i })
      } else if (r.shield > 0 || r.done) continue
      else if (q.k === 'oil' && dx < 0.15) {
        if (r.oil <= 0.3) { r.speed *= OIL_GRAB; world.events.push({ t: 'oil', to: r.i }) }
        r.oil = OIL_T; r.vx += (world.rng() < 0.5 ? -1 : 1) * 0.6; r.recV += (world.rng() - 0.5) * 12
      } else if (q.k === 'rock' && dx < ROCK_HIT_X) {
        r.speed *= ROCK_SLOW; r.stag = STAGGER; hurt()
        world.events.push({ t: 'rock', to: r.i })
      } else if (q.k === 'cactus' && dx < CACTUS_HIT_X) {
        r.speed *= CACTUS_SLOW; r.vx -= (Math.sign(r.x) || 1) * 0.9; hurt()
        world.events.push({ t: 'cactus', to: r.i })
      } else if (q.k === 'log' && dx < LOG_HIT_X) {
        r.vx = (Math.sign(r.x - q.x) || 1) * 0.7
        knockOff(world, r, 'log')
        return
      }
    }
  }
  if (r.state !== 'ride') return
  for (let wi = 0; wi < world.weeds.length; wi++) {
    const w = world.weeds[wi]
    const key = `w${wi}`
    if (Math.abs(w.z - r.z) < WEED_HIT_Z && Math.abs(w.x - r.x) < WEED_HIT_X) {
      if (r.shield > 0 || r.done || r.nm[key]) continue
      r.nm[key] = 1; r.speed *= WEED_SLOW; r.wob = WEED_WOBBLE; r.recV += (w.x > r.x ? 1 : -1) * 6
      world.events.push({ t: 'weed', to: r.i })
    } else delete r.nm[key]
  }
}

function stepRider(world, r, input) {
  const { track } = world
  const s = segAt(track, r.z)
  const sp = r.speed / MAXSPD
  r.cd = Math.max(0, r.cd - DT); r.shield = Math.max(0, r.shield - DT); r.flash = Math.max(0, r.flash - DT)
  r.hitGuard = Math.max(0, r.hitGuard - DT)
  if (r.state === 'down') {
    r.t -= DT; r.speed *= Math.exp(-2.6 * DT); r.z += r.speed * DT; r.x += r.vx * DT; r.vx *= Math.exp(-4 * DT)
    if (r.t <= 0) {
      r.state = 'ride'
      r.cu = r.cuTarget >= 0 ? CATCHUP_MAX : 0
      r.speed = MAXSPD * (r.cu ? REMOUNT_SPD_BEHIND : REMOUNT_SPD)
      r.shield = SHIELD; r.pips = PIPS; r.strain = 0
      r.x = clamp(r.x, -0.85, 0.85); r.vx = 0
      world.events.push({ t: 'up', to: r.i, catchUp: r.cu > 0 })
    }
    return
  }
  let steer
  if (r.done) steer = clamp((r.tx - r.x) * 4, -1, 1)
  else if (r.bot) steer = botDrive(world, r)
  else {
    steer = input?.steer || 0
    // A press during the cooldown is held for a moment, so a kick is never eaten.
    if (input?.kick) r.buf = { side: input.kick, t: KICK_BUFFER }
    if (r.buf) {
      if (tryKick(world, r, r.buf.side)) r.buf = null
      else { r.buf.t -= DT; if (r.buf.t <= 0) r.buf = null }
    }
    if (input?.boost) r.bbuf = BOOST_BUFFER
    if (input?.lasso) tryLasso(world, r)
  }
  if (r.oil > 0) {
    // The wander: a sway that fades with the slick.
    r.oilPh += DT * 17
    steer = clamp(steer * 0.75 + Math.sin(r.oilPh) * OIL_WOBBLE * Math.min(1, r.oil / 0.4), -1, 1)
    r.oil = Math.max(0, r.oil - DT)
  }
  if (r.wob > 0) {
    r.oilPh += DT * 17
    steer = clamp(steer * 0.8 + Math.sin(r.oilPh) * 0.5 * Math.min(1, r.wob / 0.3), -1, 1)
    r.wob = Math.max(0, r.wob - DT)
  }
  if (r.stag > 0) { r.stag -= DT; steer *= 0.35 }
  if (r.strainT > 0) r.strainT -= DT; else r.strain = Math.max(0, r.strain - STRAIN_DECAY * DT)
  steer *= 1 - 0.4 * Math.min(1, r.strain)
  // Boost: one tap spends the whole meter. A tap during the stagger is held for a moment, like a kick.
  if (r.bot) { if (r.wantBoost) { tryBoost(world, r); r.wantBoost = false } }
  else if (r.bbuf > 0) {
    if (r.stag <= 0 && tryBoost(world, r)) r.bbuf = 0
    else {
      r.bbuf -= DT
      if (r.bbuf <= 0 && r.boost < BOOST_MIN && !r.boosting && !r.done) world.events.push({ t: 'boostdry', to: r.i })
    }
  }
  if (r.boosting) { r.boostT -= DT; if (r.boostT <= 0) { r.boosting = false; r.boostT = 0 } }
  // Body springs: a hit rocks the rider and settles; crests and dips load the suspension.
  r.recV += (-r.rec * 170 - r.recV * 8) * DT; r.rec += r.recV * DT; r.sq *= Math.exp(-9 * DT)
  const slope = (s.y2 - s.y1) / SEG
  r.suspV += (r.slope - slope) * sp * 2600; r.slope = slope
  r.suspV += (-r.susp * 130 - r.suspV * 11) * DT; r.susp = clamp(r.susp + r.suspV * DT, -7, 7)
  r.look = lerp(r.look, r.kickT > 0 ? r.kickSide : steer * 0.5, 1 - Math.exp(-12 * DT))
  r.lean = lerp(r.lean, steer, 1 - Math.exp(-10 * DT))
  // Slipstream: sit in another rider's wake for a moment and it charges the meter while you stay.
  const lead = world.riders.find((o) => inWake(r, o))
  r.draft = clamp(r.draft + (lead ? DT : -2 * DT), 0, 1.2)
  if (lead && r.draft > SLIPSTREAM_AFTER && !r.boosting && !r.done) fillBoost(r, SLIP_FILL * DT)
  let top = r.base
  if (r.bot && !r.done) {
    const focus = humanFocus(world)
    if (focus != null) top -= world.difficulty.band * clamp((r.z - focus) / 5000, -1, 1)
  }
  if (r.draft > SLIPSTREAM_AFTER) top *= SLIPSTREAM_TOP
  if (r.boosting) top *= BOOST_TOP
  if (r.cu > 0) {
    const L = world.riders[r.cuTarget]
    r.cu -= DT
    if (!L || L.z - r.z <= r.cuGap || r.done) r.cu = 0
    else top *= CATCHUP_TOP
  }
  if (r.oil > 0) top *= lerp(1, OIL_TOP, Math.min(1, r.oil / 0.3))
  if (world.dust) {
    if (r.spook > 0) { r.spook = Math.max(0, r.spook - DT); top *= SPOOK_TOP }
    if (r.surge > 0) { r.surge = Math.max(0, r.surge - DT); top *= HAY_SURGE_TOP }
    if (r.roped > 0) { r.roped = Math.max(0, r.roped - DT); top *= ROPED_TOP }
    if (r.reel > 0) { r.reel = Math.max(0, r.reel - DT); top *= REEL_TOP }
    if (r.lassoT > 0) {
      r.lassoT -= DT
      if (r.lassoT <= 0) { r.lassoT = 0; releaseLasso(world, r) }
    }
  }
  if (Math.abs(r.x) > 1) top = Math.min(top, 0.42)
  if (r.done) top = 0.3
  const target = top * MAXSPD
  r.brk = r.speed > target + 40
  if (r.stag <= 0 && r.speed < target) r.speed = Math.min(target, r.speed + (MAXSPD / 5.5) * (r.cu > 0 ? CATCHUP_ACCEL : r.boosting ? 2 : 1) * DT)
  else if (r.speed > target) r.speed = Math.max(target, r.speed - (MAXSPD / 2.2) * DT)
  r.x += steer * 1.55 * DT * (0.35 + 0.65 * sp) + r.vx * DT - s.curve * sp * sp * 0.2 * DT
  r.vx *= Math.exp(-6 * DT)
  r.x = clamp(r.x, -MAX_X, MAX_X)
  const zi = Math.floor(r.z / SEG)
  r.z += r.speed * DT
  // Oil: slows you and makes the bike wander for a moment, never a pip.
  if (world.dust) dustHazards(world, r, zi)
  else if (Math.floor(r.z / SEG) !== zi && r.shield <= 0) {
    for (const q of segAt(track, r.z).spr) {
      if (q.k === 'oil' && Math.abs(q.x - r.x) < 0.15) {
        if (r.oil <= 0.3) { r.speed *= OIL_GRAB; world.events.push({ t: 'oil', to: r.i }) }
        r.oil = OIL_T; r.vx += (world.rng() < 0.5 ? -1 : 1) * 0.6; r.recV += (world.rng() - 0.5) * 12
      }
    }
  }
  // The kick lands on one frame, in the kicker's own view of the road.
  if (r.kickT > 0) {
    r.kickT -= DT
    if (!r.kicked && KICK_T - r.kickT >= KICK_HIT_AT) {
      r.kicked = true
      const o = kickTarget(world, r, r.kickSide)
      if (o) {
        r.strain += STRAIN_HIT; r.hits++
        if (world.dust) { fillBoost(r, KICK_FILL); world.events.push({ t: 'spurs', to: r.i, fill: KICK_FILL }) }
        if (o.local) applyHit(world, o, r, r.kickSide)
        else {
          // A ghost: show the blow now, let the victim's phone decide what it costs.
          o.flash = 0.18; o.recV += r.kickSide * 7; o.sq = 1
          world.events.push({ t: 'hit', by: r.i, to: o.i, side: r.kickSide, ko: o.pips <= 1, ghost: true })
          world.events.push({ t: 'send', kind: 'kick', by: r.i, to: o.i, side: r.kickSide })
        }
      } else {
        r.speed *= 0.97; r.strain += STRAIN_MISS
        world.events.push({ t: 'miss', by: r.i })
      }
      r.strainT = STRAIN_HOLD; r.recV -= r.kickSide * (2.5 + 7 * Math.min(1, r.strain)); r.vx -= r.kickSide * 0.3 * Math.min(1, r.strain)
      if (r.strain > 1) knockOff(world, r, 'over')
    }
  }
  r.sinceHit += DT
  if (r.pips < PIPS && r.sinceHit > PIP_REGEN) { r.pips++; r.sinceHit = 0 }
  // Traffic: a hit knocks you off; passing one without touching it, close, earns boost.
  if (r.state === 'ride') {
    const cars = world.cars
    for (let ci = 0; ci < cars.length; ci++) {
      const c = cars[ci]
      const dx = Math.abs(c.x - r.x)
      if (Math.abs(c.z - r.z) < CAR_HIT_Z) {
        if (r.shield > 0 || r.done) continue
        if (dx < CAR_HIT_X) { r.vx = (Math.sign(r.x - c.x) || 1) * 0.7; knockOff(world, r, 'car'); break }
        r.nm[ci] = Math.min(r.nm[ci] ?? Infinity, dx)
      } else if (r.nm[ci] !== undefined) {
        const gap = r.nm[ci]
        delete r.nm[ci]
        if (gap <= NEAR_MISS_X && r.speed > c.spd) {
          fillBoost(r, NEAR_MISS_FILL)
          world.events.push({ t: 'nearmiss', to: r.i, side: Math.sign(c.x - r.x) || 1, fill: NEAR_MISS_FILL })
        }
      }
    }
  }
  if (!r.done && r.z >= track.finish) {
    r.done = true; r.time = world.t; r.tx = LANEX[r.i % 4]
    if (world.firstFinishAt == null) world.firstFinishAt = world.t
    world.events.push({ t: 'finish', to: r.i, time: r.time })
  }
}

/** Visual-only upkeep for a ghost: spring settle, timers and the swing animation. */
function stepGhost(world, r) {
  r.flash = Math.max(0, r.flash - DT)
  r.recV += (-r.rec * 170 - r.recV * 8) * DT; r.rec += r.recV * DT; r.sq *= Math.exp(-9 * DT)
  const s = segAt(world.track, r.z)
  const sp = r.speed / MAXSPD
  const slope = (s.y2 - s.y1) / SEG
  r.suspV += (r.slope - slope) * sp * 2600; r.slope = slope
  r.suspV += (-r.susp * 130 - r.suspV * 11) * DT; r.susp = clamp(r.susp + r.suspV * DT, -7, 7)
  r.look = lerp(r.look, r.kickT > 0 ? r.kickSide : r.netLean * 0.5, 1 - Math.exp(-12 * DT))
  r.lean = lerp(r.lean, r.netLean, 1 - Math.exp(-10 * DT))
  if (r.kickT > 0) r.kickT -= DT
  if (r.lassoT > 0) r.lassoT -= DT
  if (r.state === 'down' && r.t > 0) r.t -= DT
  r.shield = Math.max(0, r.shield - DT)
  r.oil = Math.max(0, r.oil - DT)
  r.oilPh += DT * 17
  r.brk = false
}

/**
 * Advance the world one fixed step. `inputs[i]` is `{ steer, kick, boost }` for
 * rider i (only read for local human riders); a `kick` is consumed. Online, pass
 * `clockT` (seconds since the shared go signal) so traffic and finish times agree
 * across phones; solo accumulates dt.
 */
export function step(world, inputs = [], dt = DT, clockT = null) {
  if (world.phase === 'count') {
    world.countT -= DT
    if (world.countT <= 0) { world.phase = 'race'; world.events.push({ t: 'go' }) }
    return
  }
  if (world.phase === 'done') return
  world.t = clockT != null ? clockT : world.t + dt
  for (const c of world.cars) c.z = c.z0 + c.spd * world.t
  for (const w of world.weeds) Object.assign(w, weedAt(w, world.t))
  for (const r of world.riders) {
    if (r.local) {
      const px = r.x
      stepRider(world, r, inputs[r.i])
      r.xv = (r.x - px) / DT // sideways speed, sent so a friend's phone can keep the bike moving between reports
    } else stepGhost(world, r)
  }
  // Riders lean on each other instead of overlapping (each phone moves its own).
  const rs = world.riders
  for (let a = 0; a < rs.length; a++) {
    for (let b = a + 1; b < rs.length; b++) {
      const p = rs[a]; const q = rs[b]
      if (p.state !== 'ride' || q.state !== 'ride') continue
      const dx = q.x - p.x
      if (Math.abs(q.z - p.z) < 230 && Math.abs(dx) < 0.15) {
        const push = (0.15 - Math.abs(dx)) * (dx >= 0 ? 1 : -1) * 0.5
        if (p.local) p.x -= push
        if (q.local) q.x += push
      }
    }
  }
  for (const k of Object.keys(inputs)) if (inputs[k]) { inputs[k].kick = 0; inputs[k].boost = false; inputs[k].lasso = false }
  if (world.phase === 'race' && raceShouldEnd(world)) { world.phase = 'finishing'; world.countT = FINISH_GRACE }
  if (world.phase === 'finishing') {
    world.countT -= DT
    if (world.countT <= 0) { world.phase = 'done'; world.events.push({ t: 'results' }) }
  }
}

/** Everyone who is not a bot has finished, the first finisher is 20 s ahead, or time ran out. */
export function raceShouldEnd(world) {
  const hs = humans(world)
  if (hs.length && hs.every((r) => r.done)) return true
  if (world.firstFinishAt != null && world.t - world.firstFinishAt > RACE_END_AFTER_FIRST) return true
  return world.t > RACE_MAX
}

/** Finished riders by time, then the rest by distance. */
export function standings(world) {
  return world.riders.slice().sort((a, b) => ((a.done && b.done) ? a.time - b.time : a.done ? -1 : b.done ? 1 : b.z - a.z))
}
export const placeOf = (world, r) => standings(world).indexOf(r) + 1

// ── Cup ──────────────────────────────────────────────────────────────────
/** Cup points for a finishing order (rider index list, best first): 3 / 2 / 1 / 0, plus one payback bonus. */
export function cupAward(order, paybacks = {}) {
  const out = {}
  order.forEach((id, place) => {
    out[id] = (CUP_POINTS[place] ?? 0) + (paybacks[id] > 0 ? PAYBACK_BONUS : 0)
  })
  return out
}

/** Grid for the next race: last place starts in front. Ids from the back of the grid to the front. */
export function nextGrid(orderBestFirst) {
  return orderBestFirst.slice()
}

// ── Network state ────────────────────────────────────────────────────────
// A rider's report: small integers, one flat object, so a write is a few dozen
// bytes. Everything is re-validated on read: stats are written by clients.
export const SYNC_MS = 100
/** Sideways speed cap on the wire, lane units per second (steering tops out near 1.6; the rules cap the wire value at 2000). */
const VX_MAX = 2

/**
 * `sq` is a counter the sender bumps on every report, `vx` the sideways speed in
 * thousandths of a lane unit per second; both are optional on the wire so a report
 * from an older build still decodes.
 * @returns {Record<string, number>}
 */
export function encodeRider(r, serverMs, seq = 0) {
  return {
    z: Math.round(r.z), x: Math.round(r.x * 1000), v: Math.round((r.speed / MAXSPD) * 1000),
    vx: Math.round(clamp(r.xv || 0, -VX_MAX, VX_MAX) * 1000),
    s: r.state === 'down' ? 1 : 0, ln: Math.round(clamp(r.lean, -1, 1) * 100),
    pp: r.pips, bo: r.boosting ? 1 : 0, sh: r.shield > 0 ? 1 : 0, sg: r.stag > 0 ? 1 : 0, cu: r.cu > 0 ? 1 : 0, ol: r.oil > 0 ? 1 : 0, bm: Math.round(clamp(r.boost, 0, 1) * 100),
    kn: r.kickCount, ks: r.lastLasso ? 2 : r.kickSide > 0 ? 1 : 0, ro: r.roped > 0 ? 1 : 0, dn: r.offs, dw: r.lastDownBy + 1,
    hk: r.hits, pb: r.paybacks, fin: r.done ? Math.max(1, Math.round(r.time * 1000)) : 0,
    at: Math.round(serverMs), sq: Math.max(0, Math.round(seq)),
  }
}

/**
 * The fields of `report` that `node`, the rider's node as the room holds it now, does not have yet.
 * Only these are written: the database checks the whole room's rules once per field, so whole reports
 * from four riders at 10 Hz (over 800 checks a second) can queue up and arrive seconds late. Compare
 * with the room, not with the last report sent, so a refused write or another phone's is put right.
 */
export function changedFields(report, node) {
  return Object.fromEntries(Object.entries(report).filter(([field, value]) => node?.[field] !== value))
}

const num = (v, lo, hi, d = 0) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? clamp(Number(v), lo, hi) : d)

/** Sanitise a report read from the room. Returns null if there is nothing usable. */
export function decodeRider(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  if (!Number.isFinite(Number(raw.z))) return null
  return {
    z: num(raw.z, 0, 1e7), x: num(raw.x, -2000, 2000) / 1000, v: num(raw.v, 0, 1400) / 1000,
    vx: num(raw.vx, -VX_MAX * 1000, VX_MAX * 1000) / 1000, sq: Math.round(num(raw.sq, 0, 1e12)),
    s: raw.s === 1 || raw.s === '1' ? 1 : 0, ln: num(raw.ln, -100, 100) / 100,
    pp: Math.round(num(raw.pp, 0, PIPS, PIPS)), bo: raw.bo ? 1 : 0, sh: raw.sh ? 1 : 0, sg: raw.sg ? 1 : 0, cu: raw.cu ? 1 : 0, ol: raw.ol ? 1 : 0, bm: Math.round(num(raw.bm, 0, 100)) / 100,
    kn: Math.round(num(raw.kn, 0, 9999)), ks: Number(raw.ks) === 2 ? 2 : raw.ks ? 1 : 0, ro: raw.ro ? 1 : 0, dn: Math.round(num(raw.dn, 0, 9999)), dw: Math.round(num(raw.dw, 0, RIDERS)),
    hk: Math.round(num(raw.hk, 0, 9999)), pb: Math.round(num(raw.pb, 0, 99)), fin: Math.round(num(raw.fin, 0, 1e7)),
    at: num(raw.at, 0, 1e15),
  }
}

// ── Ghost smoothing ──────────────────────────────────────────────────────
// Reports arrive at ~10 Hz and in bursts (a reliable socket holds them back and
// then delivers several). A ghost is therefore drawn a little in the past from a
// short buffer of reports and interpolated between the two that bracket that
// moment; only when the buffer runs dry does it extrapolate, briefly.

/** How far behind real time a ghost is drawn: a report and a half, plus room for jitter. */
export const GHOST_DELAY_MS = 140
/** Longest a ghost is carried past its newest report before it simply holds. */
export const GHOST_EXTRAP_MS = 250
const GHOST_BUF = 8
const GHOST_OFFSET_WINDOW = 40

/** Empty per-rider buffer. */
export function createGhostNet() {
  return { buf: [], deltas: [], lastAt: -1, lastSq: -1, lastT: -Infinity }
}

/**
 * Add a report to a ghost's buffer. `arrivalMs` is when this phone received it,
 * on this phone's server clock. A report is stamped with the sender's own clock
 * (`at`); the difference to arrival mixes real delay with the clock error between
 * the two phones, so the offset used is the smallest one seen over the last
 * reports (the least-delayed packet), which is steady, and a sample's time is the
 * sender's `at` plus that offset. A report with no `at` (older build) is timed by
 * its arrival. Returns false for a duplicate or an out-of-order report.
 */
export function pushGhostSample(net, snap, arrivalMs) {
  if (!snap) return false
  const last = net.buf[net.buf.length - 1]
  if (snap.at > 0) {
    if (snap.at < net.lastAt || (snap.at === net.lastAt && !(snap.sq > net.lastSq))) return false
  } else if (last && last.z === snap.z && last.x === snap.x && last.v === snap.v * MAXSPD) return false
  let t = arrivalMs
  if (snap.at > 0) {
    net.deltas.push(arrivalMs - snap.at)
    if (net.deltas.length > GHOST_OFFSET_WINDOW) net.deltas.shift()
    t = snap.at + Math.min(...net.deltas)
    net.lastAt = snap.at; net.lastSq = snap.sq
  }
  if (t <= net.lastT) t = net.lastT + 1 // time only moves forward
  net.lastT = t
  net.buf.push({ t, z: snap.z, x: snap.x, v: snap.v * MAXSPD, vx: snap.vx || 0, s: snap.s })
  if (net.buf.length > GHOST_BUF) net.buf.shift()
  return true
}

/**
 * Where the ghost is at `renderT` (receiver server clock, already shifted back by
 * the render delay). Interpolates between the bracketing reports; past the newest
 * it carries z at the reported speed and x at the reported sideways speed for at
 * most GHOST_EXTRAP_MS; before the oldest it holds the oldest.
 * @returns {{ z: number, x: number } | null}
 */
export function sampleGhost(net, renderT) {
  const buf = net.buf
  if (!buf.length) return null
  const first = buf[0]; const last = buf[buf.length - 1]
  if (renderT <= first.t) return { z: first.z, x: first.x }
  if (renderT >= last.t) {
    const dt = Math.min(renderT - last.t, GHOST_EXTRAP_MS) / 1000
    return { z: last.z + (last.s ? 0 : last.v * dt), x: clamp(last.x + last.vx * dt, -MAX_X, MAX_X) }
  }
  let i = buf.length - 2
  while (i > 0 && buf[i].t > renderT) i--
  const a = buf[i]; const b = buf[i + 1]
  // Snap only across a jump the reported speed cannot explain (respawn, teleport);
  // a late report at speed is a long segment, not a jump, and is interpolated.
  const reach = Math.max(a.v, b.v) * (b.t - a.t) / 1000 * 2 + 2500
  if (Math.abs(b.z - a.z) > reach) return { z: renderT >= b.t ? b.z : a.z, x: renderT >= b.t ? b.x : a.x }
  const k = (renderT - a.t) / (b.t - a.t)
  return { z: a.z + (b.z - a.z) * k, x: a.x + (b.x - a.x) * k }
}

/**
 * Keep the newest arrival per rider from a stats node, so the receive time of a
 * report is the moment the listener saw it, not the next animation frame.
 * `prev` is the previous result; entries whose report did not change are reused.
 * @param {Record<string, {raw: any, snap: any, at: number}>} prev
 * @param {Record<string, any> | null} stats
 */
export function trackArrivals(prev, stats, nowMs) {
  const out = {}
  for (const [id, raw] of Object.entries(stats || {})) {
    const old = prev[id]
    const same = old && old.raw && raw && old.raw.at === raw.at && old.raw.sq === raw.sq && old.raw.z === raw.z && old.raw.x === raw.x && old.raw.kn === raw.kn && old.raw.fin === raw.fin && old.raw.s === raw.s
    out[id] = same ? old : { raw, snap: decodeRider(raw), at: nowMs }
  }
  return out
}

/**
 * Place ghost `r` from its reports. The newest report (`snap`, received at
 * `arrivalMs`) goes into the ghost's buffer; position is then sampled a short
 * moment in the past (see pushGhostSample / sampleGhost). Everything else a
 * report carries (flags, kicks, falls) is applied from the newest report at once.
 * Returns the events this report implies for the local player: a new kick swing
 * (animation only) and a knock-off by `meIdx`.
 */
export function applyGhost(world, r, snap, nowMs, meIdx = -1, arrivalMs = nowMs) {
  if (!snap || r.local) return
  const speed = snap.v * MAXSPD
  const fresh = !r.gnet
  if (fresh) r.gnet = createGhostNet()
  pushGhostSample(r.gnet, snap, arrivalMs)
  const at = sampleGhost(r.gnet, nowMs - GHOST_DELAY_MS)
  if (at) { r.z = at.z; r.x = at.x }
  r.speed = speed; r.netLean = snap.ln
  r.netAt = snap.at
  r.stag = snap.sg ? 0.3 : 0
  r.shield = snap.sh ? Math.max(r.shield, 0.2) : 0
  r.boosting = !!snap.bo
  r.roped = snap.ro ? Math.max(r.roped, 0.3) : 0
  r.oil = snap.ol ? Math.max(r.oil, 0.3) : 0
  r.cu = snap.cu ? 1 : 0
  r.pips = snap.pp
  r.hits = snap.hk; r.paybacks = snap.pb
  const wasDown = r.state === 'down'
  if (snap.s) {
    if (!wasDown) { r.state = 'down'; r.tMax = r.t = snap.cu || r.cuTarget >= 0 ? DOWN_T_BEHIND : DOWN_T; r.offs = snap.dn }
  } else if (wasDown) { r.state = 'ride'; r.t = 0 }
  if (snap.kn > r.seenKick) {
    if (!fresh) {
      // ks 2 is a lasso (the rope winds up for LASSO_WIND), 1 a kick to the right, 0 to the left.
      if (snap.ks === 2) r.lassoT = LASSO_WIND
      else { r.kickT = KICK_T; r.kickSide = snap.ks ? 1 : -1; r.kicked = true }
    }
    r.seenKick = snap.kn
  }
  if (snap.fin > 0 && !r.done) { r.done = true; r.time = snap.fin / 1000; r.tx = r.x }
  if (snap.dn > r.seenDown) {
    // The ghost was knocked off. If it was me who did it, and they had marked me, that is a payback.
    if (!fresh && meIdx >= 0 && snap.dw === meIdx + 1) {
      const me = world.riders[meIdx]
      world.events.push({ t: 'ghostdown', by: meIdx, to: r.i })
      if (me && me.local && me.mark === r.i) { me.paybacks++; me.mark = -1; world.events.push({ t: 'payback', by: meIdx, to: r.i }) }
    }
    r.seenDown = snap.dn
  }
}

/** Promote a bot that was a ghost to a local one (the room coordinator changed). */
export function promoteBot(r) {
  r.local = true
  r.tx = r.x; r.think = 0; r.hunt = 0
  r.speed = Math.max(r.speed, 0)
  r.kickT = 0; r.buf = null
}
/** The reverse: this phone stops driving the bot and follows its reports instead. */
export function demoteBot(r) {
  r.local = false
  r.netAt = 0; r.gnet = null
}

/** Shared-state key for a kick sent over the network: `victimId|side` under the kicker's `k/{n}`. */
export const kickKey = (victimId, side) => `${victimId}|${side > 0 ? 1 : -1}`
export function parseKick(v) {
  if (typeof v !== 'string') return null
  const at = v.lastIndexOf('|')
  if (at < 1) return null
  if (v.slice(at + 1) === 'L') return { to: v.slice(0, at), side: 0, lasso: true }
  const side = v.slice(at + 1) === '1' ? 1 : v.slice(at + 1) === '-1' ? -1 : 0
  return side ? { to: v.slice(0, at), side } : null
}

// ── Race entries (RaceShell) ─────────────────────────────────────────────
/** Normalise one rider's stats node (Firebase may hand back anything). */
export function normalizeStats(raw) {
  const snap = decodeRider(raw)
  const k = raw && typeof raw.k === 'object' && raw.k ? raw.k : {}
  return snap ? { ...snap, k } : null
}

/** Finished by time, otherwise by distance (smaller sortKey is better). */
export function raceEntry(stats) {
  const s = decodeRider(stats)
  if (!s) return { sortKey: null, score: null }
  if (s.fin > 0) return { sortKey: [0, s.fin], score: s.fin }
  return { sortKey: [1, -Math.round(s.z)], score: null }
}
export const raceIsDone = (stats) => (decodeRider(stats)?.fin ?? 0) > 0
export const raceIsDownOrIdle = (stats) => !decodeRider(stats)

/** Seconds as M:SS.cc */
export function formatRaceTime(t) {
  if (!Number.isFinite(t) || t < 0) return '-:--.--'
  return `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`
}

// ── The room's riders and the cup ────────────────────────────────────────
export const isBotId = (id) => /^bot[0-9]$/.test(String(id))

/**
 * Everyone on the road, in seat order: the racers (sorted, as RaceShell
 * normalises them) and bots (`bot1`, `bot2`, …) in the empty seats up to four.
 * Every phone derives the same list, so seat colours and numbers agree.
 */
export function rosterOf(racerIds) {
  const humans = [...(racerIds || [])].sort().slice(0, RIDERS)
  const bots = Array.from({ length: RIDERS - humans.length }, (_, k) => `bot${k + 1}`)
  return [...humans, ...bots]
}

/** The shell's `decided` hook: the race ends 20 s after the first rider (bots too) crosses the line. */
export function raceDecided(statsById, racers, { now, round }) {
  const goAt = (round?.startedAt ?? 0) + RACE_COUNTDOWN_MS
  let first = Infinity
  for (const raw of Object.values(statsById || {})) {
    const d = decodeRider(raw)
    if (d && d.fin > 0) first = Math.min(first, goAt + d.fin)
  }
  return first < Infinity && now - first > RACE_END_AFTER_FIRST * 1000
}

/**
 * True once any phone may end the round: its deadline passed, or `raceDecided`. Every phone stops
 * reporting from then on, because the round ends in a transaction on the whole room and riders
 * still writing at 10 Hz keep it from committing.
 */
export const raceCanEnd = (statsById, round, now) => (round?.endsAt != null && now >= round.endsAt)
  || raceDecided(statsById, round?.racers, { now, round })

/**
 * The shell's `decorate` hook: place everyone (bots included) from the round's
 * reports, give each person the cup points for their place, and keep the order
 * so the next race starts with last place in front.
 * @returns {{ points: Record<string, number>, grid: string[] }}
 */
export function decorateRound(round) {
  const ids = rosterOf(round.racers)
  // A rider with no report at all is last, and an absent person is below an absent bot.
  const entries = ids.map((id) => {
    const e = raceEntry(round.stats[id])
    return { id, ...e, sortKey: e.sortKey ?? [2, isBotId(id) ? 0 : 1] }
  })
  const { order } = rankRace(entries)
  const paybacks = Object.fromEntries(ids.map((id) => [id, decodeRider(round.stats[id])?.pb ?? 0]))
  const award = cupAward(order, paybacks)
  const points = {}
  for (const id of round.racers) points[id] = award[id] ?? 0
  return { points, grid: order }
}

/** The grid for a race from the last race's order (best first): world indices, back of the grid first. */
export function gridFor(roster, lastOrder) {
  if (!Array.isArray(lastOrder)) return null
  const idx = lastOrder.map((id) => roster.indexOf(id)).filter((i) => i >= 0)
  for (let i = 0; i < roster.length; i++) if (!idx.includes(i)) idx.push(i)
  return idx
}

const lengthCache = new Map()
/** Metres to the flag on a named road (built once, then remembered): the denominator of a progress bar. */
export function trackLength(trackId) {
  const id = TRACKS[trackId] || DUST_TRACKS[trackId] ? trackId : 'meadow'
  if (!lengthCache.has(id)) lengthCache.set(id, buildTrack(TRACK_SEED, id).finish)
  return lengthCache.get(id)
}

/** The grid order a round carries (Firebase may hand back an array or an index-keyed object). */
export function normalizeGrid(raw) {
  if (Array.isArray(raw)) return raw.filter((v) => typeof v === 'string')
  if (raw && typeof raw === 'object') {
    return Object.keys(raw).filter((k) => /^\d+$/.test(k)).sort((a, b) => a - b).map((k) => raw[k]).filter((v) => typeof v === 'string')
  }
  return null
}

/** The road a round is on: a known id from the round, else the first named road. */
export const roundTrack = (raw, dust = false) => (dust
  ? (DUST_TRACKS[raw] ? raw : DUST_ORDER[0])
  : (TRACKS[raw] && raw !== 'random' ? raw : TRACK_ORDER[0]))
