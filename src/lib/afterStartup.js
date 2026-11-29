// @ts-check
// Runs work that players get nothing from while the page loads (analytics,
// crash reporting) once start-up is over: on the first tap or key press, or
// FALLBACK_MS after the load event when nobody touches the page, and then only
// in an idle moment so it never competes with a frame or the tap's own work.

/** How long after the load event to wait for a first interaction. */
export const FALLBACK_MS = 5000
/** The idle callback's deadline once triggered. */
export const IDLE_TIMEOUT_MS = 2000
export const INTERACTION_EVENTS = ['pointerdown', 'keydown', 'touchstart']

/**
 * @typedef {{
 *   addEventListener: (type: string, fn: () => void, opts?: any) => void,
 *   removeEventListener: (type: string, fn: () => void, opts?: any) => void,
 *   setTimeout: (fn: () => void, ms: number) => any,
 *   clearTimeout: (id: any) => void,
 *   requestIdleCallback?: (fn: () => void, opts?: { timeout: number }) => any,
 *   document?: { readyState?: string },
 * }} StartupWindow
 */

/**
 * Calls `fn` once, after start-up (see above). Returns a function that runs it
 * right away instead (still once), for callers that learn they need it now,
 * e.g. the first error to report.
 * @param {() => void} fn
 * @param {{ win?: StartupWindow | null, fallbackMs?: number }} [opts]
 * @returns {() => void}
 */
export function afterStartup(fn, { win = typeof window === 'undefined' ? null : /** @type {any} */ (window), fallbackMs = FALLBACK_MS } = {}) {
  let done = false
  /** @type {any} */
  let timer = null
  const listenOpts = { capture: true, passive: true }

  const cleanup = () => {
    if (!win) return
    for (const type of INTERACTION_EVENTS) win.removeEventListener(type, trigger, listenOpts)
    win.removeEventListener('load', onLoad)
    if (timer !== null) win.clearTimeout(timer)
    timer = null
  }
  const runNow = () => {
    if (done) return
    done = true
    cleanup()
    fn()
  }
  const trigger = () => {
    if (done || !win) return
    cleanup()
    if (win.requestIdleCallback) win.requestIdleCallback(runNow, { timeout: IDLE_TIMEOUT_MS })
    else win.setTimeout(runNow, 0)
  }
  const onLoad = () => {
    if (win) timer = win.setTimeout(trigger, fallbackMs)
  }

  if (!win) return runNow
  for (const type of INTERACTION_EVENTS) win.addEventListener(type, trigger, listenOpts)
  if (win.document?.readyState === 'complete') onLoad()
  else win.addEventListener('load', onLoad)
  return runNow
}
