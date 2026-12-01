// @ts-check
// rowRowPalette.js — ROW ROW's river materials, derived from the app theme.
//
// The river is drawn on a canvas, which cannot read `rgb(var(--c-*))`, so the
// materials (water, land, banks, boom stripes, eight hull colours) are mapped
// onto the active theme's `--c-*` tokens here, in one place, the way
// bamboozlePalette.js does for BAMBOOZLE's garden. Any theme added to
// src/lib/theme.js follows with no change here; rowRowPalette.test.js runs
// every theme in the app.
//
// Water and land are not tokens. Water is the bluest of the four player tints
// and land the greenest of the others (MATCHA: pale blue river between pale
// green banks), pushed apart when a theme's tints are too alike (1-BIT MONO).

/** @typedef {[number, number, number]} RGB */

const KEYS = ['bg', 'surface', 'card', 'border', 'text', 'dim', 'p1', 'p2', 'p3', 'p4', 'cta', 'win', 'danger', 'structure',
  'tint-p1', 'tint-p2', 'tint-p3', 'tint-p4', 'tint-cta']

/** MATCHA's tokens, the fallback for a token the style source does not have. */
const FALLBACK = /** @type {Record<string, RGB>} */ ({
  bg: [238, 240, 226], surface: [246, 248, 236], card: [252, 253, 246], border: [185, 195, 165],
  text: [45, 55, 35], dim: [95, 107, 81], p1: [70, 121, 47], p2: [129, 89, 180], p3: [175, 55, 115], p4: [25, 100, 150],
  cta: [130, 95, 14], win: [38, 123, 66], danger: [190, 30, 50], structure: [160, 170, 140],
  'tint-p1': [220, 238, 205], 'tint-p2': [235, 225, 245], 'tint-p3': [245, 220, 232], 'tint-p4': [215, 232, 242], 'tint-cta': [242, 232, 200],
})

/**
 * The theme tokens out of a style source (a CSSStyleDeclaration, or anything
 * with getPropertyValue). Missing tokens fall back to MATCHA's.
 * @param {{ getPropertyValue(name: string): string }} style
 * @returns {Record<string, RGB>}
 */
export function readRiverTokens(style) {
  /** @type {Record<string, RGB>} */
  const out = {}
  for (const k of KEYS) {
    const raw = style.getPropertyValue(`--c-${k}`).trim().split(/\s+/).map(Number)
    out[k] = raw.length === 3 && raw.every((n) => Number.isFinite(n)) ? /** @type {RGB} */ (raw) : FALLBACK[k]
  }
  return out
}

/** @param {RGB} a @param {RGB} b @param {number} t @returns {RGB} */
export const mix = (a, b, t) => /** @type {RGB} */ ([0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)))
/** Euclidean distance in RGB. @param {RGB} a @param {RGB} b */
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
/** WCAG relative luminance. @param {RGB} c */
export function luminance(c) {
  const ch = (/** @type {number} */ v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * ch(c[0]) + 0.7152 * ch(c[1]) + 0.0722 * ch(c[2])
}
/** WCAG contrast ratio, 1 to 21. @param {RGB} a @param {RGB} b */
export function contrast(a, b) {
  const x = luminance(a)
  const y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/** Water and land must be told apart at a glance. */
export const MIN_WATER_LAND = 24
/** Boom stripes against the water. */
export const MIN_STRIPE_CONTRAST = 3
/** Hulls against each other, and against the water they float on. */
export const MIN_HULL_GAP = 40
export const MIN_HULL_WATER = 60

/**
 * Every material for one theme's tokens.
 * @param {Record<string, RGB>} t
 */
export function riverMaterials(t) {
  const isDark = luminance(t.bg) < 0.2
  const tints = [t['tint-p1'], t['tint-p2'], t['tint-p3'], t['tint-p4']]
  const water = [...tints].sort((a, b) => (b[2] - b[0]) - (a[2] - a[0]))[0]
  let land = tints.filter((x) => x !== water).sort((a, b) => (b[1] - (b[0] + b[2]) / 2) - (a[1] - (a[0] + a[2]) / 2))[0]
  // Push the land toward the bank colour, then toward the text, until it reads as land.
  for (const toward of [t.structure, t.text]) {
    for (let k = 1; k <= 10 && dist(land, water) < MIN_WATER_LAND; k++) land = mix(land, toward, 0.1)
  }

  // The striped boom: the first of danger, text, card that stands out on the water.
  const stripe = [t.danger, t.text, t.cta, t.card].find((c) => contrast(c, water) >= MIN_STRIPE_CONTRAST)
    ?? (contrast(t.text, water) > contrast(t.bg, water) ? t.text : t.bg)
  const stripeAlt = contrast(t.card, stripe) >= 1.6 ? t.card : contrast(t.bg, stripe) >= contrast(t.text, stripe) ? t.bg : t.text

  // Eight hulls: the seat colours first, then the theme's other accents and
  // their shades, picked farthest-first so every boat is its own colour.
  const pool = /** @type {RGB[]} */ ([
    t.p1, t.p2, t.p3, t.p4, t.cta, t.win, t.dim, t.text, t.structure,
    mix(t.p1, t.text, 0.5), mix(t.p2, t.text, 0.5), mix(t.p3, t.bg, 0.45), mix(t.p4, t.bg, 0.45),
    mix(t.p1, t.bg, 0.5), mix(t.p2, t.bg, 0.5), mix(t.cta, t.bg, 0.5), mix(t.win, t.bg, 0.5),
    mix(t.p3, t.text, 0.5), mix(t.p4, t.text, 0.5), mix(t.dim, t.bg, 0.5),
    ...Array.from({ length: 15 }, (_, i) => mix(t.text, t.bg, (i + 1) / 20)),
    mix(t.danger, t.bg, 0.4), mix(t.danger, t.text, 0.5),
  ]).filter((c) => dist(c, water) >= MIN_HULL_WATER && dist(c, stripe) >= 20)
  /** @type {RGB[]} */
  const hulls = []
  for (const c of pool.slice(0, 4)) if (hulls.every((h) => dist(h, c) >= MIN_HULL_GAP)) hulls.push(c)
  while (hulls.length < 8) {
    let best = null
    let bestGap = -1
    for (const c of pool) {
      const gap = hulls.length ? Math.min(...hulls.map((h) => dist(h, c))) : Infinity
      if (gap > bestGap) { bestGap = gap; best = c }
    }
    if (!best || bestGap <= 0) break
    hulls.push(best)
  }
  while (hulls.length < 8) hulls.push(mix(t.text, t.bg, hulls.length / 9)) // never short; the test checks the gaps

  return {
    isDark,
    water,
    land,
    bank: t.structure,
    ripple: isDark ? mix(water, t.text, 0.28) : mix(water, t.card, 0.7),
    reed: mix(t.win, land, 0.25),
    stripe,
    stripeAlt,
    hulls,
    text: t.text,
    card: t.card,
    dim: t.dim,
    bg: t.bg,
    cta: t.cta,
    tintCta: t['tint-cta'],
    win: t.win,
    tintWin: t['tint-p1'],
    danger: t.danger,
    structure: t.structure,
  }
}

/** @typedef {ReturnType<typeof riverMaterials>} RiverPalette */

const cssCache = new WeakMap()
/**
 * A colour as a canvas fill string, cached per colour and alpha (rounded to
 * 1/100) so the frame loop does not build the same strings 60 times a second.
 * @param {RGB} c @param {number} [a]
 */
export function css(c, a) {
  const alpha = a == null || a >= 1 ? 1 : Math.max(0, Math.round(a * 100) / 100)
  let m = cssCache.get(c)
  if (!m) { m = new Map(); cssCache.set(c, m) }
  let s = m.get(alpha)
  if (!s) {
    s = alpha === 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${alpha})`
    m.set(alpha, s)
  }
  return s
}
