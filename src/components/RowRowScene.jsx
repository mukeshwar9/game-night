import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import { drawRiver } from './rowRowDraw'
import { FocusIcon } from './FocusStage'
import { FocusFrameContext } from './focusFrameContext'
import { beamAt, normalizeRiverStats } from '../lib/chopLogic'
import { readRiverTokens, riverMaterials } from '../lib/rowRowPalette'
import { describeRival, easeRow, layoutFor, markersFor, standings, tapSide } from '../lib/rowRowViewLogic'
import { resolveAvatar } from '../lib/avatarKit'
import { mountAvatar } from '../lib/avatarKit/canvas'
import { isReducedMotion } from '../hooks/useMotionPref'

// ROW ROW's river — rendering and input only. The page owns the race (stats,
// the clock, chopLogic); this mounts one canvas, sizes it to its box, runs the
// frame loop, turns taps into strokes and keeps an offscreen copy of the race
// for screen readers ("Racers on the river") with two offscreen buttons.
//
// `getRacers()` is read every frame, so a CPU boat (a pure function of the
// clock) or a rival from the room moves smoothly without React re-renders.
// Each racer: { id, name, avatar, seat, stats, you?, away?, stunned? }.
//
// `staged` puts the scene on a full-viewport layer (phones at race start); in
// focus mode (FocusFrame) it takes the viewport too. The layer is a portal, so
// everything that must survive the move (eased positions, effects) lives in
// refs on this component, not on the canvas.

const AV_SIZE = 48
const PERF = typeof location !== 'undefined' && /[?&]perf=1\b/.test(location.search)

function readSafe(el) {
  const cs = getComputedStyle(el)
  const px = (name) => parseFloat(cs.getPropertyValue(name)) || 0
  return { t: px('--rr-sat'), b: px('--rr-sab'), l: px('--rr-sal'), r: px('--rr-sar') }
}

function avatarCanvas(id) {
  const res = resolveAvatar(id)
  if (res.kind !== 'kit') return null
  const c = document.createElement('canvas')
  c.width = AV_SIZE
  c.height = AV_SIZE
  mountAvatar(c, res.look, { view: 'bust', size: AV_SIZE, tile: false })()
  return c
}

export default function RowRowScene({
  seed,
  getRacers,            // () => racers (see above); exactly one has `you: true`
  getClock = null,      // () => { left, total } | null
  onStroke,             // (side) => void, on contact
  disabled = false,
  prompt = null,        // first-run prompt text (shown with the two halves), or null
  banner = null,        // { text } over the river (TIME!, GO!), or null
  staged = false,
  nativeFullscreen = false, // ask for real fullscreen on the first tap while staged
  label = 'ROW ROW',
  className,
}) {
  const focus = useContext(FocusFrameContext)
  const fill = staged || !!focus?.on
  const boxRef = useRef(null)
  const canvasRef = useRef(null)
  const sizeRef = useRef({ w: 0, h: 0, safe: { t: 0, b: 0, l: 0, r: 0 } })
  const viewRef = useRef(new Map())   // id → eased display state
  const fxRef = useRef([])
  const hitRef = useRef({ shakeT: -1e9, bonkT: -1e9 })
  const avRef = useRef(new Map())
  const palRef = useRef(null)
  const fontRef = useRef('monospace')
  const propsRef = useRef({ seed, getRacers, getClock, prompt, banner, disabled })
  // The frame loop reads the latest props without restarting.
  useLayoutEffect(() => { propsRef.current = { seed, getRacers, getClock, prompt, banner, disabled } })
  const [inlineH, setInlineH] = useState(420)
  const [a11y, setA11y] = useState({ me: 0, items: [] })
  const enteredFs = useRef(false)

  // Theme: the palette is rebuilt when the theme (or font) changes.
  useEffect(() => {
    const rebuild = () => {
      const style = getComputedStyle(document.documentElement)
      palRef.current = riverMaterials(readRiverTokens(style))
      const ff = style.getPropertyValue('--font-pixel').trim()
      fontRef.current = ff ? `${ff}, monospace` : 'monospace'
    }
    rebuild()
    const mo = new MutationObserver(rebuild)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-font', 'style'] })
    return () => mo.disconnect()
  }, [])

  // Size: the box decides; a resize or a rotation only recomputes the layout.
  useLayoutEffect(() => {
    const el = boxRef.current
    if (!el) return undefined
    const measure = () => {
      const r = el.getBoundingClientRect()
      sizeRef.current = { w: r.width, h: r.height, safe: fill ? readSafe(el) : { t: 0, b: 0, l: 0, r: 0 } }
      if (!fill) setInlineH(Math.max(360, Math.round(window.innerHeight - Math.max(0, r.top + window.scrollY) - 12)))
    }
    measure()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    ro?.observe(el)
    window.addEventListener('resize', measure)
    window.addEventListener('orientationchange', measure)
    return () => { ro?.disconnect(); window.removeEventListener('resize', measure); window.removeEventListener('orientationchange', measure) }
  }, [fill])

  // The page behind does not scroll, zoom or pull-to-refresh while the river fills the screen.
  useEffect(() => {
    if (!fill) return undefined
    const b = document.body.style
    const prev = [b.overflow, b.overscrollBehavior]
    b.overflow = 'hidden'
    b.overscrollBehavior = 'none'
    return () => { b.overflow = prev[0]; b.overscrollBehavior = prev[1] }
  }, [fill])

  // Leaving the stage (results, unmount) hands real fullscreen back.
  useEffect(() => {
    if (staged) return undefined
    if (enteredFs.current && document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
    enteredFs.current = false
    return undefined
  }, [staged])
  useEffect(() => () => {
    if (enteredFs.current && document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
  }, [])

  // The frame loop.
  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let a11yAt = 0
    const perf = { frames: [], worst: 0 }
    if (PERF) window.__rowrowPerf = perf
    const frame = (now) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(100, now - last)
      last = now
      if (PERF) { perf.frames.push(dt); if (perf.frames.length > 1800) perf.frames.shift(); perf.worst = Math.max(perf.worst, dt) }
      const canvas = canvasRef.current
      const P = palRef.current
      const { w, h, safe } = sizeRef.current
      if (!canvas || !P || !(w > 0 && h > 0)) return
      const p = propsRef.current
      const L = layoutFor(w, h, safe)
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const cw = Math.round(L.W * dpr)
      const ch = Math.round(L.H * dpr)
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch }
      const reduced = isReducedMotion()
      const views = viewRef.current
      const list = p.getRacers() || []
      const racers = []
      let me = null
      for (const r of list) {
        const s = normalizeRiverStats(r.stats)
        let v = views.get(r.id)
        if (!v) {
          v = { row: s.chops, dispX: s.side === 'L' ? -1 : 1, strokeT: -1e9, chops: s.chops, bonks: s.bonks, side: s.side, stunUntil: 0, fade: 1 }
          views.set(r.id, v)
        }
        // A new stroke, a boom: start the paddle dip, the wake, the stun wobble.
        if (s.chops > v.chops || s.side !== v.side) v.strokeT = now
        if (s.bonks > v.bonks) {
          v.stunUntil = now + 1000
          if (r.you) {
            hitRef.current.shakeT = now
            hitRef.current.bonkT = now
            for (let i = 0; i < 9; i++) fxRef.current.push({ row: s.chops, ox: s.side === 'L' ? -1 : 1, vx: (Math.random() - 0.5) * 0.5, vy: -(0.1 + Math.random() * 0.3), t: now, life: 520, kind: i % 2 ? 'stripe' : 'card' })
          }
        } else if (r.you && s.chops > v.chops) {
          for (let i = 0; i < 4; i++) fxRef.current.push({ row: s.chops - 0.6, ox: s.side === 'L' ? -1 : 1, vx: (Math.random() - 0.5) * 0.3, vy: -(0.1 + Math.random() * 0.3), t: now, life: 300, kind: 'ripple' })
        }
        if (r.stunned === false) v.stunUntil = Math.min(v.stunUntil, now)
        v.chops = Math.max(v.chops, s.chops)
        v.bonks = s.bonks
        v.side = s.side
        if (reduced) {
          if (Math.abs(v.row - v.chops) > 0.01) v.fade = 0.4
          v.row = v.chops
          v.dispX = s.side === 'L' ? -1 : 1
          v.fade = Math.min(1, v.fade + dt / 150)
        } else {
          v.row = r.you ? v.row + (v.chops - v.row) * (1 - Math.exp(-dt / 70)) : easeRow(v.row, v.chops, dt)
          v.dispX += ((s.side === 'L' ? -1 : 1) - v.dispX) * (1 - Math.exp(-dt / 40))
        }
        let img = avRef.current.get(`${r.id}|${r.avatar}`)
        if (img === undefined) { img = avatarCanvas(r.avatar); avRef.current.set(`${r.id}|${r.avatar}`, img) }
        const view = {
          id: r.id, name: String(r.name || 'RACER').toUpperCase(), label: String(r.name || 'Racer'), you: !!r.you, away: !!r.away,
          hull: P.hulls[(r.seat ?? 0) % P.hulls.length], img,
          row: v.row, dispX: v.dispX, side: s.side, chops: s.chops, bonks: s.bonks, streak: s.streak,
          strokeT: v.strokeT, stunUntil: v.stunUntil, fade: reduced ? v.fade : 1,
        }
        racers.push(view)
        if (r.you) me = { ...view, cleared: s.cleared }
      }
      if (!me) return
      fxRef.current = fxRef.current.filter((f) => now - f.t < f.life)
      const order = standings(racers)
      drawRiver(canvas.getContext('2d'), {
        L, P, font: fontRef.current, t: now, cam: me.row, dpr,
        beamAt: (k) => beamAt(p.seed, k), cleared: me.cleared,
        racers, me, rank: order.indexOf(order.find((r) => r.you)) + 1, standings: order,
        clock: p.getClock?.() ?? null, fx: fxRef.current, shakeT: hitRef.current.shakeT, bonkT: hitRef.current.bonkT,
        prompt: p.prompt, banner: p.banner, reduced, youTag: !!p.prompt,
      })
      if (PERF) drawPerf(canvas.getContext('2d'), perf, L)
      if (now - a11yAt > 250) {
        a11yAt = now
        const m = markersFor(racers, me.id, L)
        const onMap = new Set(m.boats.map((b) => b.id))
        const items = racers.filter((r) => !r.you).map((r) => ({ id: r.id, text: describeRival({ name: r.label, chops: r.chops }, me, onMap.has(r.id)) }))
        setA11y((cur) => (cur.me === me.chops && cur.items.length === items.length && cur.items.every((it, i) => it.text === items[i].text) ? cur : { me: me.chops, items }))
      }
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  const stroke = (side) => {
    if (propsRef.current.disabled) return
    onStroke?.(side)
  }

  const onPointerDown = (e) => {
    if (e.button != null && e.button > 0) return
    e.preventDefault()
    if (staged && nativeFullscreen && !document.fullscreenElement && document.fullscreenEnabled) {
      try {
        enteredFs.current = true
        document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.catch(() => { enteredFs.current = false })
      } catch { enteredFs.current = false }
    }
    const r = e.currentTarget.getBoundingClientRect()
    stroke(tapSide(e.clientX - r.left, r.width))
  }

  const body = (
    <div
      ref={boxRef}
      {...(fill ? { role: 'dialog', 'aria-modal': 'true', 'aria-label': `${label} — full screen` } : {})}
      className={cn(
        'select-none overflow-hidden touch-none',
        fill ? 'fixed inset-0 z-40 bg-retro-bg' : 'relative w-full rounded-md border-2 border-retro-text shadow-[0_4px_0_rgb(var(--c-structure))]',
        !fill && className,
      )}
      style={{
        height: fill ? undefined : inlineH,
        '--rr-sat': 'env(safe-area-inset-top, 0px)',
        '--rr-sab': 'env(safe-area-inset-bottom, 0px)',
        '--rr-sal': 'env(safe-area-inset-left, 0px)',
        '--rr-sar': 'env(safe-area-inset-right, 0px)',
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
      }}
      onContextMenu={(e) => e.preventDefault()}
      data-rowrow-scene=""
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 block h-full w-full font-pixel"
        onPointerDown={onPointerDown}
        aria-hidden="true"
        data-testid="river"
      />
      {focus?.on && (
        <button
          type="button"
          onClick={focus.exit}
          aria-label="Leave focus mode"
          className="absolute left-[max(8px,env(safe-area-inset-left))] bottom-[max(8px,env(safe-area-inset-bottom))] z-10 min-h-11 min-w-11 inline-flex items-center justify-center rounded border-2 border-retro-text bg-retro-card text-retro-text press"
        >
          <FocusIcon exit />
        </button>
      )}
      <div className="sr-only">
        <p role="status">{a11y.me} lengths</p>
        <ul aria-label="Racers on the river">
          {a11y.items.map((it) => <li key={it.id}>{it.text}</li>)}
        </ul>
        <button type="button" onClick={() => stroke('L')} disabled={disabled}>Paddle left</button>
        <button type="button" onClick={() => stroke('R')} disabled={disabled}>Paddle right</button>
      </div>
    </div>
  )
  return fill ? createPortal(body, document.body) : body
}

function drawPerf(c, perf, L) {
  const f = perf.frames
  if (!f.length) return
  const avg = f.reduce((a, b) => a + b, 0) / f.length
  const bins = [0, 0, 0, 0, 0, 0] // <17, <25, <34, <50, <67, more
  for (const d of f) bins[d < 17 ? 0 : d < 25 ? 1 : d < 34 ? 2 : d < 50 ? 3 : d < 67 ? 4 : 5]++
  c.save()
  c.setTransform(Math.min(window.devicePixelRatio || 1, 2), 0, 0, Math.min(window.devicePixelRatio || 1, 2), 0, 0)
  const x = L.safe.l + 10
  const y = L.H - L.safe.b - 70
  c.fillStyle = 'rgba(0,0,0,0.7)'
  c.fillRect(x, y, 150, 60)
  c.fillStyle = 'rgba(255,255,255,0.95)'
  c.font = '10px monospace'
  c.textAlign = 'left'
  c.fillText(`${(1000 / avg).toFixed(1)} fps  worst ${perf.worst.toFixed(0)}ms`, x + 4, y + 12)
  bins.forEach((n, i) => { const h = Math.round((n / f.length) * 40); c.fillRect(x + 6 + i * 23, y + 56 - h, 18, h) })
  c.restore()
}
