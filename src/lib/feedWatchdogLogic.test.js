import { describe, it, expect } from 'vitest'
import { nextStrikes, shouldReload, WATCHDOG_RELOAD_GAP_MS } from './feedWatchdogLogic'

describe('nextStrikes', () => {
  it('counts polls where the server disagrees with the rendered game', () => {
    expect(nextStrikes(0, 'sidekick', 'chopchop')).toBe(1)
    expect(nextStrikes(1, 'sidekick', 'chopchop')).toBe(2)
  })
  it('resets when they agree', () => {
    expect(nextStrikes(1, 'chopchop', 'chopchop')).toBe(0)
  })
  it('treats an unknown server answer (offline, denied, missing room) as no evidence', () => {
    expect(nextStrikes(1, 'sidekick', null)).toBe(0)
    expect(nextStrikes(1, 'sidekick', undefined)).toBe(0)
    expect(nextStrikes(1, 'sidekick', { error: 'x' })).toBe(0)
    expect(nextStrikes(1, null, 'chopchop')).toBe(0)
  })
})

describe('shouldReload', () => {
  it('needs two disagreeing polls in a row', () => {
    expect(shouldReload(1, null, 1000)).toBe(false)
    expect(shouldReload(2, null, 1000)).toBe(true)
  })
  it('does not loop: one reload per window', () => {
    expect(shouldReload(2, 1000, 1000 + WATCHDOG_RELOAD_GAP_MS - 1)).toBe(false)
    expect(shouldReload(2, 1000, 1000 + WATCHDOG_RELOAD_GAP_MS)).toBe(true)
  })
})
