// Intent (party vote): "the lobby deals three covers that fit the people
// present and avoid the last few played. Everyone taps one […]; the host starts
// the winner or breaks a tie. SUGGEST A GAME adds a card and DEAL 3 MORE swaps
// them."
// Intent (steady list): the host's game list keeps its height when the cards
// are dealt again, so the table always takes the room of three dealt cards.
import { describe, it, expect } from 'vitest'
import { GAME_TYPES } from './games'
import { playableAt } from './partyLogic'
import { closeVote, redeal, refreshDeal, tableCards, tally, withOpenPlaces } from './partyVoteLogic'

const cfg = (type) => GAME_TYPES.find(g => g.type === type)
// Deterministic draws that still walk the whole pool.
const rolls = () => { let i = 0; return () => ((i += 7) % 11) / 11 }

describe('dealing', () => {
  it.each([2, 3, 4])('deals three different games everyone can play with %i people', (n) => {
    const rng = rolls()
    for (let i = 0; i < 40; i++) {
      const { cards } = redeal(null, GAME_TYPES, n, rng)
      expect(new Set(cards).size).toBe(3)
      for (const type of cards) {
        expect(playableAt(cfg(type), n).fit).toBe('all')
        // A variant is dealt only where it stands for its base card.
        if (!cfg(type).standsForBase) expect(cfg(type).variantOf).toBeUndefined()
      }
    }
  })

  it('leaves out the recently played and, on DEAL 3 MORE, the cards on the table', () => {
    const rng = rolls()
    const recent = ['sketch', 'herd', 'fibbage', 'trivia']
    let vote = { recent }
    for (let i = 0; i < 40; i++) {
      const before = vote.cards || []
      vote = redeal(vote, GAME_TYPES, 3, rng)
      for (const type of vote.cards) expect([...recent, ...before]).not.toContain(type)
    }
  })

  it('counts a mode as recently played when its card was', () => {
    const rng = rolls()
    for (let i = 0; i < 60; i++) {
      expect(redeal({ recent: ['chainreaction'] }, GAME_TYPES, 3, rng).cards).not.toContain('chainreaction4')
    }
  })

  it('leaves a deal alone while it fits, and replaces only the cards that stop fitting', () => {
    const vote = { cards: ['trivia', 'sketch', 'connectfour'], picks: { a: 'sketch', b: 'connectfour' } }
    expect(refreshDeal(vote, GAME_TYPES, 2, rolls())).toBeNull()
    const next = refreshDeal(vote, GAME_TYPES, 3, rolls())
    expect(next.cards.slice(0, 2)).toEqual(['trivia', 'sketch'])
    expect(next.cards).not.toContain('connectfour')
    expect(next.picks).toEqual({ a: 'sketch' })
  })

  it('DEAL 3 MORE keeps a suggested card and its votes, and clears the other votes', () => {
    const vote = { cards: ['trivia', 'sketch', 'herd'], extra: { b: 'fibbage' }, picks: { a: 'sketch', b: 'fibbage' } }
    const next = redeal(vote, GAME_TYPES, 3, rolls())
    expect(next.extra).toEqual({ b: 'fibbage' })
    expect(next.picks).toEqual({ b: 'fibbage' })
    expect(next.cards).not.toContain('fibbage')
  })
})

describe('a table that never changes height', () => {
  it('a new deal leaves out a suggested game, which has a card already', () => {
    const vote = { cards: ['quiver', 'onitama', 'pong'], extra: { a: 'trivia', b: 'sketch', c: 'herd' } }
    const rng = rolls()
    for (let i = 0; i < 40; i++) {
      const shown = tableCards(refreshDeal(vote, GAME_TYPES, 3, rng), GAME_TYPES, 3)
      expect(shown).toHaveLength(6)
    }
  })

  it('keeps a place for a card that stopped fitting, ahead of the suggestions', () => {
    const vote = { cards: ['herd', 'trivia', 'sketch'], extra: { a: 'connectfour' } }
    const places = withOpenPlaces(vote, tableCards(vote, GAME_TYPES, 2))
    expect(places.map(c => c && c.type)).toEqual(['trivia', 'sketch', null, 'connectfour'])
  })

  it('keeps three places before the first deal, and none once three cards are dealt', () => {
    expect(withOpenPlaces(null, tableCards(null, GAME_TYPES, 2))).toEqual([null, null, null])
    const vote = { cards: ['trivia', 'sketch', 'aim'], extra: { a: 'sketch' } }
    expect(withOpenPlaces(vote, tableCards(vote, GAME_TYPES, 2)).map(c => c && c.type)).toEqual(['trivia', 'sketch', 'aim'])
  })
})

describe('the table', () => {
  it('adds suggestions after the deal, once each, with who asked', () => {
    const cards = tableCards({ cards: ['trivia', 'sketch', 'herd'], extra: { a: 'connectfour', b: 'connectfour', c: 'herd' } }, GAME_TYPES, 3)
    expect(cards.map(c => c.type)).toEqual(['trivia', 'sketch', 'herd', 'connectfour'])
    expect(cards[3]).toEqual({ type: 'connectfour', rotate: true, by: ['a', 'b'] })
    expect(cards[2].by).toEqual(['c'])
  })

  it('counts only people present and names every leader in a tie', () => {
    const cards = [{ type: 'trivia' }, { type: 'sketch' }, { type: 'herd' }]
    const vote = { picks: { a: 'trivia', b: 'sketch', gone: 'sketch' } }
    const result = tally(vote, cards, ['a', 'b', 'c'])
    expect(result.voters).toEqual({ trivia: ['a'], sketch: ['b'], herd: [] })
    expect(result.leaders).toEqual(['trivia', 'sketch'])
    expect(result.voted).toBe(2)
    expect(result.everyone).toBe(false)
    expect(tally(vote, cards, ['a', 'b']).everyone).toBe(true)
    expect(tally(null, cards, ['a']).leaders).toEqual([])
  })
})

it('a started game clears the table and joins the recently played, newest first', () => {
  const played = ['herd', 'trivia', 'fibbage', 'sketch']
  const vote = { cards: ['herd'], picks: { a: 'herd' }, extra: { a: 'sim' }, recent: played }
  expect(closeVote(vote, GAME_TYPES, 'connectfour5')).toEqual({
    recent: ['connectfour', 'herd', 'trivia', 'fibbage'],
  })
  expect(closeVote(vote, GAME_TYPES, 'sketch').recent).toEqual(['sketch', 'herd', 'trivia', 'fibbage'])
})
