// Pure timing for the blocked-tap bump: the arrow glides its whole route up to
// the blocker (plus a small overshoot so the head visibly meets it), then
// eases back to rest. Continuous easing, no steps(), no distance cap.

export const BUMP_OVERSHOOT = 0.3
const OUT_MIN_MS = 90
const OUT_MS_PER_CELL_NEAR = 38 // up to NEAR_CELLS, as the old fixed-cap bump felt
const NEAR_CELLS = 3.3
const OUT_MS_PER_CELL_FAR = 24 // beyond that, a long run speeds up per cell
const OUT_MAX_MS = 650
const BACK_RATIO = 0.75
const BACK_MIN_MS = 220
// Hit-stop: the head rests on the blocker this long before it recoils.
export const HIT_STOP_MS = 40

const easeOutQuad = (t) => 1 - (1 - t) * (1 - t)
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t)

// `gap`: empty cells the head walks before it meets the blocker.
export function bumpPlan(gap) {
  const g = Number.isFinite(gap) && gap > 0 ? gap : 0
  const cells = g + BUMP_OVERSHOOT
  const near = Math.min(cells, NEAR_CELLS) * OUT_MS_PER_CELL_NEAR
  const far = Math.max(0, cells - NEAR_CELLS) * OUT_MS_PER_CELL_FAR
  const outMs = Math.min(OUT_MAX_MS, Math.max(OUT_MIN_MS, near + far))
  const backMs = Math.max(BACK_MIN_MS, Math.round(outMs * BACK_RATIO))
  return { cells, outMs, backMs, holdMs: HIT_STOP_MS }
}

// Fraction (0..1) of the planned distance covered `elapsed` ms after the tap.
export function bumpProgress(elapsed, plan) {
  const { outMs, backMs, holdMs = 0 } = plan
  if (!(elapsed > 0)) return { fraction: 0, done: false }
  if (elapsed < outMs) return { fraction: easeOutQuad(clamp01(elapsed / outMs)), done: false }
  if (elapsed < outMs + holdMs) return { fraction: 1, done: false }
  const back = elapsed - outMs - holdMs
  if (back < backMs) return { fraction: 1 - easeInOutCubic(back / backMs), done: false }
  return { fraction: 0, done: true }
}

// ---- The SNAP tap -----------------------------------------------------------
// Touch-down arms the arrow (it thickens for ARM_MS). On release it pulls back
// a hair, then launches on an ease-in curve to LAUNCH_MS_PER_CELL, leaving a
// faint trail that fades and lighting the dots it passes.

export const ARM_MS = 80
export const ARM_STROKE = 2.6
export const ARM_HEAD_SCALE = 1.12
export const PULL_BACK_CELLS = 0.15
export const PULL_MS = 40
export const LAUNCH_MS_PER_CELL = 24
export const LAUNCH_ACCEL_MS = 90
export const TRAIL_OPACITY = 0.3
export const TRAIL_FADE_MS = 180
export const DOT_POP_MS = 120
export const DOT_POP_SCALE = 1.6
export const SPARK_MS = 140
export const FREED_PULSE_MS = 200
export const FREED_STROKE = 2.8
// Every Nth clear in a row adds a harmony note and a tick.
export const HARMONY_EVERY = 5
// The blocker squashes this much along the travel axis and springs back.
export const SQUASH = 0.06
export const SQUASH_MS = 180

// Where the arrow sits `elapsed` ms after release, along its heading: `back`
// is how far it is still pulled back (board units), `travel` how far it has
// flown. One continuous position, so there is no jump between the two phases.
export function launchPose(elapsed, cell) {
  if (!(elapsed > 0)) return { back: 0, travel: 0 }
  const pull = PULL_BACK_CELLS * cell
  if (elapsed < PULL_MS) return { back: pull * easeOutQuad(elapsed / PULL_MS), travel: 0 }
  const t = elapsed - PULL_MS
  const v = cell / LAUNCH_MS_PER_CELL
  const flown = t < LAUNCH_ACCEL_MS ? (v * t * t) / (2 * LAUNCH_ACCEL_MS) : v * (t - LAUNCH_ACCEL_MS / 2)
  const pos = flown - pull
  return pos < 0 ? { back: -pos, travel: 0 } : { back: 0, travel: pos }
}

// ms after release at which the head has flown `distance` board units (the
// inverse of launchPose's forward travel), for effects timed to the head.
export function launchTimeToTravel(distance, cell) {
  if (!(distance > 0)) return PULL_MS
  const pull = PULL_BACK_CELLS * cell
  const v = cell / LAUNCH_MS_PER_CELL
  const flown = distance + pull
  const t = flown <= (v * LAUNCH_ACCEL_MS) / 2 ? Math.sqrt((2 * LAUNCH_ACCEL_MS * flown) / v) : flown / v + LAUNCH_ACCEL_MS / 2
  return PULL_MS + t
}

// Opacity of the trail copy `elapsed` ms after release.
export function trailOpacity(elapsed) {
  if (!(elapsed > 0)) return TRAIL_OPACITY
  return TRAIL_OPACITY * (1 - clamp01(elapsed / TRAIL_FADE_MS))
}

// Streak index (0 = first clear) -> does this clear add the harmony note?
export function isHarmonyClear(streak) {
  const s = Number.isFinite(streak) && streak > 0 ? Math.floor(streak) : 0
  return (s + 1) % HARMONY_EVERY === 0
}

// A fifth above the melodic note.
export function harmonyNote(freq) {
  return Math.round(freq * 1.5)
}

// Whole route cells the head has passed after `travel` board units; `cells`
// is the route length, so the lane never lights past its end.
export function lanePassed(travel, cell, cells) {
  if (!(travel > 0) || !(cell > 0)) return 0
  return Math.min(Math.max(0, cells), Math.floor(travel / cell + 0.5))
}

// Spark spoke angles (radians). A fan spreads `count` spokes over `spreadDeg`
// around `base`; a burst spaces them evenly around the circle.
export function fanAngles(base, count, spreadDeg) {
  if (count <= 1) return [base]
  const spread = (spreadDeg * Math.PI) / 180
  return Array.from({ length: count }, (_, i) => base - spread / 2 + (spread * i) / (count - 1))
}
export function burstAngles(count, offsetDeg = 45) {
  const off = (offsetDeg * Math.PI) / 180
  return Array.from({ length: count }, (_, i) => off + (2 * Math.PI * i) / count)
}

// Line segments (board units) for a spark at (x, y): each spoke runs from
// `inner` to `outer` along its angle.
export function sparkLines(x, y, angles, inner, outer) {
  const r = (n) => Math.round(n * 100) / 100
  return angles.map((a) => ({
    x1: r(x + Math.cos(a) * inner),
    y1: r(y + Math.sin(a) * inner),
    x2: r(x + Math.cos(a) * outer),
    y2: r(y + Math.sin(a) * outer),
  }))
}

// Scale of a squashed blocker along the travel axis, by progress through
// SQUASH_MS: a quick dip, a small overshoot, then rest.
export const SQUASH_FRAMES = [
  { offset: 0, scale: 1 },
  { offset: 0.3, scale: 1 - SQUASH },
  { offset: 0.65, scale: 1.02 },
  { offset: 1, scale: 1 },
]
