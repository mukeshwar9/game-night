import { describe, expect, it } from 'vitest'
import { FLAKE, PRESENT, SNOWMAN, STOCKING, TREE, artSize, pixelRuns } from './pixelArt'

describe('pixelRuns', () => {
  it('merges neighbours of one character into a rect and skips empties', () => {
    expect(pixelRuns(['..aab', 'c...'])).toEqual([
      { x: 2, y: 0, w: 2, ch: 'a' },
      { x: 4, y: 0, w: 1, ch: 'b' },
      { x: 0, y: 1, w: 1, ch: 'c' },
    ])
  })

  it('draws nothing for blank art', () => {
    expect(pixelRuns([])).toEqual([])
    expect(pixelRuns(['....', '    '])).toEqual([])
  })
})

describe('Christmas art', () => {
  it('has rectangular grids drawn only with letters the scene colours', () => {
    const known = { STOCKING: 'csltw', TREE: 'ygdrbt', PRESENT: 'yr', SNOWMAN: 'hwkor', FLAKE: 'c' }
    for (const [name, rows] of Object.entries({ STOCKING, TREE, PRESENT, SNOWMAN, FLAKE })) {
      const { w } = artSize(rows)
      for (const r of rows) expect(r.length, `${name} row width`).toBe(w)
      for (const { ch } of pixelRuns(rows)) expect(known[name], `${name} letter ${ch}`).toContain(ch)
    }
  })
})
