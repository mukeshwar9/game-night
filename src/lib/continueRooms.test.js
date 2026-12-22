import { describe, it, expect } from 'vitest'
import { deriveChip, getOpponent, isRoomOver, partyFriendsHere } from './continueRooms'

const twoPlayerGame = (overrides = {}) => ({
  gameType: 'tictactoe',
  status: 'playing',
  currentTurn: 'X',
  players: {
    X: { name: 'Alice', playerId: 'uid-alice', avatar: 'robot' },
    O: { name: 'Bob', playerId: 'uid-bob', avatar: 'ghost' },
  },
  ...overrides,
})

const partyGame = (overrides = {}) => ({
  gameType: 'wavelength',
  status: 'playing',
  players: {
    'uid-me': { name: 'Me', avatar: 'invader' },
    'uid-alice': { name: 'Alice', avatar: 'robot' },
    'uid-bob': { name: 'Bob', avatar: 'ghost' },
  },
  ...overrides,
})

describe('deriveChip', () => {
  it('shows WAITING FOR OPPONENT when status is waiting', () => {
    const game = twoPlayerGame({ status: 'waiting', players: { X: { name: 'Alice', playerId: 'uid-alice' } } })
    expect(deriveChip(game, 'uid-alice', null)).toEqual({ text: 'WAITING FOR OPPONENT', tone: 'dim' })
  })

  it('shows READY TO START when waiting with both seats filled', () => {
    const game = twoPlayerGame({ status: 'waiting' })
    expect(deriveChip(game, 'uid-alice', null)).toEqual({ text: 'READY TO START', tone: 'action' })
  })

  it('shows FINISHED win tone when I won', () => {
    const game = twoPlayerGame({ status: 'finished', winner: 'X' })
    expect(deriveChip(game, 'uid-alice', null)).toEqual({ text: 'FINISHED', tone: 'win' })
  })

  it('shows FINISHED dim tone when I lost', () => {
    const game = twoPlayerGame({ status: 'finished', winner: 'O' })
    expect(deriveChip(game, 'uid-alice', null)).toEqual({ text: 'FINISHED', tone: 'dim' })
  })

  it('shows FINISHED dim tone for a draw', () => {
    const game = twoPlayerGame({ status: 'finished', winner: 'draw' })
    expect(deriveChip(game, 'uid-alice', null)).toEqual({ text: 'FINISHED', tone: 'dim' })
  })

  it('shows YOUR TURN when playing and it is my seat', () => {
    const game = twoPlayerGame({ status: 'playing', currentTurn: 'X' })
    expect(deriveChip(game, 'uid-alice', null)).toEqual({ text: 'YOUR TURN', tone: 'action' })
  })

  it('shows WAITING FOR OPPONENT when playing and it is not my turn', () => {
    const game = twoPlayerGame({ status: 'playing', currentTurn: 'O' })
    expect(deriveChip(game, 'uid-alice', null)).toEqual({ text: 'WAITING FOR OPPONENT', tone: 'dim' })
  })

  it('resolves seat via playerId match in game.players', () => {
    const game = twoPlayerGame({ status: 'playing', currentTurn: 'O' })
    expect(deriveChip(game, 'uid-bob', null)).toEqual({ text: 'YOUR TURN', tone: 'action' })
  })

  it('falls back to sessionSeat when playerId is not found in players', () => {
    const game = twoPlayerGame({ status: 'playing', currentTurn: 'O', players: { X: { name: 'Alice', playerId: 'uid-alice' } } })
    expect(deriveChip(game, 'uid-unknown', 'O')).toEqual({ text: 'YOUR TURN', tone: 'action' })
  })

  it('shows IN PROGRESS for an unknown seat', () => {
    const game = twoPlayerGame({ status: 'playing', players: { X: { name: 'Alice', playerId: 'uid-alice' } } })
    expect(deriveChip(game, 'uid-unknown', null)).toEqual({ text: 'IN PROGRESS', tone: 'dim' })
  })

  it('shows IN PROGRESS for party games while playing', () => {
    const game = partyGame({ status: 'playing' })
    expect(deriveChip(game, 'uid-me', null)).toEqual({ text: 'IN PROGRESS', tone: 'dim' })
  })
})

describe('getOpponent', () => {
  it('returns the other seat for a 2P game', () => {
    const game = twoPlayerGame()
    expect(getOpponent(game, 'uid-alice', null)).toEqual({ name: 'Bob', avatar: 'ghost' })
  })

  it('returns null when the opponent seat is absent', () => {
    const game = twoPlayerGame({ players: { X: { name: 'Alice', playerId: 'uid-alice' } } })
    expect(getOpponent(game, 'uid-alice', null)).toBeNull()
  })

  it('returns the first other player plus extra count for party games', () => {
    const game = partyGame()
    const opp = getOpponent(game, 'uid-me', null)
    expect(opp.name).toBeDefined()
    expect(opp.extra).toBe(1)
  })

  it('returns null for party games with no other players', () => {
    const game = partyGame({ players: { 'uid-me': { name: 'Me', avatar: 'invader' } } })
    expect(getOpponent(game, 'uid-me', null)).toBeNull()
  })

  it('resolves seat via sessionSeat fallback', () => {
    const game = twoPlayerGame({ players: { X: { name: 'Alice', playerId: 'uid-alice' }, O: { name: 'Bob', playerId: 'uid-bob' } } })
    expect(getOpponent(game, 'uid-unknown', 'X')).toEqual({ name: 'Bob', avatar: undefined })
  })
})

describe('isRoomOver', () => {
  const now = 1_000_000_000_000
  const H = 60 * 60 * 1000
  it('keeps a just-finished match for the rematch window, then drops it', () => {
    const g = twoPlayerGame({ status: 'finished', winner: 'X' })
    expect(isRoomOver(g, now - 0.5 * H, now)).toBe(false)
    expect(isRoomOver(g, now - 2 * H, now)).toBe(true)
  })
  it('drops a room nobody joined after six hours', () => {
    const g = twoPlayerGame({ status: 'waiting', players: { X: { name: 'A', playerId: 'a' } } })
    expect(isRoomOver(g, now - 5 * H, now)).toBe(false)
    expect(isRoomOver(g, now - 7 * H, now)).toBe(true)
  })
  it('drops a played-out room after a day, keeps a live one', () => {
    const g = twoPlayerGame({ status: 'playing', currentTurn: 'O' })
    expect(isRoomOver(g, now - 8 * H, now)).toBe(false)
    expect(isRoomOver(g, now - 25 * H, now)).toBe(true)
  })
  it('keeps an unwaited-on party lobby for the day, and rooms with no timestamp', () => {
    expect(isRoomOver(partyGame({ status: 'waiting' }), now - 8 * H, now)).toBe(false)
    expect(isRoomOver(twoPlayerGame({ status: 'finished' }), undefined, now)).toBe(false)
  })
})

describe('partyFriendsHere', () => {
  const party = (players, extra = {}) => ({ partyRoom: true, status: 'waiting', players, ...extra })
  const me = { playerId: 'me', name: 'Me' }
  const ben = { playerId: 'ben', name: 'Ben' }

  it('names the friends still in my party, and labels the row PARTY OPEN', () => {
    const game = party({ me, ben })
    expect(partyFriendsHere(game, 'me')).toEqual(['Ben'])
    expect(deriveChip(game, 'me')).toEqual({ text: 'PARTY OPEN', tone: 'action' })
  })

  it('is empty when they have gone, or the room is not a party or not mine', () => {
    expect(partyFriendsHere(party({ me, ben: { ...ben, online: false } }), 'me')).toEqual([])
    expect(partyFriendsHere({ status: 'waiting', players: { me, ben } }, 'me')).toEqual([])
    expect(partyFriendsHere(party({ ben }), 'me')).toEqual([])
  })
})
