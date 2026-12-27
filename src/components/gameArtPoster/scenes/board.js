// Board games. One subject each, on a ground no look-alike neighbour shares.
import { C, CREAM, INK, circle, dark, disc, lite, ln, mix, r1, rect, rgb, star } from '../posterKit'
import { GROUNDS } from '../grounds'

export default {
  // Three X in a row, struck through.
  tictactoe() {
    const g = GROUNDS.tictactoe
    const rot = `transform="rotate(-8 80 80)"`
    const X = (cx, cy, s, w) => `<path d="M${cx - s} ${cy - s}L${cx + s} ${cy + s}M${cx + s} ${cy - s}L${cx - s} ${cy + s}" fill="none" stroke="${C.coral}" stroke-width="${w}" stroke-linecap="round"/>`
    const O = (cx, cy, r, w) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${C.yellow}" stroke-width="${w}"/>`
    const under = `<g ${rot}><path d="M51 -20V180M109 -20V180M-20 51H180M-20 109H180" stroke="${dark(g, 0.3)}" stroke-width="8" stroke-linecap="round"/></g>`
    const hero = `<g ${rot}>${O(22, 22, 15, 10)}${O(138, 138, 15, 10)}${O(80, 138, 15, 10)}${X(22, 80, 16, 12)}${X(80, 80, 16, 12)}${X(138, 80, 16, 12)}</g>`
    const over = `<g ${rot}><path class="gm gm-draw" d="M-4 80H164" stroke="${CREAM}" stroke-width="7" stroke-linecap="round"/></g>`
    return { under, hero, over }
  },

  // A disc drops into the last gap of a yellow diagonal.
  connectfour() {
    const rack = C.blue, hole = rgb('19 24 88')
    const xs = [14, 47, 80, 113, 146], ys = [82, 114, 146, 178]
    // column fill from the bottom: R = red, Y = yellow
    const fill = { 0: ['Y'], 1: ['R', 'Y'], 2: ['R', 'R', 'Y'], 3: ['Y', 'R', 'R'], 4: ['R', 'Y'] }
    let holes = '', discs = ''
    xs.forEach((x, c) => ys.forEach((y, r) => {
      const k = fill[c][ys.length - 1 - r]
      holes += `<circle cx="${x}" cy="${y}" r="12.5" fill="${hole}"/>`
      if (k) discs += disc(x, y, 12.5, k === 'Y' ? C.yellow : C.red)
    }))
    const rot = `transform="rotate(-9 80 96)"`
    const under = `<g ${rot}>
      <rect x="-24" y="60" width="208" height="160" rx="12" fill="${rack}"/>
      <rect x="-24" y="60" width="208" height="7" fill="${lite(rack, 0.28)}"/>
      ${holes}${discs}
      <circle cx="113" cy="82" r="12.5" fill="none" stroke="${C.yellow}" stroke-width="3" stroke-dasharray="5 5"/>
      <path class="gm gm-lines" d="M100 -4V12M113 -12V10M126 -4V12" stroke="${CREAM}" stroke-width="4.5" stroke-linecap="round"/></g>`
    const hero = `<g ${rot}><g class="gm gm-drop">${disc(113, 36, 17, C.yellow)}</g></g>`
    return { under, hero }
  },

  // The fourth side closes a box.
  dotsandboxes() {
    const g = GROUNDS.dotsandboxes
    const rot = `transform="rotate(-8 80 80)"`, a = 26, b = 80, c = 134
    const hero = `<g ${rot}><rect x="${a}" y="${a}" width="54" height="54" fill="${C.blue}"/><rect class="gm gm-fade" x="${b}" y="${b}" width="54" height="54" fill="${rgb('224 36 94')}"/>
      <path d="M${a} ${a}H${b}V${b}H${a}ZM${b} ${b}H${c}M${b} ${b}V${c}H${c}M${c} ${a}V${b}M${a} ${b}V${c}" fill="none" stroke="${INK}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
      <path class="gm gm-drawy" d="M${c} ${b}V${c}" stroke="${INK}" stroke-width="8" stroke-linecap="round"/></g>`
    let dots = ''
    for (const x of [a, b, c]) for (const y of [a, b, c]) dots += `<circle cx="${x}" cy="${y}" r="9" fill="${CREAM}"/>`
    const over = `<g ${rot}>${dots}</g>`
    return { hero, over, burst: `<circle cx="80" cy="80" r="70" fill="${lite(g, 0.14)}"/>` }
  },

  // A cell goes critical and throws its orbs at the neighbours.
  chainreaction() {
    const g = GROUNDS.chainreaction, orb = rgb('255 77 94')
    const o = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${orb}"/><circle cx="${r1(x - r * 0.32)}" cy="${r1(y - r * 0.32)}" r="${r1(r * 0.3)}" fill="${lite(orb, 0.55)}"/>`
    const rot = `transform="rotate(14 80 80)"`
    const under = `<g ${rot}><path d="M53 -30V190M107 -30V190M-30 53H190M-30 107H190" stroke="${lite(g, 0.14)}" stroke-width="4"/>
      ${ln('M80 44V58M80 102V116M44 80H58M102 80H116', 5, C.yellow)}</g>`
    const hero = `<g ${rot}><g class="gm gm-pulse"><polygon points="${star(80, 80, 32, 14, 8)}" fill="${C.yellow}"/><circle cx="80" cy="80" r="11" fill="${CREAM}"/></g>
      ${o(80, 24, 15)}${o(136, 80, 15)}${o(80, 136, 15)}${o(24, 80, 15)}</g>`
    return { under, hero, burst: `<circle cx="80" cy="80" r="66" fill="${lite(g, 0.08)}"/>` }
  },

  // The opening four, one disc caught mid-flip.
  reversi() {
    const g = GROUNDS.reversi
    const rot = `transform="rotate(-8 80 80)"`
    const d = (x, y, col) => `<circle cx="${x}" cy="${y + 5}" r="23" fill="${col === CREAM ? mix(CREAM, INK, 0.3) : rgb('0 0 0')}"/><circle cx="${x}" cy="${y}" r="23" fill="${col}"/><circle cx="${x}" cy="${y}" r="14" fill="none" stroke="${col === CREAM ? mix(CREAM, INK, 0.14) : lite(INK, 0.16)}" stroke-width="4"/>`
    const under = `<g ${rot}><path d="M80 -30V190M-30 80H190M22 -30V190M138 -30V190M-30 22H190M-30 138H190" stroke="${dark(g, 0.32)}" stroke-width="5"/></g>`
    const flip = `<g transform="translate(109 109) rotate(-24)"><g class="gm gm-flip"><ellipse rx="14" ry="25" fill="${CREAM}"/><path d="M0 -25A14 25 0 0 0 0 25Z" fill="${INK}"/></g></g>`
    const hero = `<g ${rot}>${d(51, 51, CREAM)}${d(109, 51, INK)}${d(51, 109, INK)}${flip}</g>`
    const over = `<g ${rot}>${ln('M132 92q8 14 0 30M84 92q-8 14 0 30', 4.5)}</g>`
    return { under, hero, over }
  },

  // A crowned king jumps a piece.
  checkers() {
    const g = GROUNDS.checkers
    const rot = `transform="rotate(-8 80 80)"`
    let sq = ''
    for (let i = -1; i < 4; i++) for (let j = -1; j < 4; j++) if ((i + j) % 2 === 0) sq += `<rect x="${i * 54 - 1}" y="${j * 54 - 1}" width="54" height="54" fill="${dark(g, 0.3)}"/>`
    const under = `<g ${rot}>${sq}</g>${ln('M42 86Q46 40 78 34', 5, CREAM, 'gm gm-lines')}`
    const man = `<circle cx="50" cy="124" r="23" fill="${mix(CREAM, INK, 0.38)}"/><circle cx="50" cy="117" r="23" fill="${CREAM}"/><circle cx="50" cy="117" r="14" fill="none" stroke="${mix(CREAM, INK, 0.16)}" stroke-width="4"/>`
    const king = `<g class="gm gm-bob"><circle cx="100" cy="78" r="33" fill="${dark(C.red, 0.4)}"/><circle cx="100" cy="68" r="33" fill="${C.red}"/><circle cx="100" cy="68" r="24" fill="none" stroke="${dark(C.red, 0.16)}" stroke-width="5"/>
      <path d="M83 78V58l9 9l8 -14l8 14l9 -9v20Z" fill="${C.yellow}"/></g>`
    return { under, hero: man + king }
  },

  // A direct hit amidships.
  battleship() {
    const sea = rgb('20 100 200'), hull = rgb('238 242 248')
    const wave = (y, col, dx = 0) => { let d = `M${-24 + dx} ${y}`; for (let i = 0; i < 9; i++) d += `q12 -11 24 0`; return `<path d="${d}V170H${-24 + dx}Z" fill="${col}"/>` }
    const under = `<circle cx="80" cy="78" r="64" fill="${lite(sea, 0.1)}"/>${wave(106, lite(sea, 0.16), 10)}`
    const ship = `<g transform="rotate(-8 80 96)"><g class="gm gm-bob">
      <rect x="98" y="36" width="13" height="26" fill="${INK}"/><rect x="62" y="40" width="34" height="24" rx="4" fill="${hull}"/><rect x="48" y="62" width="72" height="24" rx="4" fill="${rgb('197 207 221')}"/>
      <path d="M124 76h22M130 68l20 -10" stroke="${INK}" stroke-width="7" stroke-linecap="round"/>
      <path d="M0 84H160L140 126H20Z" fill="${hull}"/><path d="M11 108H149L140 126H20Z" fill="${C.coral}"/>
      <circle cx="72" cy="52" r="4" fill="${INK}"/><circle cx="85" cy="52" r="4" fill="${INK}"/></g></g>`
    const hit = `<g class="gm gm-pulse"><polygon points="${star(40, 70, 34, 15, 9)}" fill="${C.yellow}"/><polygon points="${star(40, 70, 19, 9, 9, -70)}" fill="${C.orange}"/></g>`
    const over = `${wave(128, lite(sea, 0.3))}${wave(144, lite(sea, 0.46), 12)}`
    return { under, hero: ship + hit, over }
  },


  // One deep pit, three big stones in it, a fourth dropping in.
  mancala() {
    const pit = rgb('77 38 9'), wood = rgb('224 150 66')
    const stone = (x, y, r, c) => `${circle(x, y, r, c)}${circle(x - r * 0.3, y - r * 0.32, r1(r * 0.28), lite(c, 0.55))}`
    const under = `${rect(-10, 62, 180, 120, 40, wood)}<ellipse cx="80" cy="112" rx="70" ry="44" fill="${pit}"/>`
    const hero = `${stone(48, 108, 25, C.teal)}${stone(112, 110, 25, C.pink)}${stone(80, 130, 25, CREAM)}<g class="gm gm-drop2">${stone(80, 34, 27, C.yellow)}</g>`
    const over = ln('M38 44l-10 -6M122 44l10 -6M80 0V-4', 5)
    return { under, hero, over }
  },

  // Four stones in a row and the fifth coming down. Keyed by the SWAP entry,
  // which is the one that keeps a card; plain GOMOKU resolves here.
  gomokuswap() {
    const g = GROUNDS.gomokuswap
    const under = `<path d="M26 -10V170M62 -10V170M98 -10V170M134 -10V170M-10 26H170M-10 62H170M-10 98H170M-10 134H170" stroke="${dark(g, 0.3)}" stroke-width="4"/>`
    const stone = (x, y, r, col) => `${circle(x, y, r, col)}${circle(r1(x - r * 0.32), r1(y - r * 0.34), r1(r * 0.24), lite(col, 0.5))}`
    const row = [26, 62, 98, 134].map((x) => stone(x, 126, 17, INK)).join('')
    const hero = `${row}<g class="gm gm-drop2">${stone(80, 50, 38, INK)}</g>`
    return { under, hero, over: ln('M32 30l-10 -8M128 30l10 -8M80 4V-2', 5) }
  },

}
