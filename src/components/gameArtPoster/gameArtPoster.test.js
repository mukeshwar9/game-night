// POP POSTER. Intents: every game that keeps its own card in the v1 line-up has a
// drawing; one ground colour per game, never a close one within a category; and
// gentle motion on the drawings.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { GAME_TYPES } from '../../lib/games'
import { GROUNDS } from './grounds'
import { posterTypeFor } from './posterTypes'
import { renderPoster } from './renderPoster'
import { POSTER_SCENES } from './scenes'

// The v1 line-up's answer: these games are hidden, or folded into another game's
// card, so they get no drawing.
const HIDDEN = 'ataxx bluff breakthrough connectfour5 chomp docking hex kamisado lanterns loa nback orderchaos quarto santorini sim spaceduel splitsignal sumo tictactoe4 twotruths verbalmemory yavalath'.split(' ')
const FOLDED = 'archery4 chainreaction6 chimp cupshuffle dotsandboxes4 dustkick gomoku kimsgame nametags numbermemory pairs4 dice-big pulpharvest updraftduo visualmemory whatchanged wordcoop wordrace'.split(' ')

const drawn = Object.keys(POSTER_SCENES)

describe('POP POSTER drawings', () => {
  it('has a drawing for every game that keeps its card', () => {
    const missing = GAME_TYPES
      .filter(g => !HIDDEN.includes(g.type) && !FOLDED.includes(g.type))
      .filter(g => !posterTypeFor(g.type) && !posterTypeFor(g.variantOf))
      .map(g => g.type)
    expect(missing).toEqual([])
  })

  it('offers every drawing it holds, and holds every one it offers', () => {
    expect(drawn.filter(t => posterTypeFor(t) !== t)).toEqual([])
    const offered = GAME_TYPES.map(g => posterTypeFor(g.type)).filter(Boolean)
    expect(offered.filter(t => !POSTER_SCENES[t])).toEqual([])
  })

  it.each(drawn)('draws %s with nothing left unfilled', (type) => {
    const markup = renderPoster(type, 'a')
    expect(markup).toContain('<rect width="160" height="160"')
    expect(markup).not.toMatch(/undefined|NaN|\[object|#[0-9a-f]{3}/i)
  })

  it('keeps the grounds of one category apart', () => {
    const category = Object.fromEntries(GAME_TYPES.map(g => [g.type, g.category]))
    const close = []
    drawn.forEach((a, i) => drawn.slice(i + 1).forEach((b) => {
      if (category[a] !== category[b]) return
      const far = Math.hypot(...oklab(GROUNDS[a]).map((v, k) => v - oklab(GROUNDS[b])[k]))
      if (far < 0.06) close.push(`${a} ${b} ${far.toFixed(3)}`)
    }))
    expect(close).toEqual([])
  })

  it('gives every moving part a loop that exists', () => {
    const css = readFileSync(new URL('./poster.css', import.meta.url), 'utf8')
    const loops = new Map([...css.matchAll(/\.(gm-[\w-]+)\s*\{\s*--k:\s*([\w-]+)/g)].map(m => [m[1], m[2]]))
    // gm-t0.. carry no loop of their own: they offset the one beside them.
    const offsets = new Set([...css.matchAll(/\.(gm-[\w-]+)\s*\{\s*--o:/g)].map(m => m[1]))
    const keyframes = new Set([...css.matchAll(/@keyframes\s+([\w-]+)/g)].map(m => m[1]))
    const used = new Set(drawn.flatMap(t => [...renderPoster(t, 'a').matchAll(/class="gm ([\w -]+)"/g)].flatMap(m => m[1].split(' '))))
    expect([...used].filter(c => !offsets.has(c) && !keyframes.has(loops.get(c)))).toEqual([])
  })
})

// OKLab of an "rgb(r g b)" string: distance there follows how different two colours look.
function oklab(colour) {
  const [r, g, b] = colour.match(/\d+/g).map((n) => {
    const c = n / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}
