import { describe, expect, it } from 'vitest'
import { pickMancalaPit } from './mancalaBot'
import { applyMancalaMove, INITIAL_PITS, legalPits } from './mancalaLogic'

// Pits 0-5 are X's, 6 is X's store, 7-12 are O's, 13 is O's store.
const board = (spec) => { const p = Array(14).fill(0); for (const [i, n] of Object.entries(spec)) p[Number(i)] = n; return p }

describe('pickMancalaPit', () => {
  it('returns null with no legal pit, and always a legal pit otherwise', () => {
    expect(pickMancalaPit(board({ 0: 3 }), 'O')).toBeNull()
    const pits = INITIAL_PITS()
    for (const level of ['easy', 'normal', 'hard']) {
      expect(legalPits(pits, 'O')).toContain(pickMancalaPit(pits, 'O', level))
    }
  })

  it('NORMAL takes the sow that lands in its store (extra turn)', () => {
    // O pit 12 with 1 seed lands in store 13; pit 7 with 1 just moves on.
    const pits = board({ 12: 1, 7: 1, 0: 4 })
    expect(pickMancalaPit(pits, 'O', 'normal', () => 0)).toBe(12)
  })

  it('NORMAL reads an unknown level as itself', () => {
    const pits = board({ 12: 1, 7: 1, 0: 4 })
    expect(pickMancalaPit(pits, 'O', 'nonsense', () => 0)).toBe(pickMancalaPit(pits, 'O', 'normal', () => 0))
  })

  it('EASY plays a random legal pit on a random turn and the greedy pit otherwise', () => {
    const pits = board({ 12: 1, 7: 1, 8: 2, 0: 4 })
    // rng 0: under randomRate → random pick of legal[0] (pit 7), not the extra-turn pit 12.
    expect(pickMancalaPit(pits, 'O', 'easy', () => 0)).toBe(7)
    expect(pickMancalaPit(pits, 'O', 'easy', () => 0.99)).toBe(12)
  })

  it('HARD beats NORMAL over a seeded run of full games', () => {
    let seed = 7
    const rng = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 }
    let hardWins = 0, normalWins = 0
    for (let g = 0; g < 12; g++) {
      let pits = INITIAL_PITS()
      let side = g % 2 === 0 ? 'X' : 'O'
      const level = { X: 'hard', O: 'normal' }
      if (g % 2) { level.X = 'normal'; level.O = 'hard' }
      for (let ply = 0; ply < 400; ply++) {
        const pit = pickMancalaPit(pits, side, level[side], rng)
        if (pit == null) break
        const moved = applyMancalaMove(pits, pit, side)
        pits = moved.pits
        if (moved.result) {
          const w = moved.result.winner
          if (w !== 'draw') (level[w] === 'hard' ? hardWins++ : normalWins++)
          break
        }
        if (!moved.extraTurn) side = side === 'X' ? 'O' : 'X'
      }
    }
    expect(hardWins).toBeGreaterThan(normalWins)
  })
})
