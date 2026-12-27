// Shared shapes and colours of the POP POSTER drawings (scenes/). A tile is one
// big flat-colour subject on a ground the game owns, with a hard offset shadow,
// on a 160×160 box. Plain string builders, no DOM and no imports, so the app,
// the tests and scripts/make-game-og-images.mjs draw the same picture.

// Colours are rgb() strings built from channel triplets — never hex in src/.
export const rgb = (triplet) => `rgb(${triplet})`
const channels = (colour) => colour.match(/\d+/g).map(Number)
export const mix = (a, b, t) => {
  const to = channels(b)
  return rgb(channels(a).map((v, i) => Math.round(v + (to[i] - v) * t)).join(' '))
}
export const WHITE = rgb('255 255 255')
export const BLACK = rgb('0 0 0')
export const lite = (a, t) => mix(a, WHITE, t)
export const dark = (a, t) => mix(a, BLACK, t)

export const INK = rgb('27 24 56')
export const CREAM = rgb('255 244 220')
export const C = {
  red: rgb('255 77 77'), coral: rgb('255 90 79'), yellow: rgb('255 204 51'), blue: rgb('47 107 255'),
  teal: rgb('18 181 166'), green: rgb('34 181 115'), pink: rgb('255 95 162'), purple: rgb('106 61 240'),
  orange: rgb('255 138 42'), sky: rgb('88 196 246'), navy: rgb('23 26 69'), lime: rgb('155 212 46'),
  brown: rgb('138 75 28'), grey: rgb('197 207 221'),
}

export const r1 = (n) => Math.round(n * 10) / 10
export const pol = (cx, cy, r, a) => [r1(cx + r * Math.cos(a * Math.PI / 180)), r1(cy + r * Math.sin(a * Math.PI / 180))]
// star / burst polygon points
export const star = (cx, cy, R, r, n, rot = -90) => Array.from({ length: n * 2 }, (_, i) => pol(cx, cy, i % 2 ? r : R, rot + i * 180 / n).join(',')).join(' ')
// sunburst wedges around a centre
export const rays = (cx, cy, R, n, fill, rot = 0) => Array.from({ length: n }, (_, i) => {
  const p = pol(cx, cy, R, rot + i * 360 / n), q = pol(cx, cy, R, rot + (i + 0.5) * 360 / n)
  return `<path d="M${cx} ${cy}L${p[0]} ${p[1]}L${q[0]} ${q[1]}Z" fill="${fill}"/>`
}).join('')
export const sector = (cx, cy, r, a0, a1, fill) => {
  const p = pol(cx, cy, r, a0), q = pol(cx, cy, r, a1)
  return `<path d="M${cx} ${cy}L${p[0]} ${p[1]}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${q[0]} ${q[1]}Z" fill="${fill}"/>`
}

export const circle = (x, y, r, fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`
export const rect = (x, y, w, h, rx, fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>`
export const path = (d, fill) => `<path d="${d}" fill="${fill}"/>`
export const eye = (x, y, r = 2.6, c = INK) => circle(x, y, r, c)
// A round stroke: the motion marks, wires and letters.
export const ln = (d, w = 4.5, c = CREAM, cls = 'gm gm-lines') => `<path class="${cls}" d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
// A round piece seen from above: a coin, a disc, a counter.
export const disc = (x, y, r, col) => `${circle(x, y, r, col)}<circle cx="${x}" cy="${y}" r="${r1(r * 0.6)}" fill="none" stroke="${dark(col, 0.16)}" stroke-width="${r1(r * 0.2)}"/>`

// Stroke letters on a 22 px box centred on 0,0, so no tile needs a font.
export const GLYPH = {
  A: 'M-9 10L0 -10L9 10M-5 3H5', C: 'M7 -7Q4 -10 0 -10Q-9 -10 -9 0Q-9 10 0 10Q4 10 7 7', E: 'M8 -10H-7V10H8M-7 0H5', H: 'M-8 -10V10M8 -10V10M-8 0H8',
  I: 'M0 -10V10M-6 -10H6M-6 10H6', L: 'M-6 -10V10H8', N: 'M-8 10V-10L8 10V-10', O: 'M0 -10A8.5 10 0 1 0 0 10A8.5 10 0 1 0 0 -10',
  S: 'M7 -7Q4 -10 0 -10Q-7 -10 -7 -5Q-7 -1 0 0Q7 1 7 5Q7 10 0 10Q-5 10 -7 7', T: 'M-9 -10H9M0 -10V10', W: 'M-11 -10L-6 10L0 -3L6 10L11 -10',
}
export const letter = (ch, x, y, c = INK, w = 5.5, scale = 1) => `<path transform="translate(${x} ${y}) scale(${scale})" d="${GLYPH[ch]}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`

// The shadow is the subject drawn again in one colour, not a filter: the browser
// paints a shape far faster than it blurs one. Same classes, so it moves along.
const shadowOf = (hero, shade) => hero.replace(/\b(fill|stroke)="(?!none")[^"]*"/g, `$1="${shade}"`)

// Stacks a scene: ground, its burst, what lies flat (under), the subject with
// its shadow (hero), what floats above (over).
export function composePoster({ bg, defs = '', burst = '', under = '', hero = '', over = '' }) {
  const shade = dark(bg, 0.6)
  const shadow = hero ? `<g transform="translate(5 7)" opacity=".32" fill="${shade}">${shadowOf(hero, shade)}</g>` : ''
  return `${defs ? `<defs>${defs}</defs>` : ''}<rect width="160" height="160" fill="${bg}"/>${burst}${under}${shadow}${hero}${over}`
}
