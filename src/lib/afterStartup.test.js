import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { FALLBACK_MS, IDLE_TIMEOUT_MS, afterStartup } from './afterStartup'

// A window stand-in: real (fake-timer) timeouts, event listeners we can fire.
function fakeWindow({ readyState = 'loading', idle = true } = {}) {
  const listeners = new Map()
  const win = {
    document: { readyState },
    addEventListener: vi.fn((type, fn) => { listeners.set(type, [...(listeners.get(type) || []), fn]) }),
    removeEventListener: vi.fn((type, fn) => { listeners.set(type, (listeners.get(type) || []).filter(f => f !== fn)) }),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: id => clearTimeout(id),
    requestIdleCallback: idle ? vi.fn((fn, opts) => setTimeout(fn, Math.min(50, opts.timeout))) : undefined,
    fire: type => (listeners.get(type) || []).forEach(fn => fn()),
    count: () => [...listeners.values()].reduce((n, l) => n + l.length, 0),
  }
  return win
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('afterStartup', () => {
  it('waits for the load event, then the fallback delay, then an idle moment', () => {
    const win = fakeWindow()
    const fn = vi.fn()
    afterStartup(fn, { win })
    vi.advanceTimersByTime(FALLBACK_MS * 2)
    expect(fn).not.toHaveBeenCalled()
    win.fire('load')
    vi.advanceTimersByTime(FALLBACK_MS - 1)
    expect(fn).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(win.requestIdleCallback).toHaveBeenCalledWith(expect.any(Function), { timeout: IDLE_TIMEOUT_MS })
    vi.advanceTimersByTime(50)
    expect(fn).toHaveBeenCalledTimes(1)
    expect(win.count()).toBe(0)
  })

  it('counts from now when the page has already loaded', () => {
    const win = fakeWindow({ readyState: 'complete' })
    const fn = vi.fn()
    afterStartup(fn, { win, fallbackMs: 100 })
    vi.advanceTimersByTime(150)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('starts on the first tap or key press, once', () => {
    const win = fakeWindow()
    const fn = vi.fn()
    afterStartup(fn, { win })
    win.fire('pointerdown')
    win.fire('keydown')
    vi.advanceTimersByTime(50)
    expect(fn).toHaveBeenCalledTimes(1)
    win.fire('load')
    vi.advanceTimersByTime(FALLBACK_MS * 2)
    expect(fn).toHaveBeenCalledTimes(1)
    expect(win.count()).toBe(0)
  })

  it('uses a timeout where there is no requestIdleCallback (Safari)', () => {
    const win = fakeWindow({ readyState: 'complete', idle: false })
    const fn = vi.fn()
    afterStartup(fn, { win })
    win.fire('touchstart')
    vi.advanceTimersByTime(0)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('returns a run-now switch that still runs it only once', () => {
    const win = fakeWindow()
    const fn = vi.fn()
    const runNow = afterStartup(fn, { win })
    runNow()
    runNow()
    expect(fn).toHaveBeenCalledTimes(1)
    expect(win.count()).toBe(0)
    win.fire('load')
    vi.advanceTimersByTime(FALLBACK_MS * 2)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('without a window, only the run-now switch runs it', () => {
    const fn = vi.fn()
    const runNow = afterStartup(fn, { win: null })
    vi.advanceTimersByTime(FALLBACK_MS * 2)
    expect(fn).not.toHaveBeenCalled()
    runNow()
    expect(fn).toHaveBeenCalledTimes(1)
  })
})
