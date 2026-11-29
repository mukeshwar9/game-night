// @ts-check
import { lazy } from 'react'

// Code-split chunks carry content hashes, and every deploy deletes the old
// ones. A tab opened before a deploy still runs the old entry chunk, so its
// next lazy import asks for a file that no longer exists and the import
// rejects. Reloading once fetches the new index.html and the new chunk names.
// While the browser is offline the chunk is unreachable rather than gone, so
// the error is rethrown without a reload. The sessionStorage timestamp stops a
// reload loop when the failure is real (a chunk that is genuinely broken): a
// second failure inside the window is rethrown so the ErrorBoundary shows its
// RELOAD screen instead.
//
// A plain reload is not enough on the web: the service worker is registered
// with registerType 'prompt', so the old worker keeps control while the new
// one waits, and it answers the reload with the old precached index.html,
// which points at the same deleted chunk. So before reloading, the waiting
// worker (found with an update check if needed) is told to SKIP_WAITING and
// the reload waits for it to take control, with a time limit. On a phone the
// new worker can take longer than that to install, so the reload also carries
// a ?fresh-build= parameter that the worker's navigation fallback skips
// (navigateFallbackDenylist in vite.config.js): the page then gets index.html
// from the network even while the old worker is still in control, and the
// parameter is removed from the address bar on boot. Unregistering the worker
// would also work but would drop the push subscription.

const RELOAD_KEY = 'chunk-reload-at'
export const RELOAD_WINDOW_MS = 30_000
const SW_SWAP_TIMEOUT_MS = 4_000
export const FRESH_PARAM = 'fresh-build'

// The URL for the recovery reload: the current one plus ?fresh-build=<now>.
export function freshBuildUrl(href, now) {
  const url = new URL(href)
  url.searchParams.set(FRESH_PARAM, String(now))
  return url.toString()
}

// The path to show after a recovery reload, without ?fresh-build=, or null
// when the URL does not carry it.
export function withoutFreshParam(href) {
  const url = new URL(href)
  if (!url.searchParams.has(FRESH_PARAM)) return null
  url.searchParams.delete(FRESH_PARAM)
  return url.pathname + url.search + url.hash
}

const CHUNK_ERROR_PATTERNS = [
  /Failed to fetch dynamically imported module/i, // Chromium
  /error loading dynamically imported module/i, // Firefox
  /Importing a module script failed/i, // Safari
  /Unable to preload CSS/i, // Vite's CSS preload helper
  /Loading (CSS )?chunk [\w-]+ failed/i, // webpack-style wording, kept for safety
]

export function isChunkLoadError(err) {
  if (!err) return false
  if (err.name === 'ChunkLoadError') return true
  const message = String(err.message ?? err)
  return CHUNK_ERROR_PATTERNS.some(re => re.test(message))
}

/**
 * What to do about a failed import: 'reload' (start the one reload), 'wait'
 * (a reload is already under way in this page, so let it replace the page) or
 * 'fail' (not a stale-build error, the browser is offline so the chunk is
 * unreachable rather than gone, or a reload already happened inside the
 * window, so show the error).
 * @param {{ error: unknown, lastReloadAt: number, now: number, reloading: boolean, online?: boolean }} input
 * @returns {'reload' | 'wait' | 'fail'}
 */
export function decideChunkRecovery({ error, lastReloadAt, now, reloading, online = true }) {
  if (!isChunkLoadError(error)) return 'fail'
  if (reloading) return 'wait'
  if (!online) return 'fail'
  if (now - lastReloadAt < RELOAD_WINDOW_MS) return 'fail'
  return 'reload'
}

// Hands control to a newer service worker if there is one, so the reload is
// served the new build. Resolves when that is done, or there is nothing to do.
async function activateNewServiceWorker() {
  const sw = navigator.serviceWorker
  const reg = sw && await sw.getRegistration()
  if (!reg) return
  if (!reg.waiting) {
    await reg.update().catch(() => {})
    const installing = reg.installing
    if (installing) {
      await new Promise((resolve) => {
        const done = () => {
          if (installing.state !== 'installing') {
            installing.removeEventListener('statechange', done)
            resolve(undefined)
          }
        }
        installing.addEventListener('statechange', done)
        done()
      })
    }
  }
  const waiting = reg.waiting
  if (!waiting || !sw.controller) return
  const controlled = new Promise(resolve => sw.addEventListener('controllerchange', resolve, { once: true }))
  waiting.postMessage({ type: 'SKIP_WAITING' })
  await controlled
}

function reloadToNewBuild() {
  const go = () => window.location.replace(freshBuildUrl(window.location.href, Date.now()))
  try {
    Promise.race([
      activateNewServiceWorker(),
      new Promise(resolve => setTimeout(resolve, SW_SWAP_TIMEOUT_MS)),
    ]).then(go, go)
  } catch {
    go()
  }
}

let reloading = false

function browserEnv() {
  return {
    now: () => Date.now(),
    read: () => {
      try { return sessionStorage.getItem(RELOAD_KEY) } catch { return null }
    },
    write: (value) => {
      try { sessionStorage.setItem(RELOAD_KEY, value) } catch { /* private mode */ }
    },
    isReloading: () => reloading,
    isOnline: () => navigator.onLine !== false,
    reload: () => {
      reloading = true
      reloadToNewBuild()
    },
  }
}

/**
 * Applies decideChunkRecovery: returns true when the page is (or already was)
 * reloading to the new build, false when the error should be shown.
 * `env` is injectable for tests.
 */
export function recoverFromStaleBuild(error, env = browserEnv()) {
  const decision = decideChunkRecovery({
    error,
    lastReloadAt: Number(env.read()) || 0,
    now: env.now(),
    reloading: env.isReloading(),
    online: env.isOnline(),
  })
  if (decision === 'fail') return false
  if (decision === 'reload') {
    env.write(String(env.now()))
    env.reload()
  }
  return true
}

// Vite fires vite:preloadError on window when a dynamic import's preloaded
// dependencies (JS or CSS) fail to load, including optional imports whose
// failure is otherwise swallowed. Start the same one reload there, but never
// while offline; the error itself still reaches the import, which then waits
// for the reload.
export function installStaleBuildRecovery(target = window, env = browserEnv()) {
  try {
    const clean = typeof location === 'undefined' ? null : withoutFreshParam(location.href)
    if (clean) history.replaceState(history.state, '', clean)
  } catch { /* leave the address bar as it is */ }
  target.addEventListener('vite:preloadError', (event) => {
    recoverFromStaleBuild(/** @type {any} */ (event).payload, env)
  })
}

// Runs `importer`; on a chunk-load failure, reloads the page at most once per
// RELOAD_WINDOW_MS and returns a promise that never settles, so Suspense keeps
// showing its fallback until the reload replaces the page. Any other error, or
// a repeat failure inside the window, is rethrown. `env` is injectable for tests.
export function importWithRetry(importer, env = browserEnv()) {
  return importer().catch((err) => {
    if (!recoverFromStaleBuild(err, env)) throw err
    return new Promise(() => {})
  })
}

// React.lazy with the reload-once recovery above. `.preload()` starts the
// download early (e.g. once a room's game type is known) so the later render
// finds the module ready; a failed preload is ignored and left to the render.
/**
 * @param {() => Promise<{ default: import('react').ComponentType<any> }>} importer
 */
export function lazyWithRetry(importer) {
  return Object.assign(lazy(() => importWithRetry(importer)), {
    preload: () => { importer().catch(() => {}) },
  })
}
