// The endless solver sweep, in its own file so it gets its own core
// (see arrowsLevelsLogic.endless.test.js).
import { describe, it, expect } from 'vitest'
import { applyArrowTap, solveArrows, ARROWS_ENDLESS_SPECS } from './arrowsLogic'
import { endlessLevel, ARROWS_ENDLESS_MAX_COLS, ARROWS_ENDLESS_MAX_ROWS } from './arrowsLevelsLogic'

describe('endless boards', { timeout: 120000 }, () => {
  it('a solver sweep: 50 seeds per tier, up to 20 × 28, all solvable, every tap in the solver order clears, fast to build', () => {
    const budget = { easy: 120, medium: 200, hard: 500 }
    for (const tier of ['easy', 'medium', 'hard']) {
      let ms = 0
      for (let s = 1; s <= 50; s += 1) {
        const t0 = performance.now()
        const level = endlessLevel(s * 7919, tier)
        ms += performance.now() - t0
        const st = solveArrows(level)
        expect(st.solvable, `${tier} seed ${level.seed}`).toBe(true)
        let gone = Array(level.arrows.length).fill(false)
        for (const i of st.order) {
          const r = applyArrowTap(level, gone, 3, i)
          expect(r.result, `${tier} seed ${level.seed} arrow ${i}`).toBe('cleared')
          gone = r.gone
        }
        expect(level.cols <= ARROWS_ENDLESS_MAX_COLS && level.rows <= ARROWS_ENDLESS_MAX_ROWS).toBe(true)
      }
      // Average build time per board (generous: CI machines are slow).
      expect(ms / 50, `${tier} ms per board`).toBeLessThan(budget[tier])
    }
    expect(ARROWS_ENDLESS_SPECS.hard).toMatchObject({ cols: 20, rows: 28 })
  })
})
