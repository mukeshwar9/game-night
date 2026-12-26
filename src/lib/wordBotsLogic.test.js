import { describe, it, expect, beforeAll } from 'vitest'
import {
  WORDLE_OPENERS, WORDLE_THINK_MS,
  isConsistent, filterCandidates, rankCandidates, enumerateWordleCandidates,
  wordleTopK, pickWordleGuess, playWordleBoard, wordleThinkMs, pickCpuSecret,
  botRowTimes, botRowsShown, botDoneState, playerDoneState, tallyWins, matchWinner,
  landBotGuesses, advanceBotRace,
  findWeight, commonFindWeight, planBotFinds, WORD_BOT_LEVELS, WORD_BOT_LEVEL_IDS, wordBotLevel, botFindsBy, botFoundMap, FIND_GAP_MS, FIND_MS_PER_LETTER, ANAGRAMS_FIND_GAP_MS,
  HANGMAN_CPU_WORDS, HANGMAN_LETTER_ORDER, HANGMAN_THINK_MS,
  pickKeeperWord, hangmanPattern, hangmanCandidates, pickHangmanGuess, hangmanThinkMs,
} from './wordBotsLogic'
import { markGuess, MAX_GUESSES } from './wordduelLogic'
import { applyGuessForPlayer, FINISH_GRACE_MS } from './wordraceLogic'
import { getAnswerList, has, isAnswerWord } from './dictionary'
import { isFamilySafe } from './wordDenylist'
import { isCommonWord } from './commonWords'
import {
  createDictionary, generateGrid, ensurePlayableGrid, solveGrid, scoreWords, ROUND_MS as HUNT_MS,
} from './wordhuntLogic'
import { getSolutions, seededRack, scoreFound, ROUND_MS as ANAGRAMS_MS } from './anagramsLogic'
import { ANAGRAM_RACK_WORDS, ANAGRAM_VALID_WORDS } from './decks/anagrams'
import {
  applyGuess, isWordGuessed, countWrong, MAX_WRONG, validateSetterWord, hintRevealsWord, WORD_RULE_DICTIONARY,
} from './hangmanLogic'

// Deterministic PRNG so bot behaviour (and the strength checks) is stable.
function seeded(seed = 1) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const row = (word, answer) => ({ word, marks: markGuess(word, answer) })

describe('Wordle candidate filter', () => {
  it('keeps only words that reproduce every recorded mark', () => {
    const history = [row('crane', 'light'), row('moist', 'light')]
    expect(isConsistent('light', history)).toBe(true)
    expect(isConsistent('fight', history)).toBe(true)
    expect(isConsistent('sight', history)).toBe(false) // MOIST's S would be yellow
    expect(isConsistent('night', history)).toBe(false) // CRANE's N would be yellow
    expect(isConsistent('crane', history)).toBe(false)
    expect(filterCandidates(['LIGHT', 'fight', 'sight', 'night', 'crane'], history)).toEqual(['light', 'fight'])
  })

  it('rejects words of the wrong length', () => {
    expect(isConsistent('lights', [])).toBe(false)
  })

  it('ranks words made of common letters first', () => {
    const ranked = rankCandidates(['fizzy', 'stare', 'tears', 'rates', 'jazzy'])
    expect(ranked.slice(0, 3).sort()).toEqual(['rates', 'stare', 'tears'])
    expect(ranked).toHaveLength(5)
  })
})

describe('enumerateWordleCandidates', () => {
  const words = new Set(['light', 'night', 'sight', 'fight', 'eight', 'crane'])
  const isWord = w => words.has(w)

  it('finds every listed word that fits the clues', () => {
    const history = [row('crane', 'light'), row('moist', 'light')]
    expect(enumerateWordleCandidates(history, isWord).sort()).toEqual(['fight', 'light'])
  })

  it('returns null when the search is too big for its budget', () => {
    expect(enumerateWordleCandidates([], isWord, { budget: 1000 })).toBeNull()
  })

  it('returns null without a word check', () => {
    expect(enumerateWordleCandidates([], null)).toBeNull()
  })
})

describe('pickWordleGuess', () => {
  const pool = getAnswerList()

  it('opens with a human-style opener', () => {
    expect(WORDLE_OPENERS).toContain(pickWordleGuess({ pool, random: seeded(3) }))
  })

  it('every opener is an answer word, so it is always playable', () => {
    for (const w of WORDLE_OPENERS) {
      expect(isAnswerWord(w)).toBe(true)
      expect(has(w)).toBe(true)
    }
  })

  it('plays hard mode: later guesses fit every clue when recall is perfect', () => {
    const random = seeded(7)
    const history = [row('crane', 'plumb')]
    for (let i = 0; i < 20; i++) {
      const g = pickWordleGuess({ pool, history, recall: 1, skill: 0.5, random })
      expect(isConsistent(g, history)).toBe(true)
    }
  })

  it('plays the best-ranked candidate at full skill and recall', () => {
    const history = [row('crane', 'plumb')]
    const best = rankCandidates(filterCandidates(pool, history))[0]
    expect(pickWordleGuess({ pool, history, skill: 1, recall: 1, random: seeded(1) })).toBe(best)
  })

  it('never repeats a word it already tried', () => {
    // With no recall the bot probes the pool; CRANE keeps its own greens, so only "tried" rules it out.
    const history = [row('crane', 'crate')]
    const picks = [0, 0.34, 0.67].map((r) => pickWordleGuess({
      pool: ['crane', 'crate', 'craze'], history, skill: 0, recall: 0, random: () => r,
    }))
    expect(new Set(picks)).toEqual(new Set(['crate', 'craze']))
  })

  it('searches the full guess list when the setter picked a non-answer word', () => {
    const secret = 'xylyl'
    expect(pool).not.toContain(secret)
    const rows = playWordleBoard({ answer: secret, pool, isWord: has, random: seeded(5) })
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.length).toBeLessThanOrEqual(MAX_GUESSES)
    for (const r of rows) expect(has(r.word)).toBe(true)
  }, 30_000)

  it('topK widens as skill drops', () => {
    expect(wordleTopK(1)).toBe(1)
    expect(wordleTopK(0)).toBeGreaterThan(wordleTopK(0.6))
  })
})

describe('playWordleBoard', () => {
  const pool = getAnswerList()

  it('stops at the solve and grades every row against the answer', () => {
    const rows = playWordleBoard({ answer: 'plant', pool, random: seeded(11) })
    expect(rows.length).toBeLessThanOrEqual(MAX_GUESSES)
    for (const r of rows) expect(r.marks).toBe(markGuess(r.word, 'plant'))
    const solvedAt = rows.findIndex(r => r.marks === 'GGGGG')
    if (solvedAt >= 0) expect(solvedAt).toBe(rows.length - 1)
  })

  it('gives each row a human-paced think time', () => {
    const rows = playWordleBoard({ answer: 'ghost', pool, random: seeded(4) })
    expect(rows[0].thinkMs).toBeGreaterThanOrEqual(WORDLE_THINK_MS.opener[0])
    expect(rows[0].thinkMs).toBeLessThanOrEqual(WORDLE_THINK_MS.opener[1])
    for (const r of rows.slice(1)) {
      expect(r.thinkMs).toBeGreaterThanOrEqual(WORDLE_THINK_MS.row[0])
      expect(r.thinkMs).toBeLessThanOrEqual(WORDLE_THINK_MS.row[1])
    }
    expect(wordleThinkMs(0, () => 0)).toBe(WORDLE_THINK_MS.opener[0])
  })

  it('plays like a decent human, not a solver (≈3.6–4.2 guesses, few fails)', () => {
    const random = seeded(2026)
    let solvedRows = 0
    let solved = 0
    const sample = pool.filter((_, i) => i % 15 === 0)
    for (const answer of sample) {
      const rows = playWordleBoard({ answer, pool, random })
      if (rows.at(-1)?.marks === 'GGGGG') { solved++; solvedRows += rows.length }
    }
    const avg = solvedRows / solved
    expect(avg).toBeGreaterThan(3.5)
    expect(avg).toBeLessThan(4.3)
    expect(solved / sample.length).toBeGreaterThan(0.9)
  }, 60_000)
})

describe('pickCpuSecret', () => {
  it('serves a family-safe 5-letter answer and avoids used words', () => {
    const list = ['plant', 'ghost', 'crane']
    const w = pickCpuSecret(list, { random: () => 0, used: ['PLANT'] })
    expect(w).toBe('ghost')
    expect(isFamilySafe(w)).toBe(true)
  })

  it('reuses the list once every word has been used', () => {
    expect(pickCpuSecret(['plant'], { used: ['plant'] })).toBe('plant')
  })

  it('never serves a word that is not family-safe', () => {
    expect(pickCpuSecret(['boobs', 'plant'], { random: () => 0 })).toBe('plant')
  })
})

describe('timed bot boards and match tally', () => {
  const rows = [
    { word: 'crane', marks: 'BYBBB', thinkMs: 4000 },
    { word: 'moist', marks: 'BBYBG', thinkMs: 8000 },
    { word: 'light', marks: 'GGGGG', thinkMs: 9000 },
  ]

  it('lands each bot row at the running sum of its think times', () => {
    expect(botRowTimes(rows)).toEqual([4000, 12000, 21000])
    expect(botRowsShown(rows, 0)).toBe(0)
    expect(botRowsShown(rows, 12000)).toBe(2)
    expect(botRowsShown(rows, 60000)).toBe(3)
  })

  it('reports the bot finish at its simulated time', () => {
    expect(botDoneState(rows)).toEqual({ solved: true, guesses: 3, at: 21000 })
    expect(botDoneState([])).toBeNull()
    const failed = Array.from({ length: MAX_GUESSES }, () => ({ word: 'crane', marks: 'BBBBB', thinkMs: 1000 }))
    expect(botDoneState(failed)).toEqual({ solved: false, guesses: MAX_GUESSES, at: MAX_GUESSES * 1000 })
  })

  it('a human board is done on a solve or a full board, timed by the deciding guess', () => {
    expect(playerDoneState([{ word: 'CRANE', marks: 'BBBBB', at: 5000 }])).toBeNull()
    expect(playerDoneState([
      { word: 'CRANE', marks: 'BBBBB', at: 5000 },
      { word: 'LIGHT', marks: 'GGGGG', at: 20000 },
    ])).toEqual({ solved: true, guesses: 2, at: 20000 })
    const full = Array.from({ length: MAX_GUESSES }, (_, i) => ({ word: 'CRANE', marks: 'BBBBB', at: i * 1000 }))
    expect(playerDoneState(full)).toEqual({ solved: false, guesses: MAX_GUESSES, at: 5000 })
  })

  it('tallies round wins and ignores draws', () => {
    expect(tallyWins(['X', 'draw', 'O', 'X'])).toEqual({ X: 2, O: 1 })
    expect(matchWinner({ X: 3, O: 1 }, 3)).toBe('X')
    expect(matchWinner({ X: 1, O: 2 }, 2)).toBe('O')
    expect(matchWinner({ X: 2, O: 2 }, 3)).toBeNull()
  })
})

describe('Word Race bot clock', () => {
  const answer = 'light'
  const baseRound = () => ({
    phase: 'playing', roundNum: 1, answer, startedAt: 1000,
    guessesX: [], guessesO: [], doneX: null, doneO: null, result: null, used: [0],
  })
  const game = (round, scores = { X: 0, O: 0 }) => ({ status: 'playing', scores, round })
  const rows = [
    { word: 'crane', thinkMs: 4000 },
    { word: 'moist', thinkMs: 8000 },
    { word: 'light', thinkMs: 9000 },
  ]

  it('lands bot rows on the round clock, graded against the pinned answer', () => {
    const r1 = landBotGuesses(baseRound(), { rows, answer, now: 1000 + 5000 })
    expect(r1.guessesO).toHaveLength(1)
    expect(r1.guessesO[0]).toMatchObject({ word: 'crane', marks: markGuess('crane', answer), at: 5000 })
    const r3 = landBotGuesses(r1, { rows, answer, now: 1000 + 21000 })
    expect(r3.guessesO).toHaveLength(3)
    expect(r3.doneO).toEqual({ solved: true, guesses: 3, at: 22000 })
  })

  it('returns the same round when no row is due', () => {
    const round = baseRound()
    expect(landBotGuesses(round, { rows, answer, now: 1000 })).toBe(round)
    const g = game(round)
    expect(advanceBotRace(g, { rows, now: 1000 })).toBe(g)
  })

  it('a bot row due after the grace clock never lands — the bot times out', () => {
    let round = applyGuessForPlayer(baseRound(), 'X', 'light', answer, 2000)
    expect(round.doneX.solved).toBe(true)
    const slow = [{ word: 'crane', thinkMs: 4000 }, { word: 'light', thinkMs: FINISH_GRACE_MS + 5000 }]
    round = landBotGuesses(round, { rows: slow, answer, now: 999_999 })
    expect(round.guessesO).toHaveLength(1)
    const next = advanceBotRace(game(round), { rows: slow, now: 2000 + FINISH_GRACE_MS })
    expect(next.round.phase).toBe('reveal')
    expect(next.round.result).toEqual({ winner: 'X', reason: 'solved' })
    expect(next.round.doneO.timedOut).toBe(true)
    expect(next.scores).toEqual({ X: 1, O: 0 })
  })

  it('ranks both finished boards with the race rules (fewer guesses first)', () => {
    let round = applyGuessForPlayer(baseRound(), 'X', 'moist', answer, 3000)
    round = applyGuessForPlayer(round, 'X', 'light', answer, 30_000)
    const next = advanceBotRace(game(round), { rows, now: 1000 + 21000 })
    expect(next.round.result.winner).toBe('X')
    expect(next.scores.X).toBe(1)
  })

  it('finishes the match at the target', () => {
    const round = applyGuessForPlayer(baseRound(), 'X', 'light', answer, 2000)
    const done = { ...round, doneO: { solved: false, guesses: 6, at: 3000 } }
    const next = advanceBotRace(game(done, { X: 2, O: 1 }), { rows: [], now: 4000, matchTarget: 3 })
    expect(next.status).toBe('finished')
    expect(next.winner).toBe('X')
  })
})

describe('Hangwoman CPU keeper words', () => {
  let dict
  beforeAll(async () => {
    const { readFileSync } = await import('node:fs')
    dict = createDictionary(readFileSync(new URL('../../public/wordhunt-dict.txt', import.meta.url), 'utf8').split('\n'))
  })

  it('are common dictionary words, 4–9 letters, family-safe and unique', () => {
    expect(HANGMAN_CPU_WORDS.length).toBeGreaterThanOrEqual(100)
    const seen = new Set()
    for (const { word, hint } of HANGMAN_CPU_WORDS) {
      expect(word).toMatch(/^[A-Z]{4,9}$/)
      expect(isFamilySafe(word)).toBe(true)
      expect(validateSetterWord(word, { rule: WORD_RULE_DICTIONARY, dictionary: dict }).ok).toBe(true)
      expect(hintRevealsWord(hint, word)).toBe(false)
      expect(seen.has(word)).toBe(false)
      seen.add(word)
    }
  })

  it('pickKeeperWord avoids used words, then recycles', () => {
    const first = pickKeeperWord({ random: () => 0 })
    expect(pickKeeperWord({ random: () => 0, used: [first.word] }).word).not.toBe(first.word)
    const all = HANGMAN_CPU_WORDS.map(e => e.word)
    expect(all).toContain(pickKeeperWord({ used: all }).word)
  })
})

describe('Hangwoman CPU guesser', () => {
  const small = createDictionary(['cat', 'cot', 'cut', 'cast', 'coat', 'cart', 'dog', 'dig'])

  it('hangmanPattern shows hit letters only', () => {
    expect(hangmanPattern('COAT', { C: [0], E: false, T: [3] })).toEqual(['C', null, null, 'T'])
  })

  it('finds dictionary words that fit, never with a guessed letter in a hidden spot', () => {
    expect(hangmanCandidates({ pattern: ['C', null, 'T'], guessed: ['C', 'T'], dict: small }).sort()).toEqual(['CAT', 'COT', 'CUT'])
    expect(hangmanCandidates({ pattern: ['C', null, 'T'], guessed: ['C', 'T', 'A'], dict: small }).sort()).toEqual(['COT', 'CUT'])
    expect(hangmanCandidates({ pattern: ['C', null, null, 'T'], guessed: ['C', 'T', 'O'], dict: small }).sort()).toEqual(['CART', 'CAST'])
  })

  it('returns null when over budget, for phrases, or without a dictionary', () => {
    expect(hangmanCandidates({ pattern: [null, null, null], guessed: [], dict: small, budget: 3 })).toBeNull()
    expect(hangmanCandidates({ pattern: ['A', ' ', 'B'], guessed: [], dict: small })).toBeNull()
    expect(hangmanCandidates({ pattern: [null], guessed: [] })).toBeNull()
  })

  it('guesses the letter found in the most candidates', () => {
    expect(pickHangmanGuess({ guessed: ['C', 'T'], candidates: ['CAT', 'CUT', 'CAST'], slip: 0 })).toBe('A')
  })

  it('never slips when only one word fits', () => {
    const g = pickHangmanGuess({ guessed: ['C', 'T'], candidates: ['COAT'], slip: 1, random: () => 0.99 })
    expect(['O', 'A']).toContain(g)
  })

  it('falls back to letter frequency and skips guessed letters', () => {
    expect(pickHangmanGuess({ guessed: [], slip: 0 })).toBe(HANGMAN_LETTER_ORDER[0])
    expect(pickHangmanGuess({ guessed: ['E', 'A'], candidates: null, slip: 0 })).toBe(HANGMAN_LETTER_ORDER[2])
    expect(pickHangmanGuess({ guessed: HANGMAN_LETTER_ORDER.split('') })).toBeNull()
  })

  it('slips to the 2nd or 3rd best letter', () => {
    const g = pickHangmanGuess({ guessed: [], slip: 1, random: () => 0.9 })
    expect(HANGMAN_LETTER_ORDER.slice(1, 3)).toContain(g)
  })

  it('think time stays in range', () => {
    expect(hangmanThinkMs(() => 0)).toBe(HANGMAN_THINK_MS[0])
    expect(hangmanThinkMs(() => 0.999999)).toBeLessThanOrEqual(HANGMAN_THINK_MS[1])
    // Past its opening letters the CPU guesses twice as fast (audit: dead time).
    expect(hangmanThinkMs(() => 0, 2)).toBe(HANGMAN_THINK_MS[0])
    expect(hangmanThinkMs(() => 0, 3)).toBe(HANGMAN_THINK_MS[0] / 2)
    expect(hangmanThinkMs(() => 0.999999, 8)).toBeLessThanOrEqual(HANGMAN_THINK_MS[1] / 2)
  })

  it('solves most common words but not all (a beatable opponent)', async () => {
    const { readFileSync } = await import('node:fs')
    const dict = createDictionary(readFileSync(new URL('../../public/wordhunt-dict.txt', import.meta.url), 'utf8').split('\n'))
    const random = seeded(99)
    const words = HANGMAN_CPU_WORDS.filter((_, i) => i % 3 === 0).map(e => e.word)
    let won = 0
    for (const word of words) {
      const guesses = {}
      for (;;) {
        const pattern = hangmanPattern(word, guesses)
        const candidates = hangmanCandidates({ pattern, guessed: Object.keys(guesses), dict })
        const letter = pickHangmanGuess({ guessed: Object.keys(guesses), candidates, random })
        const pos = applyGuess(word, letter)
        guesses[letter] = pos.length ? pos : false
        if (isWordGuessed(word, guesses)) { won++; break }
        if (countWrong(guesses) >= MAX_WRONG) break
      }
    }
    const rate = won / words.length
    expect(rate).toBeGreaterThan(0.6)
    expect(rate).toBeLessThan(0.97)
  }, 60_000)
})

describe('word-finding bot (Word Hunt / Anagrams)', () => {
  it('finds short everyday words more readily than long or obscure ones', () => {
    expect(findWeight('cat')).toBeGreaterThan(findWeight('planets'))
    expect(findWeight('cat')).toBeGreaterThan(findWeight('tae'))
    expect(findWeight('at')).toBe(0)
  })

  it('plans unique, legal finds in time order inside the round', () => {
    const solutions = ['cat', 'act', 'tac', 'cats', 'scat', 'casts']
    const plan = planBotFinds([...solutions, 'CAT'], { durationMs: 60_000, recall: 1, random: seeded(8) })
    const words = plan.map(f => f.word)
    expect(new Set(words).size).toBe(words.length)
    for (const w of words) expect(solutions).toContain(w)
    for (let i = 1; i < plan.length; i++) expect(plan[i].at).toBeGreaterThan(plan[i - 1].at)
    for (const f of plan) expect(f.at).toBeLessThan(60_000)
  })

  it('takes a human-sized gap per word and stops at the buzzer', () => {
    const plan = planBotFinds(['cat', 'dog'], { durationMs: 60_000, recall: 1, weight: () => 1, random: () => 0 })
    expect(plan.map(f => f.at)).toEqual([
      FIND_GAP_MS[0] + 3 * FIND_MS_PER_LETTER,
      2 * (FIND_GAP_MS[0] + 3 * FIND_MS_PER_LETTER),
    ])
    expect(planBotFinds(['cat', 'dog'], { durationMs: 1000, recall: 1, weight: () => 1, random: () => 0 })).toEqual([])
  })

  it('botFindsBy shows only the finds that have landed', () => {
    const plan = [{ word: 'cat', at: 3000 }, { word: 'dog', at: 7000 }]
    expect(botFindsBy(plan, 5000)).toEqual(['cat'])
    expect(botFindsBy(plan, 7000)).toEqual(['cat', 'dog'])
  })

  it('botFoundMap stores landed finds with absolute times and points', () => {
    const plan = [{ word: 'cat', at: 3000 }, { word: 'coats', at: 9000 }]
    expect(botFoundMap(plan, { startedAt: 100, elapsedMs: 5000, score: w => w.length })).toEqual({ cat: { at: 3100, points: 3 } })
    expect(Object.keys(botFoundMap(plan))).toEqual(['cat', 'coats'])
  })

  it('scores in a human range on real Word Hunt grids, scaled to the grid (not a random number)', async () => {
    const { readFileSync } = await import('node:fs')
    const dict = createDictionary(readFileSync(new URL('../../public/wordhunt-dict.txt', import.meta.url), 'utf8').split('\n'))
    const random = seeded(31)
    const scores = []
    for (let i = 0; i < 30; i++) {
      const grid = ensurePlayableGrid(generateGrid(1000 + i), dict, { random })
      const solutions = solveGrid(grid, dict)
      const plan = planBotFinds(solutions, { durationMs: HUNT_MS, random })
      for (const f of plan) expect(solutions).toContain(f.word)
      const score = scoreWords(plan.map(f => f.word))
      expect(score).toBeLessThan(scoreWords(solutions) * 0.5)
      scores.push(score)
    }
    scores.sort((a, b) => a - b)
    const median = scores[Math.floor(scores.length / 2)]
    expect(median).toBeGreaterThanOrEqual(8)
    expect(median).toBeLessThanOrEqual(30)
  }, 60_000)

  it('plays Anagrams racks at a human pace', () => {
    const random = seeded(12)
    const scores = []
    for (let i = 0; i < 30; i++) {
      const rack = seededRack({ rackWords: ANAGRAM_RACK_WORDS, validWords: ANAGRAM_VALID_WORDS, seed: `bot-${i}` })
      const solutions = getSolutions(rack, ANAGRAM_VALID_WORDS)
      const plan = planBotFinds(solutions, { durationMs: ANAGRAMS_MS, gapMs: ANAGRAMS_FIND_GAP_MS, random })
      for (const f of plan) expect(solutions).toContain(f.word)
      scores.push(scoreFound(plan.map(f => f.word)))
    }
    scores.sort((a, b) => a - b)
    const median = scores[Math.floor(scores.length / 2)]
    expect(median).toBeGreaterThanOrEqual(12)
    expect(median).toBeLessThanOrEqual(35)
  }, 60_000)
})

describe('commonFindWeight (Anagrams CPU)', () => {
  it('never lets the CPU find an obscure word (audit: it played PAC and APT on PANOCTI)', () => {
    const solutions = getSolutions('panocti', ANAGRAM_VALID_WORDS)
    expect(solutions).toContain('pac')
    const obscure = solutions.filter(w => !isCommonWord(w))
    expect(obscure.length).toBeGreaterThan(0)
    for (const word of obscure) expect(commonFindWeight(word), word).toBe(0)
    // Even a CPU that spots everything it may (recall 1) plays only everyday words.
    const plan = planBotFinds(solutions, { durationMs: 10 * 60_000, recall: 1, weight: w => (commonFindWeight(w) ? 1 : 0), random: () => 0 })
    expect(plan.length).toBeGreaterThan(0)
    for (const { word } of plan) expect(isCommonWord(word), word).toBe(true)
  })

  it('keeps the usual length weights for everyday words', () => {
    expect(commonFindWeight('coat')).toBe(findWeight('coat'))
    expect(commonFindWeight('caption')).toBe(findWeight('caption'))
  })
})

describe('word CPU difficulty levels', () => {
  const pool = getAnswerList()
  const answers = pool.filter((_, i) => i % 37 === 0)
  const avgGuesses = (level) => {
    const k = wordBotLevel(level)
    let total = 0
    answers.forEach((answer, i) => {
      const rows = playWordleBoard({ answer, pool, skill: k.skill, recall: k.recall, thinkScale: k.thinkScale, random: seeded(100 + i) })
      const solved = rows.at(-1)?.marks === 'GGGGG'
      total += solved ? rows.length : MAX_GUESSES + 1
    })
    return total / answers.length
  }

  it('offers EASY, NORMAL and HARD, falling back to NORMAL', () => {
    expect(WORD_BOT_LEVEL_IDS).toEqual(['easy', 'normal', 'hard'])
    expect(wordBotLevel('bogus')).toBe(WORD_BOT_LEVELS.normal)
    expect(wordBotLevel(undefined)).toBe(WORD_BOT_LEVELS.normal)
  })

  it('orders the Wordle CPU: EASY needs more guesses than HARD', () => {
    const [easy, normal, hard] = ['easy', 'normal', 'hard'].map(avgGuesses)
    expect(easy).toBeGreaterThan(normal)
    expect(normal).toBeGreaterThan(hard)
  }, 60_000)

  it('makes HARD think faster and EASY slower', () => {
    const rowsAt = (scale) => playWordleBoard({ answer: 'plant', pool, thinkScale: scale, random: seeded(11) })
      .reduce((sum, row) => sum + row.thinkMs, 0)
    expect(rowsAt(WORD_BOT_LEVELS.hard.thinkScale)).toBeLessThan(rowsAt(1))
    expect(rowsAt(WORD_BOT_LEVELS.easy.thinkScale)).toBeGreaterThan(rowsAt(1))
  })

  it('orders the word-finding and Hangwoman CPUs', () => {
    const { easy, normal, hard } = WORD_BOT_LEVELS
    expect(easy.findRecall).toBeLessThan(normal.findRecall)
    expect(normal.findRecall).toBeLessThan(hard.findRecall)
    expect(easy.hangmanSlip).toBeGreaterThan(normal.hangmanSlip)
    expect(normal.hangmanSlip).toBeGreaterThan(hard.hangmanSlip)
    const solutions = getSolutions('panocti', ANAGRAM_VALID_WORDS)
    const finds = (level) => planBotFinds(solutions, { durationMs: 10 * 60_000, recall: wordBotLevel(level).findRecall, random: seeded(9) }).length
    expect(finds('easy')).toBeLessThanOrEqual(finds('hard'))
  })
})
