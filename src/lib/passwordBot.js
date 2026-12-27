// passwordBot.js — pure bot-decision layer for the solo PASSWORD DUEL demo.
// NO React, NO Firebase, NO DOM.
//
// The bot clue-giver only ever puzzles over words in BOT_CLUE_DECK, each of
// which ships with a handful of hand-written one-word clues. That keeps its
// clues actually guessable for the human (a dictionary-free bot cannot infer a
// good clue from an arbitrary deck word). If a word's curated clues are spent,
// pickBotClue falls back to a legal generated hint so a round can never stall.
//
// The bot guesser is never told the word: it reads the player's clues against
// PASSWORD_ASSOCIATIONS and, like a human guesser, knows the word's length.
// pickBotGuess takes an injectable `rng` so tests can drive it.

import { PASSWORD_DECK } from './decks/password'
import { PASSWORD_ASSOCIATIONS } from './decks/passwordAssociations'
import {
  applyClueTimeout, applyGuessTimeout, inflectionsOf, normalizeText, spellingKey, startCluePhase,
  toList, validateClue,
} from './passwordLogic'

// Curated clue bank. Every clue is a single word that passes validateClue for
// its word (no containment either direction, 16 chars max). Four clues per word
// plus the generated fallbacks comfortably cover MAX_CLUES (5) guesses.
export const BOT_CLUE_DECK = [
  { word: 'apple', tier: 1, clues: ['fruit', 'red', 'orchard', 'juice'] },
  { word: 'chair', tier: 1, clues: ['furniture', 'seat', 'wooden', 'sitting'] },
  { word: 'river', tier: 1, clues: ['water', 'flow', 'stream', 'banks'] },
  { word: 'house', tier: 1, clues: ['home', 'building', 'roof', 'family'] },
  { word: 'bread', tier: 1, clues: ['toast', 'loaf', 'bakery', 'slice'] },
  { word: 'cloud', tier: 1, clues: ['sky', 'rain', 'fluffy', 'white'] },
  { word: 'flower', tier: 1, clues: ['petal', 'bloom', 'smell', 'vase'] },
  { word: 'ocean', tier: 1, clues: ['sea', 'salt', 'waves', 'deep'] },
  { word: 'table', tier: 1, clues: ['desk', 'legs', 'dinner', 'wood'] },
  { word: 'train', tier: 1, clues: ['railway', 'station', 'track', 'carriage'] },
  { word: 'guitar', tier: 1, clues: ['strings', 'music', 'instrument', 'band'] },
  { word: 'window', tier: 1, clues: ['glass', 'pane', 'view', 'frame'] },
  { word: 'garden', tier: 1, clues: ['plants', 'soil', 'flowers', 'grow'] },
  { word: 'castle', tier: 1, clues: ['fort', 'king', 'stone', 'tower'] },
  { word: 'pencil', tier: 1, clues: ['write', 'eraser', 'wood', 'sharp'] },
  { word: 'camera', tier: 1, clues: ['photo', 'lens', 'picture', 'flash'] },
  { word: 'bridge', tier: 1, clues: ['cross', 'river', 'span', 'road'] },
  { word: 'rocket', tier: 1, clues: ['launch', 'space', 'fast', 'moon'] },
]

// Always returns a clue string that validateClue accepts for `word`, or null in
// the (unreachable for the shipped decks) case that no candidate validates.
export function pickBotClue({ word, previousClues = [] }) {
  const normalized = normalizeText(word)
  const entry = BOT_CLUE_DECK.find(item => item.word === normalized)
  const candidates = entry ? [...entry.clues] : []
  const letter = normalized[0] || ''
  candidates.push(`starts${letter}`, `begins${letter}`, `initial${letter}`)
  for (let i = 0; i < 20; i += 1) candidates.push(`hint${letter}${i}`)
  for (const clue of candidates) {
    if (validateClue({ clue, word, previousClues }).valid) return clue
  }
  return null
}

// Each word's associations as spelling keys. The curated clues the bot gives
// are associations it must also understand.
const KNOWN_CLUES = new Map(PASSWORD_DECK.map(({ word }) => [word, [
  ...(PASSWORD_ASSOCIATIONS.get(word) ?? []),
  ...(BOT_CLUE_DECK.find(entry => entry.word === word)?.clues ?? []),
].map(spellingKey)]))

// The same word, allowing plurals and -ing/-ed forms either way.
function sameWord(a, b) {
  return a === b || inflectionsOf(a).has(b) || inflectionsOf(b).has(a)
}

// How strongly `clue` points at `word`: a listed association counts most; a
// clue that is itself a deck word listing `word` counts for less.
function clueWeight(clue, word) {
  if (KNOWN_CLUES.get(word)?.some(known => sameWord(known, clue))) return 2
  return KNOWN_CLUES.get(clue)?.some(known => sameWord(known, spellingKey(word))) ? 1 : 0
}

// The bot's guess: among words of the right length it has not tried, one that
// the most clues point at. With no clue it recognises, any of them.
export function pickBotGuess({ clues, guesses = [], wordLength, rng = Math.random }) {
  const given = toList(clues).map(c => spellingKey(c?.text)).filter(Boolean)
  const tried = new Set(toList(guesses).map(g => spellingKey(g?.text)))
  const untried = PASSWORD_DECK
    .map(entry => entry.word)
    .filter(word => !tried.has(spellingKey(word)))
  const rightLength = untried.filter(word => word.length === Number(wordLength))
  const pool = rightLength.length ? rightLength : untried
  const scores = pool.map(word => given.reduce((sum, clue) => sum + clueWeight(clue, word), 0))
  const best = Math.max(...scores)
  const top = pool.filter((_, i) => scores[i] === best)
  return top[Math.floor(rng() * top.length)]
}

// The solo demo's clock, run on every tick: ends the intro (arming the clue
// clock) and lets an expired clue or guess slot time out exactly as the room
// game does. Without it a guess sent after the 30 s guess clock was rejected
// forever (applyGuess refuses late guesses) and the round never ended.
// Returns the next round, or null when nothing is due.
export function advanceDemoClock(round, now = Date.now()) {
  if (!round) return null
  if (round.phase === 'intro') return round.endsAt && now >= round.endsAt ? startCluePhase(round, now) : null
  if (round.phase === 'clue') return applyClueTimeout(round, now)
  if (round.phase === 'guess') return applyGuessTimeout(round, now)
  return null
}
