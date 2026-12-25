import { forwardRef, useEffect, useRef, useState } from 'react'
import { SHIP_R, BULLET_R, ROUND_CAP_S, SHIP_MAX_HP, START_FIRE_DELAY, FIRE_COOLDOWN } from '../lib/spaceduelLogic'
import { cn } from '@/lib/utils'
import './arenaLandscape.css'

const pct = (n) => `${n * 100}%`
// Ships and bullets move every frame. Each rides an arena-sized layer moved by
// transform (a translate percentage of an arena-sized box is a percentage of
// the arena), which skips the per-frame layout that left/top would force.
const layer = (x, y) => ({ transform: `translate3d(${pct(x)}, ${pct(y)}, 0)` })

// ~20 fixed starfield dots (normalized positions) — the background "space".
const STARS = [
  [0.07, 0.12], [0.18, 0.78], [0.24, 0.31], [0.33, 0.63], [0.41, 0.19],
  [0.46, 0.86], [0.52, 0.42], [0.58, 0.71], [0.63, 0.24], [0.69, 0.57],
  [0.74, 0.88], [0.81, 0.35], [0.87, 0.66], [0.92, 0.14], [0.13, 0.48],
  [0.37, 0.95], [0.49, 0.08], [0.66, 0.39], [0.78, 0.52], [0.95, 0.80],
]

// Triangle clip-path: tip points +x (right). The ship is rotated by `ang`
// so the tip aligns with the heading vector (cos ang, sin ang) — y is down in
// screen space so a positive CSS rotation maps directly to our heading.
const TRAILIEN = 'polygon(100% 50%, 0% 8%, 0% 92%)'

function Ship({ ship, side, thrusting }) {
  const size = SHIP_R * 2
  const color = side === 'X' ? 'bg-retro-p1' : 'bg-retro-p2'
  const glow = side === 'X' ? 'shadow-neon-p1' : 'shadow-neon-p2'
  if (!ship?.alive) {
    // wreck: dim X mark
    return (
      <div
        className="absolute rounded-sm bg-retro-dim/50 border border-retro-border"
        style={{
          left: pct(ship.x - SHIP_R), top: pct(ship.y - SHIP_R),
          width: pct(size), height: pct(size),
        }}
      />
    )
  }
  return (
    <div className="absolute inset-0 pointer-events-none" style={layer(ship.x, ship.y)}>
      <div
        className="absolute left-0 top-0"
        style={{
          width: pct(size), height: pct(size),
          transform: 'translate(-50%, -50%) rotate(' + ship.ang + 'rad)',
        }}
      >
        {/* thrust flame: small rect behind the ship (−x in the rotated frame) */}
        {thrusting && (
          <div
            className="absolute rounded-sm bg-retro-cta/80 animate-pulse"
            style={{
              right: '78%',
              top: '38%',
              width: '60%',
              height: '24%',
            }}
          />
        )}
        <div
          className={cn('absolute inset-0', color, glow)}
          style={{ clipPath: TRAILIEN }}
        />
      </div>
    </div>
  )
}

// Small decorative cooldown wipe over the FIRE button — restarts (via
// `triggerKey`) on every shot. Purely visual, not synced to the sim's actual
// cooldown state (the guest doesn't run the sim), so it's an approximation
// of FIRE_COOLDOWN rather than ground truth.
function CooldownOverlay({ triggerKey }) {
  // Imperative DOM style writes (not React state) — purely decorative, and a
  // setState-driven two-phase restart would fire setState synchronously
  // inside an effect on every shot.
  const elRef = useRef(null)
  useEffect(() => {
    const el = elRef.current
    if (!el) return
    el.style.transition = 'none'
    el.style.transform = 'scaleY(1)'
    const id = requestAnimationFrame(() => {
      el.style.transition = `transform ${FIRE_COOLDOWN}s linear`
      el.style.transform = 'scaleY(0)'
    })
    return () => cancelAnimationFrame(id)
  }, [triggerKey])
  return (
    <span
      ref={elRef}
      aria-hidden="true"
      className="absolute inset-0 bg-retro-bg/60 pointer-events-none"
      style={{ transformOrigin: 'bottom' }}
    />
  )
}

// FIRE button — auto-repeats while held (at FIRE_COOLDOWN cadence, matching
// the sim's own per-shot rate limit) instead of firing once per press, since
// a touch button has no native key-repeat the way a held keyboard key would.
function FireButton({ onFire, className }) {
  const [pulse, setPulse] = useState(0)
  const intervalRef = useRef(null)
  const fireOnce = () => { onFire(); setPulse((p) => p + 1) }
  const start = () => {
    fireOnce()
    clearInterval(intervalRef.current)
    intervalRef.current = setInterval(fireOnce, FIRE_COOLDOWN * 1000)
  }
  const stop = () => { clearInterval(intervalRef.current); intervalRef.current = null }
  useEffect(() => () => clearInterval(intervalRef.current), [])
  return (
    <button
      type="button"
      aria-label="fire"
      onPointerDown={(e) => { e.preventDefault(); start() }}
      onPointerUp={(e) => { e.preventDefault(); stop() }}
      onPointerLeave={stop}
      onPointerCancel={stop}
      className={cn(
        'relative font-pixel rounded border select-none touch-none press min-h-11 min-w-11',
        'flex items-center justify-center overflow-hidden',
        className,
      )}
    >
      <span className="relative z-10">FIRE</span>
      <CooldownOverlay triggerKey={pulse} />
    </button>
  )
}

function TouchButton({ className, onDown, onUp, label, ariaLabel }) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      onPointerDown={(e) => { e.preventDefault(); onDown?.(true) }}
      onPointerUp={(e) => { e.preventDefault(); onUp?.(false) }}
      onPointerLeave={() => onUp?.(false)}
      onPointerCancel={() => onUp?.(false)}
      className={cn(
        'font-pixel rounded border select-none touch-none press min-h-11 min-w-11',
        'flex items-center justify-center',
        className,
      )}
    >{label}</button>
  )
}

// Presentational Space Duel arena. DOM/CSS only (no canvas) so it themes via
// --c-* vars like every other board. Input is captured by the parent through
// useSpaceduelControls; the arena renders the on-screen touch buttons and
// forwards their pointer events to the `touch` handlers prop.
function HealthBar({ hp, maxHp, side }) {
  const color = side === 'X' ? 'bg-retro-p1' : 'bg-retro-p2'
  return (
    <div className={cn('flex gap-0.5 arena-r2', side === 'X' ? 'arena-x' : 'arena-o')}>
      {Array.from({ length: maxHp }).map((_, i) => (
        <div
          key={i}
          className={cn(
            'h-2 w-6 rounded-sm border',
            i < hp ? cn(color, 'border-transparent') : 'bg-retro-deep border-retro-border',
          )}
        />
      ))}
    </div>
  )
}

const SpaceduelArena = forwardRef(function SpaceduelArena(
  { ships, bullets, t, hpX = 0, hpO = 0, mySide, namesX = 'X', namesO = 'O', dim = false, overlay, prompt, touch },
  ref,
) {
  const timeLeft = Math.max(0, Math.ceil(ROUND_CAP_S - (t ?? 0)))
  const fireLocked = (t ?? 0) < START_FIRE_DELAY
  const showTouch = !!touch && !dim

  return (
    <div className="arena-frame space-y-2 select-none">
      {/* Health bars + label */}
      <div className="arena-line flex items-center justify-center gap-4">
        <HealthBar hp={hpX} maxHp={SHIP_MAX_HP} side="X" />
        <span className="arena-upright text-[8px] text-retro-dim tracking-widest font-pixel">SPACE DUEL</span>
        <HealthBar hp={hpO} maxHp={SHIP_MAX_HP} side="O" />
      </div>

      {/* Court size, and where everything stands on a sideways phone: arenaLandscape.css. */}
      {/* The prompt sits outside the arena so a court shrunk by a landscape phone cannot clip it. */}
      <div className="arena-stage relative">
        <div
          ref={ref}
          className={cn(
            'arena-court relative mx-auto rounded-lg border-2 border-retro-border bg-retro-surface overflow-hidden touch-none',
            dim && 'opacity-60',
          )}
          style={{ aspectRatio: '1 / 1' }}
        >
          {/* Starfield */}
          {STARS.map(([sx, sy], i) => (
            <div
              key={i}
              className="absolute rounded-full bg-retro-dim/30"
              style={{ left: pct(sx), top: pct(sy), width: '0.5%', height: '0.5%' }}
            />
          ))}

          {/* Round-time countdown (top-left) */}
          <div className="absolute top-1.5 left-2 font-pixel text-xs tabular-nums text-retro-win text-glow-win">
            {timeLeft}
          </div>

          {/* Fire-lock indicator during the grace period (top-right) */}
          {fireLocked && (
            <div className="absolute top-1.5 right-2 font-pixel text-[8px] text-retro-p2/70 arcade-blink">
              NO FIRE
            </div>
          )}

          {/* Ships */}
          {ships?.X && <Ship ship={ships.X} side="X" thrusting={!!ships.X.thrust} />}
          {ships?.O && <Ship ship={ships.O} side="O" thrusting={!!ships.O.thrust} />}

          {/* Bullets — rendered with a fixed pixel floor + halo so they stay
              legible at phone widths (M-75); the sim's BULLET_R still drives
              the actual hit geometry, this is visual-only. */}
          {(bullets || []).map((b, i) => (
            <div key={i} className="absolute inset-0 pointer-events-none" style={layer(b.x, b.y)}>
              <div
                className="absolute left-0 top-0 rounded-full bg-retro-cta"
                style={{
                  width: `max(10px, ${pct(BULLET_R * 2)})`,
                  height: `max(10px, ${pct(BULLET_R * 2)})`,
                  transform: 'translate(-50%, -50%)',
                  boxShadow: '0 0 6px 2px rgb(var(--c-cta)), 0 0 12px 4px rgb(var(--c-cta) / 0.45)',
                }}
              />
            </div>
          ))}

          {overlay && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-retro-bg/70 backdrop-blur-[1px]">
              {overlay}
            </div>
          )}
        </div>
        {!overlay && prompt}
      </div>

      {/* Twin-stick touch controls — BELOW the arena (never overlaying live
          play): bottom-left thumb cluster rotates, bottom-right thrusts/fires.
          Every button is a full min-h-11/min-w-11+ tap target; hold semantics
          (pointerdown/up/cancel) are preserved per-button, so multi-touch
          across both clusters (e.g. rotate + thrust + fire at once) works. */}
      {showTouch && (
        <div className="arena-line flex items-center justify-between gap-3">
          <div className="arena-x arena-r6 arena-thumb flex gap-2">
            <TouchButton
              className="h-14 w-14 text-base bg-retro-tint-p1/50 border-retro-p1 text-retro-p1"
              ariaLabel="rotate left"
              label="◀"
              onDown={() => touch.setLeft(true)}
              onUp={() => touch.setLeft(false)}
            />
            <TouchButton
              className="h-14 w-14 text-base bg-retro-tint-p1/50 border-retro-p1 text-retro-p1"
              ariaLabel="rotate right"
              label="▶"
              onDown={() => touch.setRight(true)}
              onUp={() => touch.setRight(false)}
            />
          </div>
          <div className="arena-o arena-r6 arena-thumb flex gap-2">
            <TouchButton
              className="h-14 w-14 text-[8px] bg-retro-tint-cta/50 border-retro-cta text-retro-cta"
              ariaLabel="thrust"
              label={(
                <span className="flex flex-col items-center gap-1 leading-none">
                  <span className="text-sm" aria-hidden="true">▲</span>THRUST
                </span>
              )}
              onDown={() => touch.setThrust(true)}
              onUp={() => touch.setThrust(false)}
            />
            <FireButton
              className="h-14 w-14 text-[10px] bg-retro-tint-cta/50 border-retro-cta text-retro-cta"
              onFire={() => touch.fire()}
            />
          </div>
        </div>
      )}

      {/* Player labels */}
      <div className="arena-line flex items-center justify-between px-1 font-pixel text-[8px]">
        <span className="arena-x arena-r1 text-retro-p1">{namesX?.toUpperCase()}{mySide === 'X' ? ' (YOU)' : ''}</span>
        <span className="arena-o arena-r1 text-retro-p2">{namesO?.toUpperCase()}{mySide === 'O' ? ' (YOU)' : ''}</span>
      </div>
      <p className="arena-x arena-r5 text-center font-pixel text-[10px] text-retro-dim leading-relaxed">
        <span className="kbd-hint">A/D ROTATE · W THRUST · SPACE FIRE</span><span className="touch-hint arena-upright">ROTATE ◀ ▶ · THRUST · FIRE — BUTTONS BELOW</span>
      </p>
    </div>
  )
})

export default SpaceduelArena