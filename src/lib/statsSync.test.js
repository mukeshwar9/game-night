import { describe, it, expect, vi } from 'vitest'
import { mergeStats, syncStatsOnBoot } from './statsSync'

const get = vi.hoisted(() => vi.fn())
vi.mock('firebase/database', () => ({ ref: (_db, path) => path, get, set: vi.fn() }))
vi.mock('./firebase', () => ({ db: {} }))
vi.mock('./auth', () => ({ getUid: () => 'u1' }))
vi.mock('./playerCache', () => ({ cacheBelongsTo: () => true }))
vi.mock('./profile', () => ({ getStats: () => null, setStats: vi.fn(), getMatches: () => [], setMatches: vi.fn() }))

describe('mergeStats', () => {
  it('uploads local when remote is absent', () => {
    const local = { games: 3 }
    expect(mergeStats(local, null)).toEqual({ stats: local, action: 'upload' })
  })

  it('is a no-op when both sides are absent', () => {
    expect(mergeStats(null, null)).toEqual({ stats: null, action: 'none' })
  })

  it('pulls remote when local is absent', () => {
    const remote = { games: 5 }
    expect(mergeStats(null, remote)).toEqual({ stats: remote, action: 'pull' })
  })

  it('pulls remote when remote has strictly more games', () => {
    const local = { games: 2 }
    const remote = { games: 7 }
    expect(mergeStats(local, remote)).toEqual({ stats: remote, action: 'pull' })
  })

  it('uploads local when local has strictly more games', () => {
    const local = { games: 9 }
    const remote = { games: 4 }
    expect(mergeStats(local, remote)).toEqual({ stats: local, action: 'upload' })
  })

  it('is a no-op when game counts are equal (never decreases either side)', () => {
    const local = { games: 4 }
    const remote = { games: 4 }
    expect(mergeStats(local, remote)).toEqual({ stats: local, action: 'none' })
  })
})

describe('syncStatsOnBoot', () => {
  // players wait on two database round trips at boot; cost and speed audit
  it('issues both reads before either resolves', async () => {
    const pending = []
    get.mockImplementation(() => new Promise(resolve => pending.push(resolve)))
    const done = syncStatsOnBoot()
    expect(get.mock.calls).toEqual([['users/u1/stats'], ['users/u1/matches']])
    const empty = { exists: () => false }
    pending.forEach(resolve => resolve(empty))
    await done
  })
})
