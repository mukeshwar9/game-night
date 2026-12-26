import { describe, it, expect, vi } from 'vitest'
import { fetchServerNow } from './useServerClock'

// Stands in for Firebase's `.info/serverTimeOffset`, which answers inside the
// onValue call itself: seen on the emulators, where opening a public room waited
// out the whole timeout.
vi.mock('../lib/firebase', () => ({ db: {} }))
vi.mock('firebase/database', () => ({
  ref: () => ({}),
  onValue: (_ref, next) => {
    next({ val: () => 5000 })
    return () => {}
  },
}))

// Intent (speed hunt): an answer that is already there is used, not waited out.
describe('fetchServerNow', () => {
  it('applies an offset that is answered at once', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(1_000_000)
    // The clock never advances, so only the answer itself can settle the read.
    await expect(fetchServerNow()).resolves.toBe(1_005_000)
    vi.useRealTimers()
  })
})
