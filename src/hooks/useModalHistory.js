import { useEffect, useRef } from 'react'

// Wires an open overlay into the browser/Android back-gesture history stack
// (M-06). Call it once from a mounted-while-open overlay: it pushes a no-op
// history marker on mount so the system back gesture pops that marker
// instead of navigating the underlying route, and closes the overlay via
// `onClose` when that happens. On a normal close (backdrop tap, Escape, a
// button inside the overlay) the overlay unmounts first — the cleanup then
// consumes the still-pending marker with a programmatic back-step so it
// never lingers as an extra dead entry in history.
// A marker whose consuming back-step is scheduled but not yet executed. When
// the next overlay effect mounts inside the same task (StrictMode's dev-only
// mount → cleanup → remount, or one overlay swapped for another), it adopts
// the still-live marker instead of pushing a second one — otherwise the
// deferred history.back() lands *after* the remount attaches its popstate
// listener and instantly closes the freshly opened overlay.
let pendingBack = false

// Overlays mounted right now, for the room's leave guard: a popstate that lands
// on a marker whose overlay is already gone is a real back gesture.
let openModals = 0
export function hasOpenModal() {
  return openModals > 0
}

// history.back() only queues a traversal. A page pushed between scheduling the
// marker's back-step and the traversal itself gets popped by it, so the player
// lands back where they were. `settling` covers that window, and MotionRouter
// sends every navigation through afterModalHistory(), which holds it until then.
let settling = null
let settle = () => {}

// True while a closing overlay's own back-step is in flight. That popstate is
// the marker being consumed, not a back gesture, so every other open overlay
// (the editor under a paywall) must ignore it instead of closing too.
let consuming = false

// Runs `step` at once (synchronously) unless a closing overlay's back-step is
// pending; then once it has landed, in the order asked.
export function afterModalHistory(step) {
  if (settling) settling.then(step)
  else step()
}

function beginSettling() {
  if (!settling) settling = new Promise(resolve => { settle = resolve })
}

function endSettling() {
  settling = null
  settle()
}

// `enabled` (fixed for the overlay's lifetime) skips all of it, for a confirm
// that a back gesture itself opened.
export default function useModalHistory(onClose, enabled = true) {
  const pushedRef = useRef(false)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!enabled) return undefined
    if (pendingBack) {
      pendingBack = false // adopt the marker the outgoing effect left behind
    } else {
      window.history.pushState({ modalHistory: true }, '')
    }
    pushedRef.current = true
    openModals += 1

    const onPopState = () => {
      if (consuming) return
      pushedRef.current = false
      onCloseRef.current()
    }
    window.addEventListener('popstate', onPopState)

    return () => {
      openModals -= 1
      window.removeEventListener('popstate', onPopState)
      if (pushedRef.current) {
        pushedRef.current = false
        pendingBack = true
        beginSettling()
        setTimeout(() => {
          if (!pendingBack) {
            // Adopted by a remount; or a second overlay that closed in the same
            // commit, whose back-step the first one's timer has already asked for.
            if (!consuming) endSettling()
            return
          }
          pendingBack = false
          // Only consume the marker if we're still sitting on it. If closing
          // the overlay also navigated (pick-a-mode → /solo/:type), the new
          // route's entry is on top — a back-step here would pop the player
          // right back off the page they just entered.
          if (!window.history.state?.modalHistory) return endSettling()
          const done = () => {
            window.removeEventListener('popstate', done)
            clearTimeout(fallback)
            consuming = false
            endSettling()
          }
          const fallback = setTimeout(done, 400)
          window.addEventListener('popstate', done)
          consuming = true
          window.history.back()
        }, 0)
      }
    }
    // Mount-only by design; `enabled` is fixed for the overlay's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}
