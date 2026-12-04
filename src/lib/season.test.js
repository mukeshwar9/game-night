import { describe, expect, it } from 'vitest'
import { CHRISTMAS, inSeason, seasonYear } from './season'

const d = (y, m, day) => new Date(y, m - 1, day, 12)

describe('inSeason', () => {
  it('is always on without a season', () => {
    expect(inSeason(null, d(2026, 6, 1))).toBe(true)
    expect(inSeason(undefined, d(2026, 6, 1))).toBe(true)
  })

  it('covers Christmas from 1 Dec to 6 Jan, inclusive, across New Year', () => {
    expect(inSeason(CHRISTMAS, d(2026, 11, 30))).toBe(false)
    expect(inSeason(CHRISTMAS, d(2026, 12, 1))).toBe(true)
    expect(inSeason(CHRISTMAS, d(2026, 12, 25))).toBe(true)
    expect(inSeason(CHRISTMAS, d(2026, 12, 31))).toBe(true)
    expect(inSeason(CHRISTMAS, d(2027, 1, 1))).toBe(true)
    expect(inSeason(CHRISTMAS, d(2027, 1, 6))).toBe(true)
    expect(inSeason(CHRISTMAS, d(2027, 1, 7))).toBe(false)
    expect(inSeason(CHRISTMAS, d(2027, 7, 4))).toBe(false)
  })

  it('handles a window inside one calendar year', () => {
    const halloween = { from: '10-01', to: '11-02' }
    expect(inSeason(halloween, d(2026, 10, 31))).toBe(true)
    expect(inSeason(halloween, d(2026, 11, 3))).toBe(false)
    expect(inSeason(halloween, d(2026, 9, 30))).toBe(false)
  })
})

describe('seasonYear', () => {
  it('keeps early January in the season that opened the December before', () => {
    expect(seasonYear(CHRISTMAS, d(2026, 12, 4))).toBe(2026)
    expect(seasonYear(CHRISTMAS, d(2027, 1, 5))).toBe(2026)
  })
})
