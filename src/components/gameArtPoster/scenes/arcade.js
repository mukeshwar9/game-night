// Reflex and skill games drawn after the first thirty. One subject each.
import { C, CREAM, INK, circle, dark, eye, lite, ln, mix, path, pol, rect, rgb, star } from '../posterKit'
import { GROUNDS } from '../grounds'

const at = (x, y, turn, inner, scale = 1) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${scale})">${inner}</g>`
const burst = (x, y, R, r, n, c, cls = 'gm gm-pulse') => `<polygon class="${cls}" points="${star(x, y, R, r, n)}" fill="${c}"/>`

export default {
  // The buzzer goes; hit it now.
  reaction() {
    const g = GROUNDS.reaction
    const dome = `<g class="gm gm-squash">${path('M24 106Q24 42 80 42Q136 42 136 106Z', C.yellow)}${path('M42 92Q44 62 70 55Q56 72 56 92Z', lite(C.yellow, 0.6))}</g>`
    const hero = `${rect(14, 118, 132, 30, 12, INK)}${rect(20, 102, 120, 20, 8, CREAM)}${dome}`
    const over = `${ln('M30 34l-12 -14M80 26V6M130 34l12 -14', 7)}`
    return { hero, over, burst: circle(80, 96, 76, lite(g, 0.12)) }
  },

  // The pointer lands as the target pops.
  aim() {
    const g = GROUNDS.aim
    const pop = `${burst(58, 56, 46, 22, 10, C.orange)}${circle(58, 56, 17, C.yellow)}`
    const pointer = `<g class="gm gm-nudge">${path('M62 60L142 102L110 110L130 142L110 154L90 122L68 146Z', CREAM)}</g>`
    return { hero: `${pop}${pointer}`, over: ln('M124 40l14 -10M112 22l6 -14M22 110l-12 10', 6), burst: circle(62, 62, 68, lite(g, 0.12)) }
  },

  // A key goes down under a fast finger.
  typing() {
    const g = GROUNDS.typing
    const key = (x, y, s, c) => `${rect(x, y + s * 0.16, s, s, s * 0.2, dark(c, 0.3))}${rect(x, y, s, s, s * 0.2, c)}${rect(x + s * 0.16, y + s * 0.1, s * 0.68, s * 0.64, s * 0.14, lite(c, 0.35))}`
    const hero = `${key(4, 96, 50, CREAM)}${key(106, 96, 50, CREAM)}<g class="gm gm-squash">${key(40, 46, 80, C.yellow)}${rect(62, 92, 36, 9, 4.5, INK)}</g>`
    const over = ln('M46 30l-8 -14M80 26V8M114 30l8 -14', 7)
    return { hero, over, burst: circle(80, 92, 72, lite(g, 0.12)) }
  },

  // Plus and times, racing.
  math() {
    const g = GROUNDS.math
    const tile = (x, y, turn, c, mark) => at(x, y, turn, `${rect(-37, -31, 74, 74, 15, dark(c, 0.3))}${rect(-37, -37, 74, 74, 15, c)}<path d="${mark}" stroke="${CREAM}" stroke-width="13" stroke-linecap="round"/>`)
    const hero = `<g class="gm gm-bumpl2">${tile(46, 58, -12, C.coral, 'M-20 0H20M0 -20V20')}</g><g class="gm gm-bumpr2">${tile(112, 108, 11, C.blue, 'M-15 -15L15 15M15 -15L-15 15')}</g>`
    const over = `${burst(124, 40, 24, 9, 6, C.yellow)}${ln('M26 126H58M26 142H58', 9, CREAM, '')}`
    return { hero, over, burst: circle(80, 80, 74, lite(g, 0.1)) }
  },

  // A hopper springs up from ledge to ledge.
  updraft() {
    const ledge = (x, y, w) => `${rect(x, y + 6, w, 14, 7, dark(C.teal, 0.3))}${rect(x, y, w, 14, 7, C.teal)}`
    const hopper = `<g class="gm gm-hop">${path('M54 92Q50 34 84 32Q118 34 114 92Z', C.coral)}${circle(72, 58, 11, CREAM)}${circle(100, 58, 11, CREAM)}${eye(73, 54, 5.5)}${eye(101, 54, 5.5)}${rect(58, 92, 18, 12, 6, INK)}${rect(92, 92, 18, 12, 6, INK)}</g>`
    return { under: `${ledge(-12, 132, 70)}${ledge(96, 144, 76)}`, hero: `${ledge(44, 112, 80)}${hopper}`, over: ln('M40 70v28M28 46v22M132 66v26M144 40v18', 6, rgb('120 110 200')) }
  },

  // A roller lays a fat stripe of your colour.
  paint() {
    const g = GROUNDS.paint
    const under = `${path('M-10 70H104V150Q90 162 82 146Q70 168 56 148Q40 170 30 146Q10 160 -10 146Z', C.pink)}${circle(138, 128, 26, C.blue)}${circle(122, 150, 14, C.blue)}${circle(150, 98, 8, C.blue)}`
    const roller = `<g class="gm gm-nudge">${ln('M104 56H134V92H112V122', 9, INK, '')}${rect(16, 28, 88, 54, 16, C.teal)}${rect(16, 28, 88, 15, 7.5, lite(C.teal, 0.4))}${rect(102, 116, 20, 40, 8, INK)}</g>`
    return { under, hero: roller, burst: circle(80, 80, 76, mix(g, C.orange, 0.12)) }
  },

  // Two round munchers of our own, antennae and square teeth, after one berry.
  pacmac() {
    const g = GROUNDS.pacmac
    const muncher = (c) => `${ln('M-10 -30L-18 -48M10 -30L18 -48', 6, c, '')}${circle(-19, -50, 7, c)}${circle(19, -50, 7, c)}${circle(0, 0, 36, c)}${circle(-12, -13, 10, CREAM)}${circle(13, -13, 10, CREAM)}${eye(-9, -13, 5)}${eye(16, -13, 5)}${rect(-21, 5, 42, 19, 8, INK)}${path('M-15 5h9v8h-9ZM6 5h9v8h-9ZM-4 24h9v-7h-9Z', CREAM)}`
    const walls = ln('M-10 24H60M100 24H170M-10 142H44M116 142H170M80 130V170', 10, lite(g, 0.28), '')
    const hero = `<g class="gm gm-bumpl2">${at(40, 92, -6, muncher(C.lime))}</g><g class="gm gm-bumpr2">${at(120, 92, 6, muncher(C.pink))}</g>`
    const over = `<g class="gm gm-pulse">${circle(80, 46, 17, C.yellow)}${circle(75, 41, 5, CREAM)}</g>${circle(62, 140, 6, CREAM)}${circle(98, 140, 6, CREAM)}`
    return { under: walls, hero, over }
  },

  // One flag planted, one mine found.
  minesweeper() {
    const tile = (x, y, c) => `${rect(x, y + 6, 70, 70, 11, dark(c, 0.3))}${rect(x, y, 70, 70, 11, c)}`
    const under = `${tile(6, 6, CREAM)}${tile(84, 6, mix(CREAM, INK, 0.2))}${tile(6, 82, mix(CREAM, INK, 0.2))}${tile(84, 82, CREAM)}`
    const flag = `<g class="gm gm-wig">${ln('M32 66V16', 8, INK, '')}${path('M34 12L72 27L34 44Z', C.coral)}${rect(18, 62, 30, 10, 5, INK)}</g>`
    const spikes = Array.from({ length: 8 }, (_, i) => `M${pol(108, 108, 24, i * 45).join(' ')}L${pol(108, 108, 41, i * 45).join(' ')}`).join('')
    const mine = `<g class="gm gm-pulse">${ln(spikes, 9, INK, '')}${circle(108, 108, 30, INK)}${circle(98, 98, 8, CREAM)}</g>`
    return { under, hero: `${flag}${mine}` }
  },

  // The band is drawn back; the puck is aimed at the gap.
  puckrush() {
    const g = GROUNDS.puckrush, felt = rgb('150 224 200')
    const under = `${rect(8, -8, 144, 176, 16, felt)}${rect(8, 52, 48, 18, 8, lite(g, 0.2))}${rect(104, 52, 48, 18, 8, lite(g, 0.2))}`
    const hero = `${ln('M14 112L80 146L146 112', 8, INK, '')}${circle(14, 112, 11, CREAM)}${circle(146, 112, 11, CREAM)}<g class="gm gm-puck">${circle(80, 122, 30, dark(C.coral, 0.35))}${circle(80, 114, 30, C.coral)}${circle(80, 114, 13, dark(C.coral, 0.2))}</g>`
    const over = `${ln('M80 76V30', 7, INK)}${path('M64 36L80 10L96 36Z', INK)}`
    return { under, hero, over }
  },

  // Two hands, one bag.
  stickyfingers() {
    const g = GROUNDS.stickyfingers, sack = rgb('222 168 92')
    const hand = (c, cls) => `<g class="gm ${cls}">${rect(-66, -13, 44, 26, 8, c)}${circle(-12, 0, 21, rgb('255 196 140'))}${rect(-6, -17, 26, 12, 6, rgb('255 196 140'))}${rect(-4, -2, 26, 12, 6, rgb('255 196 140'))}${rect(-10, 11, 24, 11, 5.5, rgb('255 196 140'))}</g>`
    const bag = `${path('M62 52L48 24Q80 38 112 24L98 52Z', sack)}${path('M62 50Q20 88 32 124Q42 150 80 150Q118 150 128 124Q140 88 98 50Z', sack)}${rect(56, 44, 48, 13, 6.5, C.coral)}${circle(80, 104, 24, C.yellow)}<polygon points="${star(80, 104, 14, 6, 5)}" fill="${CREAM}"/>`
    return { hero: `${bag}${at(32, 98, 0, hand(C.teal, 'gm-bumpr2'))}${at(128, 98, 0, `<g transform="scale(-1 1)">${hand(C.pink, 'gm-bumpr2')}</g>`)}`, burst: circle(80, 96, 74, lite(g, 0.12)) }
  },

  // Seen from above: one car shoves the other off the road.
  fenderbender() {
    const car = (c) => `${rect(-27, -42, 14, 22, 5, INK)}${rect(13, -42, 14, 22, 5, INK)}${rect(-27, 20, 14, 22, 5, INK)}${rect(13, 20, 14, 22, 5, INK)}${rect(-24, -48, 48, 96, 18, c)}${rect(-17, -22, 34, 24, 8, CREAM)}${rect(-17, 18, 34, 12, 5, lite(c, 0.35))}`
    const under = `${rect(-10, -10, 30, 180, 0, rgb('110 190 90'))}${rect(140, -10, 30, 180, 0, rgb('110 190 90'))}<path d="M80 -10V170" stroke="${C.yellow}" stroke-width="7" stroke-dasharray="18 16"/>`
    const hero = `<g class="gm gm-bumpl2">${at(54, 104, 24, car(C.coral))}</g><g class="gm gm-bumpr2">${at(108, 60, -34, car(C.sky))}</g>`
    return { under, hero, over: burst(80, 76, 27, 11, 9, CREAM) }
  },

  // Eyes peek out from behind the boulder as a pole flies past.
  bamboozle() {
    const g = GROUNDS.bamboozle, stone = rgb('84 76 96'), cane = rgb('150 200 60'), node = dark(cane, 0.35)
    const dodger = `<g class="gm gm-peek">${circle(92, 46, 36, C.orange)}${circle(76, 36, 13, CREAM)}${circle(108, 36, 13, CREAM)}${eye(80, 36, 6.5)}${eye(112, 36, 6.5)}</g>`
    const rock = `${path('M2 152L16 98L44 66L68 76L94 56L130 72L156 118L150 152Z', stone)}${path('M16 98L44 66L68 76L52 100Z', lite(stone, 0.28))}${path('M94 56L130 72L156 118L112 100Z', dark(stone, 0.22))}`
    const pole = `<g class="gm gm-fly"><g transform="rotate(-9 80 122)">${rect(-20, 112, 156, 22, 6, cane)}${[20, 66, 112].map((x) => rect(x, 109, 8, 28, 3, node)).join('')}${path('M132 112q10 -22 30 -18q-10 20 -30 18Z', cane)}</g></g>`
    return { under: dodger, hero: rock, over: `${pole}${ln('M140 134h16M132 148h20', 5)}`, burst: circle(80, 90, 74, lite(g, 0.16)) }
  },

  // The blade goes through the melon.
  firstcut() {
    const g = GROUNDS.firstcut, rind = rgb('46 150 80'), flesh = rgb('240 70 90')
    const half = `${path('M-56 0A56 56 0 0 0 56 0Z', rind)}${path('M-48 0A48 48 0 0 0 48 0Z', CREAM)}${path('M-41 0A41 41 0 0 0 41 0Z', flesh)}${eye(-18, 14, 4.5)}${eye(2, 24, 4.5)}${eye(20, 12, 4.5)}`
    const hero = `<g class="gm gm-bumpl2">${at(58, 70, 160, half)}</g><g class="gm gm-bumpr2">${at(98, 100, -20, half)}</g>`
    const over = `<path class="gm gm-slash" d="M4 134L156 22L150 40L10 140Z" fill="${CREAM}"/>`
    return { hero, over, burst: circle(80, 84, 74, lite(g, 0.3)) }
  },

  // A quiver stuffed with arrows.
  quiver() {
    const g = GROUNDS.quiver, leather = rgb('206 132 64')
    const arrow = (x, turn, c) => at(x, 58, turn, `${rect(-3.5, -44, 7, 70, 3.5, CREAM)}${path('M0 -34L-16 -48V-18L0 -4L16 -18V-48Z', c)}`)
    const hero = at(80, 84, 22, `<g transform="translate(-80 -84)"><g class="gm gm-wig">${arrow(56, -16, C.yellow)}${arrow(80, 0, C.teal)}${arrow(104, 16, C.sky)}</g>
      ${path('M48 66H112L104 152Q80 166 56 152Z', leather)}${rect(42, 60, 76, 19, 9.5, dark(leather, 0.35))}${rect(54, 116, 52, 13, 6.5, lite(leather, 0.35))}</g>`)
    return { under: ln('M24 28Q4 110 54 148', 9, dark(leather, 0.2), ''), hero, burst: circle(80, 86, 74, lite(g, 0.1)) }
  },

  // Two riders, one boot out.
  sidekick() {
    const g = GROUNDS.sidekick
    const wheel = (x) => `${circle(x, 30, 17, INK)}${circle(x, 30, 6, CREAM)}`
    const bike = (c, helmet) => `${wheel(-30)}${wheel(30)}${path('M-36 18L-16 2H14L34 8L42 22L20 26H-20Z', c)}${path('M-14 4L-6 -26Q4 -34 16 -24L8 4Z', INK)}${circle(10, -38, 16, helmet)}${rect(10, -44, 16, 9, 4.5, CREAM)}`
    const under = `${rect(-10, 122, 180, 46, 0, rgb('76 74 80'))}<path d="M-10 146H170" stroke="${CREAM}" stroke-width="6" stroke-dasharray="20 16"/>`
    const kick = `<g class="gm gm-kick">${ln('M58 92L92 96', 11, INK, '')}${circle(95, 97, 9, C.yellow)}</g>`
    const hero = `<g class="gm gm-bob">${at(46, 92, -4, bike(C.blue, C.sky))}</g>${kick}${at(122, 94, 14, bike(C.green, C.yellow), 0.9)}`
    return { under, hero, over: `${burst(100, 92, 17, 7, 7, CREAM)}${ln('M8 40h24M4 56h16', 6)}`, burst: circle(80, 80, 70, lite(g, 0.14)) }
  },

  // Fire: the shell arcs over the hill.
  artillery() {
    const g = GROUNDS.artillery
    const hills = `${path('M-10 112Q34 84 66 122Q86 150 104 122Q132 92 170 108V170H-10Z', rgb('86 150 70'))}`
    const cannon = `<g class="gm gm-recoil">${at(48, 92, -38, rect(-12, -18, 76, 36, 16, INK) + rect(46, -22, 18, 44, 7, INK))}</g>${circle(44, 108, 29, C.yellow)}${circle(44, 108, 10, INK)}`
    const shell = `<g class="gm gm-pulse">${circle(132, 34, 17, INK)}${circle(126, 28, 5, CREAM)}</g>`
    const over = `<path class="gm gm-lines" d="M100 46Q112 32 122 30" fill="none" stroke="${CREAM}" stroke-width="7" stroke-linecap="round" stroke-dasharray="2 13"/>${burst(102, 54, 17, 7, 8, CREAM)}`
    return { under: hills, hero: `${cannon}${shell}`, over, burst: circle(80, 70, 66, lite(g, 0.2)) }
  },

  // A bird in the sling, stretched back.
  birdseye() {
    const g = GROUNDS.birdseye, wood = rgb('150 90 44'), bird = C.coral
    const fork = ln('M114 158V108M114 112L94 62M114 112L144 66', 17, wood, '')
    const flock = `<g class="gm gm-recoil">${path('M22 74L0 62L18 92ZM18 96L-2 106L24 110Z', dark(bird, 0.2))}${circle(52, 92, 36, bird)}${path('M80 82L110 92L80 108Z', C.yellow)}${circle(62, 80, 12, CREAM)}${eye(66, 80, 6)}${ln('M46 64L80 74', 8, INK, '')}</g>`
    return { under: ln('M94 62L40 118L144 66', 7, INK, ''), hero: `${fork}${flock}`, burst: circle(70, 90, 70, lite(g, 0.14)) }
  },

  // A whip-quick swipe halves the orange; the rotten apple is left alone.
  pulprush() {
    const g = GROUNDS.pulprush, peel = C.orange
    const half = `${path('M-44 0A44 44 0 0 0 44 0Z', peel)}<ellipse rx="44" ry="13" fill="${CREAM}"/><ellipse rx="35" ry="9" fill="${lite(peel, 0.35)}"/>`
    const apple = `<g class="gm gm-bob">${circle(128, 118, 23, rgb('120 84 60'))}${circle(120, 112, 5, INK)}${circle(136, 124, 6, INK)}${ln('M128 96q0 -10 10 -12', 5, INK, '')}</g>`
    const hero = `<g class="gm gm-bumpl2">${at(52, 46, 148, half)}</g><g class="gm gm-bumpr2">${at(76, 100, -32, half)}</g>${apple}`
    const over = `<path class="gm gm-slash" d="M-4 116Q76 82 152 12Q96 100 -4 116Z" fill="${CREAM}"/>`
    return { hero, over, burst: circle(76, 80, 74, lite(g, 0.14)) }
  },

  // A drawn bow, the arrow about to leave.
  archery() {
    const g = GROUNDS.archery, wood = C.yellow
    const bow = `<path d="M58 12Q152 30 126 80Q152 130 58 148" fill="none" stroke="${wood}" stroke-width="17" stroke-linecap="round"/>${rect(122, 66, 22, 28, 8, INK)}`
    const arrow = `<g class="gm gm-recoil">${rect(20, 75, 126, 10, 5, CREAM)}${path('M138 62L160 80L138 98Z', CREAM)}${path('M8 62H30L46 80L30 98H8L22 80Z', C.sky)}</g>`
    return { under: ln('M58 14L24 80L58 146', 5, CREAM, ''), hero: `${bow}${arrow}`, burst: circle(80, 80, 72, lite(g, 0.14)) }
  },

  // The ball is about to drop into the hole.
  minigolf() {
    const g = GROUNDS.minigolf
    const under = `<ellipse cx="80" cy="124" rx="78" ry="34" fill="${lite(g, 0.25)}"/><ellipse cx="96" cy="120" rx="30" ry="13" fill="${dark(g, 0.55)}"/>`
    const flag = `<g class="gm gm-wig">${ln('M96 116V16', 9, CREAM, '')}${path('M92 14L36 38L92 62Z', C.coral)}</g>`
    const ball = `<g class="gm gm-putt">${circle(50, 126, 24, CREAM)}${circle(43, 119, 4, mix(CREAM, INK, 0.3))}${circle(56, 118, 4, mix(CREAM, INK, 0.3))}${circle(50, 132, 4, mix(CREAM, INK, 0.3))}</g>`
    return { under, hero: `${flag}${ball}`, over: ln('M16 112H6M20 128H4M18 144H8', 5) }
  },
}
