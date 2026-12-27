import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const sentryCapacitor = { init: vi.fn() }
const sentryReact = {
  init: vi.fn(), captureException: vi.fn(), setUser: vi.fn(), browserTracingIntegration: vi.fn(() => ({ name: 'tracing' })),
}
const sentryBrowser = {
  init: vi.fn(), captureException: vi.fn(), setUser: vi.fn(), browserTracingIntegration: vi.fn(() => ({ name: 'tracing' })),
}
const platform = { nativePlatform: null }
vi.mock('@sentry/capacitor', () => sentryCapacitor)
vi.mock('@sentry/react', () => sentryReact)
vi.mock('@sentry/browser', () => sentryBrowser)
vi.mock('./platform', () => platform)

async function load(dsn) {
  vi.resetModules()
  vi.stubEnv('VITE_SENTRY_DSN', dsn)
  vi.stubEnv('VITE_SENTRY_RELEASE', 'abc123')
  return import('./monitoring')
}
// The SDK is imported lazily, and how long that takes depends on the machine:
// wait for the imports themselves.
const settle = () => vi.dynamicImportSettled()

// Node test environment: a minimal in-memory localStorage, and a window whose
// page is still loading so the web SDK waits for start-up to finish.
function memoryStorage() {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)) }, removeItem: k => { m.delete(k) }, clear: () => m.clear() }
}
function pageWindow() {
  const listeners = new Map()
  return {
    document: { readyState: 'loading' },
    addEventListener: (type, fn) => { listeners.set(type, [...(listeners.get(type) || []), fn]) },
    removeEventListener: (type, fn) => { listeners.set(type, (listeners.get(type) || []).filter(f => f !== fn)) },
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: id => clearTimeout(id),
    fire: type => (listeners.get(type) || []).forEach(fn => fn()),
  }
}

let win
beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  win = pageWindow()
  vi.stubGlobal('window', win)
  platform.nativePlatform = null
  sentryCapacitor.init.mockClear()
  for (const sdk of [sentryReact, sentryBrowser]) Object.values(sdk).forEach(f => f.mockClear?.())
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('without a DSN', () => {
  it('is a no-op', async () => {
    const m = await load('')
    m.initMonitoring()
    m.captureError(new Error('x'), { kind: 'boundary' })
    m.setMonitoringUser('u1')
    win.fire('pointerdown')
    await settle()
    expect(sentryCapacitor.init).not.toHaveBeenCalled()
    expect(sentryBrowser.init).not.toHaveBeenCalled()
    expect(sentryReact.captureException).not.toHaveBeenCalled()
    expect(m.monitoringConfigured).toBe(false)
  })
})

describe('on the web', () => {
  it('waits for start-up, then initialises plain @sentry/browser with release and environment', async () => {
    const m = await load('https://k@o1.ingest.sentry.io/1')
    m.initMonitoring()
    m.initMonitoring()
    m.setMonitoringUser('u1')
    await settle()
    expect(sentryBrowser.init).not.toHaveBeenCalled()
    win.fire('pointerdown')
    await settle()
    expect(sentryBrowser.init).toHaveBeenCalledTimes(1)
    expect(sentryCapacitor.init).not.toHaveBeenCalled()
    expect(sentryReact.init).not.toHaveBeenCalled()
    const [options] = sentryBrowser.init.mock.calls[0]
    expect(options).toMatchObject({ dsn: 'https://k@o1.ingest.sentry.io/1', release: 'abc123', environment: 'web', sendDefaultPii: false, tracesSampleRate: 0.1 })
    expect(options.integrations).toEqual([{ name: 'tracing' }])
    expect(options.tracePropagationTargets).toEqual([])
    expect(options.beforeSend({ user: { id: 'u1', email: 'a@b.c' } }).user).toEqual({ id: 'u1' })
    expect(sentryBrowser.setUser).toHaveBeenCalledWith({ id: 'u1' })
  })

  it('loads at once for an error thrown before start-up ends, and sends it', async () => {
    const m = await load('https://k@o1.ingest.sentry.io/1')
    m.initMonitoring()
    m.captureError(new Error('early'), { kind: 'error' })
    await settle()
    expect(sentryBrowser.init).toHaveBeenCalledTimes(1)
    expect(sentryBrowser.captureException).toHaveBeenCalledWith(new Error('early'), { tags: { kind: 'error' } })
  })

  it('does not load the SDK early for known noise', async () => {
    const m = await load('https://k@o1.ingest.sentry.io/1')
    m.initMonitoring()
    m.captureError(new Error('ResizeObserver loop completed with undelivered notifications.'), { kind: 'error' })
    await settle()
    expect(sentryBrowser.init).not.toHaveBeenCalled()
  })

  it('still sends a real early error after a burst of known noise', async () => {
    const m = await load('https://k@o1.ingest.sentry.io/1')
    m.initMonitoring()
    for (let i = 0; i < 25; i++) m.captureError(new Error('ResizeObserver loop limit exceeded'), { kind: 'error' })
    m.captureError(new TypeError('real'), { kind: 'error' })
    await settle()
    expect(sentryBrowser.init).toHaveBeenCalledTimes(1)
    expect(sentryBrowser.captureException).toHaveBeenCalledTimes(1)
    expect(sentryBrowser.captureException).toHaveBeenCalledWith(new TypeError('real'), { tags: { kind: 'error' } })
  })

  it('sends queued boundary errors with their component stack, boundary errors always', async () => {
    const m = await load('https://k@o1.ingest.sentry.io/1')
    m.initMonitoring()
    m.captureError(new Error('crash'), { kind: 'boundary', componentStack: '\n at App', gameType: 'pong' })
    await settle()
    expect(sentryBrowser.captureException).toHaveBeenCalledWith(expect.any(Error), {
      tags: { kind: 'boundary', game: 'pong' },
      contexts: { react: { componentStack: '\n at App' } },
    })
    m.captureError(new Error('crash 2'), { kind: 'boundary' })
    expect(sentryBrowser.captureException).toHaveBeenCalledTimes(2)
  })

  it('leaves window errors to the SDK once it is up (no double report)', async () => {
    const m = await load('https://k@o1.ingest.sentry.io/1')
    m.initMonitoring()
    win.fire('keydown')
    await settle()
    expect(sentryBrowser.init).toHaveBeenCalledTimes(1)
    m.captureError(new Error('late'), { kind: 'error' })
    expect(sentryBrowser.captureException).not.toHaveBeenCalled()
  })

  it('does not start for an opted-out visitor, and starts when they opt back in', async () => {
    localStorage.setItem('gn-analytics', '0')
    const m = await load('https://k@o1.ingest.sentry.io/1')
    m.initMonitoring()
    m.captureError(new Error('ignored'), { kind: 'error' })
    win.fire('pointerdown')
    await settle()
    expect(sentryBrowser.init).not.toHaveBeenCalled()
    localStorage.removeItem('gn-analytics')
    m.setMonitoringOptOut(false)
    win.fire('pointerdown')
    await settle()
    expect(sentryBrowser.init).toHaveBeenCalledTimes(1)
    expect(sentryBrowser.captureException).not.toHaveBeenCalled()
  })

  it('does not start under Do Not Track', async () => {
    vi.stubGlobal('navigator', { doNotTrack: '1' })
    const m = await load('https://k@o1.ingest.sentry.io/1')
    m.initMonitoring()
    m.captureError(new Error('x'), { kind: 'error' })
    win.fire('pointerdown')
    await settle()
    expect(sentryBrowser.init).not.toHaveBeenCalled()
  })
})

describe('in the iOS / Android shell', () => {
  it.each(['android', 'ios'])('%s: starts the Capacitor SDK on the React SDK at boot, as before', async (os) => {
    platform.nativePlatform = os
    const m = await load('https://k@o1.ingest.sentry.io/1')
    m.initMonitoring()
    m.captureError(new Error('early'), { kind: 'boundary' })
    await settle()
    expect(sentryCapacitor.init).toHaveBeenCalledTimes(1)
    const [options, sibling] = sentryCapacitor.init.mock.calls[0]
    expect(sibling).toBe(sentryReact.init)
    expect(options).toMatchObject({ dsn: 'https://k@o1.ingest.sentry.io/1', release: 'abc123', environment: os, sendDefaultPii: false, tracesSampleRate: 0.1 })
    expect(options.integrations).toEqual([{ name: 'tracing' }])
    expect(sentryReact.browserTracingIntegration).toHaveBeenCalled()
    expect(sentryReact.captureException).toHaveBeenCalledWith(expect.any(Error), { tags: { kind: 'boundary' } })
    expect(sentryBrowser.init).not.toHaveBeenCalled()
  })
})
