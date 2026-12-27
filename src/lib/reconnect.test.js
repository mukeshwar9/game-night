import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fb = vi.hoisted(() => ({ emit: null, off: vi.fn(), goOffline: vi.fn(), goOnline: vi.fn() }))
vi.mock('firebase/database', () => ({
  ref: () => ({}), goOffline: fb.goOffline, goOnline: fb.goOnline,
  onValue: (_ref, cb) => { fb.emit = v => cb({ val: () => v }); return fb.off },
}))
import { CHECK_MS, watchReconnect } from './reconnect'

// Intent: a room catches up as soon as the signal is back, without waiting out Firebase's retry delay.
describe('watchReconnect', () => {
  let up, reachable, stop
  const wait = n => vi.advanceTimersByTimeAsync(CHECK_MS * n)
  beforeEach(() => {
    vi.useFakeTimers(); vi.stubGlobal('document', { hidden: false })
    fb.goOffline.mockClear(); fb.goOnline.mockClear()
    up = false; reachable = vi.fn(async () => up); stop = watchReconnect({}, reachable)
  })
  afterEach(() => { stop(); vi.useRealTimers(); vi.unstubAllGlobals() })

  it('restarts the connection once, on the first answer after the server was out of reach', async () => {
    fb.emit(true); fb.emit(false)
    await wait(3); expect(fb.goOnline).not.toHaveBeenCalled()
    up = true; await wait(1); expect(fb.goOffline).toHaveBeenCalledTimes(1); expect(fb.goOnline).toHaveBeenCalledTimes(1)
    await wait(5); expect(fb.goOnline).toHaveBeenCalledTimes(1)
  })
  it('never interrupts a connection being made on a network that answers', async () => {
    up = true; fb.emit(true); fb.emit(false); await wait(5)
    expect(fb.goOffline).not.toHaveBeenCalled()
  })
  it('asks nothing while connected, before the first connection, or on a hidden page', async () => {
    fb.emit(false); await wait(3); fb.emit(true); await wait(3)
    document.hidden = true; fb.emit(false); await wait(3)
    expect(reachable).not.toHaveBeenCalled()
  })
  it('stops asking once connected again', async () => {
    fb.emit(true); fb.emit(false); await wait(2); fb.emit(true); reachable.mockClear(); await wait(3)
    expect(reachable).not.toHaveBeenCalled()
  })
})
