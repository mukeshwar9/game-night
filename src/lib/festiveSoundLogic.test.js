import { describe, expect, it } from 'vitest'
import { FESTIVE_THEME, festiveSwitchOffered, resolveFestiveSound } from './festiveSoundLogic'

const day = (y, m, d) => new Date(y, m - 1, d, 12)
const IN = day(2026, 12, 25)
const OUT = day(2027, 3, 1)

describe('resolveFestiveSound', () => {
  it('is on by default only with the Christmas theme, in season', () => {
    expect(resolveFestiveSound({ stored: null, theme: FESTIVE_THEME, date: IN })).toBe(true)
    expect(resolveFestiveSound({ stored: null, theme: 'matcha', date: IN })).toBe(false)
  })

  it('lets a player keep the theme with today\'s sounds, or the reverse', () => {
    expect(resolveFestiveSound({ stored: 'off', theme: FESTIVE_THEME, date: IN })).toBe(false)
    expect(resolveFestiveSound({ stored: 'on', theme: 'matcha', date: IN })).toBe(true)
  })

  it('stops by itself out of season, whatever the switch says', () => {
    expect(resolveFestiveSound({ stored: 'on', theme: FESTIVE_THEME, date: OUT })).toBe(false)
    expect(resolveFestiveSound({ stored: null, theme: FESTIVE_THEME, date: day(2027, 1, 7) })).toBe(false)
    expect(resolveFestiveSound({ stored: 'on', theme: 'matcha', date: day(2027, 1, 6) })).toBe(true)
  })

  it('is off when the build flag is off', () => {
    expect(resolveFestiveSound({ stored: 'on', theme: FESTIVE_THEME, date: IN, enabled: false })).toBe(false)
  })
})

describe('festiveSwitchOffered', () => {
  it('shows the Settings switch only while Christmas is on', () => {
    expect(festiveSwitchOffered(IN)).toBe(true)
    expect(festiveSwitchOffered(OUT)).toBe(false)
    expect(festiveSwitchOffered(IN, false)).toBe(false)
  })
})
