// Word, dice and memory games. One subject each, on a ground no look-alike neighbour shares.
import { C, CREAM, INK, GLYPH, dark, eye, lite, ln, rays, rgb, star } from '../posterKit'
import { GROUNDS } from '../grounds'

export default {
  // Two letter tiles butt heads.
  wordduel() {
    const g = rgb('47 191 113'), y = C.yellow
    const tile = (cx, cy, rot, col, glyph, gcol) => `<g transform="translate(${cx} ${cy}) rotate(${rot})"><g class="gm gm-bump${rot < 0 ? 'l' : 'r'}">
      <rect x="-32" y="-26" width="64" height="64" rx="12" fill="${dark(col, 0.3)}"/>
      <rect x="-32" y="-32" width="64" height="64" rx="12" fill="${col}"/>
      <rect x="-26" y="-27" width="52" height="8" rx="4" fill="${lite(col, 0.32)}"/>
      <g fill="none" stroke="${gcol}" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round">${glyph}</g></g></g>`
    const W = `<path d="M-17 -12L-9 15L0 -4L9 15L17 -12"/>`
    const D = `<path d="M-10 -14V15H-2A14.5 14.5 0 0 0 -2 -14Z"/>`
    const spark = `<polygon class="gm gm-spark" points="${star(80, 34, 22, 8, 6)}" fill="${CREAM}"/><path class="gm gm-lines" d="M52 22l-7 -9M108 22l7 -9M80 4v-12" stroke="${CREAM}" stroke-width="4.5" stroke-linecap="round"/>`
    return { hero: `${tile(46, 102, -13, g, W, CREAM)}${tile(114, 102, 13, y, D, INK)}`, over: spark, burst: rays(80, 40, 170, 9, lite(GROUNDS.wordduel, 0.14), 2) }
  },

  // A swipe through three letters.
  wordhunt() {
    const g = GROUNDS.wordhunt
    const rot = `transform="rotate(-8 80 80)"`
    const L = [['W', 'E', 'T'], ['A', 'I', 'L'], ['O', 'H', 'N']]
    let tiles = ''
    L.forEach((row, j) => row.forEach((ch, i) => {
      const x = 28 + i * 52, y = 28 + j * 52, hot = i === j
      tiles += `<rect x="${x - 22}" y="${y - 18}" width="44" height="44" rx="9" fill="${dark(hot ? C.yellow : CREAM, 0.28)}"/><rect x="${x - 22}" y="${y - 22}" width="44" height="44" rx="9" fill="${hot ? C.yellow : CREAM}"/>
        <path transform="translate(${x} ${y})" d="${GLYPH[ch]}" fill="none" stroke="${INK}" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>`
    }))
    const under = `<g ${rot}><path class="gm gm-lines" d="M28 28L132 132" stroke="${C.coral}" stroke-width="30" stroke-linecap="round"/></g>`
    return { under, hero: `<g ${rot}>${tiles}</g>`, burst: `<circle cx="80" cy="80" r="72" fill="${lite(g, 0.08)}"/>` }
  },

  // The pig sees the one. Bust.
  dice() {
    const g = GROUNDS.dice, pig = rgb('255 143 177')
    const hero = `<path d="M30 70L24 38L56 56ZM114 60L128 32L100 50Z" fill="${dark(pig, 0.16)}"/>
      <circle cx="72" cy="98" r="48" fill="${pig}"/>
      <ellipse cx="72" cy="112" rx="23" ry="16" fill="${lite(pig, 0.4)}"/><ellipse cx="64" cy="112" rx="4" ry="6" fill="${dark(pig, 0.45)}"/><ellipse cx="80" cy="112" rx="4" ry="6" fill="${dark(pig, 0.45)}"/>
      <circle cx="52" cy="84" r="9" fill="${CREAM}"/><circle cx="90" cy="82" r="9" fill="${CREAM}"/><g class="gm gm-lookup">${eye(55, 81, 4.2)}${eye(93, 79, 4.2)}</g>
      <g class="gm gm-wig"><g transform="translate(126 40) rotate(16)"><rect x="-23" y="-23" width="46" height="46" rx="10" fill="${CREAM}"/><circle r="8" fill="${C.coral}"/></g></g>`
    const over = ln('M150 74l6 8M96 22l-6 -9M108 12l-2 -10', 4.5)
    return { hero, over, burst: `<circle cx="74" cy="92" r="66" fill="${lite(g, 0.16)}"/>` }
  },
}
