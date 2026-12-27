// Intent (10x win hunt): a filled SKETCH drawing is drawn as few shapes, and it
// covers exactly the cells the bucket stored.
import { describe, expect, it } from 'vitest'
import { fillRunsPath } from './sketchFillPath'

describe('fillRunsPath', () => {
  it('joins neighbouring cells of a row and splits at a gap', () => {
    // Flood order as stored: (1,0), (2,0), (0,0), then (4,0), then (1,1).
    expect(fillRunsPath([1, 0, 2, 0, 0, 0, 4, 0, 1, 1], 4))
      .toBe('M0 0h12v4h-12zM16 0h4v4h-4zM4 4h4v4h-4z')
  })

  it('draws nothing for an empty fill', () => {
    expect(fillRunsPath([], 4)).toBe('')
  })
})
