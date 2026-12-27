// Reflex and skill games. One subject each, on a ground no look-alike neighbour shares.
import { BLACK, C, CREAM, INK, circle, dark, eye, lite, ln, mix, rays, rect, rgb, star } from '../posterKit'
import { GROUNDS } from '../grounds'

export default {
  // Four animals in a leaning tower.
  animalstack() {
    const g = GROUNDS.animalstack
    const eye = (x, y, r = 2.6) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${INK}"/>`
    const ele = rgb('111 134 214'), pig = rgb('255 143 177'), frog = rgb('53 194 107')
    const elephant = `<g>
      <circle cx="30" cy="136" r="23" fill="${dark(ele, 0.14)}"/><circle cx="130" cy="136" r="23" fill="${dark(ele, 0.14)}"/>
      <rect x="28" y="112" width="104" height="80" rx="26" fill="${ele}"/>
      <path d="M80 142v14q0 12 14 10" fill="none" stroke="${dark(ele, 0.18)}" stroke-width="12" stroke-linecap="round"/>
      ${eye(60, 136, 3.4)}${eye(100, 136, 3.4)}
      <circle cx="49" cy="147" r="5.5" fill="${rgb('255 157 181')}" opacity=".75"/><circle cx="111" cy="147" r="5.5" fill="${rgb('255 157 181')}" opacity=".75"/></g>`
    const piggy = `<g transform="rotate(-5 78 96)">
      <path d="M48 84l-4 -14l14 6ZM104 84l6 -14l-15 6Z" fill="${dark(pig, 0.12)}"/>
      <rect x="42" y="78" width="72" height="38" rx="18" fill="${pig}"/>
      <ellipse cx="78" cy="101" rx="13" ry="9" fill="${lite(pig, 0.36)}"/>${eye(73.5, 101, 2.2)}${eye(82.5, 101, 2.2)}
      ${eye(60, 92)}${eye(96, 92)}</g>`
    const froggy = `<g transform="rotate(6 84 64)">
      <circle cx="68" cy="50" r="10" fill="${frog}"/><circle cx="100" cy="50" r="10" fill="${frog}"/>
      <rect x="56" y="50" width="56" height="30" rx="14" fill="${frog}"/>
      <circle cx="68" cy="49" r="6" fill="${CREAM}"/><circle cx="100" cy="49" r="6" fill="${CREAM}"/>${eye(69, 50, 2.8)}${eye(101, 50, 2.8)}
      <path d="M72 68q12 7 24 0" fill="none" stroke="${dark(frog, 0.4)}" stroke-width="3" stroke-linecap="round"/></g>`
    const penguin = `<g transform="rotate(-11 92 28)">
      <path d="M76 26l-12 -8M108 26l13 -6" stroke="${INK}" stroke-width="7" stroke-linecap="round"/>
      <ellipse cx="92" cy="27" rx="16" ry="20" fill="${INK}"/><ellipse cx="92" cy="32" rx="10" ry="13" fill="${CREAM}"/>
      <path d="M88 22l4 6l4 -6Z" fill="${C.orange}"/><circle cx="86.5" cy="17.5" r="2" fill="${CREAM}"/><circle cx="97.5" cy="17.5" r="2" fill="${CREAM}"/></g>`
    const wob = `<g transform="translate(11 8) scale(0.86)"><path class="gm gm-lines" d="M124 20q7 4 5 12M132 12q10 7 7 20" fill="none" stroke="${CREAM}" stroke-width="4" stroke-linecap="round"/></g>`
    const hero = `<g transform="translate(11 8) scale(0.86)">${elephant}<g class="gm gm-sway1">${piggy}<g class="gm gm-sway2">${froggy}<g class="gm gm-sway3">${penguin}</g></g></g></g>`
    return { hero, over: wob, burst: `<circle cx="80" cy="78" r="64" fill="${lite(g, 0.34)}"/>` }
  },

  // The ball leaves the paddle with a trail.
  pong() {
    const g = GROUNDS.pong
    const p1 = rgb('62 224 255'), p2 = rgb('255 95 162'), ball = C.yellow
    const rot = `transform="rotate(-8 80 80)"`
    const trail = [[50, 102, 10, 0.2], [65, 89, 11.5, 0.38], [81, 75, 13, 0.62]].map(([x, y, r, o], i) => `<circle class="gm gm-trail gm-t${i}" cx="${x}" cy="${y}" r="${r}" fill="${C.orange}" opacity="${o}"/>`).join('')
    const under = `<g ${rot}><path d="M80 -20V180" stroke="${CREAM}" stroke-width="5" stroke-dasharray="10 10" opacity=".22"/>
      <path class="gm gm-lines" d="M40 96l10 -4M38 110h11M40 124l10 4" stroke="${CREAM}" stroke-width="4" stroke-linecap="round"/>${trail}</g>`
    const hero = `<g ${rot}><rect class="gm gm-hit" x="14" y="74" width="20" height="70" rx="10" fill="${p1}"/>
      <rect class="gm gm-guard" x="126" y="10" width="20" height="70" rx="10" fill="${p2}"/>
      <g class="gm gm-serve"><circle cx="100" cy="59" r="16" fill="${ball}"/><circle cx="94.5" cy="53.5" r="5" fill="${lite(ball, 0.6)}"/></g></g>`
    return { under, hero, burst: `<circle cx="80" cy="80" r="70" fill="${lite(g, 0.07)}"/>` }
  },


  // A big mallet has just cracked the puck away.
  airhockey() {
    const g = GROUNDS.airhockey
    const mallet = `${circle(56, 116, 46, dark(C.red, 0.34))}${circle(56, 106, 46, C.red)}${circle(56, 106, 23, dark(C.red, 0.2))}${circle(56, 98, 23, lite(C.red, 0.28))}`
    const puck = `${circle(114, 56, 31, BLACK)}${circle(114, 48, 31, INK)}<circle cx="114" cy="48" r="15" fill="none" stroke="${lite(INK, 0.3)}" stroke-width="6"/>`
    const under = `<path d="M-20 -6L180 120" stroke="${C.coral}" stroke-width="10" opacity=".5"/>`
    const over = ln('M82 62l-10 8M92 80l-8 14M72 46l-16 4', 7, dark(g, 0.55))
    return { under, hero: `<g class="gm gm-hit2">${mallet}</g><g class="gm gm-puck">${puck}</g>`, over }
  },

  // One bite from the apple, a rival closing in.
  snake() {
    const g = GROUNDS.snake, s = rgb('82 224 122'), r2 = rgb('255 95 162')
    let dots = ''
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) dots += `<circle cx="${10 + i * 20}" cy="${10 + j * 20}" r="2" fill="${lite(g, 0.16)}"/>`
    const body = 'M-16 132H84a27 27 0 0 0 0 -54H54a23 23 0 0 1 0 -46H92'
    const under = `${dots}<path d="M176 138H132V176" fill="none" stroke="${r2}" stroke-width="20" stroke-linejoin="round"/>`
    const hero = `<path d="${body}" fill="none" stroke="${s}" stroke-width="24" stroke-linecap="round"/><path d="${body}" fill="none" stroke="${dark(s, 0.22)}" stroke-width="24" stroke-dasharray="5 21"/>
      <path class="gm gm-lines" d="M112 32h10l5 -5m-5 5l5 5" fill="none" stroke="${C.coral}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="98" cy="32" r="18" fill="${s}"/><circle cx="100" cy="24" r="6.5" fill="${CREAM}"/>${eye(102, 24, 3.2)}
      <g class="gm gm-pulse"><circle cx="140" cy="36" r="14" fill="${C.red}"/><path d="M140 22q2 -10 12 -10q0 10 -12 10Z" fill="${C.green}"/><circle cx="135" cy="31" r="4" fill="${lite(C.red, 0.5)}"/></g>`
    return { under, hero }
  },

  // ROW ROW: paddle upriver.
  chopchop() {
    const g = GROUNDS.chopchop, hull = C.coral
    const under = `${ln('M-6 118q30 -16 60 0M96 148q30 -16 60 0M-10 40q26 -14 52 0', 6, lite(g, 0.3), '')}
      <path d="M118 -8L172 26L160 44L106 10Z" fill="${rgb('138 75 28')}"/><path d="M118 -8L172 26L169 31L115 -3Z" fill="${lite(rgb('138 75 28'), 0.25)}"/>
      ${ln('M22 112L44 132M30 96L60 122', 6, lite(g, 0.5))}`
    const hero = `<g transform="translate(80 88) rotate(-38)">
      <path d="M-58 0Q0 -30 58 0Q0 30 -58 0Z" fill="${hull}"/><path d="M-42 0Q0 -18 42 0Q0 18 -42 0Z" fill="${lite(hull, 0.42)}"/>
      <circle cx="-4" cy="0" r="14" fill="${INK}"/>
      <g class="gm gm-paddle"><path d="M4 -52L-12 52" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>
      <ellipse cx="4" cy="-52" rx="9" ry="15" fill="${C.yellow}" transform="rotate(-9 4 -52)"/><ellipse cx="-12" cy="52" rx="9" ry="15" fill="${C.yellow}" transform="rotate(-9 -12 52)"/></g>
      <circle cx="-4" cy="0" r="10.5" fill="${C.yellow}"/><path d="M-4 -10.5A10.5 10.5 0 0 1 6 -3H-14A10.5 10.5 0 0 1 -4 -10.5Z" fill="${C.coral}" transform="rotate(90 -4 0)"/></g>`
    const over = `<g class="gm gm-lines"><circle cx="118" cy="132" r="5" fill="${CREAM}"/><circle cx="130" cy="122" r="3.5" fill="${CREAM}"/><circle cx="40" cy="42" r="5" fill="${CREAM}"/><circle cx="30" cy="54" r="3.5" fill="${CREAM}"/></g>`
    return { under, hero, over }
  },


  // Two light cycles, one square from a crash.
  tron() {
    const g = GROUNDS.tron, a = rgb('53 224 255'), b = C.orange
    let grid = ''
    for (let i = 1; i < 4; i++) grid += `M${i * 40} 0V160M0 ${i * 40}H160`
    const trail = (d, c) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="24" stroke-linejoin="round"/>`
    const head = (x, y, c) => `${rect(x - 23, y - 23, 46, 46, 11, c)}${rect(x - 12, y - 12, 24, 24, 5, CREAM)}`
    const under = `<path d="${grid}" stroke="${lite(g, 0.16)}" stroke-width="3"/>`
    const hero = `${trail('M-20 134H50V94', a)}${trail('M180 26H110V66', b)}<g class="gm gm-bumpr2">${head(50, 90, a)}</g><g class="gm gm-bumpl2">${head(110, 70, b)}</g>`
    const over = `<polygon class="gm gm-pulse" points="${star(80, 80, 22, 8, 8)}" fill="${CREAM}"/>`
    return { under, hero, over }
  },

  // The plate turns; chopsticks dive for the roll.
  lazysusan() {
    const cx = 76, cy = 86
    const maki = (x, y) => `<circle cx="${x}" cy="${y}" r="19" fill="${INK}"/><circle cx="${x}" cy="${y}" r="14" fill="${rgb('255 255 255')}"/><circle cx="${x}" cy="${y}" r="6.5" fill="${C.coral}"/>`
    const nigiri = (x, y, r, top) => `<g transform="translate(${x} ${y}) rotate(${r})"><rect x="-22" y="-7" width="44" height="20" rx="10" fill="${rgb('255 255 255')}"/><rect x="-23" y="-14" width="46" height="17" rx="8.5" fill="${top}"/><path d="M-10 -14l-5 17M3 -14l-5 17M16 -14l-5 17" stroke="${lite(top, 0.5)}" stroke-width="3"/></g>`
    const gyoza = (x, y, r) => `<g transform="translate(${x} ${y}) rotate(${r})"><path d="M-22 8A22 22 0 0 1 22 8Z" fill="${rgb('255 210 122')}"/><path d="M-15 -5l5 5M-4 -11l2 6M9 -10l-2 6" stroke="${dark(rgb('255 210 122'), 0.3)}" stroke-width="3" stroke-linecap="round"/></g>`
    const plate = `<circle cx="${cx}" cy="${cy + 5}" r="68" fill="${dark(C.red, 0.4)}"/><circle cx="${cx}" cy="${cy}" r="68" fill="${C.red}"/><circle cx="${cx}" cy="${cy}" r="58" fill="${CREAM}"/>
      <g class="gm gm-spin" style="transform-origin:${cx}px ${cy}px">${maki(cx, cy - 36)}${nigiri(cx + 37, cy, 90, rgb('255 122 89'))}${gyoza(cx, cy + 36, 180)}${nigiri(cx - 37, cy, -90, C.yellow)}<circle cx="${cx}" cy="${cy}" r="7" fill="${mix(CREAM, INK, 0.2)}"/></g>`
    const sticks = `<g class="gm gm-nudge"><path d="M170 -8L90 46M178 10L94 56" stroke="${INK}" stroke-width="7" stroke-linecap="round"/></g>`
    return { hero: plate + sticks }
  },

  // Head-on. Helmets first.
  bonkbuggies() {
    const g = GROUNDS.bonkbuggies
    const bug = (col) => `<path d="M-34 6Q-34 -12 -16 -12H10Q30 -10 34 6V14H-34Z" fill="${col}"/><path d="M-22 -12V-30H6L14 -12" fill="none" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
      <circle cx="-6" cy="-22" r="11" fill="${CREAM}"/><path d="M-4 -26h9v7h-9Z" fill="${INK}"/>
      <circle cx="-19" cy="16" r="13" fill="${INK}"/><circle cx="-19" cy="16" r="5" fill="${CREAM}"/><circle cx="20" cy="16" r="13" fill="${INK}"/><circle cx="20" cy="16" r="5" fill="${CREAM}"/>`
    const under = `<path d="M-10 136H170" stroke="${dark(g, 0.4)}" stroke-width="10" stroke-linecap="round"/><circle cx="80" cy="74" r="58" fill="${lite(g, 0.26)}"/>`
    const hero = `<g class="gm gm-bumpl2"><g transform="translate(40 108) rotate(-13) scale(1.1)">${bug(C.red)}</g></g><g class="gm gm-bumpr2"><g transform="translate(120 108) rotate(13) scale(-1.1 1.1)">${bug(C.blue)}</g></g>`
    const over = `<polygon class="gm gm-pulse" points="${star(80, 56, 26, 10, 8)}" fill="${CREAM}"/>${ln('M54 34l-8 -10M106 34l8 -10M80 22V8', 4.5)}`
    return { under, hero, over }
  },

  // Dead centre.
  darts() {
    const g = GROUNDS.darts, cx = 70, cy = 92
    const ring = (r, c) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${c}"/>`
    const board = `${ring(62, INK)}${ring(56, C.coral)}${ring(43, CREAM)}${ring(30, C.coral)}${ring(17, CREAM)}${ring(7, INK)}`
    const dart = `<g class="gm gm-quiver" style="transform-origin:${cx}px ${cy}px"><path d="M${cx} ${cy}L${cx + 22} ${cy - 24}" stroke="${rgb('207 214 228')}" stroke-width="5" stroke-linecap="round"/>
      <path d="M${cx + 20} ${cy - 22}L${cx + 48} ${cy - 52}" stroke="${INK}" stroke-width="10" stroke-linecap="round"/>
      <path d="M${cx + 48} ${cy - 52}L${cx + 62} ${cy - 67}" stroke="${INK}" stroke-width="4"/>
      <path d="M${cx + 54} ${cy - 59}L${cx + 58} ${cy - 86}L${cx + 76} ${cy - 82}Z" fill="${C.yellow}"/><path d="M${cx + 54} ${cy - 59}L${cx + 81} ${cy - 64}L${cx + 76} ${cy - 82}Z" fill="${C.orange}"/></g>`
    const over = ln(`M${cx - 20} ${cy - 16}l-9 -7M${cx - 24} ${cy + 2}h-11M${cx - 14} ${cy + 20}l-8 8`, 4.5, INK)
    return { hero: board + dart, over, burst: rays(cx, cy, 170, 12, lite(g, 0.18), 5) }
  },

  // Which wire? The cutters are already closing.
  wirecrossed() {
    const g = GROUNDS.wirecrossed, tnt = C.red
    const wire = (d, col) => `<path d="${d}" fill="none" stroke="${col}" stroke-width="7" stroke-linecap="round"/>`
    const under = wire('M44 66C40 26 94 50 110 22', C.yellow) + wire('M72 66C72 34 120 58 150 40', C.teal) + wire('M100 66C104 44 136 60 136 96', C.pink)
    const stick = (x) => `<rect x="${x}" y="62" width="28" height="82" rx="8" fill="${tnt}"/><rect x="${x}" y="62" width="28" height="12" rx="6" fill="${lite(tnt, 0.3)}"/>`
    const hero = `${stick(30)}${stick(58)}${stick(86)}<rect x="22" y="92" width="100" height="26" rx="5" fill="${INK}"/>
      <circle cx="72" cy="105" r="19" fill="${CREAM}"/><circle cx="72" cy="105" r="19" fill="none" stroke="${C.yellow}" stroke-width="5"/>
      <g class="gm gm-tick"><path d="M72 105V92" stroke="${INK}" stroke-width="5" stroke-linecap="round"/></g><circle cx="72" cy="105" r="3.5" fill="${INK}"/>`
    const cut = `<g transform="translate(114 32) rotate(38)"><g class="gm gm-nudge">
      <path d="M0 0L-26 -9M0 0L-26 9" stroke="${CREAM}" stroke-width="8" stroke-linecap="round"/>
      <path d="M0 0L30 -13M0 0L30 13" stroke="${C.coral}" stroke-width="10" stroke-linecap="round"/><circle r="5" fill="${INK}"/></g></g>
      <polygon class="gm gm-pulse" points="${star(88, 30, 11, 4.5, 4)}" fill="${CREAM}"/>`
    return { under, hero, over: cut, burst: `<circle cx="76" cy="92" r="68" fill="${lite(g, 0.08)}"/>` }
  },
}
