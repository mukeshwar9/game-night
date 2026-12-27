// @ts-check
// minigolfAimLogic.js — the Minigolf power ring, as plain numbers.
//
// The aim indicator is a ring around the ball that fills clockwise (seen from
// above) as the player pulls back, plus a short pointer on the ring in the
// shot direction. Nothing about it depends on walls or on where the ball will
// stop: its footprint is fixed, so it looks the same on every shot. Power is
// read through one shared scale, always shown as a word as well as a colour:
//   SOFT 0-35% · MEDIUM 35-65% · FIRM 65-85% · MAX 85-100%
// Each band names the theme token its colour comes from (the --c-kam* arcade
// hues: green, yellow, orange, red in the default themes).

/** @typedef {{ id: 'soft'|'medium'|'firm'|'max', label: string, from: number, to: number, token: string }} PowerBand */

/** @type {PowerBand[]} */
export const POWER_BANDS = [
  { id: 'soft', label: 'SOFT', from: 0, to: 0.35, token: 'kam1' },
  { id: 'medium', label: 'MEDIUM', from: 0.35, to: 0.65, token: 'kam3' },
  { id: 'firm', label: 'FIRM', from: 0.65, to: 0.85, token: 'kam7' },
  { id: 'max', label: 'MAX', from: 0.85, to: 1, token: 'kam2' },
]

/**
 * The band a power falls in. A boundary belongs to the band above it
 * (35% is MEDIUM), and anything past 100% is MAX.
 * @param {number} power 0..1
 * @returns {PowerBand}
 */
export function powerBand(power) {
  for (const b of POWER_BANDS) if (power < b.to) return b
  return POWER_BANDS[POWER_BANDS.length - 1]
}

/** Readout under the course, e.g. "MEDIUM 52%". @param {number} power */
export const powerLabel = (power) => `${powerBand(power).label} ${Math.round(Math.max(0, Math.min(1, power)) * 100)}%`

// Ring size in ball radii. The outer edge plus the pointer stays within one
// ball-width (2 radii) of the ball's edge, so nothing reads as a path.
export const RING_INNER = 1.9
export const RING_OUTER = 2.6
export const POINTER_LEN = 0.4  // past the outer edge, same on every shot
export const MIN_FILL = 0.03    // a sliver is always visible at the start of a pull

/**
 * The filled arc of the ring, in radians of the course plane (x right, y down
 * the screen, so a positive sweep turns clockwise as seen from above). The
 * fill starts at the shot direction and grows clockwise with power.
 * @param {number} angle shot direction (radians, course plane)
 * @param {number} power 0..1
 * @returns {{ start: number, sweep: number }}
 */
export function ringArc(angle, power) {
  const p = Math.max(MIN_FILL, Math.min(1, power))
  return { start: angle, sweep: p * Math.PI * 2 }
}

/**
 * Where the pointer tip sits, in ball radii from the ball centre. Its length
 * never changes with power or walls.
 * @param {number} angle
 */
export function pointerTip(angle) {
  const r = RING_OUTER + POINTER_LEN
  return { x: Math.cos(angle) * r, y: Math.sin(angle) * r }
}

export const POP_MS = 180
/**
 * The quick scale "pop" when the pull crosses into a new band, as a factor of
 * the ring's size at `ms` after the crossing. 0 ms and ≥ POP_MS give exactly 1.
 * Reduced motion skips it (the caller never starts a pop).
 * @param {number} ms
 */
export function bandPop(ms) {
  if (!(ms > 0) || ms >= POP_MS) return 1
  const u = ms / POP_MS
  return 1 + 0.12 * Math.sin(u * Math.PI) * (1 - u)
}

// ── the gesture ─────────────────────────────────────────────────────────────

/** A drag that starts below this share of the view aims; above it looks around. */
export const AIM_ZONE_TOP = 0.45
/** Look-around turn per pixel of sideways drag, in radians. */
export const LOOK_PER_PX = 0.006

/** @param {number} y press height from the top of the view @param {number} height of the view */
export const startsAim = (y, height) => y >= height * AIM_ZONE_TOP

/** Drag length for a full pull, in px: 30% of the view, within a thumb's reach. @param {number} height */
export const fullPullPx = (height) => Math.max(110, Math.min(260, height * 0.3))

/**
 * The shot direction for a pull seen from behind the ball: pulling straight
 * down shoots along the camera's heading.
 * @param {number} dx @param {number} dy drag in screen px @param {number} heading course angle
 */
export const pullAngle = (dx, dy, heading) => heading + Math.atan2(-dx, dy)

// Speed rises slower than the pull, so short putts have room to be fine. It is
// applied before the stroke is quantized: stored strokes keep meaning speed.
const POWER_EXP = 1.3

/** Stroke power (0..1 of top speed) for a pull (0..1). @param {number} pull */
export const shotPower = (pull) => Math.pow(Math.max(0, Math.min(1, pull)), POWER_EXP)
