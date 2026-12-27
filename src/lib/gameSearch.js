// @ts-check
import { GAME_TYPES, LISTED_GAMES, GAME_CATEGORIES } from './games'

// What people call a game when that is not its name here, comma separated.
// Only search reads this: nothing shows these names. Variants inherit their
// base game's.
const EVERYDAY_NAMES = {
  tictactoe: 'tic tac toe, ttt, xo, noughts and crosses',
  connectfour: 'connect 4, 4 in a row',
  reversi: 'othello',
  checkers: 'draughts',
  hangwoman: 'hangman',
  dotsandboxes: 'dots and boxes',
  minesweeper: 'minesweeper',
  pong: 'ping pong, table tennis',
  yacht: 'yahtzee',
  math: 'maths, arithmetic',
  fenderbender: 'cars',
  bonkbuggies: 'cars',
  sketch: 'drawing, draw, pictionary, scribble',
  trivia: 'quiz',
  headsup: 'charades, taboo',
  password: 'taboo',
  codewords: 'codenames',
  spyfair: 'spyfall, mafia, impostor, imposter',
  chameleon: 'mafia, impostor, imposter',
  wordduel: 'wordle',
  wordrace: 'wordle',
  wordcoop: 'wordle',
  wordhunt: 'boggle',
}

// Query words that mean another word the catalog already uses.
const SAME_WORD = { racing: 'race' }

// Names of games we do not have that sit one letter from a word we do.
const NEVER_CORRECTED = new Set(['scrabble'])

// Shorter words are too often one letter from an unrelated one (kids, kim's).
const TYPO_MIN_LENGTH = 5

const COUNT_WORDS = { one: 1, two: 2, three: 3, four: 4 }

const wordsOf = (text) => text
  .toLowerCase()
  .replace(/['’]/g, '')
  .replace(/×/g, 'x')
  .split(/[^a-z0-9?]+/)
  .filter(w => w && w !== 'and')

const categoryLabelFor = (categoryId) => {
  const cat = GAME_CATEGORIES.find(c => c.id === categoryId)
  return cat ? `${cat.label} ${cat.full}` : ''
}

function indexOf(t) {
  const base = t.variantOf ? GAME_TYPES.find(g => g.type === t.variantOf) : null
  const names = [
    t.label, t.cardLabel, t.variantLabel, base?.label, base?.cardLabel,
    ...(EVERYDAY_NAMES[t.type] || '').split(','),
    ...(EVERYDAY_NAMES[t.variantOf] || '').split(','),
  ].filter(Boolean).map(wordsOf)
  const text = wordsOf([t.desc, t.variantBlurb, categoryLabelFor(t.category)].filter(Boolean).join(' '))
  const nameWords = [...names.flat(), ...names.map(n => n.join(''))]
  return {
    nameWords,
    words: [...nameWords, ...text],
    coop: t.coop === true || /\bco op\b/.test([...names.flat(), ...text].join(' ')),
  }
}

let cached
// Built on first search: games.js may still be loading when this module does.
const catalogIndex = () => (cached ??= LISTED_GAMES.map(t => ({ t, ...indexOf(t) })))

/** Whether one insert, delete, swap of neighbours or changed letter turns `a` into `b`. */
function oneTypoApart(a, b) {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (a.length === b.length) {
    return a.slice(i + 1) === b.slice(i + 1)
      || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  }
  const [short, long] = a.length < b.length ? [a, b] : [b, a]
  return short.slice(i) === long.slice(i + 1)
}

// A word matches the start of any word, or (four letters up) the inside of a
// name, so "sweeper" still finds MINESWEEPER without "car" finding SCARE.
const hits = (words, nameWords, token) => words.some(w => w.startsWith(token))
  || (token.length >= 4 && nameWords.some(w => w.includes(token)))

/**
 * Pulls "2 player", "4 players", "solo" and "co-op" out of a query; what is
 * left is matched as words.
 */
function parseQuery(query) {
  const wanted = { players: 0, solo: false, coop: false }
  let rest = query.toLowerCase()
  rest = rest.replace(/\b(\d+|one|two|three|four)[\s-]*players?\b/g, (_, n) => {
    const count = COUNT_WORDS[n] ?? Number(n)
    if (count === 1) wanted.solo = true
    else wanted.players = count
    return ' '
  })
  rest = rest.replace(/\b(solo|single[\s-]*player)\b/g, () => { wanted.solo = true; return ' ' })
  rest = rest.replace(/\bco[\s-]?op(erative)?\b/g, () => { wanted.coop = true; return ' ' })
  return { ...wanted, tokens: wordsOf(rest).map(w => SAME_WORD[w] ?? w) }
}

const seats = (t, n) => (t.nPlayer ? n >= (t.minPlayers || 2) && n <= (t.maxPlayers || 8) : n === 2)
  || (n >= 2 && n <= (t.localMaxPlayers || 0))

// Every word of the query must be found; one typo is forgiven in a word that
// matches nothing as typed. Games matched by name come first. Variant entries
// (e.g. ULTIMATE TTT) are included as standalone results so searching their
// name or blurb surfaces them even though they're normally hidden from the grid.
/**
 * @param {string} query
 * @param {{ excludePredicate?: (type: any) => boolean }} [options]
 */
export function searchGames(query, { excludePredicate } = {}) {
  if (!(query || '').trim()) return []
  const { tokens, players, solo, coop } = parseQuery(query)
  if (!tokens.length && !players && !solo && !coop) return []
  const index = catalogIndex()
  const matchers = tokens.map(token => {
    const typo = token.length >= TYPO_MIN_LENGTH && !NEVER_CORRECTED.has(token)
      && !index.some(e => hits(e.words, e.nameWords, token))
    return typo
      ? { inAny: (e) => e.nameWords.some(w => oneTypoApart(token, w)), inName: () => true }
      : { inAny: (e) => hits(e.words, e.nameWords, token), inName: (e) => hits(e.nameWords, e.nameWords, token) }
  })
  const found = index.filter(e => !excludePredicate?.(e.t)
    && (!players || seats(e.t, players))
    && (!solo || e.t.solo === true)
    && (!coop || e.coop)
    && matchers.every(m => m.inAny(e)))
  const byName = (e) => matchers.every(m => m.inName(e))
  return [...found.filter(byName), ...found.filter(e => !byName(e))].map(e => e.t)
}

/**
 * Terms offered when a search finds nothing: broad words that each match
 * several games (checked in gameSearch.test.js), so a dead end becomes a
 * way back into the catalog.
 */
export const SUGGESTED_SEARCH_TERMS = Object.freeze(['word', 'race', 'party', 'bluff', 'card'])

/**
 * The suggestions that find something in the caller's scope, so a picker
 * that hides some games never suggests a term leading to another dead end.
 * @param {(term: string) => boolean} hasResults
 */
export function suggestedSearchTerms(hasResults) {
  return SUGGESTED_SEARCH_TERMS.filter(term => hasResults(term))
}
