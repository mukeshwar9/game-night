import { describe, it, expect } from 'vitest'
import { applyArrowTap, arrowRoute, generateArrowsLevel, levelStats, occupancy, portalRings, portalUses, solveArrows, tunnelUses, voidSet } from './arrowsLogic'
import { ARROWS_BAKED_LEVELS } from './arrowsLevelsBaked'
import { ARROWS_SHAPE_ORDER, maskCells, maskConnected } from './arrowsShapes'
import {
  ARROWS_CHAPTERS,
  ARROWS_CHAPTER_GOLD,
  chapterGold,
  chapterGoal,
  chapterStars,
  ARROWS_PIECE_LEVEL,
  ARROWS_GENERATED_LEVELS,
  ARROWS_LEVEL_COUNT,
  ARROWS_LEVEL_SEEDS,
  arrowsLevelIntro,
  arrowsLevelSpecs,
  ARROWS_TWIST_TIPS,
  blankProgress,
  getArrowsLevel,
  isLevelUnlocked,
  isNewBoard,
  levelKey,
  levelMeetsIntro,
  levelStars,
  mergeProgress,
  newTwist,
  nextLevel,
  normalizeProgress,
  recordEndlessClear,
  recordLevelResult,
  sameProgress,
  starsFor,
  totalStars,
  twistsIn,
} from './arrowsLevelsLogic'

const ARROWS_LEVEL_SPECS = arrowsLevelSpecs()

const levels = Array.from({ length: ARROWS_LEVEL_COUNT }, (_, i) => getArrowsLevel(i + 1))
const stats = levels.map(levelStats)

const PIECES = ARROWS_CHAPTERS.map((c) => c.piece)
const portalKinds = (level) => (level.portals ?? []).map((p) => (p.oneway ? 'oneway' : p.turn ? 'turn' : 'pair'))
const coverage = (level) => level.arrows.reduce((n, a) => n + a.cells.length, 0) / (level.mask ? maskCells(level.mask) : level.cols * level.rows)

// Levels the picker could not make rise or cover 75% within its seed budget
// (scripts/pick-arrows-levels.mjs prints both lists). Keep these short.
const NOT_RISING = [19, 59]
const LOW_COVERAGE = [1, 3, 4, 130, 140, 148, 149, 159, 167, 169, 170]

describe('the 170-level campaign', { timeout: 180000 }, () => {
  it('has 170 levels, one seed each, in 17 chapters of ten', () => {
    expect(ARROWS_LEVEL_COUNT).toBe(170)
    expect(ARROWS_LEVEL_SPECS).toHaveLength(ARROWS_LEVEL_COUNT)
    expect(ARROWS_LEVEL_SEEDS).toHaveLength(170)
    expect(ARROWS_LEVEL_SPECS).toHaveLength(170)
    expect(ARROWS_GENERATED_LEVELS).toBe(0)
    expect(levels.every(Boolean)).toBe(true)
    expect(ARROWS_CHAPTERS).toHaveLength(17)
    ARROWS_CHAPTERS.forEach((c, i) => {
      expect([c.from, c.to], c.name).toEqual([i * 10 + 1, i * 10 + 10])
    })
    expect(ARROWS_CHAPTERS.map((c) => c.name)).toEqual([
      'BASICS', 'HOOKS', 'SLEEPING ARROWS', 'DOUBLE ARROWS', 'MIRRORS', 'CRATES', 'PORTALS', 'LETTER PAIRS', 'ONE-WAY RINGS',
      'TURNING RINGS', 'TUNNELS', 'DIAGONAL MODS', 'FLAT MIRRORS', 'BANK SHOTS', 'GLIDERS', 'ELBOWS', 'SWERVES',
    ])
    expect(PIECES).toEqual(['diag', 'curve', 'sleep', 'double', 'mirror', 'crate', 'portal', 'letters', 'oneway', 'turning', 'tunnel', 'diagmods', 'flat', 'bank', 'glide', 'elbow', 'swerve'])
    expect(ARROWS_CHAPTERS[10]).toMatchObject({ from: 101, to: 110 })
    expect(ARROWS_CHAPTERS[16]).toMatchObject({ from: 161, to: 170 })
  })

  it('every level is solvable (independent greedy solver) and fits the 20 × 28 camera; lesson boards fit 10 × 13', () => {
    levels.forEach((level, i) => {
      expect(solveArrows(level).solvable, `level ${i + 1}`).toBe(true)
      expect(level.cols).toBeLessThanOrEqual(20)
      expect(level.rows).toBeLessThanOrEqual(28)
      expect(level.arrows.length).toBeGreaterThan(0)
      if (i % 10 === 0) {
        expect(level.cols, `lesson ${i + 1}`).toBeLessThanOrEqual(10)
        expect(level.rows, `lesson ${i + 1}`).toBeLessThanOrEqual(13)
      }
    })
  })

  it('par: every level clears with one tap per arrow and no blocked tap, in the solver\'s order', () => {
    levels.forEach((level, i) => {
      let gone = Array(level.arrows.length).fill(false)
      let taps = 0
      for (const index of solveArrows(level).order) {
        const r = applyArrowTap(level, gone, 3, index)
        expect(r.result, `level ${i + 1} arrow ${index}`).toBe('cleared')
        gone = r.gone
        taps += 1
      }
      expect(taps, `level ${i + 1}`).toBe(level.arrows.length)
    })
  })

  it('introduces diagonals at level 6, curved diagonals at 8 and hooks at 11, and each chapter piece at its lesson, never earlier', () => {
    expect(ARROWS_LEVEL_SPECS[0].intro).toBeUndefined()
    expect(ARROWS_LEVEL_SPECS.map((_, i) => [arrowsLevelIntro(i + 1), i + 1]).filter(([intro]) => intro)).toEqual([
      ['diag', 6], ['bend', 8], ['curve', 11], ['sleep', 21], ['double', 31], ['mirror', 41], ['crate', 51], ['portal', 61],
      ['letters', 71], ['oneway', 81], ['turning', 91], ['tunnel', 101], ['diagmods', 111], ['flat', 121], ['bank', 131],
      ['glide', 141], ['elbow', 151], ['swerve', 161],
    ])
    expect(ARROWS_LEVEL_SPECS.filter((s) => s.intro).map((s) => s.intro).slice(2)).toEqual(PIECES.slice(1))
    for (const [piece, n] of Object.entries(ARROWS_PIECE_LEVEL)) {
      levels.forEach((level, i) => {
        if (i + 1 < n) expect(twistsIn(level), `level ${i + 1} must not show ${piece}`).not.toContain(piece)
      })
    }
    levels.forEach((level, i) => {
      expect(levelMeetsIntro(ARROWS_LEVEL_SPECS[i], level), `level ${i + 1}`).toBe(true)
    })
    expect(levelMeetsIntro(ARROWS_LEVEL_SPECS[7], levels[5])).toBe(false)
    expect(levelMeetsIntro(ARROWS_LEVEL_SPECS[5], levels[0])).toBe(false)
  })

  it('lesson boards show only the new piece; levels 2–10 of every chapter show every piece taught so far', () => {
    ARROWS_CHAPTERS.forEach((chapter, ci) => {
      const lesson = twistsIn(levels[chapter.from - 1])
      if (ci > 0) expect(lesson, `lesson ${chapter.from}`).toContain(chapter.piece)
      for (let n = chapter.from + 1; n <= chapter.to; n += 1) {
        const shown = twistsIn(levels[n - 1])
        // BASICS spreads its pieces over the chapter: diagonals from level 6.
        const need = ci === 0 ? (n >= 6 ? ['diag'] : []) : PIECES.slice(0, ci + 1)
        for (const piece of need) expect(shown, `level ${n} shows ${piece}`).toContain(piece)
      }
    })
    // A lesson board carries no piece of an older chapter (arrow kinds stay).
    const lessonPieces = (n) => twistsIn(levels[n - 1]).filter((t) => !['diag', 'bend', 'curve', 'shape'].includes(t))
    expect(lessonPieces(21)).toEqual(['sleep'])
    expect(lessonPieces(41)).toEqual(['mirror'])
    expect(lessonPieces(51)).toEqual(['crate'])
    expect(lessonPieces(101)).toEqual(expect.arrayContaining(['tunnel']))
    for (const n of [31, 61, 71, 81, 91, 121, 131]) expect(lessonPieces(n).length, `lesson ${n}`).toBeLessThanOrEqual(2)
  })

  it('never more than three portal pairs (colour alone tells them apart); variants arrive in their chapter', () => {
    levels.forEach((level, i) => {
      const n = i + 1
      const kinds = portalKinds(level)
      expect(kinds.length, `level ${n}`).toBeLessThanOrEqual(3)
      expect(kinds, `level ${n}`).toEqual(ARROWS_LEVEL_SPECS[i].portals ?? [])
      if (n < 61) expect(kinds, `level ${n}`).toEqual([])
      if (n < 71) expect(kinds.length, `level ${n}`).toBeLessThanOrEqual(1)
      if (n < 81) expect(kinds, `level ${n}`).not.toContain('oneway')
      if (n < 91) expect(kinds, `level ${n}`).not.toContain('turn')
      // Every pair is on some arrow's route; a lesson shows each a few times.
      portalUses(level).forEach((uses) => expect(uses, `level ${n}`).toBeGreaterThanOrEqual(ARROWS_LEVEL_SPECS[i].intro ? 2 : 1))
    })
    // The turning chapter would carry four pairs (pair, pair, oneway, turn): a plain pair makes way.
    expect(ARROWS_LEVEL_SPECS[99].portals).toEqual(['pair', 'oneway', 'turn'])
    expect(new Set(portalKinds(levels[99]))).toEqual(new Set(['pair', 'oneway', 'turn']))
  })

  it('tunnels arrive at 101; mirrors, crates, rings and tunnels never sit under an arrow or on a void', () => {
    levels.forEach((level, i) => {
      const n = i + 1
      const spec = ARROWS_LEVEL_SPECS[i]
      expect(level.tunnels?.length ?? 0, `level ${n}`).toBe(spec.tunnels ?? 0)
      if (n < 101) expect(level.tunnels, `level ${n}`).toBeUndefined()
      expect(level.mirrors?.length ?? 0, `level ${n}`).toBeGreaterThanOrEqual(spec.mirrors ?? 0)
      expect(level.crates?.length ?? 0, `level ${n}`).toBe(spec.crates ?? 0)
      if (n < 41) expect(level.mirrors, `level ${n}`).toBeUndefined()
      if (n < 51) expect(level.crates, `level ${n}`).toBeUndefined()
      const occ = occupancy(level, level.arrows.map(() => false))
      const voids = voidSet(level)
      const rings = portalRings(level)
      expect(rings.size, `level ${n}`).toBe((level.portals?.length ?? 0) * 2)
      const fixed = [
        ...(level.mirrors ?? []).map((m) => m.y * level.cols + m.x),
        ...(level.crates ?? []).map((c) => c.y * level.cols + c.x),
        ...(level.tunnels ?? []).map((t) => t.y * level.cols + t.x),
        ...rings,
      ]
      expect(new Set(fixed).size, `level ${n}`).toBe(fixed.length)
      for (const cell of fixed) {
        expect(occ[cell], `level ${n}`).toBe(-1)
        expect(voids?.has(cell) ?? false, `level ${n}`).toBe(false)
      }
      for (const a of level.arrows) expect(arrowRoute(level, a).dead, `level ${n}`).toBe(false)
      for (const c of level.crates ?? []) expect(c.k > 0 && c.k < level.arrows.length, `level ${n}`).toBe(true)
      tunnelUses(level).forEach((uses) => expect(uses, `level ${n}`).toBeGreaterThanOrEqual(spec.intro === 'tunnel' ? 2 : 1))
    })
  })

  it('sizes grow in a sawtooth: each chapter opens small and ends bigger, capped at 20 × 28', () => {
    const cells = (n) => (levels[n - 1].mask ? maskCells(levels[n - 1].mask) : levels[n - 1].cols * levels[n - 1].rows)
    ARROWS_CHAPTERS.forEach((c) => {
      expect(cells(c.from), c.name).toBeLessThan(cells(c.to))
      if (c.from > 1) expect(cells(c.from), c.name).toBeLessThan(cells(c.from - 1))
    })
    expect(levels[169].cols).toBeLessThanOrEqual(20)
    expect(levels[169].rows).toBeLessThanOrEqual(28)
    expect(Math.max(...levels.map((l) => l.cols))).toBeGreaterThan(16)
  })

  it('151 levels sit on an outline: rectangles are levels 1–2, level 5 of every later chapter and the finale (no outline holds its cells in 20 × 28)', () => {
    const rects = levels.map((level, i) => (level.mask ? 0 : i + 1)).filter(Boolean)
    expect(rects).toEqual([1, 2, ...Array.from({ length: 16 }, (_, c) => (c + 1) * 10 + 5), 170])
    const used = new Set(levels.filter((l) => l.mask).map((l) => ARROWS_LEVEL_SPECS[levels.indexOf(l)].shape))
    // The pool widens until every outline in the library is used.
    expect([...used].sort()).toEqual([...ARROWS_SHAPE_ORDER].sort())
    levels.forEach((level, i) => {
      if (!level.mask) return
      const n = i + 1
      expect(level.mask, `level ${n}`).toHaveLength(level.rows)
      for (const row of level.mask) expect(row).toMatch(new RegExp(`^[#.]{${level.cols}}$`))
      expect(maskConnected(level.mask), `level ${n}`).toBe(true)
      const voids = voidSet(level)
      for (const a of level.arrows) {
        expect(a.cells.some(([x, y]) => voids.has(y * level.cols + x)), `level ${n}`).toBe(false)
        for (const c of arrowRoute(level, a).cells) expect(voids.has(c), `level ${n}`).toBe(false)
      }
    })
  })

  it('difficulty rises through each chapter (known exceptions listed), and no lesson is harder than its chapter\'s last level', () => {
    const slips = []
    for (const chapter of ARROWS_CHAPTERS) {
      for (let n = chapter.from + 1; n <= chapter.to; n += 1) {
        if (stats[n - 1].difficulty <= stats[n - 2].difficulty) slips.push(n)
      }
      expect(stats[chapter.from - 1].difficulty, chapter.name).toBeLessThan(stats[chapter.to - 1].difficulty)
    }
    expect(slips).toEqual(NOT_RISING)
  })

  it('arrow cells cover at least 75% of the playable cells (known exceptions listed)', () => {
    const low = levels.map((level, i) => (coverage(level) < 0.75 ? i + 1 : 0)).filter(Boolean)
    expect(low).toEqual(LOW_COVERAGE)
    levels.forEach((level, i) => expect(coverage(level), `level ${i + 1}`).toBeGreaterThan(0.6))
  })

  it('serves baked boards, exactly what the generator builds from their seeds', () => {
    for (let n = 1; n <= ARROWS_LEVEL_COUNT; n += 1) {
      const baked = ARROWS_BAKED_LEVELS[n]
      expect(getArrowsLevel(n).arrows).toBe(baked.arrows)
      // If this fails after a generator change, either keep the baked boards
      // (players keep the levels they starred) and accept the drift, or rerun
      // scripts/bake-arrows-levels.mjs on purpose.
      const fresh = generateArrowsLevel(ARROWS_LEVEL_SEEDS[n - 1], { ...ARROWS_LEVEL_SPECS[n - 1], name: `level-${n}` })
      expect(baked.arrows, `level ${n}`).toEqual(fresh.arrows)
      expect(baked.mirrors, `level ${n}`).toEqual(fresh.mirrors)
      expect(baked.crates, `level ${n}`).toEqual(fresh.crates)
      expect(baked.portals, `level ${n}`).toEqual(fresh.portals)
      expect(baked.tunnels, `level ${n}`).toEqual(fresh.tunnels)
      expect(baked.mask, `level ${n}`).toEqual(fresh.mask)
      expect(getArrowsLevel(n).mirrors).toBe(baked.mirrors)
      expect(getArrowsLevel(n).crates).toBe(baked.crates)
      expect(getArrowsLevel(n).portals).toBe(baked.portals)
      expect(getArrowsLevel(n).tunnels).toBe(baked.tunnels)
      expect(getArrowsLevel(n).mask).toBe(baked.mask)
    }
  })

  it('getArrowsLevel is stable and bounded', () => {
    expect(getArrowsLevel(3)).toBe(getArrowsLevel(3))
    expect(getArrowsLevel(3)).toEqual(generateArrowsLevel(ARROWS_LEVEL_SEEDS[2], { ...ARROWS_LEVEL_SPECS[2], name: 'level-3' }))
    expect(getArrowsLevel(0)).toBeNull()
    expect(getArrowsLevel(170)).not.toBeNull()
    expect(getArrowsLevel(171)).toBeNull()
    expect(getArrowsLevel(1.5)).toBeNull()
  })
})

describe('twist tutorials', () => {
  const plain = (level) => twistsIn(level).filter((t) => t !== 'shape')

  it('twistsIn / newTwist report the first twist not yet taught', () => {
    expect(twistsIn(levels[0])).toEqual([])
    expect(plain(levels[5])).toEqual(['diag'])
    expect(plain(levels[7])).toEqual(['diag', 'bend'])
    expect(plain(levels[10])).toEqual(['diag', 'bend', 'curve'])
    const known = { shape: true }
    expect(newTwist(levels[10], known)).toBe('diag')
    expect(newTwist(levels[10], { ...known, diag: true })).toBe('bend')
    expect(newTwist(levels[10], { ...known, diag: true, bend: true })).toBe('curve')
    expect(newTwist(levels[10], { ...known, diag: true, bend: true, curve: true })).toBeNull()
    expect(newTwist(levels[0], null)).toBeNull()
    expect(newTwist(levels[20], { ...known, diag: true, bend: true, curve: true })).toBe('sleep')
  })

  it('every chapter lesson board teaches its own piece once the older ones are known', () => {
    ARROWS_CHAPTERS.forEach((chapter, ci) => {
      if (ci === 0) return
      const taught = { diag: true, bend: true, shape: true }
      if (ci > 1) taught.curve = true
      for (const piece of PIECES.slice(0, ci)) taught[piece] = true
      expect(newTwist(levels[chapter.from - 1], taught), chapter.name).toBe(chapter.piece)
    })
  })

  it('has a one-line tip for every piece, the new ones starting NEW · ', () => {
    for (const t of ['diag', 'bend', 'curve', 'sleep', 'double', 'mirror', 'crate', 'portal', 'letters', 'oneway', 'turning', 'tunnel', 'shape']) expect(ARROWS_TWIST_TIPS[t]).toMatch(/^NEW · /)
    for (const t of PIECES) expect(ARROWS_TWIST_TIPS[t], t).toEqual(expect.any(String))
    // Plain diagonals cannot cross a mirror; the tip must not promise more.
    expect(ARROWS_TWIST_TIPS.mirror).toMatch(/PLAIN DIAGONAL/)
  })

  it('shaped boards name their shape once the other pieces are known', () => {
    const level = levels.find((l, i) => i > 10 && l.mask && twistsIn(l).length === 4)
    expect(twistsIn(level)).toContain('shape')
    const taught = { diag: true, bend: true, curve: true }
    expect(newTwist(level, taught)).toBe('shape')
    expect(newTwist(level, { ...taught, shape: true })).toBeNull()
  })
})

describe('stars', () => {
  it('3 for a clean clear, one fewer per mistake, hints cap at 2', () => {
    expect(starsFor({ mistakes: 0 })).toBe(3)
    expect(starsFor({ mistakes: 1 })).toBe(2)
    expect(starsFor({ mistakes: 2 })).toBe(1)
    expect(starsFor({ mistakes: 0, hints: 1 })).toBe(2)
    expect(starsFor({ mistakes: 2, hints: 4 })).toBe(1)
    expect(starsFor()).toBe(3)
  })

  it('a cleared board is never a fail: the floor is 1 star however many bumps', () => {
    for (const mistakes of [3, 4, 10, 99]) {
      expect(starsFor({ mistakes })).toBe(1)
      expect(starsFor({ mistakes, hints: 3 })).toBe(1)
    }
  })

  it('stars only ever fall: more bumps or a hint never earn more', () => {
    for (let m = 0; m < 8; m += 1) {
      expect(starsFor({ mistakes: m + 1 })).toBeLessThanOrEqual(starsFor({ mistakes: m }))
      expect(starsFor({ mistakes: m, hints: 1 })).toBeLessThanOrEqual(starsFor({ mistakes: m }))
    }
  })

  it('a 1-star clear is saved and opens the next level', () => {
    let p = recordLevelResult(blankProgress(), 1, starsFor({ mistakes: 7 }))
    expect(levelStars(p, 1)).toBe(1)
    expect(isLevelUnlocked(p, 2)).toBe(true)
    // A later better run raises it; a worse one never lowers it.
    p = recordLevelResult(p, 1, 3)
    p = recordLevelResult(p, 1, starsFor({ mistakes: 7 }))
    expect(levelStars(p, 1)).toBe(3)
  })
})

describe('chapter gold target', () => {
  const ch = ARROWS_CHAPTERS[0]
  // Spread `total` stars over the chapter's levels, 3 at a time.
  const withStars = (total) => {
    let p = blankProgress()
    let left = total
    for (let l = ch.from; l <= ch.to && left > 0; l += 1) {
      const s = Math.min(3, left)
      p = recordLevelResult(p, l, s)
      left -= s
    }
    return p
  }

  it('empty progress is 0/30 and not gold', () => {
    expect(chapterGoal(blankProgress(), ch)).toEqual({ got: 0, max: 30, gold: 24, isGold: false, toGold: 24 })
    expect(chapterStars(blankProgress(), ch)).toBe(0)
    expect(ARROWS_CHAPTER_GOLD).toBe(24)
  })

  it('23 is not gold, 24 and 30 are', () => {
    expect(chapterGold(withStars(23), ch)).toBe(false)
    expect(chapterGold(withStars(24), ch)).toBe(true)
    expect(chapterGold(withStars(30), ch)).toBe(true)
  })

  it('toGold counts down and stops at 0', () => {
    expect(chapterGoal(withStars(20), ch).toGold).toBe(4)
    expect(chapterGoal(withStars(23), ch).toGold).toBe(1)
    expect(chapterGoal(withStars(30), ch).toGold).toBe(0)
  })

  it('scales to a chapter with a different level count', () => {
    expect(chapterGoal(blankProgress(), { from: 1, to: 5 })).toMatchObject({ max: 15, gold: 12 })
  })

  it('never affects unlocking', () => {
    // Gold (24 stars) with the last level uncleared: the next chapter stays shut.
    const goldButOpenEnded = withStars(24)
    expect(chapterGold(goldButOpenEnded, ch)).toBe(true)
    expect(isLevelUnlocked(goldButOpenEnded, ch.to + 1)).toBe(false)
    // Below gold (23) with every level cleared: the next chapter opens.
    let p = blankProgress()
    for (let l = ch.from; l <= ch.to; l += 1) p = recordLevelResult(p, l, l - ch.from < 3 ? 3 : 2)
    expect(chapterGoal(p, ch).got).toBe(23)
    expect(chapterGold(p, ch)).toBe(false)
    expect(isLevelUnlocked(p, ch.to + 1)).toBe(true)
  })
})

describe('progress', () => {
  it('level 1 is open; each clear opens the next', () => {
    let p = blankProgress()
    expect(isLevelUnlocked(p, 1)).toBe(true)
    expect(isLevelUnlocked(p, 2)).toBe(false)
    expect(nextLevel(p)).toBe(1)
    p = recordLevelResult(p, 1, 2)
    expect(isLevelUnlocked(p, 2)).toBe(true)
    expect(isLevelUnlocked(p, 3)).toBe(false)
    expect(nextLevel(p)).toBe(2)
    expect(isLevelUnlocked(p, 0)).toBe(false)
    expect(isLevelUnlocked(p, 21)).toBe(false)
    expect(isLevelUnlocked(recordLevelResult(p, 60, 1), 61)).toBe(true)
    expect(isLevelUnlocked(recordLevelResult(p, 100, 1), 101)).toBe(true)
    expect(isLevelUnlocked(recordLevelResult(p, 170, 1), 171)).toBe(false)
  })

  it('keeps the best stars and ignores failures and bad levels', () => {
    let p = recordLevelResult(blankProgress(), 4, 3)
    p = recordLevelResult(p, 4, 1)
    expect(levelStars(p, 4)).toBe(3)
    expect(recordLevelResult(p, 5, 0)).toEqual(p)
    expect(recordLevelResult(p, 171, 3)).toEqual(p)
    expect(levelStars(recordLevelResult(p, 170, 3), 170)).toBe(3)
    expect(levelStars(recordLevelResult(p, 100, 3), 100)).toBe(3)
    expect(levelStars(recordLevelResult(p, 33, 2), 33)).toBe(2)
    expect(levelStars(recordLevelResult(p, 6, 9), 6)).toBe(3)
  })

  it('counts endless clears per tier', () => {
    let p = recordEndlessClear(blankProgress(), 'hard')
    p = recordEndlessClear(p, 'hard')
    p = recordEndlessClear(p, 'nope')
    expect(p.endless).toEqual({ easy: 0, medium: 0, hard: 2 })
  })

  it('normalizeProgress sanitises junk from storage or Firebase', () => {
    expect(normalizeProgress(null)).toEqual(blankProgress())
    expect(normalizeProgress('x')).toEqual(blankProgress())
    expect(normalizeProgress({
      levels: { l1: '3', l2: 7, l3: 0, l101: 3, l171: 3, 4: 2, l5: 2.6, l60: 1, l100: 2, l170: 1 },
      endless: { easy: -4, medium: '2', hard: 'x', insane: 9 },
      replayed: { l1: true, l2: false, l3: 1, l100: true, l101: true, l0: true },
      junk: true,
    })).toEqual({ levels: { l1: 3, l2: 3, l5: 2, l60: 1, l100: 2, l101: 3, l170: 1 }, endless: { easy: 0, medium: 2, hard: 0 }, replayed: { l1: true, l100: true } })
  })

  it('merges device and account copies without losing either side', () => {
    const a = { levels: { l1: 3, l2: 1 }, endless: { easy: 5, medium: 0, hard: 0 } }
    const b = { levels: { l2: 2, l3: 1 }, endless: { easy: 2, medium: 1, hard: 0 } }
    const m = mergeProgress(a, b)
    expect(m).toEqual({ levels: { l1: 3, l2: 2, l3: 1 }, endless: { easy: 5, medium: 1, hard: 0 }, replayed: {} })
    expect(mergeProgress(b, a)).toEqual(m)
    expect(mergeProgress(m, null)).toEqual(m)
    expect(sameProgress(m, { ...m, updatedAt: 5 })).toBe(true)
    expect(sameProgress(m, a)).toBe(false)
    expect(totalStars(m)).toBe(6)
  })

  it('tags starred levels 1–100 as NEW BOARD until they are cleared again; 101+ never show it', () => {
    // Stars from before the rebuild: starred, not replayed.
    const old = normalizeProgress({ levels: { l5: 2, l100: 1, l101: 3 }, endless: {} })
    expect(isNewBoard(old, 5)).toBe(true)
    expect(isNewBoard(old, 100)).toBe(true)
    expect(isNewBoard(old, 6)).toBe(false)
    expect(isNewBoard(old, 101)).toBe(false)
    expect(isNewBoard(blankProgress(), 5)).toBe(false)
    const again = recordLevelResult(old, 5, 1)
    expect(again.replayed).toEqual({ l5: true })
    expect(isNewBoard(again, 5)).toBe(false)
    expect(isNewBoard(again, 100)).toBe(true)
    // A replay never lowers the stars it keeps by level number.
    expect(levelStars(again, 5)).toBe(2)
    expect(recordLevelResult(old, 5, 0).replayed).toEqual({})
    expect(recordLevelResult(old, 140, 2).replayed).toEqual({})
    expect(recordLevelResult(blankProgress(), 100, 3).replayed).toEqual({ l100: true })
  })

  it('merges and compares the replayed tags', () => {
    const a = { levels: { l5: 1 }, replayed: { l5: true } }
    const b = { levels: { l5: 3, l6: 1 }, replayed: { l6: true } }
    const m = mergeProgress(a, b)
    expect(m.replayed).toEqual({ l5: true, l6: true })
    expect(m.levels).toEqual({ l5: 3, l6: 1 })
    expect(mergeProgress(b, a)).toEqual(m)
    expect(mergeProgress({ levels: { l5: 1 } }, { levels: { l5: 2 }, replayed: { l5: true } }).replayed).toEqual({ l5: true })
    expect(sameProgress(a, { ...a, replayed: {} })).toBe(false)
    expect(sameProgress(a, { ...a, updatedAt: 3 })).toBe(true)
  })

  it('nextLevel sticks at 170 once everything is cleared', () => {
    let p = blankProgress()
    for (let n = 1; n <= 20; n += 1) p = recordLevelResult(p, n, 1)
    expect(nextLevel(p)).toBe(21)
    for (let n = 21; n <= 40; n += 1) p = recordLevelResult(p, n, 1)
    expect(nextLevel(p)).toBe(41)
    for (let n = 41; n <= 60; n += 1) p = recordLevelResult(p, n, 1)
    expect(nextLevel(p)).toBe(61)
    for (let n = 61; n <= 170; n += 1) p = recordLevelResult(p, n, 1)
    expect(nextLevel(p)).toBe(170)
    expect(levelKey(7)).toBe('l7')
  })
})
