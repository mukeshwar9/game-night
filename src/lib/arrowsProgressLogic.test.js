import { describe, expect, it } from 'vitest'
import { blankProgress, chapterCleared, recordLevelResult } from './arrowsProgressLogic.js'

describe('chapterCleared', () => {
  const ch = { from: 1, to: 10 }
  it('counts boards cleared with any stars, so a 1-star clear counts', () => {
    let p = blankProgress()
    expect(chapterCleared(p, ch)).toBe(0)
    p = recordLevelResult(p, 1, 3)
    p = recordLevelResult(p, 2, 1)
    expect(chapterCleared(p, ch)).toBe(2)
    // Only this chapter's boards.
    p = recordLevelResult(p, 11, 3)
    expect(chapterCleared(p, ch)).toBe(2)
  })
})
