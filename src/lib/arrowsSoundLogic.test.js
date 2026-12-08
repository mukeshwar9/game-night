import { describe, expect, it } from 'vitest'
import { ARROWS_PENTATONIC, clearCue, melodicNote } from './arrowsSoundLogic'

describe('melodicNote', () => {
  it('starts on the root and ascends through the scale', () => {
    expect(melodicNote(0)).toBe(523)
    const first = Array.from({ length: 10 }, (_, i) => melodicNote(i))
    expect(first).toEqual(ARROWS_PENTATONIC)
  })
  it('turns around without repeating the top note', () => {
    expect(melodicNote(9)).toBe(1760)
    expect(melodicNote(10)).toBe(1568)
    expect(melodicNote(17)).toBe(587)
  })
  it('repeats with period 18', () => {
    for (let i = 0; i < 40; i += 1) expect(melodicNote(i + 18)).toBe(melodicNote(i))
    expect(melodicNote(18)).toBe(523)
  })
  it('never leaves the scale', () => {
    for (let i = 0; i < 200; i += 1) expect(ARROWS_PENTATONIC).toContain(melodicNote(i))
  })
  it('treats negative and NaN streaks as 0', () => {
    expect(melodicNote(-5)).toBe(523)
    expect(melodicNote(NaN)).toBe(523)
    expect(melodicNote(undefined)).toBe(523)
  })
})

describe('clearCue', () => {
  it('is the melodic note, with a harmony on every fifth clear', () => {
    expect(clearCue(0)).toEqual({ freq: 523, harmony: 0 })
    expect(clearCue(3).harmony).toBe(0)
    const fifth = clearCue(4)
    expect(fifth.freq).toBe(melodicNote(4))
    expect(fifth.harmony).toBe(Math.round(melodicNote(4) * 1.5))
    expect(clearCue(9).harmony).toBeGreaterThan(0)
  })
})
