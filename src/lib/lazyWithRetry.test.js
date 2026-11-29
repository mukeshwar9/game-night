import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  isChunkLoadError, importWithRetry, lazyWithRetry, RELOAD_WINDOW_MS,
  decideChunkRecovery, recoverFromStaleBuild, installStaleBuildRecovery,
  freshBuildUrl, withoutFreshParam, FRESH_PARAM,
} from './lazyWithRetry'

function fakeEnv({ stored = null, now = 1_000_000 } = {}) {
  const env = {
    value: stored,
    now: () => now,
    read: () => env.value,
    reloading: false,
    write: vi.fn((v) => { env.value = v }),
    isReloading: () => env.reloading,
    online: true,
    isOnline: () => env.online,
    reload: vi.fn(() => { env.reloading = true }),
  }
  return env
}

const pending = (promise) => Promise.race([
  promise.then(() => 'settled', () => 'settled'),
  new Promise(resolve => setTimeout(() => resolve('pending'), 20)),
])

describe('isChunkLoadError', () => {
  it('matches the browser messages for a missing dynamic import', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://x/assets/Game-abc.js'))).toBe(true)
    expect(isChunkLoadError(new TypeError('error loading dynamically imported module: https://x/a.js'))).toBe(true)
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(isChunkLoadError(new Error('Unable to preload CSS for /assets/a.css'))).toBe(true)
  })

  it('matches a ChunkLoadError by name', () => {
    const err = new Error('whatever')
    err.name = 'ChunkLoadError'
    expect(isChunkLoadError(err)).toBe(true)
  })

  it('ignores ordinary errors and empty values', () => {
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false)
    expect(isChunkLoadError(null)).toBe(false)
    expect(isChunkLoadError(undefined)).toBe(false)
  })
})

const chunkError = () => new TypeError('Failed to fetch dynamically imported module: /assets/PartyLobby-abc.js')

describe('decideChunkRecovery', () => {
  const now = 1_000_000
  it('reloads on the first stale-chunk failure', () => {
    expect(decideChunkRecovery({ error: chunkError(), lastReloadAt: 0, now, reloading: false })).toBe('reload')
  })

  it('fails on a second stale-chunk failure inside the window', () => {
    expect(decideChunkRecovery({ error: chunkError(), lastReloadAt: now - RELOAD_WINDOW_MS + 1, now, reloading: false })).toBe('fail')
  })

  it('reloads again once the window has passed', () => {
    expect(decideChunkRecovery({ error: chunkError(), lastReloadAt: now - RELOAD_WINDOW_MS, now, reloading: false })).toBe('reload')
  })

  it('waits when a reload is already under way in this page', () => {
    expect(decideChunkRecovery({ error: chunkError(), lastReloadAt: now, now, reloading: true })).toBe('wait')
  })

  it('fails while offline, since the chunk is unreachable rather than gone', () => {
    expect(decideChunkRecovery({ error: chunkError(), lastReloadAt: 0, now, reloading: false, online: false })).toBe('fail')
  })

  it('fails on errors that are not chunk-load errors, even mid-reload', () => {
    expect(decideChunkRecovery({ error: new Error('boom'), lastReloadAt: 0, now, reloading: false })).toBe('fail')
    expect(decideChunkRecovery({ error: new Error('boom'), lastReloadAt: 0, now, reloading: true })).toBe('fail')
  })
})

describe('recoverFromStaleBuild', () => {
  it('starts one reload and then waits on it for later failures', () => {
    const env = fakeEnv()
    expect(recoverFromStaleBuild(chunkError(), env)).toBe(true)
    expect(recoverFromStaleBuild(chunkError(), env)).toBe(true)
    expect(env.reload).toHaveBeenCalledTimes(1)
    expect(env.write).toHaveBeenCalledTimes(1)
  })

  it('returns false after a recent reload so the error screen shows', () => {
    const env = fakeEnv({ stored: String(1_000_000 - 1_000) })
    expect(recoverFromStaleBuild(chunkError(), env)).toBe(false)
    expect(env.reload).not.toHaveBeenCalled()
  })

  it('treats unreadable storage as no previous reload', () => {
    const env = fakeEnv()
    env.read = () => null
    expect(recoverFromStaleBuild(chunkError(), env)).toBe(true)
    expect(env.reload).toHaveBeenCalledTimes(1)
  })
})

describe('installStaleBuildRecovery', () => {
  it('reloads once on a vite:preloadError event', () => {
    const env = fakeEnv()
    const target = new EventTarget()
    installStaleBuildRecovery(target, env)
    const fire = () => {
      const event = new Event('vite:preloadError', { cancelable: true })
      event.payload = new Error('Unable to preload CSS for /assets/PartyLobby-abc.css')
      target.dispatchEvent(event)
      return event
    }
    expect(fire().defaultPrevented).toBe(false)
    fire()
    expect(env.reload).toHaveBeenCalledTimes(1)
  })

  it('does not reload on a vite:preloadError while offline', () => {
    const env = fakeEnv()
    env.online = false
    const target = new EventTarget()
    installStaleBuildRecovery(target, env)
    const event = new Event('vite:preloadError', { cancelable: true })
    event.payload = new TypeError('Failed to fetch dynamically imported module: /assets/musicEngine-abc.js')
    target.dispatchEvent(event)
    expect(env.reload).not.toHaveBeenCalled()
  })
})

describe('importWithRetry', () => {
  it('resolves with the module when the import succeeds', async () => {
    const env = fakeEnv()
    const mod = { default: 'Page' }
    await expect(importWithRetry(() => Promise.resolve(mod), env)).resolves.toBe(mod)
    expect(env.reload).not.toHaveBeenCalled()
  })

  it('reloads once on a chunk error and never settles', async () => {
    const env = fakeEnv()
    const result = importWithRetry(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module: /a.js')), env)
    expect(await pending(result)).toBe('pending')
    expect(env.reload).toHaveBeenCalledTimes(1)
    expect(env.write).toHaveBeenCalledWith(String(1_000_000))
  })

  it('rethrows a chunk error when a reload already happened inside the window', async () => {
    const env = fakeEnv({ stored: String(1_000_000 - RELOAD_WINDOW_MS + 1) })
    const err = new TypeError('Failed to fetch dynamically imported module: /a.js')
    await expect(importWithRetry(() => Promise.reject(err), env)).rejects.toBe(err)
    expect(env.reload).not.toHaveBeenCalled()
  })

  it('reloads again once the window has passed', async () => {
    const env = fakeEnv({ stored: String(1_000_000 - RELOAD_WINDOW_MS) })
    const result = importWithRetry(() => Promise.reject(new TypeError('Importing a module script failed.')), env)
    expect(await pending(result)).toBe('pending')
    expect(env.reload).toHaveBeenCalledTimes(1)
  })

  it('waits instead of rethrowing when a reload is already under way', async () => {
    const env = fakeEnv({ stored: String(1_000_000) })
    env.reloading = true
    const result = importWithRetry(() => Promise.reject(new TypeError('Importing a module script failed.')), env)
    expect(await pending(result)).toBe('pending')
    expect(env.reload).not.toHaveBeenCalled()
  })

  it('rethrows non-chunk errors without reloading', async () => {
    const env = fakeEnv()
    const err = new SyntaxError('Unexpected token')
    await expect(importWithRetry(() => Promise.reject(err), env)).rejects.toBe(err)
    expect(env.reload).not.toHaveBeenCalled()
  })
})

describe('lazyWithRetry', () => {
  it('returns a React lazy component without calling the importer', () => {
    const importer = vi.fn(() => Promise.resolve({ default: () => null }))
    const Lazy = lazyWithRetry(importer)
    expect(Lazy.$$typeof).toBe(Symbol.for('react.lazy'))
    expect(importer).not.toHaveBeenCalled()
  })
})

describe('fresh-build reload URL', () => {
  it('adds the parameter and keeps path, query and hash', () => {
    expect(freshBuildUrl('https://x.app/game/AB12?v=1#top', 5)).toBe('https://x.app/game/AB12?v=1&fresh-build=5#top')
    expect(freshBuildUrl('https://x.app/one-phone', 5)).toBe('https://x.app/one-phone?fresh-build=5')
  })

  it('strips it back to the original path', () => {
    expect(withoutFreshParam('https://x.app/game/AB12?v=1&fresh-build=5#top')).toBe('/game/AB12?v=1#top')
    expect(withoutFreshParam('https://x.app/one-phone?fresh-build=5')).toBe('/one-phone')
  })

  it('returns null when the URL has no fresh-build parameter', () => {
    expect(withoutFreshParam('https://x.app/one-phone?v=1')).toBeNull()
  })

  it('matches the service worker denylist entry in vite.config.js', () => {
    // Read the real config, so removing the entry or renaming FRESH_PARAM fails here.
    const config = readFileSync(new URL('../../vite.config.js', import.meta.url), 'utf8')
    const entry = config.match(/navigateFallbackDenylist: \[(.*)\]/)?.[1] ?? ''
    expect(entry).toContain(`/[?&]${FRESH_PARAM}=/`)
    const url = new URL(freshBuildUrl('https://x.app/one-phone?v=1', 5))
    expect(new RegExp(`[?&]${FRESH_PARAM}=`).test(url.pathname + url.search)).toBe(true)
  })
})
