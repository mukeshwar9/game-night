// Shaped endless boards, in their own file so they get their own core
// (see arrowsLevelsLogic.endless.test.js).
import { describe, it, expect } from 'vitest'
import { voidSet } from './arrowsLogic'
import { needsCamera } from './arrowsCameraLogic'
import { ARROWS_SHAPES, maskCells, maskConnected, shapeMask } from './arrowsShapes'
import { endlessLevel, endlessShapeDims, ARROWS_ENDLESS_MAX_COLS, ARROWS_ENDLESS_MAX_ROWS } from './arrowsLevelsLogic'

describe('shaped endless boards', { timeout: 60000 }, () => {
  const SEEDS = 40
  const memo = {}
  const boards = (tier) => (memo[tier] ??= Array.from({ length: SEEDS }, (_, i) => endlessLevel((i + 1) * 40503, tier)))

  it('shape choice mixes rectangles with outlines', () => {
    for (const tier of ['easy', 'medium', 'hard']) {
      const a = boards(tier)
      const shaped = a.filter((l) => l.mask).length
      expect(shaped, `${tier} shaped`).toBeGreaterThan(0)
      expect(shaped, `${tier} rectangles`).toBeLessThan(SEEDS)
    }
  })

  it('a shaped board is one connected outline with no arrow, ring or fixture on a void', () => {
    for (const tier of ['easy', 'medium', 'hard']) {
      for (const level of boards(tier).filter((l) => l.mask)) {
        expect(maskConnected(level.mask)).toBe(true)
        expect(level.mask).toHaveLength(level.rows)
        const voids = voidSet(level)
        const onVoid = (x, y) => voids.has(y * level.cols + x)
        for (const a of level.arrows) for (const [x, y] of a.cells) expect(onVoid(x, y)).toBe(false)
        for (const m of level.mirrors ?? []) expect(onVoid(m.x, m.y)).toBe(false)
        for (const c of level.crates ?? []) expect(onVoid(c.x, c.y)).toBe(false)
        for (const p of level.portals ?? []) { expect(onVoid(...p.a)).toBe(false); expect(onVoid(...p.b)).toBe(false) }
        expect(ARROWS_SHAPES).toContain(level.shape)
      }
    }
  })

  it('bigger boards carry more arrows, and every tier climbs', () => {
    const avg = (list) => list.reduce((n, l) => n + l.arrows.length, 0) / list.length
    expect(avg(boards('medium'))).toBeGreaterThan(avg(boards('easy')))
    expect(avg(boards('hard'))).toBeGreaterThan(avg(boards('medium')))
    // Hard boards (up to 20 × 28) carry far more than the 10 × 13 campaign boards.
    expect(avg(boards('hard'))).toBeGreaterThanOrEqual(55)
  })

  it('only easy rectangles fit without a camera; everything else drags and zooms, up to 20 × 28', () => {
    expect(boards('easy').filter((l) => !l.mask).every((l) => !needsCamera(l))).toBe(true)
    expect(boards('easy').filter((l) => l.mask).every(needsCamera)).toBe(true)
    for (const tier of ['medium', 'hard']) expect(boards(tier).every(needsCamera)).toBe(true)
    for (const tier of ['easy', 'medium', 'hard']) {
      for (const level of boards(tier)) expect(level.cols <= ARROWS_ENDLESS_MAX_COLS && level.rows <= ARROWS_ENDLESS_MAX_ROWS).toBe(true)
    }
    expect(boards('hard').some((l) => l.cols === 20 && l.rows === 28)).toBe(true)
  })

  it('endlessShapeDims finds a grid with enough playable cells for every shape', () => {
    for (const shape of ARROWS_SHAPES) {
      for (const cells of [120, 240, 400]) {
        const { cols, rows } = endlessShapeDims(shape, cells)
        const mask = shapeMask(shape, cols, rows)
        expect(maskConnected(mask), `${shape} ${cols}x${rows}`).toBe(true)
        if (cols < ARROWS_ENDLESS_MAX_COLS) expect(maskCells(mask), `${shape} ${cells}`).toBeGreaterThanOrEqual(cells)
      }
    }
  })
})
