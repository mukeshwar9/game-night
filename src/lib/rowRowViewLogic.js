// @ts-check
// rowRowViewLogic.js — ROW ROW's layout and marker maths. Pure: no DOM, no
// canvas, no React. RowRowScene.jsx measures its box and draws with
// rowRowDraw.js; every number those need comes from here, so the layout is
// unit tested without a browser (rowRowViewLogic.test.js, docs/ROW-ROW.md).
//
// The river scrolls up: row k of the course is k units above the start line,
// and your own boat sits at a fixed anchor near the bottom of the screen.

const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => (v < a ? a : v > b ? b : v)

/** @typedef {{ t: number, b: number, l: number, r: number }} Safe */

/** How many rows of 22 the off-screen chips grow over, and where they start to pulse. */
export const CHIP_RANGE_ROWS = 22
export const CHIP_PULSE_ROWS = 3
export const CHIP_FADE_ROWS = 0.8
/** A bottom chip's lower edge stays this far above the bottom inset (the Android gesture bar). */
export const BOTTOM_CHIP_CLEARANCE = 22

/**
 * Every number the scene needs for a box of `width` × `height` CSS pixels
 * with `safe` insets (env(safe-area-inset-*)). The water runs under the
 * insets to the physical edge; the HUD and the chips stay inside them.
 * @param {number} width @param {number} height @param {Partial<Safe>} [safeIn]
 */
export function layoutFor(width, height, safeIn = {}) {
  const W = Math.max(200, Math.round(width))
  const H = Math.max(200, Math.round(height))
  const safe = { t: safeIn.t || 0, b: safeIn.b || 0, l: safeIn.l || 0, r: safeIn.r || 0 }
  const portrait = H >= W
  const wide = !portrait
  // One row: a fifteenth of an upright phone; a little bigger on its side,
  // where the height is short; a 13.5th on a TV or desktop.
  const u = Math.round(clamp(portrait ? H / 15 : H / (H > 600 ? 13.5 : 11.4), 26, 80))
  const k = clamp(u / 56, 0.62, 1.4)
  const cx = Math.round(W / 2)
  const half = Math.min(3.05 * u, W / 2 - 14)
  const anchor = H - safe.b - (wide ? 1.7 : 2.9) * u
  const hud = Math.round(74 * k)
  const chipH = 28 * k
  return {
    W, H, u, k, cx, safe, portrait, wide,
    /** Half the river's width (6.1 units, clamped to the screen less 14 px of bank). */
    half,
    /** The boat's offset from the centre posts on its side. */
    lane: 1.2 * u,
    /** Screen y of your boat. */
    anchor,
    rowsAhead: anchor / u,
    rowsBehind: (H - anchor) / u,
    hud,
    hudLeft: safe.l + 10,
    hudRight: W - safe.r - 10,
    hudTop: safe.t + 8,
    /** On wide screens the clock moves to the top right so it never covers the river. */
    clockRight: wide,
    topChipY: safe.t + hud + 16 * k + chipH / 2,
    bottomChipY: H - safe.b - BOTTOM_CHIP_CLEARANCE - chipH / 2,
    chipGap: 66 * k,
    nameTags: portrait ? 3 : 8,
    chipsPerEdge: portrait ? 3 : 7,
    standings: wide,
    stripNames: wide && H > 600,
    huts: wide,
    dpr: 2,
  }
}

/** @typedef {ReturnType<typeof layoutFor>} Layout */

/** Screen y of course row `row` when the camera is on row `cam`. @param {Layout} L */
export const rowY = (L, row, cam) => L.anchor - (row - cam) * L.u

/** The course rows that touch the screen, with a row of margin either side. @param {Layout} L */
export function visibleRowRange(L, cam) {
  return { from: Math.max(0, Math.floor(cam - L.rowsBehind - 1)), to: Math.ceil(cam + L.rowsAhead + 1) }
}

/** A tap in the left half is a left stroke, the right half a right stroke. */
export const tapSide = (/** @type {number} */ x, /** @type {number} */ width) => (x < width / 2 ? 'L' : 'R')

/** Phones go full screen at race start: a touch screen whose short side is phone-sized. */
export const autoStage = ({ coarse = false, w = 0, h = 0 } = {}) => !!coarse && Math.min(w, h) > 0 && Math.min(w, h) < 600

/**
 * @typedef {{ id: string, row: number, side: 'L' | 'R', chops: number, you?: boolean }} RacerView
 * `row` is the drawn (eased) row; `chops` the true count, for the gap number.
 */

/**
 * What to draw for each rival, given your own boat: boats on the map (with a
 * name tag for the nearest), a "+N" badge where three or more boats share a
 * spot, and avatar chips on the top (ahead) or bottom (behind) edge for the
 * ones off the map, collapsing to a "+N" chip past the per-edge limit.
 * @param {RacerView[]} racers  everyone, you included
 * @param {string} meId @param {Layout} L
 */
export function markersFor(racers, meId, L) {
  const me = racers.find((r) => r.id === meId) ?? { id: meId, row: 0, side: 'L', chops: 0 }
  const rivals = racers.filter((r) => r.id !== meId)
  /** @type {{ id: string, row: number, side: 'L'|'R', dx: number, alpha: number, tag: boolean }[]} */
  const boats = []
  /** @type {{ row: number, side: 'L'|'R', n: number }[]} */
  const badges = []
  const off = []
  const onMap = []
  for (const r of rivals) {
    const d = r.row - me.row
    if (d > L.rowsAhead + 0.4 || d < -(L.rowsBehind + 0.4)) off.push(r)
    else onMap.push(r)
  }

  // Spots: boats within half a row on the same side. You always keep your spot.
  const spots = new Map()
  for (const r of onMap) {
    const key = `${Math.round(r.row)}${r.side}`
    if (!spots.has(key)) spots.set(key, [])
    spots.get(key).push(r)
  }
  const mineKey = `${Math.round(me.row)}${me.side}`
  const tagged = new Set([...onMap].sort((a, b) => Math.abs(a.row - me.row) - Math.abs(b.row - me.row)).slice(0, L.nameTags).map((r) => r.id))
  for (const [key, list] of spots) {
    const withMe = key === mineKey && Math.abs(list[0].row - me.row) < 0.7
    const room = withMe ? 1 : 2
    const order = [...list].sort((a, b) => Math.abs(a.row - me.row) - Math.abs(b.row - me.row))
    const keep = order.slice(0, room)
    for (const r of keep) {
      const clash = Math.abs(r.row - me.row) < 0.7 && r.side === me.side
      const shift = clash ? 0.5 : keep.length > 1 && r === keep[1] ? -0.4 : 0
      boats.push({ id: r.id, row: r.row, side: r.side, dx: shift * L.u * (r.side === 'L' ? -1 : 1), alpha: clash ? 0.55 : 1, tag: tagged.has(r.id) })
    }
    if (order.length > room) badges.push({ row: Math.round(list[0].row), side: list[0].side, n: order.length - room })
  }

  const edge = (/** @type {RacerView[]} */ list, /** @type {'top'|'bottom'} */ where) => {
    const rows = where === 'top' ? L.rowsAhead : L.rowsBehind
    const sorted = [...list].sort((a, b) => Math.abs(a.row - me.row) - Math.abs(b.row - me.row))
    const limit = sorted.length > L.chipsPerEdge ? L.chipsPerEdge : sorted.length
    const shown = sorted.slice(0, limit)
    const chips = shown.map((r) => {
      const e = Math.max(0, Math.abs(r.row - me.row) - rows)
      const n = clamp(1 - e / CHIP_RANGE_ROWS, 0, 1)
      return {
        id: r.id,
        edge: where,
        gap: Math.max(1, Math.round(Math.abs(r.chops - me.chops))),
        scale: 0.72 + 0.4 * n,
        alpha: (0.4 + 0.6 * n) * clamp(e / CHIP_FADE_ROWS, 0, 1),
        pulse: e < CHIP_PULSE_ROWS,
        more: 0,
        x: 0,
        y: where === 'top' ? L.topChipY : L.bottomChipY,
      }
    })
    if (sorted.length > limit) {
      chips.push({ id: '+', edge: where, gap: 0, scale: 0.85, alpha: 0.9, pulse: false, more: sorted.length - limit, x: 0, y: where === 'top' ? L.topChipY : L.bottomChipY })
    }
    const x0 = L.cx - ((chips.length - 1) * L.chipGap) / 2
    chips.forEach((c, i) => { c.x = x0 + i * L.chipGap })
    return chips
  }
  const ahead = off.filter((r) => r.row > me.row)
  const behind = off.filter((r) => r.row <= me.row)
  return { boats, badges, chips: [...edge(ahead, 'top'), ...edge(behind, 'bottom')] }
}

/**
 * Where a rival's boat should be drawn this frame: eased toward the last
 * reported row over about 100 ms, and never backward (a late, out-of-order
 * report cannot pull a boat back down the river).
 */
export function easeRow(shown, target, dtMs, tauMs = 100) {
  if (!(shown >= 0)) return target
  const goal = Math.max(shown, target)
  return shown + (goal - shown) * (1 - Math.exp(-dtMs / tauMs))
}

/** The places at the moment: most rows first, then fewest booms. */
export function standings(racers) {
  return [...racers].sort((a, b) => (b.chops - a.chops) || ((a.bonks ?? 0) - (b.bonks ?? 0)))
}

export const ordinal = (/** @type {number} */ n) => (n === 1 ? '1ST' : n === 2 ? '2ND' : n === 3 ? '3RD' : `${n}TH`)

/**
 * The words the screen-reader list says for a rival: "Bob, 3 lengths behind, off screen".
 * @param {{ name: string, chops: number }} r @param {{ chops: number }} me @param {boolean} onScreen
 */
export function describeRival(r, me, onScreen) {
  const d = r.chops - me.chops
  const gap = d === 0 ? 'level' : `${Math.abs(d)} length${Math.abs(d) === 1 ? '' : 's'} ${d > 0 ? 'ahead' : 'behind'}`
  return `${r.name}, ${gap}, ${onScreen ? 'on screen' : 'off screen'}`
}
