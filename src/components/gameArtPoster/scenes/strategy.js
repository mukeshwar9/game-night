// Board games drawn after the first thirty. One subject each.
import { C, CREAM, INK, circle, dark, letter, lite, ln, mix, path, rect, rgb, star } from '../posterKit'
import { GROUNDS } from '../grounds'

const card = (x, y, turn, w, h, fill, inner) => `<g transform="translate(${x} ${y}) rotate(${turn})">${rect(-w / 2, -h / 2, w, h, 11, fill)}${inner}</g>`

export default {
  // A master leaps the way the move card above shows.
  onitama() {
    const g = GROUNDS.onitama
    let cells = ''
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) cells += rect(i * 17 - 7, j * 17 - 7, 14, 14, 3, mix(CREAM, INK, 0.16))
    const move = `${cells}${rect(-7, -7, 14, 14, 3, INK)}${rect(-41, -41, 14, 14, 3, C.coral)}${rect(27, -24, 14, 14, 3, C.coral)}`
    const master = `<g class="gm gm-bob">${path('M62 150Q66 108 86 100H104Q124 108 128 150Z', INK)}${circle(95, 82, 23, INK)}${path('M74 68L78 42L87 56L95 36L103 56L112 42L116 68Z', C.yellow)}</g>`
    return { hero: `${card(54, 60, -9, 96, 96, CREAM, move)}${master}`, burst: circle(84, 90, 72, lite(g, 0.12)) }
  },

  // S, O, S on the diagonal, struck through.
  sos() {
    const g = GROUNDS.sos
    const under = `${ln('M54 -10V170M108 -10V170M-10 54H170M-10 108H170', 6, dark(g, 0.16), '')}<path class="gm gm-draw" d="M6 154L154 6" stroke="${INK}" stroke-width="12" stroke-linecap="round"/>`
    const tile = (x, y, ch, fill, ink) => `${rect(x - 25, y - 25, 50, 50, 12, fill)}${letter(ch, x, y, ink, 7, 1.5)}`
    const hero = `${tile(31, 129, 'S', C.coral, CREAM)}${tile(80, 80, 'O', C.blue, CREAM)}<g class="gm gm-pulse">${tile(129, 31, 'S', C.coral, CREAM)}</g>`
    return { under, hero }
  },

  // Three arrows pinned in a knot; the free one is sliding off.
  arrows() {
    const g = GROUNDS.arrows
    const arrow = (d, head, c) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/>${path(head, c)}`
    const still = `${arrow('M22 70V132H70', 'M66 108L104 132L66 156Z', C.teal)}${arrow('M138 148V96H104', 'M108 72L70 96L108 120Z', C.pink)}`
    const free = `<g class="gm gm-nudge">${arrow('M38 42H108', 'M102 14L150 42L102 70Z', C.yellow)}</g>`
    return { hero: `${still}${free}`, over: ln('M12 26H24M8 42H20M12 58H24', 5), burst: circle(80, 82, 74, lite(g, 0.12)) }
  },

  // A wall goes up right in front of the runner.
  blockade() {
    const g = GROUNDS.blockade, brick = rgb('255 170 60')
    let tiles = ''
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) tiles += rect(i * 56 - 2, j * 56 - 2, 52, 52, 8, lite(g, 0.1))
    const pawn = `${path('M8 144Q12 102 30 98H44Q62 102 66 144Z', C.coral)}${circle(37, 80, 25, C.coral)}${circle(45, 76, 7, CREAM)}${circle(48, 76, 3.5, INK)}`
    const wall = `<g class="gm gm-drop2">${rect(80, 36, 70, 110, 9, brick)}<path d="M80 63H150M80 91H150M80 119H150M115 36V63M97 63V91M133 63V91M115 91V119M97 119V146M133 119V146" stroke="${dark(brick, 0.45)}" stroke-width="5"/></g>`
    return { under: tiles, hero: `${pawn}${wall}`, over: ln('M74 154h82', 7) }
  },

  // One face stays up; the one ruled out flips down.
  faceoff() {
    const g = GROUNDS.faceoff
    const up = `${circle(0, 2, 27, rgb('255 196 140'))}${path('M-28 -6Q-30 -38 0 -36Q30 -38 28 -6Q14 -22 -2 -20Q-18 -20 -28 -6Z', dark(C.orange, 0.45))}${circle(-10, 0, 4, INK)}${circle(10, 0, 4, INK)}${path('M-20 16Q-8 6 0 12Q8 6 20 16Q8 22 0 17Q-8 22 -20 16Z', INK)}`
    const down = `${circle(0, 0, 18, lite(C.blue, 0.3))}${ln('M-7 -7q0 -8 8 -8q8 0 7 8q-1 5 -7 8v5M1 14v1', 6, CREAM, '')}`
    const hero = `<g class="gm gm-flip">${card(120, 100, 17, 62, 86, C.blue, down)}</g>${card(62, 80, -7, 84, 112, CREAM, up)}`
    return { hero, burst: circle(70, 84, 72, lite(g, 0.3)) }
  },

  // Cards played in rising order, without a word.
  hunch() {
    const g = GROUNDS.hunch
    const pips = (pts) => pts.map(([x, y]) => circle(x, y, 8.5, C.coral)).join('')
    const hero = `${card(30, 116, -9, 48, 70, CREAM, pips([[0, 0]]))}${card(80, 92, 0, 48, 70, CREAM, pips([[0, -16], [0, 16]]))}<g class="gm gm-bob">${card(130, 68, 9, 48, 70, CREAM, pips([[0, -21], [0, 0], [0, 21]]))}</g>`
    const over = `${ln('M14 58Q34 18 82 20', 9, INK)}${path('M78 4L106 20L78 38Z', INK)}<polygon class="gm gm-twinkle" style="transform-origin:136px 138px" points="${star(136, 138, 18, 6, 4)}" fill="${C.coral}"/>`
    return { hero, over, burst: circle(80, 92, 72, lite(g, 0.25)) }
  },
}
