// Party games. One subject each, on a ground no look-alike neighbour shares.
import { C, CREAM, INK, circle, dark, eye, lite, ln, mix, pol, path, rays, rect, rgb, sector, star } from '../posterKit'
import { GROUNDS } from '../grounds'

export default {
  // A fat pencil finishing a doodle cat.
  sketch() {
    const g = GROUNDS.sketch
    const cat = `<g transform="translate(-2 6)" fill="none" stroke="${CREAM}" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M22 86C18 62 24 50 26 44L44 62C52 58 64 58 72 62L90 44C93 52 98 64 94 86C94 112 78 126 58 126C38 126 22 112 22 86Z"/>
      <path d="M45 86v6M71 86v6" stroke-width="7.5"/>
      <path d="M52 104q6 6 6 0q0 6 6 0"/>
      <path d="M6 96l14 3M4 110l16 -3M97 100l11 0"/>
    </g>`
    const pencil = `<g transform="translate(108 108) rotate(-61)"><g class="gm gm-scribble">
      <path d="M0 0L28 -17V17Z" fill="${rgb('255 217 160')}"/><path d="M0 0L10.5 -6.4V6.4Z" fill="${INK}"/>
      <rect x="28" y="-17" width="74" height="34" fill="${C.yellow}"/>
      <rect x="28" y="-17" width="74" height="11.3" fill="${lite(C.yellow, 0.42)}"/>
      <rect x="28" y="5.7" width="74" height="11.3" fill="${dark(C.yellow, 0.14)}"/>
      <rect x="102" y="-17" width="13" height="34" fill="${CREAM}"/>
      <path d="M106.5 -17V17M111 -17V17" stroke="${mix(CREAM, INK, 0.3)}" stroke-width="1.6"/>
      <path d="M115 -17h12a9 9 0 0 1 9 9v16a9 9 0 0 1 -9 9h-12Z" fill="${rgb('181 23 95')}"/>
    </g></g>`
    return { under: cat, hero: pencil, burst: `<circle cx="56" cy="94" r="62" fill="${lite(g, 0.14)}"/>` }
  },

  // A question mark whose stem is a lightning bolt.
  trivia() {
    const g = GROUNDS.trivia
    const y = C.yellow
    const hero = `<g class="gm gm-zap"><path d="M46 62A34 34 0 1 1 100 92" fill="none" stroke="${y}" stroke-width="25" stroke-linecap="butt"/>
      <path d="M114 78L72 114H92L68 150L122 104H100L126 84Z" fill="${y}"/></g>`
    const over = `<polygon class="gm gm-twinkle" points="${star(50, 136, 16, 6.5, 8)}" fill="${CREAM}"/><path class="gm gm-lines" d="M128 30l8 -8M138 44h11M22 34l-8 -7" stroke="${CREAM}" stroke-width="4" stroke-linecap="round"/>`
    return { hero, over, burst: rays(80, 86, 150, 10, lite(g, 0.16), 8) }
  },

  // The body carries the same stripes as the ground: it is hiding in plain sight.
  chameleon(u) {
    const g = GROUNDS.chameleon
    const b1 = rgb('196 238 88'), b2 = rgb('127 209 59')
    const defs = `<pattern id="${u}g" width="22" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)"><rect width="22" height="22" fill="${C.green}"/><rect width="11" height="22" fill="${lite(g, 0.2)}"/></pattern>
      <pattern id="${u}b" width="22" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(-38) translate(6 0)"><rect width="22" height="22" fill="${b2}"/><rect width="11" height="22" fill="${b1}"/></pattern>`
    const branch = `<path d="M-10 134H170" stroke="${dark(g, 0.56)}" stroke-width="12" stroke-linecap="round"/>`
    const hero = `<path d="M118 78C152 74 156 124 128 126C108 127 104 102 122 100C132 99 134 111 127 113" fill="none" stroke="url(#${u}b)" stroke-width="14" stroke-linecap="round"/>
      <path d="M62 106l-6 22M98 104l6 24" stroke="${b2}" stroke-width="12" stroke-linecap="round"/>
      <path d="M16 88Q16 70 36 62Q40 40 60 42Q96 32 118 62Q128 76 122 92L108 104Q84 116 58 112Q34 112 24 102Q16 98 16 88Z" fill="url(#${u}b)"/>
      <circle cx="44" cy="72" r="16" fill="${b1}"/><circle cx="44" cy="72" r="11.5" fill="${CREAM}"/><circle class="gm gm-look" cx="48" cy="74" r="5" fill="${INK}"/>
      <path d="M18 91q10 4 22 2" fill="none" stroke="${dark(b2, 0.5)}" stroke-width="3" stroke-linecap="round"/>`
    const stripes = `<rect width="160" height="160" fill="url(#${u}g)"/>`
    return { hero, defs, burst: stripes, under: branch }
  },

  // One clue stands; the copies are struck out.
  justone() {
    const g = GROUNDS.justone
    const card = (x, y, r, fill, inner) => `<g transform="translate(${x} ${y}) rotate(${r})"><rect x="-30" y="-38" width="60" height="76" rx="9" fill="${fill}"/>${inner}</g>`
    const cross = `<path d="M-14 -14L14 14M14 -14L-14 14" stroke="${C.coral}" stroke-width="8" stroke-linecap="round"/>`
    const under = card(36, 94, -16, lite(g, 0.5), cross) + card(124, 94, 16, lite(g, 0.5), cross)
    const one = `<path d="M-11 -17L3 -28V28M-12 28H18" fill="none" stroke="${CREAM}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>`
    const hero = `<g class="gm gm-bob"><g transform="translate(80 84) rotate(-4) scale(1.3)"><rect x="-30" y="-38" width="60" height="76" rx="9" fill="${INK}"/>${one}</g></g>`
    const over = `<polygon class="gm gm-pulse" points="${star(132, 30, 16, 6, 4)}" fill="${CREAM}"/>${ln('M22 34l-8 -8M34 22l-4 -11', 4.5)}`
    return { under, hero, over, burst: rays(80, 84, 150, 12, lite(g, 0.16), 4) }
  },

  // The needle hunts for the hidden wedge.
  wavelength() {
    const g = GROUNDS.wavelength, cx = 80, cy = 118, R = 64
    const under = `<path d="M${cx - 82} ${cy}A82 82 0 0 1 ${cx + 82} ${cy}" fill="none" stroke="${lite(g, 0.14)}" stroke-width="7"/><path d="M${cx - 100} ${cy}A100 100 0 0 1 ${cx + 100} ${cy}" fill="none" stroke="${lite(g, 0.09)}" stroke-width="7"/>`
    const tip = pol(cx, cy, 52, 286)
    const hero = `<path d="M${cx - R} ${cy}A${R} ${R} 0 0 1 ${cx + R} ${cy}Z" fill="${CREAM}"/>
      ${sector(cx, cy, R, 278, 326, C.yellow)}${sector(cx, cy, R, 288, 316, C.orange)}${sector(cx, cy, R, 296, 308, C.teal)}
      <rect x="${cx - R - 4}" y="${cy}" width="${R * 2 + 8}" height="12" rx="6" fill="${INK}"/>
      <g class="gm gm-needle"><path d="M${cx} ${cy}L${tip[0]} ${tip[1]}" stroke="${INK}" stroke-width="7" stroke-linecap="round"/></g><circle cx="${cx}" cy="${cy}" r="11" fill="${C.coral}"/>`
    const over = ln('M22 40l-9 -6M138 40l9 -6M80 26V14', 4.5)
    return { under, hero, over }
  },

  // A straight face and a growing nose.
  fibbage() {
    const g = GROUNDS.fibbage, f = C.yellow, nose = rgb('240 138 36')
    const hero = `<circle cx="62" cy="88" r="44" fill="${f}"/>
      <circle cx="46" cy="76" r="10" fill="${CREAM}"/><circle cx="76" cy="72" r="10" fill="${CREAM}"/><g class="gm gm-look">${eye(50, 78, 4.5)}${eye(80, 74, 4.5)}</g>
      <path d="M34 62q10 -8 20 -3M68 56q10 -6 19 2" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/>
      <path d="M40 110q10 9 20 3q8 -5 16 1" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>
      <g class="gm gm-grow"><path d="M62 88H140a9 9 0 0 1 0 18H62Z" fill="${nose}"/><path d="M62 97H149V106H62Z" fill="${dark(nose, 0.14)}" opacity=".5"/>
      <path d="M132 88q4 -16 18 -16q0 14 -18 16Z" fill="${C.green}"/></g>
      <circle cx="62" cy="97" r="11" fill="${f}"/>`
    const over = `<path class="gm gm-lines" d="M26 34q4 8 0 14q-6 -6 0 -14Z" fill="${C.sky}"/>`
    return { hero, over, burst: `<circle cx="70" cy="88" r="66" fill="${lite(g, 0.12)}"/>` }
  },

  // Hat down, collar up, eyes sideways.
  spyfair() {
    const g = GROUNDS.spyfair, coat = INK, face = rgb('61 58 112')
    const hero = `<path d="M10 170Q14 118 54 110L80 132L106 110Q146 118 150 170Z" fill="${coat}"/>
      <path d="M52 108L80 138L108 108Z" fill="${dark(face, 0.3)}"/><ellipse cx="80" cy="86" rx="31" ry="34" fill="${face}"/>
      <path d="M80 136L46 116L40 88L70 110ZM80 136L114 116L120 88L90 110Z" fill="${lite(coat, 0.2)}"/>
      <circle cx="68" cy="88" r="8.5" fill="${CREAM}"/><circle cx="94" cy="88" r="8.5" fill="${CREAM}"/><g class="gm gm-look">${eye(71, 89, 4)}${eye(97, 89, 4)}</g>
      <path d="M46 62Q50 22 80 22Q110 22 114 62Z" fill="${coat}"/><path d="M47 52H113L114 62H46Z" fill="${C.yellow}"/>
      <ellipse cx="80" cy="64" rx="56" ry="10" fill="${coat}"/>`
    return { hero, burst: `<circle cx="80" cy="84" r="66" fill="${lite(g, 0.16)}"/>` }
  },

  // The card is on your forehead; everyone else can see it.
  headsup() {
    const g = GROUNDS.headsup, f = C.yellow
    const hero = `<circle cx="80" cy="112" r="42" fill="${f}"/>
      <circle cx="64" cy="104" r="9" fill="${CREAM}"/><circle cx="96" cy="104" r="9" fill="${CREAM}"/><g class="gm gm-lookup">${eye(64, 100, 4.2)}${eye(96, 100, 4.2)}</g>
      <path d="M62 126q18 16 36 0Z" fill="${INK}"/>
      <g class="gm gm-wig"><g transform="rotate(-5 80 50)"><rect x="40" y="24" width="80" height="54" rx="9" fill="${CREAM}"/>
      <polygon points="${star(80, 51, 19, 8, 5)}" fill="${C.pink}"/></g></g>
      <circle cx="42" cy="74" r="11" fill="${f}"/><circle cx="118" cy="68" r="11" fill="${f}"/>`
    const over = ln('M18 30l-8 -7M142 26l8 -7M12 52H2M148 48h10', 4.5)
    return { hero, over, burst: rays(80, 50, 160, 12, lite(g, 0.14), 6) }
  },


  // One agent card turns over in front of a red team and the assassin.
  codewords() {
    const g = GROUNDS.codewords
    const card = (x, y, turn, fill, inner) => `<g transform="translate(${x} ${y}) rotate(${turn})">${rect(-36, -48, 72, 96, 12, fill)}${inner}</g>`
    const cross = `<path d="M6 -34l22 22m0 -22l-22 22" stroke="${C.coral}" stroke-width="10" stroke-linecap="round"/>`
    const agent = `${circle(0, -14, 19, CREAM)}${path('M-30 34Q-28 8 0 8Q28 8 30 34Z', CREAM)}${rect(-17, -20, 34, 10, 5, INK)}`
    const hero = `${card(44, 82, -18, C.blue, circle(-16, -24, 13, CREAM))}${card(116, 82, 18, rgb('12 10 28'), cross)}<g class="gm gm-flip">${card(80, 92, 0, C.red, agent)}</g>`
    return { hero, burst: circle(80, 82, 72, lite(g, 0.12)) }
  },
}
