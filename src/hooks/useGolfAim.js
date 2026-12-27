import { useEffect, useRef, useState } from 'react'
import useGameKeys from './useGameKeys'
import { LOOK_PER_PX, fullPullPx, pullAngle, startsAim } from '../lib/minigolfAimLogic'

// Minigolf's pull-back putt.
//
// Behind the ball, a drag that starts low in the view pulls back a shot and one
// that starts higher looks around. In the MAP view every drag aims. The shot
// goes the opposite way of the drag and the pull is its screen length
// (minigolfAimLogic). Dragging back inside the dead zone, a second finger, or a
// release under MIN_POWER cancels — never a wasted stroke. Keyboard: ←/→ aim,
// ↑/↓ power, Space/Enter putt.
//
// `surface` is the 3D view's handle: the element that takes the pointer events,
// `toCourse` (raycast onto the turf plane), and the camera controls used here.
// Null until the course has mounted. `power` in the result is the pull, 0..1.

const DEAD_ZONE_PX = 12
const MIN_POWER = 0.04

export default function useGolfAim({ surface, enabled, onShoot }) {
  const [aim, setAim] = useState(null) // { angle, power } | null
  const aimRef = useRef(null)
  const dragRef = useRef(null)
  const enabledRef = useRef(enabled)
  const onShootRef = useRef(onShoot)
  useEffect(() => { enabledRef.current = enabled; onShootRef.current = onShoot })

  const set = (next) => { aimRef.current = next; setAim(next) }

  // Drop any half-drawn drag when control is taken away (turn over, overlay);
  // the returned aim is already hidden while disabled.
  useEffect(() => {
    if (!enabled) { dragRef.current = null; aimRef.current = null }
  }, [enabled])

  useEffect(() => {
    if (!surface) return undefined
    const el = surface.el
    const end = () => { dragRef.current = null; surface.hold(false); set(null) }
    const down = (e) => {
      if (dragRef.current) { end(); return } // second finger: cancel
      if (surface.skipIntro()) return
      const r = el.getBoundingClientRect()
      const map = surface.isMap()
      const aiming = enabledRef.current && (map || startsAim(e.clientY - r.top, r.height))
      if (map && !aiming) return
      try { el.setPointerCapture(e.pointerId) } catch { /* synthetic events */ }
      if (aiming) surface.hold(true)
      dragRef.current = {
        id: e.pointerId, look: !aiming, sx: e.clientX, sy: e.clientY, lastX: e.clientX,
        w: map ? surface.toCourse(e.clientX, e.clientY) : null,
        heading: surface.heading(), full: fullPullPx(r.height),
      }
      e.preventDefault()
    }
    const move = (e) => {
      const d = dragRef.current
      if (!d || e.pointerId !== d.id) return
      if (d.look) {
        // Drag the scenery: the camera turns against the finger.
        surface.look((d.lastX - e.clientX) * LOOK_PER_PX)
        d.lastX = e.clientX
        return
      }
      if (!enabledRef.current) return
      const dx = e.clientX - d.sx, dy = e.clientY - d.sy
      const len = Math.hypot(dx, dy)
      if (len < DEAD_ZONE_PX) { set(null); return }
      let angle = pullAngle(dx, dy, d.heading)
      // Seen from above, the turf under the finger gives the exact direction.
      if (d.w) {
        const w = surface.toCourse(e.clientX, e.clientY)
        if (!w) return
        angle = Math.atan2(d.w.y - w.y, d.w.x - w.x)
      }
      set({ angle, power: Math.min(1, len / d.full) })
    }
    const up = (e) => {
      const d = dragRef.current
      if (!d || e.pointerId !== d.id) return
      const a = aimRef.current
      end()
      if (!d.look && e.type === 'pointerup' && a && a.power > MIN_POWER && enabledRef.current) onShootRef.current?.(a.angle, a.power)
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    return () => {
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
    }
  }, [surface])

  useGameKeys((e) => {
    const k = e.key
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Enter'].includes(k)) return false
    // Space/Enter on a focused button presses that button, not the putt.
    if ((k === ' ' || k === 'Enter') && e.target?.closest?.('button, a')) return false
    surface?.skipIntro()
    const cur = aimRef.current ?? { angle: surface?.heading() ?? -Math.PI / 2, power: 0.4 }
    if (k === ' ' || k === 'Enter') {
      set(null)
      onShootRef.current?.(cur.angle, cur.power)
      return true
    }
    const next = { ...cur }
    if (k === 'ArrowLeft') next.angle -= 0.03
    if (k === 'ArrowRight') next.angle += 0.03
    if (k === 'ArrowUp') next.power = Math.min(1, next.power + 0.03)
    if (k === 'ArrowDown') next.power = Math.max(0.05, next.power - 0.03)
    set(next)
    surface?.face(next.angle)
    return true
  }, { enabled })

  return enabled ? aim : null
}
