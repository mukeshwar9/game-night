// Endless boards and tiers. The Arrows level tests are spread over four files
// because Vitest runs one file on one core, and these build hundreds of boards.
import { describe, it, expect } from 'vitest'
import { isDouble, isSleeper, portalUses, solveArrows, tunnelUses, ARROWS_ENDLESS_SPECS, ARROWS_TIERS } from './arrowsLogic'
import { maskCells } from './arrowsShapes'
import { ARROWS_CHAPTERS, ARROWS_ENDLESS_COVERAGE, ARROWS_PIECE_LEVEL, blankProgress, endlessLevel, learnedPieces, recordLevelResult, twistsIn, diagonalUsesMods } from './arrowsLevelsLogic'

const PIECES = ARROWS_CHAPTERS.map((c) => c.piece)
const coverage = (level) => level.arrows.reduce((n, a) => n + a.cells.length, 0) / (level.mask ? maskCells(level.mask) : level.cols * level.rows)

describe('endless boards', { timeout: 120000 }, () => {
  it('serve unlimited, distinct, solvable boards at each tier', () => {
    for (const tier of ['easy', 'medium', 'hard']) {
      const seen = new Set()
      for (let s = 1; s <= 40; s += 1) {
        const level = endlessLevel(s * 65537, tier)
        if (!level.mask) expect(level.cols).toBe(ARROWS_ENDLESS_SPECS[tier].cols)
        expect(solveArrows(level).solvable).toBe(true)
        seen.add(JSON.stringify(level.arrows))
      }
      expect(seen.size).toBe(40)
    }
  })

  it('carries every special piece its tier asks for', () => {
    for (const tier of ['easy', 'medium', 'hard']) {
      const spec = ARROWS_ENDLESS_SPECS[tier]
      for (let s = 1; s <= 12; s += 1) {
        const level = endlessLevel(s * 65537, tier)
        expect(level.arrows.filter(isSleeper).length, `${tier} sleepers`).toBeGreaterThanOrEqual(spec.sleepers ?? 0)
        expect(level.arrows.filter(isDouble).length, `${tier} doubles`).toBeGreaterThanOrEqual(spec.doubles ?? 0)
        expect(level.mirrors?.length ?? 0, `${tier} mirrors`).toBeGreaterThanOrEqual(spec.mirrors ?? 0)
        expect(level.crates?.length ?? 0, `${tier} crates`).toBeGreaterThanOrEqual(spec.crates ?? 0)
        expect(level.portals?.length ?? 0, `${tier} portals`).toBeGreaterThanOrEqual(spec.portals?.length ?? 0)
        portalUses(level).forEach((uses) => expect(uses, `${tier} portal use`).toBeGreaterThanOrEqual(1))
        expect(level.portals?.length ?? 0, `${tier} portal cap`).toBeLessThanOrEqual(3)
        if (level.mask || tier !== 'hard') expect(coverage(level), `${tier} coverage`).toBeGreaterThanOrEqual(ARROWS_ENDLESS_COVERAGE[tier])
        expect(level.tunnels?.length ?? 0, `${tier} tunnels`).toBeGreaterThanOrEqual(spec.tunnels ?? 0)
        if (spec.tunnels) expect(tunnelUses(level).some((u) => u >= 1), `${tier} tunnel use`).toBe(true)
        expect((level.mirrors ?? []).filter((m) => m.m === '-' || m.m === '|').length, `${tier} flat mirrors`).toBeGreaterThanOrEqual(spec.flatMirrors ?? 0)
        for (const t of ['bank', 'glide', 'elbow', 'swerve']) expect(level.arrows.some((a) => a.twist === t), `${tier} ${t}`).toBe(true)
        expect(diagonalUsesMods(level), `${tier} diagonal meets a mod`).toBe(true)
      }
    }
  })

  it('hard endless mixes in every mechanic', () => {
    for (let s = 1; s <= 8; s += 1) {
      const twists = twistsIn(endlessLevel(s * 65537, 'hard'))
      for (const t of ['diag', 'curve', 'sleep', 'double', 'mirror', 'crate', 'portal', 'tunnel', 'diagmods', 'flat', 'bank', 'glide', 'elbow', 'swerve']) {
        expect(twists, `seed ${s}`).toContain(t)
      }
    }
  })

  it('falls back to easy for an unknown tier', () => {
    const level = endlessLevel(9, 'insane')
    expect(level.tier).toBe('easy')
    if (!level.mask) expect(level.cols).toBe(ARROWS_ENDLESS_SPECS.easy.cols)
  })
})

describe('endless tiers', { timeout: 120000 }, () => {
  const all = Object.keys(ARROWS_PIECE_LEVEL)
  const starred = (...ns) => ns.reduce((p, n) => recordLevelResult(p, n, 1), blankProgress())

  it('all three tiers are open for a fresh player', () => {
    const fresh = learnedPieces(blankProgress())
    expect(ARROWS_TIERS).toEqual(['easy', 'medium', 'hard'])
    for (const tier of ARROWS_TIERS) {
      const level = endlessLevel(7, tier, fresh)
      expect(level.tier).toBe(tier)
      expect(solveArrows(level).solvable).toBe(true)
    }
  })

  it('learnedPieces lists the pieces whose lesson level has a star', () => {
    expect(learnedPieces(blankProgress())).toEqual([])
    expect(learnedPieces(starred(1, 2, 3))).toEqual([])
    expect(learnedPieces(starred(6))).toEqual(['diag'])
    expect(learnedPieces(starred(6, 8, 11, 21))).toEqual(['diag', 'bend', 'curve', 'sleep'])
    expect(learnedPieces(starred(171 - 10))).toEqual(['swerve'])
    let p = blankProgress()
    for (let n = 1; n <= 170; n += 1) p = recordLevelResult(p, n, 1)
    expect(learnedPieces(p).sort()).toEqual([...all].sort())
    // Every campaign piece is in the list, with 'bend' as its own entry.
    expect(all).toEqual(expect.arrayContaining([...PIECES, 'bend']))
  })

  it('learned = [] serves plain boards: no twists, sleepers, doubles, mirrors, crates, portals or tunnels', () => {
    for (const tier of ['easy', 'medium', 'hard']) {
      for (let s = 1; s <= 6; s += 1) {
        const level = endlessLevel(s * 65537, tier, [])
        expect(solveArrows(level).solvable).toBe(true)
        expect(twistsIn(level).filter((t) => t !== 'shape'), `${tier} seed ${s}`).toEqual([])
        expect(level.mirrors ?? []).toHaveLength(0)
        expect(level.portals ?? []).toHaveLength(0)
        expect(level.tunnels ?? []).toHaveLength(0)
        expect(level.crates ?? []).toHaveLength(0)
        if (level.mask || tier !== 'hard') expect(coverage(level), `${tier} seed ${s}`).toBeGreaterThanOrEqual(ARROWS_ENDLESS_COVERAGE[tier])
      }
    }
  })

  it('a partial set only brings the pieces learned', () => {
    const level = endlessLevel(65537, 'hard', ['diag', 'bend', 'sleep', 'portal'])
    const shown = twistsIn(level).filter((t) => t !== 'shape')
    expect(shown).toEqual(expect.arrayContaining(['diag', 'sleep', 'portal']))
    for (const t of ['curve', 'double', 'mirror', 'crate', 'letters', 'oneway', 'turning', 'tunnel', 'diagmods', 'flat', 'bank', 'glide', 'elbow', 'swerve']) expect(shown).not.toContain(t)
    expect(level.portals).toHaveLength(1)
  })

  it('everything learned matches the full tier; races and the demo (no learned list) keep the full tier', () => {
    for (const tier of ['easy', 'medium', 'hard']) {
      for (let s = 1; s <= 3; s += 1) {
        const full = endlessLevel(s * 40503, tier)
        expect(endlessLevel(s * 40503, tier, all)).toEqual(full)
      }
    }
    expect(ARROWS_ENDLESS_SPECS.hard.portals).toEqual(['oneway', 'turn', 'pair'])
    for (const tier of ['easy', 'medium', 'hard']) expect(ARROWS_ENDLESS_SPECS[tier].portals.length).toBeLessThanOrEqual(3)
  })

  it('easy is a friendly board: about 8 × 11, a light sprinkle of pieces, few arrows', () => {
    expect(ARROWS_ENDLESS_SPECS.easy).toMatchObject({ cols: 8, rows: 11, maxLen: 6 })
    let arrows = 0
    for (let s = 1; s <= 20; s += 1) {
      const level = endlessLevel(s * 40503, 'easy')
      arrows += level.arrows.length
      expect(level.arrows.length).toBeLessThanOrEqual(34)
      expect(coverage(level)).toBeGreaterThanOrEqual(0.7)
    }
    expect(arrows / 20).toBeLessThan(26)
  })
})
