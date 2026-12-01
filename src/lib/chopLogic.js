// @ts-check
// chopLogic.js — pure Chop Chop (a 30-second crate-chopping race). No DOM, no
// Firebase, no React.
//
// A stack of crates stands in front of you; some carry a striped beam on the
// left or the right. Tap LEFT or RIGHT to stand on that side and knock the
// bottom crate out. The stack drops by one. If a beam is on your side when it
// arrives at the bottom, it lands on your head: you are stunned for a moment
// and lose your streak. Most crates when the clock stops wins.
//
// Everyone gets the same stack: the beam on row k comes from (seed, k), so a
// race is fair without shipping the stack through Firebase.
import { seededFraction } from './raceLogic'

/** The race window. The 30 seconds are the game, so room timer settings do not stretch it. */
export const CHOP_GAME_MS = 30_000
/** How long a beam on the head stops you chopping. */
export const CHOP_STUN_MS = 1000
/** Crates on screen at once. */
export const CHOP_VISIBLE = 5
/** The LEFT / RIGHT buttons warn about a beam for this many crates, then you read the stack yourself. */
export const CHOP_WARN_CRATES = 10

const BEAM_LEFT = 0.3
const BEAM_RIGHT = 0.6

/** @typedef {'L' | 'R' | ''} Beam */

const cache = new Map()

/**
 * The beam on row `k` of the stack (0 = the first crate you chop): 'L', 'R'
 * or '' for none. Row 0 is always clear and a beam never sits directly above
 * another, so there is always a safe side to stand on.
 * @returns {Beam}
 */
export function beamAt(seed, k) {
  const index = Math.floor(k)
  if (!(index > 0)) return ''
  let rows = cache.get(seed)
  if (!rows) {
    rows = ['']
    cache.clear() // one race at a time; do not grow without bound
    cache.set(seed, rows)
  }
  for (let i = rows.length; i <= index; i++) {
    const r = seededFraction(seed, i, 31)
    rows.push(rows[i - 1] ? '' : r < BEAM_LEFT ? 'L' : r < BEAM_RIGHT ? 'R' : '')
  }
  return rows[index]
}

/** Racer stats, clamped to whole non-negative counts. `cleared` is a row whose beam already fell. */
export function normalizeChopStats(raw) {
  const n = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.floor(Number(v))) : 0)
  return {
    chops: n(raw?.chops), bonks: n(raw?.bonks), streak: n(raw?.streak), best: n(raw?.best),
    cleared: Number.isFinite(Number(raw?.cleared)) ? Math.floor(Number(raw.cleared)) : -1,
  }
}

/** The beam on the racer's row `k`, with the one that already hit them removed. */
function liveBeam(seed, stats, k) {
  return k === stats.cleared ? '' : beamAt(seed, k)
}

/** The crates on screen for this racer, bottom first: [{ row, beam }]. */
export function visibleRows(seed, rawStats, count = CHOP_VISIBLE) {
  const s = normalizeChopStats(rawStats)
  return Array.from({ length: count }, (_, i) => ({ row: s.chops + i, beam: liveBeam(seed, s, s.chops + i) }))
}

/**
 * Is `side` unsafe right now? True when a beam is already at the bottom on
 * that side, or the next crate brings one down onto it.
 */
export function sideDanger(seed, rawStats, side) {
  const s = normalizeChopStats(rawStats)
  return liveBeam(seed, s, s.chops) === side || liveBeam(seed, s, s.chops + 1) === side
}

/** Do the buttons still warn this racer? Only for their first crates of the race. */
export function warnsStill(rawStats) {
  return normalizeChopStats(rawStats).chops < CHOP_WARN_CRATES
}

/**
 * One tap on `side`. Returns { stats, chopped, bonk }.
 * - A beam already at the bottom on that side: you walk into it. No crate.
 * - Otherwise the bottom crate goes. If the next crate's beam is on your
 *   side it lands on you: the crate still counts, the streak is gone.
 * The beam that hit you is spent, so you are never stuck under it.
 */
export function applyChop(seed, rawStats, side) {
  const s = normalizeChopStats(rawStats)
  if (side !== 'L' && side !== 'R') return { stats: s, chopped: false, bonk: false }
  if (liveBeam(seed, s, s.chops) === side) {
    return { stats: { ...s, bonks: s.bonks + 1, streak: 0, cleared: s.chops }, chopped: false, bonk: true }
  }
  const chops = s.chops + 1
  const streak = s.streak + 1
  const next = { ...s, chops, streak, best: Math.max(s.best, streak) }
  if (liveBeam(seed, next, chops) === side) {
    return { stats: { ...next, bonks: s.bonks + 1, streak: 0, cleared: chops }, chopped: true, bonk: true }
  }
  return { stats: next, chopped: true, bonk: false }
}

// ── N-player race hooks (see raceLogic.js) ────────────────────────────────

/** Ranking entry: most crates wins, then fewest beams taken; no stats = DNF. */
export function chopRaceEntry(stats) {
  if (!stats) return { sortKey: null, score: null }
  const s = normalizeChopStats(stats)
  return { sortKey: [-s.chops, s.bonks], score: s.chops }
}

export function chopRow(stats) {
  const s = normalizeChopStats(stats)
  return {
    primary: `${s.chops} CRATES`,
    secondary: `${s.bonks} BEAM${s.bonks === 1 ? '' : 'S'} · BEST ×${s.best}`,
    progress: null,
    status: stats ? 'racing' : 'idle',
    detail: `${s.chops}`,
  }
}

// ── Ghost rival for the solo page ─────────────────────────────────────────
// Crates per second at each level, already net of the beams it takes.
export const GHOST_RATES = { easy: 1.6, normal: 2.6, hard: 3.8 }
export const GHOST_LEVELS = ['easy', 'normal', 'hard']

/** The ghost's crate count `elapsedMs` into the race. Steady, so it is a pace to beat. */
export function ghostChops(level, elapsedMs) {
  const rate = GHOST_RATES[level] ?? GHOST_RATES.normal
  const t = Math.max(0, Math.min(CHOP_GAME_MS, elapsedMs)) / 1000
  return Math.floor(rate * t)
}

// ── ROW ROW: the stats `side` and the CPU boats ───────────────────────────
// The river scene (ROW_ROW in features.js) keeps every rule above. Two things
// are new: the racer's stats carry the side they last paddled on, so rivals
// can draw the boat in the right lane, and the solo CPU is a real racer that
// plays the same course instead of a steady counter.

/** Stats with the side the racer is on: 'L' or 'R', 'L' when missing (an older client). */
export function normalizeRiverStats(raw) {
  return { ...normalizeChopStats(raw), side: raw?.side === 'R' ? 'R' : 'L' }
}

/** One tap for the river: applyChop, plus the side the racer now stands on. */
export function applyStroke(seed, rawStats, side) {
  const res = applyChop(seed, rawStats, side)
  if (side !== 'L' && side !== 'R') return { ...res, stats: { ...res.stats, side: normalizeRiverStats(rawStats).side } }
  return { ...res, stats: { ...res.stats, side } }
}

/**
 * CPU levels. `rate` is taps a second, `err` the chance a tap goes the wrong
 * way while a boom is in reach. The rates are calibrated (chopLogic.test.js)
 * so the average net pace over many courses matches the old steady ghost:
 * 1.6, 2.6 and 3.8 rows a second.
 */
export const CPU_LEVELS = {
  easy: { rate: 1.79, err: 0.12, pace: 1.6 },
  normal: { rate: 2.9, err: 0.06, pace: 2.6 },
  hard: { rate: 4.15, err: 0.03, pace: 3.8 },
}
/** Room CPU seats (not offered in this release; see docs/ROW-ROW.md) map to a level and a slot. */
const BOT_LEVELS = { bot1: ['normal', 0], bot2: ['easy', 1], bot3: ['hard', 2] }

const runs = new Map()

/**
 * A CPU boat's whole race: every tap, in order, as `{ t, stats }` where `t`
 * is ms after the start. Pure: the same seed, level and slot always give the
 * same run, so every phone shows the same CPU boat with no network writes.
 * Tap n comes `base × (0.7 + 0.6 × f)` after the last one; it goes the wrong
 * way when a second seeded fraction is under the level's error chance and a
 * boom is in reach. A stunned CPU waits out the stun before its next tap.
 * @returns {{ t: number, stats: ReturnType<typeof normalizeRiverStats>, stunnedUntil: number }[]}
 */
export function botRun(seed, level, slot = 0) {
  const key = `${seed}|${level}|${slot}`
  const hit = runs.get(key)
  if (hit) return hit
  const cfg = CPU_LEVELS[level] ?? CPU_LEVELS.normal
  const base = 1000 / cfg.rate
  const out = []
  let stats = normalizeRiverStats(null)
  let t = 0
  let stunnedUntil = 0
  for (let n = 0; ; n++) {
    t += base * (0.7 + 0.6 * seededFraction(seed, n, 41 + slot))
    if (t < stunnedUntil) t = stunnedUntil
    if (t > CHOP_GAME_MS) break
    const other = stats.side === 'L' ? 'R' : 'L'
    let side = sideDanger(seed, stats, stats.side) ? other : stats.side
    if (seededFraction(seed, n, 51 + slot) < cfg.err) {
      const bad = sideDanger(seed, stats, 'L') ? 'L' : sideDanger(seed, stats, 'R') ? 'R' : null
      if (bad) side = bad
    }
    const res = applyStroke(seed, stats, side)
    stats = res.stats
    if (res.bonk) stunnedUntil = t + CHOP_STUN_MS
    out.push({ t, stats, stunnedUntil })
  }
  if (runs.size > 32) runs.clear() // a few boats per race; never grow without bound
  runs.set(key, out)
  return out
}

/**
 * A CPU boat `elapsedMs` into the race: its stats, and until when it is
 * stunned. Before its first tap it sits at the start.
 */
export function botStatsAt(seed, level, slot, elapsedMs) {
  const run = botRun(seed, level, slot)
  let lo = 0
  let hi = run.length - 1
  let idx = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (run[mid].t <= elapsedMs) { idx = mid; lo = mid + 1 } else hi = mid - 1
  }
  if (idx < 0) return { ...normalizeRiverStats(null), stunnedUntil: 0, lastT: -Infinity }
  return { ...run[idx].stats, stunnedUntil: run[idx].stunnedUntil, lastT: run[idx].t }
}

/** The level and slot behind a room CPU id, or null for a person. */
export function botLevelFor(id) {
  return BOT_LEVELS[id] ?? null
}

/** The river's ranking entry: as chopRaceEntry, and a CPU id ranks by its replayed race. */
export function riverRaceEntry(stats, round, id) {
  const bot = botLevelFor(id)
  if (bot && round?.seed != null) return chopRaceEntry(botStatsAt(round.seed, bot[0], bot[1], CHOP_GAME_MS))
  return chopRaceEntry(stats)
}

/** A results row in river words: LENGTHS and BOOMS. */
export function riverRow(stats) {
  const s = normalizeChopStats(stats)
  return {
    primary: `${s.chops} LENGTHS`,
    secondary: `${s.bonks} BOOM${s.bonks === 1 ? '' : 'S'} · BEST ×${s.best}`,
    progress: null,
    status: stats ? 'racing' : 'idle',
    detail: `${s.chops}`,
  }
}

/** The river writes a racer's stats at most this often (with a trailing write). */
export const RIVER_WRITE_MS = 100
/** Inside this window before the bell every stroke is written at once. */
export const RIVER_BELL_MS = 300

/**
 * How long to hold a stats write: 0 means now. A hit, the last moments before
 * the bell and the first write go at once; otherwise at most one write every
 * RIVER_WRITE_MS, the rest folded into a trailing write.
 */
export function strokeWriteDelay({ lastAt = null, now, bonk = false, endsAt = null }) {
  if (bonk || lastAt == null) return 0
  if (endsAt != null && endsAt - now <= RIVER_BELL_MS) return 0
  return Math.max(0, lastAt + RIVER_WRITE_MS - now)
}
