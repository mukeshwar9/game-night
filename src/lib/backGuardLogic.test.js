import { describe, expect, it } from 'vitest'
import { backGuardKind } from './backGuardLogic'

const seat = (uid, extra = {}) => ({ playerId: uid, name: uid.toUpperCase(), joinedAt: 1, ...extra })
const lobby = (players, extra = {}) => ({ gameType: 'party', partyRoom: true, status: 'waiting', players, ...extra })

describe('backGuardKind', () => {
  it('asks before a seated player leaves a party lobby with a friend in it', () => {
    const game = lobby({ a: seat('a'), b: seat('b') })
    expect(backGuardKind(game, { uid: 'a', nPlayer: true })).toBe('party')
    expect(backGuardKind(game, { uid: 'b', nPlayer: true })).toBe('party')
  })

  it('lets a player alone in the lobby leave', () => {
    expect(backGuardKind(lobby({ a: seat('a') }), { uid: 'a', nPlayer: true })).toBeNull()
    const friendAway = lobby({ a: seat('a'), b: seat('b', { online: false }) })
    expect(backGuardKind(friendAway, { uid: 'a', nPlayer: true })).toBeNull()
  })

  it('does not ask a visitor who holds no place in the party', () => {
    expect(backGuardKind(lobby({ a: seat('a'), b: seat('b') }), { uid: 'z', nPlayer: true })).toBeNull()
  })

  it('covers a party room waiting on a two-player game, queue included', () => {
    const game = lobby({ X: seat('a'), O: seat('b') }, { gameType: 'connectfour', queue: { c: { playerId: 'c', name: 'C', at: 2 } }, spectators: { c: { s: { at: 1 } } } })
    expect(backGuardKind(game, { uid: 'a', mySeat: 'X' })).toBe('party')
    expect(backGuardKind(game, { uid: 'c' })).toBe('party')
  })

  it('leaves a plain (non-party) waiting room alone', () => {
    const game = { gameType: 'connectfour', status: 'waiting', players: { X: seat('a'), O: seat('b') } }
    expect(backGuardKind(game, { uid: 'a', mySeat: 'X' })).toBeNull()
  })

  it('still guards a live round for seated players only', () => {
    const game = { gameType: 'connectfour', status: 'playing', players: { X: seat('a'), O: seat('b') } }
    expect(backGuardKind(game, { uid: 'a', mySeat: 'X' })).toBe('match')
    expect(backGuardKind(game, { uid: 'z', mySeat: null })).toBeNull()
    expect(backGuardKind({ ...game, status: 'finished' }, { uid: 'a', mySeat: 'X' })).toBeNull()
  })
})
