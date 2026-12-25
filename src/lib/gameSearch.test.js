import { describe, it, expect, beforeAll } from 'vitest'

// games.js (imported transitively by gameSearch.js) pulls in board components
// that touch `localStorage` at module load (src/lib/sounds.js) — stub it
// before the dynamic import since this suite runs outside a DOM environment.
if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = { getItem: () => null, setItem: () => {} }
}

let searchGames
let SUGGESTED_SEARCH_TERMS
let suggestedSearchTerms
beforeAll(async () => {
  ;({ searchGames, SUGGESTED_SEARCH_TERMS, suggestedSearchTerms } = await import('./gameSearch'))
})

describe('searchGames', () => {
  it('matches by label substring across game types', () => {
    const types = searchGames('wor').map(t => t.type)
    expect(types).toContain('wordduel')
    expect(types).toContain('hangwoman')
  })

  it('returns variant entries as standalone results', () => {
    const types = searchGames('ultimate').map(t => t.type)
    expect(types).toContain('ultimatettt')
  })

  it('matches by category label', () => {
    const types = searchGames('memory').map(t => t.type)
    expect(types).toContain('simon')
    expect(types).toContain('numbermemory')
    expect(types).toContain('visualmemory')
  })

  it('returns empty array for empty or whitespace query', () => {
    expect(searchGames('')).toEqual([])
    expect(searchGames('   ')).toEqual([])
    expect(searchGames(undefined)).toEqual([])
  })

  it('applies excludePredicate to filter results', () => {
    const results = searchGames('duel', { excludePredicate: (t) => t.type === 'wordduel' })
    expect(results.map(t => t.type)).not.toContain('wordduel')
  })

  it('is case-insensitive', () => {
    const lower = searchGames('pig').map(t => t.type)
    const upper = searchGames('PIG').map(t => t.type)
    const mixed = searchGames('PiG').map(t => t.type)
    expect(lower).toEqual(upper)
    expect(lower).toEqual(mixed)
    expect(lower).toContain('dice')
  })
})

describe('SUGGESTED_SEARCH_TERMS', () => {
  it('every suggestion finds several games, so the empty state never dead-ends', () => {
    for (const term of SUGGESTED_SEARCH_TERMS) {
      expect(searchGames(term).length, term).toBeGreaterThanOrEqual(3)
    }
  })
})

describe('suggestedSearchTerms', () => {
  it('keeps only the terms that find games in the caller scope', () => {
    expect(suggestedSearchTerms(() => true)).toEqual([...SUGGESTED_SEARCH_TERMS])
    expect(suggestedSearchTerms(() => false)).toEqual([])
  })

  it('drops a term whose every match is out of scope', () => {
    const hits = new Set(searchGames('party').map(t => t.type))
    const scoped = suggestedSearchTerms(term => searchGames(term, { excludePredicate: t => hits.has(t.type) }).length > 0)
    expect(scoped).not.toContain('party')
  })
})

// Asked for: search matches word by word with everyday names, forgives one
// typo and reads player counts, solo and co-op. These are the 60 everyday
// queries of the UI review, 40 of which found nothing.
describe('everyday searches', () => {
  it.each([
    ['connect 4', ['connectfour']],
    ['connect four', ['connectfour']],
    ['drawing', ['sketch']],
    ['draw', ['sketch', 'archery']],
    ['othello', ['reversi']],
    ['draughts', ['checkers']],
    ['wordle', ['wordduel', 'wordcoop', 'wordrace']],
    ['tic-tac-toe', ['tictactoe', 'ultimatettt']],
    ['noughts and crosses', ['tictactoe']],
    ['xo', ['tictactoe']],
    ['cards', ['lanterns', 'hunch']],
    ['dice', ['dice', 'yacht', 'bluff']],
    ['yahtzee', ['yacht']],
    ['golf', ['minigolf']],
    ['quiz', ['trivia']],
    ['quick', ['pairs4']],
    ['2 player', ['tictactoe', 'pong', 'trivia']],
    ['4 players', ['trivia', 'codewords', 'fenderbender']],
    ['co-op', ['wordcoop', 'pulpharvest', 'justone']],
    ['coop', ['wordcoop', 'pulpharvest', 'justone']],
    ['cooperative', ['wordcoop', 'pulpharvest', 'justone']],
    ['team', ['codewords']],
    ['scribble', ['sketch']],
    ['pictionary', ['sketch']],
    ['taboo', ['headsup', 'password']],
    ['charades', ['headsup']],
    ['codenames', ['codewords']],
    ['mafia', ['spyfair', 'chameleon']],
    ['impostor', ['spyfair', 'chameleon']],
    ['bike', ['sidekick']],
    ['car', ['fenderbender', 'bonkbuggies']],
    ['cars', ['fenderbender', 'bonkbuggies']],
    ['horse', ['dustkick']],
    ['maths', ['math']],
    ['math', ['math']],
    ['boggle', ['wordhunt']],
    ['racing', ['sidekick', 'dustkick', 'wordrace']],
    ['snake', ['snake']],
    ['memory', ['simon', 'chimp', 'visualmemory']],
    ['minesweeper', ['minesweeper']],
    ['hangman', ['hangwoman']],
    ['dots and boxes', ['dotsandboxes']],
    ['puzzle', ['arrows']],
    ['one phone', ['fenderbender']],
    ['solo', ['tictactoe', 'yacht']],
    ['fast', ['reaction', 'aim']],
    ['spy', ['spyfair']],
    ['ping pong', ['pong']],
    ['table tennis', ['pong']],
    ['hockey', ['airhockey']],
  ])('"%s" finds the game', (query, expected) => {
    expect(searchGames(query).map(t => t.type)).toEqual(expect.arrayContaining(expected))
  })

  it.each(['scrabble', 'uno', 'chess', 'mastermind', 'bowling', 'ludo', 'kids', 'tetris', 'offline', 'funny'])(
    '"%s" names nothing here, so it finds nothing',
    (query) => {
      expect(searchGames(query)).toEqual([])
    },
  )

  it.each([
    ['conect four', 'connectfour'],
    ['chekers', 'checkers'],
    ['pictionery', 'sketch'],
    ['battleships', 'battleship'],
    ['yahtzeee', 'yacht'],
    ['trviia', 'trivia'],
  ])('forgives one typo in "%s"', (query, expected) => {
    expect(searchGames(query).map(t => t.type)).toContain(expected)
  })

  it('does not forgive two typos', () => {
    expect(searchGames('chekrs')).toEqual([])
  })

  it('needs every word to match', () => {
    expect(searchGames('connect golf')).toEqual([])
  })

  it('keeps only games that seat the number asked for', () => {
    const four = searchGames('4 players').map(t => t.type)
    expect(four).not.toContain('tictactoe')
    const two = searchGames('2 player').map(t => t.type)
    expect(two).not.toContain('codewords')
  })

  it('combines a player count with a word', () => {
    const types = searchGames('4 player word').map(t => t.type)
    expect(types).toContain('codewords')
    expect(types).not.toContain('wordduel')
  })

  it('lists games matched by name before games matched by description', () => {
    expect(searchGames('draw')[0].type).toBe('sketch')
  })
})
