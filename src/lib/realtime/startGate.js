// @ts-check
// A room round of a real-time game holds its first frame until both players
// have touched, then counts down. After the first step only a dropped link
// stops it, and it counts down again without asking for another touch.

/** @param {number} countdownMs */
export function createStartGate(countdownMs) {
  /** @type {number | null} */
  let startAt = null
  let started = false
  return {
    /** True once the round has stepped. */
    get started() { return started },
    /**
     * @param {number} now ms on any monotonic clock
     * @param {{ connected: boolean, hostReady: boolean, guestReady: boolean }} seats
     * @returns {{ run: boolean, waiting: boolean, countdown: number }} countdown in whole seconds
     */
    next(now, { connected, hostReady, guestReady }) {
      if (!connected) {
        startAt = started ? now + countdownMs : null
        return { run: false, waiting: !started, countdown: 0 }
      }
      if (startAt === null) {
        if (!hostReady || !guestReady) return { run: false, waiting: true, countdown: 0 }
        startAt = now + countdownMs
      }
      if (now < startAt) return { run: false, waiting: false, countdown: Math.ceil((startAt - now) / 1000) }
      started = true
      return { run: true, waiting: false, countdown: 0 }
    },
  }
}

/** A guest's `{t:'i'}` payload that only a player at the controls sends. */
export function isTouchInput(d) {
  if (!d) return false
  if (typeof d !== 'object') return true
  return Object.values(d).some(Boolean)
}
