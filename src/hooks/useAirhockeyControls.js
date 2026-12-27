import { useEffect, useRef } from 'react'
import { COURT_W, COURT_H } from '../lib/airhockeyLogic'
import { isTurned, pointOnCourt, stepOnCourt } from '../lib/turnedCourtLogic'
import { shouldIgnoreGameKey } from '../lib/keyGuard'

// Captures local mallet TARGET position from pointer drag on the table (plus
// an arrow/WASD keyboard fallback) — continuous input, not edge-triggered,
// unlike the tap/edge-trigger controls of the other real-time games. The sim
// is position-driven (trackVelocity() just clamps + teleports to the target
// every tick, no physical lag beyond that clamp — see clampMalletTarget in
// airhockeyLogic), so getInput() only needs to report the raw target; the
// page clamps it locally with the same helper for zero-input-lag prediction.
//
//   getInput(dt) => { x, y }  (court coords, unclamped — the sim/page clamp)
//
// `dt` scales the keyboard nudge only (pointer drag sets the target directly,
// no dt dependence). Pass it when calling once per variable-length rAF frame
// (the guest's tick loop); omit it when calling once per fixed physics
// substep (the host's readHostInput, called once per accumulator iteration
// at exactly 1/120s) — the default matches that substep length exactly.
const SUBSTEP_DT = 1 / 120
const KEY_SPEED = 1.44 // court units/sec while a key is held

export function useAirhockeyControls(tableRef, mySymbol, enabled = true) {
  const targetRef = useRef({
    x: COURT_W / 2,
    y: mySymbol === 'X' ? COURT_H - 0.25 : 0.25,
  })
  const keysRef = useRef(new Set())
  const turnedRef = useRef(false)

  useEffect(() => {
    const el = tableRef.current
    if (!el || !enabled) return
    const toCourt = (e) => {
      const rect = el.getBoundingClientRect()
      if (!rect.width || !rect.height) return targetRef.current
      return pointOnCourt(rect, e.clientX, e.clientY, COURT_W, COURT_H)
    }
    let dragging = false
    // Overlay buttons inside the table (RETRY / WAIT / CLAIM WIN) keep their
    // clicks — pointer capture would retarget the click to the table.
    const down = (e) => {
      if (e.target?.closest?.('button, a, input')) return
      dragging = true; el.setPointerCapture?.(e.pointerId); targetRef.current = toCourt(e)
    }
    const move = (e) => { if (dragging) targetRef.current = toCourt(e) }
    const up = () => { dragging = false }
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
  }, [tableRef, enabled])

  useEffect(() => {
    if (!enabled) return
    const kd = (e) => {
      if (shouldIgnoreGameKey(e)) return
      keysRef.current.add(e.key.toLowerCase())
      const el = tableRef.current
      if (el) turnedRef.current = isTurned(el.getBoundingClientRect())
    }
    const ku = (e) => keysRef.current.delete(e.key.toLowerCase())
    // A window switch swallows the keyup, which would leave the mallet running.
    const blur = () => keysRef.current.clear()
    window.addEventListener('keydown', kd)
    window.addEventListener('keyup', ku)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', kd)
      window.removeEventListener('keyup', ku)
      window.removeEventListener('blur', blur)
    }
  }, [tableRef, enabled])

  const getInput = (dt = SUBSTEP_DT) => {
    const k = keysRef.current
    if (k.size) {
      const step = KEY_SPEED * dt
      let right = 0, down = 0
      if (k.has('arrowup') || k.has('w')) down -= step
      if (k.has('arrowdown') || k.has('s')) down += step
      if (k.has('arrowleft') || k.has('a')) right -= step
      if (k.has('arrowright') || k.has('d')) right += step
      const by = stepOnCourt(turnedRef.current, right, down)
      targetRef.current = { x: targetRef.current.x + by.x, y: targetRef.current.y + by.y }
    }
    return targetRef.current
  }

  return { getInput }
}
