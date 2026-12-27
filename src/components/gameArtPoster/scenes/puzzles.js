// Memory, word, dice and party games drawn after the first thirty.
import { C, CREAM, INK, WHITE, circle, dark, eye, letter, lite, ln, path, rect, rgb, star } from '../posterKit'
import { GROUNDS } from '../grounds'

const at = (x, y, turn, inner, scale = 1) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${scale})">${inner}</g>`

export default {
  // Four pads, one lit: repeat it.
  simon() {
    const g = GROUNDS.simon
    const pad = (x, y, c) => rect(x - 30, y - 30, 60, 60, 18, c)
    const hero = at(80, 80, 45, `${pad(-33, -33, C.green)}${pad(33, 33, C.blue)}${pad(-33, 33, C.yellow)}<g class="gm gm-pulse">${pad(33, -33, C.red)}${rect(15, -49, 36, 36, 12, lite(C.red, 0.5))}</g>`)
    return { hero, over: ln('M128 42l14 -10M140 62l16 -4M118 26l8 -15', 6), burst: circle(80, 80, 76, lite(g, 0.1)) }
  },

  // Two cards that match, one still face down.
  pairs() {
    const g = GROUNDS.pairs
    const card = (turn, fill, inner) => `${rect(-31, -43, 62, 86, 11, fill)}${inner}`
    const face = card(0, CREAM, `<polygon points="${star(0, 0, 26, 12, 5)}" fill="${C.orange}"/>`)
    const back = card(0, C.blue, `${circle(0, 0, 17, lite(C.blue, 0.4))}`)
    const hero = `${at(114, 112, 9, back)}<g class="gm gm-bumpl2">${at(46, 66, -12, face)}</g><g class="gm gm-bumpr2">${at(106, 54, 11, face)}</g>`
    return { under: at(50, 120, -6, back), hero, burst: circle(80, 80, 74, lite(g, 0.14)) }
  },

  // One wrong guess from the end.
  hangwoman() {
    const g = GROUNDS.hangwoman, wood = rgb('214 144 74'), skin = rgb('255 143 177')
    const frame = ln('M34 126V18H108M34 50L66 18', 13, wood, '')
    const figure = `<g class="gm gm-swing">${ln('M108 20V44', 6, CREAM, '')}${circle(108, 64, 21, skin)}${eye(100, 62, 4)}${eye(116, 62, 4)}${ln('M101 75q7 -6 14 0', 4, INK, '')}${ln('M108 86V112M108 92L92 104M108 92L124 104M108 112L96 128M108 112L120 128', 9, skin, '')}</g>`
    const blanks = `${rect(14, 142, 36, 9, 4.5, CREAM)}${rect(62, 142, 36, 9, 4.5, CREAM)}${rect(110, 142, 36, 9, 4.5, CREAM)}`
    return { hero: `${frame}${figure}`, over: blanks, burst: circle(84, 78, 70, lite(g, 0.1)) }
  },

  // Two thoughts meet in one.
  converge() {
    const g = GROUNDS.converge
    const bubble = (c, tail) => `<ellipse rx="44" ry="35" fill="${c}"/>${path(tail, c)}`
    const hero = `<g class="gm gm-bumpr2">${at(50, 68, 0, `${bubble(C.blue, 'M-20 24L-32 56L6 33Z')}${circle(-14, 0, 7, CREAM)}${circle(8, 0, 7, CREAM)}`)}</g><g class="gm gm-bumpl2">${at(110, 94, 0, `${bubble(C.yellow, 'M20 24L32 56L-6 33Z')}${circle(-8, 0, 7, INK)}${circle(14, 0, 7, INK)}`)}</g>`
    const over = `<polygon class="gm gm-spark2" points="${star(86, 46, 22, 9, 6)}" fill="${CREAM}"/>`
    return { hero, over, burst: circle(80, 80, 74, lite(g, 0.2)) }
  },

  // The secret under lock.
  password() {
    const g = GROUNDS.password
    const shackle = `<g class="gm gm-bob"><path d="M50 82V52a30 30 0 0 1 60 0V82" fill="none" stroke="${CREAM}" stroke-width="16" stroke-linecap="round"/></g>`
    const body = `${rect(28, 70, 104, 78, 18, C.yellow)}${circle(80, 100, 13, INK)}${rect(73, 104, 14, 28, 5, INK)}`
    const over = `${circle(20, 30, 8, C.teal)}${circle(142, 40, 8, C.pink)}${circle(146, 138, 7, C.teal)}`
    return { hero: `${shackle}${body}`, over, burst: circle(80, 96, 74, lite(g, 0.1)) }
  },

  // The same three letters, shuffled round.
  anagrams() {
    const g = GROUNDS.anagrams
    const tile = (ch, c, ink) => `${rect(-27, -22, 54, 54, 12, dark(c, 0.3))}${rect(-27, -27, 54, 54, 12, c)}${letter(ch, 0, 0, ink, 7, 1.35)}`
    const swirl = `<path class="gm gm-lines" d="M30 108Q80 168 134 104" fill="none" stroke="${INK}" stroke-width="9" stroke-linecap="round"/>${path('M118 108L146 86L146 122Z', INK)}`
    const hero = `<g class="gm gm-hop">${at(80, 42, 4, tile('A', C.coral, CREAM))}</g>${at(36, 88, -13, tile('T', CREAM, INK))}${at(122, 74, 12, tile('C', C.purple, CREAM))}`
    return { hero, over: swirl, burst: circle(80, 80, 74, lite(g, 0.22)) }
  },

  // The dice tumble out of the cup.
  yacht() {
    const g = GROUNDS.yacht
    const die = (s, pips) => `${rect(-s / 2, -s / 2, s, s, s * 0.22, CREAM)}${pips.map(([x, y]) => circle(x * s * 0.27, y * s * 0.27, s * 0.095, INK)).join('')}`
    const five = [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]]
    const cup = at(112, 44, 130, `${path('M-30 -34H30L22 36H-22Z', C.coral)}${rect(-33, -42, 66, 14, 7, dark(C.coral, 0.4))}${rect(-25, 12, 50, 10, 0, C.yellow)}`)
    const hero = `${cup}<g class="gm gm-drop2">${at(46, 66, -16, die(56, five))}</g>${at(48, 124, 10, die(52, [[-1, -1], [1, 1]]))}${at(114, 114, 17, die(62, [[-1, -1], [0, 0], [1, 1]]))}`
    return { hero, burst: circle(80, 92, 72, lite(g, 0.14)) }
  },

  // The flock thinks alike; one does not.
  herd() {
    const g = GROUNDS.herd
    const sheep = (wool, face) => `${[[-24, -4], [-10, -18], [12, -18], [26, -4], [20, 14], [0, 20], [-20, 14], [0, 0]].map(([x, y]) => circle(x, y, 17, wool)).join('')}<ellipse cx="-21" cy="1" rx="11" ry="6" transform="rotate(-22 -21 1)" fill="${face}"/><ellipse cx="21" cy="1" rx="11" ry="6" transform="rotate(22 21 1)" fill="${face}"/><ellipse cx="0" cy="9" rx="16" ry="21" fill="${face}"/>${circle(-6, 3, 5.5, WHITE)}${circle(7, 3, 5.5, WHITE)}${eye(-5, 4, 3)}${eye(8, 4, 3)}`
    const hero = `${at(40, 54, -6, sheep(CREAM, rgb('110 100 140')), 0.95)}${at(120, 54, 6, sheep(CREAM, rgb('110 100 140')), 0.95)}<g class="gm gm-hop">${at(80, 112, 0, sheep(INK, rgb('255 196 140')), 1.2)}</g>`
    return { hero, burst: circle(80, 84, 74, lite(g, 0.2)) }
  },
}
