// rowRowDraw.js — ROW ROW's canvas drawing. Drawing only: no rules, no state,
// no React. RowRowScene.jsx builds a frame description each animation frame
// and calls drawRiver(); every colour comes from the river palette
// (src/lib/rowRowPalette.js, derived from the theme tokens) and every number
// from the layout (src/lib/rowRowViewLogic.js).
//
// Ported from the ROW ROW prototype on the Chop Chop variants board (theme B).
// A boom is striped, lies across one lane and carries a float on its tip, so
// its side is its position, never only its colour. There is no "!" tag and no
// warning colour: you read the river yourself.
import { css } from '../lib/rowRowPalette'
import { markersFor, rowY, visibleRowRange, ordinal } from '../lib/rowRowViewLogic'

const TAU = Math.PI * 2
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)

// raceLogic.js seededFraction's mixing, for per-row decoration (ripples, reeds, huts).
function hash(i, j) {
  let h = (9173 + Math.imul(i | 0, 1000003) + Math.imul(j | 0, 999983)) | 0
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function rect(c, x, y, w, h, fill, stroke, lw = 2) {
  if (fill) { c.fillStyle = fill; c.fillRect(x, y, w, h) }
  if (stroke) { c.lineWidth = lw; c.strokeStyle = stroke; c.strokeRect(x + lw / 2, y + lw / 2, w - lw, h - lw) }
}

function stripes(c, x, y, w, h, c1, c2, stroke, band) {
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip()
  c.fillStyle = c2; c.fillRect(x, y, w, h); c.fillStyle = c1
  for (let i = -h - band; i < w + h; i += 2 * band) {
    c.beginPath(); c.moveTo(x + i, y + h); c.lineTo(x + i + band, y + h); c.lineTo(x + i + band + h, y); c.lineTo(x + i + h, y); c.closePath(); c.fill()
  }
  c.restore()
  if (stroke) rect(c, x, y, w, h, null, stroke, 2)
}

function text(g, str, x, y, size, fill, align = 'left', halo = null) {
  const c = g.c
  c.font = `${Math.max(5, Math.round(size))}px ${g.font}`
  c.textAlign = align; c.textBaseline = 'alphabetic'
  if (halo) { c.fillStyle = halo; c.fillText(str, x + 2, y + 2) }
  c.fillStyle = fill; c.fillText(str, x, y)
}

function tri(c, x, y, s, dir, fill) {
  c.fillStyle = fill; c.beginPath()
  if (dir === 'u') { c.moveTo(x, y - s); c.lineTo(x + s, y + s * 0.7); c.lineTo(x - s, y + s * 0.7) }
  else if (dir === 'd') { c.moveTo(x, y + s); c.lineTo(x + s, y - s * 0.7); c.lineTo(x - s, y - s * 0.7) }
  else if (dir === 'l') { c.moveTo(x - s, y); c.lineTo(x + s * 0.7, y - s); c.lineTo(x + s * 0.7, y + s) }
  else { c.moveTo(x + s, y); c.lineTo(x - s * 0.7, y - s); c.lineTo(x - s * 0.7, y + s) }
  c.closePath(); c.fill()
}

function pill(g, str, x, y, size, fg, bg, line) {
  const c = g.c
  c.font = `${Math.round(size)}px ${g.font}`
  const w = Math.ceil(c.measureText(str).width) + 8
  const h = Math.round(size) + 7
  rect(c, Math.round(x - w / 2), Math.round(y - h), w, h, bg, line, 2)
  text(g, str, x, y - 4, size, fg, 'center')
}

/** A racer's head-and-shoulders, or a plain head in the hull colour when there is no kit avatar. */
function face(g, r, x, bottomY, size, alpha = 1) {
  const c = g.c
  c.save(); c.globalAlpha *= alpha
  if (r.img) {
    c.imageSmoothingEnabled = false
    c.drawImage(r.img, Math.round(x - size / 2), Math.round(bottomY - size), Math.round(size), Math.round(size))
  } else {
    c.fillStyle = css(r.hull); c.beginPath(); c.arc(x, bottomY - size * 0.45, size * 0.32, 0, TAU); c.fill()
    c.strokeStyle = css(g.P.text); c.lineWidth = 2; c.stroke()
  }
  c.restore()
}

// ── the world ─────────────────────────────────────────────────────────────

function drawWater(g) {
  const { c, P, L } = g
  const { u, cx, half, W, H } = L
  rect(c, 0, 0, W, H, css(P.land))
  rect(c, cx - half, 0, half * 2, H, css(P.water))
  c.fillStyle = css(P.bank); c.fillRect(cx - half - 4, 0, 4, H); c.fillRect(cx + half, 0, 4, H)
  const { from, to } = visibleRowRange(L, g.cam)
  const flow = g.reduced ? 0 : (g.t * 0.012) % u
  for (let row = Math.max(from - 3, -4); row <= to; row++) {
    const y = rowY(L, row, g.cam)
    c.fillStyle = css(P.ripple, P.isDark ? 0.55 : 0.9)
    for (let j = 0; j < 3; j++) {  // ripples drift downstream
      const x = cx - half + 10 + hash(row, j) * (half * 2 - 30)
      c.fillRect(Math.round(x), Math.round(y + flow + hash(row, j + 5) * u - u / 2), Math.round(u * (0.18 + hash(row, j + 9) * 0.25)), 2)
    }
    c.fillStyle = css(P.reed, 0.85)
    for (let s = 0; s < 2; s++) {  // reeds on both banks
      const bx = s ? cx + half + 6 + hash(row, 12) * 14 : cx - half - 10 - hash(row, 13) * 14
      c.fillRect(Math.round(bx), Math.round(y - u * 0.2), 2, Math.round(u * 0.3)); c.fillRect(Math.round(bx + 4), Math.round(y - u * 0.08), 2, Math.round(u * 0.2))
    }
    if (L.huts && row >= 0 && hash(row, 20) < 0.22) {  // huts on the land in wide layouts
      const hx = hash(row, 21) < 0.5 ? cx - half - u * (1.2 + hash(row, 22) * 3) : cx + half + u * (0.5 + hash(row, 22) * 3)
      rect(c, hx, y - u * 0.3, u * 0.8, u * 0.6, css(P.tintCta), css(P.text), 2); rect(c, hx - 4, y - u * 0.46, u * 0.8 + 8, u * 0.2, css(P.cta), css(P.text), 2)
    }
    if (row > 0 && row % 10 === 0) {  // distance gate every 10 lengths
      c.fillStyle = css(P.card, 0.9)
      for (let d = 0; d < half * 2; d += 14) c.fillRect(cx - half + d, Math.round(y + u / 2) - 1, 8, 3)
      pill(g, String(row), cx - half + 22 * L.k, Math.round(y + u / 2) - 4, 8 * L.k, css(P.card), css(P.cta), css(P.text))
    }
  }
  const sy = rowY(L, 0, g.cam) + u * 0.5
  if (sy < H) { rect(c, cx - half, sy, half * 2, 8, css(P.card), css(P.text), 2); text(g, 'START', cx, sy + 24 * L.k, 8 * L.k, css(P.dim), 'center') }
}

function drawPosts(g) {
  const { c, P, L } = g
  const { u, cx } = L
  const s = Math.round(u * 0.26)
  const { from, to } = visibleRowRange(L, g.cam)
  for (let row = from; row <= to; row++) {
    const y = rowY(L, row, g.cam)
    c.fillStyle = css(P.text, 0.35); c.fillRect(cx - 1, Math.round(y - u / 2), 2, u + 1)
    rect(c, cx - s / 2, Math.round(y - s / 2), s, s, css(P.card), css(P.text), 2)
  }
}

function drawBooms(g) {
  const { c, P, L } = g
  const { u, cx } = L
  const { from, to } = visibleRowRange(L, g.cam)
  for (let row = Math.max(1, from); row <= to; row++) {
    const side = g.beamAt(row)
    if (!side || row === g.cleared) continue
    const y = rowY(L, row, g.cam)
    const sg = side === 'L' ? -1 : 1
    const len = 1.85 * u
    const th = Math.round(u * 0.26)
    const x0 = cx + sg * u * 0.13
    const x = sg < 0 ? x0 - len : x0
    const yy = Math.round(y - th / 2)
    c.fillStyle = css(P.text, 0.16); c.fillRect(x + 2, yy + th, len - 4, 5)
    stripes(c, x, yy, len, th, css(P.stripe), css(P.stripeAlt), css(P.text), 7 * L.k)
    c.fillStyle = css(P.stripe); c.beginPath(); c.arc(x0 + sg * len, y, u * 0.2, 0, TAU); c.fill()
    c.strokeStyle = css(P.text); c.lineWidth = 2; c.stroke()
  }
}

/** One kayak with its paddler, wake and paddle. */
function drawBoat(g, r, x, y, alpha, tag) {
  const { c, P, L } = g
  const u = L.u
  const stun = g.t < r.stunUntil
  const wob = stun && !g.reduced ? Math.sin(g.t / 60) * 0.45 : 0
  c.save(); c.globalAlpha *= alpha
  // Wake: three pairs of lines trailing downstream, fading over 900 ms since the last stroke.
  const wa = clamp(1 - (g.t - r.strokeT) / 900, 0, 1)
  if (wa > 0) {
    c.strokeStyle = css(P.ripple, (P.isDark ? 0.8 : 1) * wa); c.lineWidth = 2
    for (let k = 0; k < 3; k++) {
      const yy = y + u * (0.75 + k * 0.85)
      const sp = u * (0.34 + k * 0.3)
      c.beginPath(); c.moveTo(x - sp, yy + u * 0.3); c.lineTo(x - sp * 0.55, yy); c.moveTo(x + sp, yy + u * 0.3); c.lineTo(x + sp * 0.55, yy); c.stroke()
    }
  }
  // The boat bobs forward on a stroke (130 ms).
  const bob = g.reduced ? 0 : Math.sin(clamp((g.t - r.strokeT) / 130, 0, 1) * Math.PI) * u * 0.1
  c.save(); c.translate(x, y - bob); c.rotate(wob)
  c.beginPath(); c.moveTo(0, -u * 0.72); c.quadraticCurveTo(u * 0.4, -u * 0.2, u * 0.3, u * 0.5); c.quadraticCurveTo(0, u * 0.72, -u * 0.3, u * 0.5); c.quadraticCurveTo(-u * 0.4, -u * 0.2, 0, -u * 0.72); c.closePath()
  c.fillStyle = css(r.hull); c.fill(); c.strokeStyle = css(P.text); c.lineWidth = 2; c.stroke()
  // Paddle: dips on the side of the last stroke for 160 ms.
  const stroke = clamp((g.t - r.strokeT) / 160, 0, 1)
  const dip = (r.side === 'L' ? -1 : 1) * (1 - stroke) * 0.5
  c.save(); c.rotate(dip); c.fillStyle = css(P.text); c.fillRect(-u * 0.62, -u * 0.02, u * 1.24, 3)
  rect(c, -u * 0.74, -u * 0.1, u * 0.16, u * 0.2, css(P.card), css(P.text), 2); rect(c, u * 0.58, -u * 0.1, u * 0.16, u * 0.2, css(P.card), css(P.text), 2); c.restore()
  c.restore()
  face(g, r, x, y - bob + u * 0.3, u * 0.86)
  if (stun && Math.floor(g.t / 160) % 2 === 0) text(g, '* * *', x, y - u * 0.7, 8 * L.k, css(P.cta), 'center')
  c.restore()
  if (tag) pill(g, r.name, x, y - u * 0.66, 7 * L.k, css(P.card), css(r.hull), css(P.text))
  if (r.away) pill(g, 'AWAY', x, y + u * 0.95, 6 * L.k, css(P.text), css(P.card), css(P.text))
}

function drawChip(g, r, chip) {
  const { c, P, L } = g
  let s = chip.scale * L.k
  if (chip.pulse && !g.reduced) s *= 1 + 0.06 * Math.sin(g.t / 110)
  const w = 60 * s
  const h = 28 * s
  const x = chip.x
  const y = chip.y
  c.save(); c.globalAlpha *= chip.alpha
  rect(c, Math.round(x - w / 2), Math.round(y - h / 2), Math.round(w), Math.round(h), css(P.card), css(r ? r.hull : P.text), 2)
  if (r) {
    face(g, r, x - w / 2 + 14 * s, y + 11 * s, 22 * s)
    tri(c, x + 2 * s, y, 5 * s, chip.edge === 'top' ? 'u' : 'd', css(r.hull))
    text(g, String(chip.gap), x + 10 * s, y + 4 * s, 8 * s, css(P.text))
  } else {
    text(g, `+${chip.more}`, x, y + 4 * s, 9 * s, css(P.text), 'center')
  }
  c.restore()
}

/** The whole race on one strip down the right bank. */
function drawStrip(g, x, y0, y1) {
  const { c, P, L } = g
  let max = 30
  for (const r of g.racers) max = Math.max(max, r.row + 6)
  rect(c, x - 5, y0, 10, y1 - y0, css(P.water), css(P.text), 2)
  c.fillStyle = css(P.text, 0.5)
  for (let m = 10; m < max; m += 10) c.fillRect(x - 5, Math.round(y1 + (y0 - y1) * (m / max)), 10, 2)
  const order = [...g.racers].sort((a, b) => (a.you ? 1 : 0) - (b.you ? 1 : 0))
  for (const r of order) {
    const f = clamp(r.row / max, 0, 1)
    const ry = y1 - 4 + (y0 + 4 - (y1 - 4)) * f
    const s = (r.you ? 20 : 15) * L.k
    rect(c, Math.round(x - s / 2 - 2), Math.round(ry - s / 2 - 2), Math.round(s + 4), Math.round(s + 4), css(P.card), css(r.hull), 2)
    face(g, r, x, ry + s / 2, s)
    if (r.you) tri(c, x - s / 2 - 7 * L.k, ry, 4 * L.k, 'r', css(P.cta))
    else if (L.stripNames) text(g, r.name.slice(0, 8), x - s / 2 - 6 * L.k, ry + 3 * L.k, 6 * L.k, css(P.text), 'right', css(P.card))
  }
}

function drawHud(g) {
  const { c, P, L } = g
  const k = L.k
  const me = g.me
  const x0 = L.hudLeft
  const x1 = L.hudRight
  const y0 = L.hudTop
  if (g.clock) {
    const cw = L.clockRight ? 170 * k : x1 - x0 - 58 * k
    const cx0 = L.clockRight ? Math.round(x1 - cw - 58 * k) : x0
    const { left, total } = g.clock
    const low = left < 6000
    rect(c, cx0, y0, cw, 12 * k, css(P.card), css(P.text), 2)
    c.fillStyle = css(low ? P.danger : P.win); c.fillRect(cx0 + 2, y0 + 2, Math.max(0, (cw - 4) * (left / total)), 12 * k - 4)
    const secs = `0:${String(Math.ceil(left / 1000)).padStart(2, '0')}`
    rect(c, cx0 + cw + 6, y0 - 3, 52 * k, 18 * k, css(P.card), css(P.text), 2)
    text(g, secs, cx0 + cw + 6 + 26 * k, y0 + 10 * k, 8 * k, css(low ? P.danger : P.text), 'center')
  }
  // Score plate
  const sy = y0 + 50 * k
  c.font = `${Math.round(22 * k)}px ${g.font}`
  const sw = Math.max(c.measureText(String(me.chops)).width, 52 * k) + 14
  rect(c, x0, y0 + 22 * k, sw, 44 * k, css(P.card, 0.93), css(P.text), 2)
  text(g, String(me.chops), x0 + 7, sy, 22 * k, css(P.text))
  text(g, 'LENGTHS', x0 + 7, sy + 11 * k, 6 * k, css(P.dim))
  if (me.streak > 2) {
    const hot = me.streak > 9
    const label = `STREAK x${me.streak}`
    c.font = `${Math.round(7 * k)}px ${g.font}`
    const w = c.measureText(label).width + 10
    rect(c, x0, sy + 20 * k, w, 15 * k, css(hot ? P.cta : P.tintCta), css(hot ? P.text : P.cta), 2)
    text(g, label, x0 + 5, sy + 31 * k, 7 * k, css(hot ? P.card : P.cta))
  }
  // Rank chip
  if (g.racers.length > 1) {
    const rl = `${ordinal(g.rank)}/${g.racers.length}`
    c.font = `${Math.round(9 * k)}px ${g.font}`
    const rw = c.measureText(rl).width + 12
    rect(c, x1 - rw, y0 + 24 * k, rw, 20 * k, css(g.rank === 1 ? P.tintWin : P.card), css(g.rank === 1 ? P.win : P.text), 2)
    text(g, rl, x1 - rw / 2, y0 + 38 * k, 9 * k, css(g.rank === 1 ? P.win : P.text), 'center')
    drawStrip(g, x1 - 12 * k, y0 + 56 * k, L.H - L.safe.b - 14 * k)
  }
  // Standings card on wide screens
  if (L.standings && g.standings.length > 1) {
    const lx = x0
    const ly = y0 + 96 * k
    const lw = 150 * k
    rect(c, lx, ly, lw, (g.standings.length * 26 + 10) * k, css(P.card, 0.94), css(P.text), 2)
    g.standings.forEach((r, i) => {
      const yy = ly + (8 + i * 26) * k
      if (r.you) rect(c, lx + 2, yy - 2 * k, lw - 4, 24 * k, css(P.tintCta))
      face(g, r, lx + 18 * k, yy + 21 * k, 22 * k)
      text(g, `${i + 1} ${r.name.slice(0, 8)}`, lx + 34 * k, yy + 15 * k, 7.5 * k, css(P.text))
      text(g, String(r.chops), lx + lw - 8 * k, yy + 15 * k, 7.5 * k, css(P.text), 'right')
    })
  }
}

/** The first-run prompt: the two halves of the screen, gone at the first tap. */
function drawPrompt(g, label) {
  const { c, P, L } = g
  const { W, H, safe, k } = L
  const zy = H * 0.52
  const zh = H - safe.b - 16 - zy
  const lw = W / 2 - safe.l - 18
  const rw = W / 2 - safe.r - 18
  c.setLineDash([6, 6]); c.lineWidth = 2; c.strokeStyle = css(P.text, 0.45)
  c.strokeRect(safe.l + 12, zy, lw, zh); c.strokeRect(W / 2 + 6, zy, rw, zh); c.setLineDash([])
  tri(c, safe.l + 12 + lw / 2, zy + zh * 0.62, 12 * k, 'l', css(P.text, 0.5)); tri(c, W / 2 + 6 + rw / 2, zy + zh * 0.62, 12 * k, 'r', css(P.text, 0.5))
  pill(g, label, W / 2, zy + zh * 0.3, 8 * k, css(P.card), css(P.cta), css(P.text))
  text(g, 'LEFT HALF', safe.l + 12 + lw / 2, zy + zh * 0.86, 7 * k, css(P.text, 0.7), 'center')
  text(g, 'RIGHT HALF', W / 2 + 6 + rw / 2, zy + zh * 0.86, 7 * k, css(P.text, 0.7), 'center')
}

/**
 * Draw one frame.
 * @param {CanvasRenderingContext2D} c
 * @param {object} f  the frame: { L, P, font, t, cam, beamAt, cleared, racers, me, rank,
 *   standings, clock, fx, shakeT, bonkT, prompt, banner, reduced, speed, dpr }
 */
export function drawRiver(c, f) {
  const g = { ...f, c }
  const { L, P } = g
  c.setTransform(f.dpr, 0, 0, f.dpr, 0, 0)
  c.globalAlpha = 1
  c.save()
  const sh = g.t - g.shakeT
  if (sh < 300 && !g.reduced) c.translate(Math.round(Math.sin(sh / 18) * 5 * (1 - sh / 300)), Math.round(Math.cos(sh / 23) * 3 * (1 - sh / 300)))
  drawWater(g)
  // Speed lines on the water from a streak of 10.
  if (g.me.streak >= 10 && !g.reduced) {
    c.fillStyle = css(P.ripple, 0.9)
    const n = Math.min(10, 3 + Math.floor((g.me.streak - 10) / 5))
    for (let i = 0; i < n; i++) {
      const x = L.cx - L.half + 8 + hash(i, 70) * (L.half * 2 - 16)
      const y = ((hash(i, 71) * L.H + g.t * 0.9) % (L.H + 80)) - 40
      c.fillRect(Math.round(x), Math.round(y), 2, Math.round(L.u * 0.9))
    }
  }
  drawPosts(g)
  drawBooms(g)

  const views = g.racers.map((r) => ({ id: r.id, row: r.row, side: r.side, chops: r.chops }))
  const m = markersFor(views, g.me.id, L)
  const byId = new Map(g.racers.map((r) => [r.id, r]))
  for (const b of m.boats) {
    const r = byId.get(b.id)
    drawBoat(g, r, L.cx + r.dispX * L.lane + b.dx, rowY(L, r.row, g.cam), b.alpha * (r.away ? 0.5 : 1) * (r.fade ?? 1), b.tag)
  }
  for (const b of m.badges) {
    const x = L.cx + (b.side === 'L' ? -1 : 1) * (L.lane + L.u * 0.7)
    pill(g, `+${b.n}`, x, rowY(L, b.row, g.cam) - L.u * 0.3, 7 * L.k, css(P.text), css(P.card), css(P.text))
  }
  const me = g.me
  drawBoat(g, me, L.cx + me.dispX * L.lane, rowY(L, me.row, g.cam), me.fade ?? 1, false)
  if (g.youTag) pill(g, 'YOU', L.cx + me.dispX * L.lane, rowY(L, me.row, g.cam) - L.u * 0.7, 7 * L.k, css(P.card), css(P.cta), css(P.text))

  // Splinters and spray
  for (const p of g.fx) {
    const age = g.t - p.t
    if (age > p.life) continue
    const a = age / p.life
    const x = L.cx + p.ox * L.lane * 0.7 + p.vx * age * 0.5
    const y = rowY(L, p.row, g.cam) + (p.vy * age + 0.0012 * age * age) * 0.6
    c.fillStyle = css(P[p.kind] ?? P.card, 1 - a)
    const s = Math.round(L.u * 0.14)
    c.fillRect(Math.round(x), Math.round(y), s, s)
  }
  c.restore()

  for (const chip of m.chips) drawChip(g, chip.id === '+' ? null : byId.get(chip.id), chip)
  drawHud(g)

  // The SPLASH! stamp: an announcement, so it steps in rather than easing.
  const sb = g.t - g.bonkT
  if (sb < 1000 && g.clock?.left > 0) {
    const step = g.reduced ? 1 : Math.min(1, Math.floor(sb / 40) / 3)
    text(g, 'SPLASH!', L.W / 2, L.H * 0.36, 18 * L.k * (1.4 - 0.4 * step), css(P.danger), 'center', css(P.card))
  }
  if (g.banner) text(g, g.banner.text, L.W / 2, L.H * 0.3, 12 * L.k, css(g.banner.color ?? P.cta), 'center', css(P.card))
  if (g.prompt) drawPrompt(g, g.prompt)
}
