import { describe, it, expect } from 'vitest'
import {
  activePartySeats, applyPartyJoin, ghostsToSweep, inviteSeatsLine, inviteSummary, isMyTurn, midJoinOffer, midJoinSeatTime, openSeat, partyJoinPlan,
  pickRoomHost, roomAnnouncement, seatedIds, spectatorCount, waitingForLabel,
} from './roomLogic'

const NOW = 10_000_000
const seat = (id, joinedAt, extra = {}) => ({ name: id.toUpperCase(), playerId: id, joinedAt, ...extra })

describe('pickRoomHost', () => {
  it('is the creator (earliest join) while they are online', () => {
    const players = { zed: seat('zed', 1), amy: seat('amy', 2) }
    expect(pickRoomHost(players)).toBe('zed')
  })

  it('hands over to the next player to have joined when the creator is offline', () => {
    const players = { zed: seat('zed', 1, { online: false }), bob: seat('bob', 2), amy: seat('amy', 3) }
    expect(pickRoomHost(players)).toBe('bob')
  })

  it('falls back to the creator when nobody looks online', () => {
    const players = { zed: seat('zed', 1, { online: false }), bob: seat('bob', 2, { online: false }) }
    expect(pickRoomHost(players)).toBe('zed')
  })

  it('keeps the creator while another tab of theirs is still connected', () => {
    const players = { zed: seat('zed', 1, { online: false, conns: { t2: 1 } }), amy: seat('amy', 2) }
    expect(pickRoomHost(players)).toBe('zed')
  })

  it('honours a transferred host while they are seated and online', () => {
    const players = { zed: seat('zed', 1), amy: seat('amy', 2) }
    expect(pickRoomHost(players, 'amy')).toBe('amy')
    expect(pickRoomHost({ ...players, amy: seat('amy', 2, { online: false }) }, 'amy')).toBe('zed')
    expect(pickRoomHost(players, 'gone')).toBe('zed')
  })

  it('returns null for an empty room', () => {
    expect(pickRoomHost({})).toBe(null)
  })
})

describe('partyJoinPlan', () => {
  it('lets a seated player reclaim in any status', () => {
    expect(partyJoinPlan({ players: { me: seat('me', 1) }, myId: 'me', status: 'playing' })).toEqual({ action: 'reclaim' })
  })

  it('seats latecomers only in the lobby, or mid-match where the game allows it', () => {
    const players = { a: seat('a', 1) }
    expect(partyJoinPlan({ players, myId: 'me', status: 'playing', maxPlayers: 8 })).toEqual({ action: 'spectate' })
    expect(partyJoinPlan({ players, myId: 'me', status: 'finished', maxPlayers: 8 })).toEqual({ action: 'spectate' })
    expect(partyJoinPlan({ players, myId: 'me', status: 'waiting', maxPlayers: 8 })).toEqual({ action: 'join' })
    expect(partyJoinPlan({ players, myId: 'me', status: 'playing', maxPlayers: 8, midJoin: true })).toEqual({ action: 'join' })
    expect(partyJoinPlan({ players, myId: 'me', status: 'finished', maxPlayers: 8, midJoin: true })).toEqual({ action: 'spectate' })
  })

  it('spectates a full room — ghosts included, until a member sweeps them', () => {
    const players = { a: seat('a', 1), g: seat('g', 2, { online: false, offlineAt: NOW - 300_000 }) }
    expect(partyJoinPlan({ players, myId: 'me', status: 'waiting', maxPlayers: 2, now: NOW })).toEqual({ action: 'spectate' })
  })

  it('ignores malformed entries when counting', () => {
    const players = { a: seat('a', 1), junk: { online: false } }
    expect(partyJoinPlan({ players, myId: 'me', status: 'waiting', maxPlayers: 2 })).toEqual({ action: 'join' })
  })
})

describe('ghostsToSweep', () => {
  const full = {
    a: seat('a', 1),
    g1: seat('g1', 2, { online: false, offlineAt: NOW - 120_000 }),
    g2: seat('g2', 3, { online: false, offlineAt: NOW - 300_000 }),
    fresh: seat('fresh', 4, { online: false, offlineAt: NOW - 5_000 }),
  }

  it('frees only as many places as the waiting players need, longest-gone first', () => {
    expect(ghostsToSweep({ players: full, status: 'waiting', maxPlayers: 4, waiting: 1, now: NOW })).toEqual(['g2'])
    expect(ghostsToSweep({ players: full, status: 'waiting', maxPlayers: 4, waiting: 3, now: NOW })).toEqual(['g2', 'g1'])
  })

  it('never sweeps a seat that only just dropped, or an online one', () => {
    const swept = ghostsToSweep({ players: full, status: 'waiting', maxPlayers: 4, waiting: 5, now: NOW })
    expect(swept).not.toContain('fresh')
    expect(swept).not.toContain('a')
  })

  // Asked for: all six friends stay in. A party from a party game's own room
  // saves no size, so sweeping one of more than four would only shrink it.
  it('keeps an away friend in a party of six with no saved size', () => {
    const players = { ...full, d: seat('d', 5), e: seat('e', 6) }
    const game = { partyRoom: true, gameType: 'party', status: 'waiting', players }
    const lobby = { type: 'party', nPlayer: true, maxPlayers: 4 }
    expect(ghostsToSweep({ players, status: 'waiting', maxPlayers: 6, waiting: 1, now: NOW, game, cfg: lobby })).toEqual([])
  })

  it('does nothing mid-round, with nobody waiting, or with room to spare', () => {
    expect(ghostsToSweep({ players: full, status: 'playing', maxPlayers: 4, waiting: 1, now: NOW })).toEqual([])
    expect(ghostsToSweep({ players: full, status: 'waiting', maxPlayers: 4, waiting: 0, now: NOW })).toEqual([])
    expect(ghostsToSweep({ players: full, status: 'waiting', maxPlayers: 8, waiting: 1, now: NOW })).toEqual([])
  })
})

describe('applyPartyJoin', () => {
  it('adds my seat', () => {
    const players = { a: seat('a', 1) }
    const mine = seat('me', 9)
    expect(applyPartyJoin(players, { action: 'join' }, mine)).toEqual({ a: players.a, me: mine })
  })

  it('returns null unless the plan is a join', () => {
    expect(applyPartyJoin({}, { action: 'spectate' }, seat('me', 1))).toBe(null)
  })
})

describe('activePartySeats', () => {
  it('ignores ghosts and malformed entries', () => {
    const players = { a: seat('a', 1), g: seat('g', 2, { online: false }), junk: { online: false } }
    expect(activePartySeats(players, NOW)).toEqual(['a'])
  })
})

describe('inviteSummary', () => {
  it('describes a 2P room with a free seat', () => {
    const game = { status: 'waiting', players: { X: { name: 'Ann', avatar: 'cat', playerId: 'a' } } }
    expect(inviteSummary(game, { nPlayer: false })).toEqual({
      party: false, hostName: 'Ann', hostAvatar: 'cat', playerCount: 1, capacity: 2, seatsLeft: 1, joinsNextRound: false,
    })
  })

  it('reports a full 2P room', () => {
    const game = { status: 'playing', players: { X: { name: 'Ann' }, O: { name: 'Bo' } } }
    expect(inviteSummary(game, {}).seatsLeft).toBe(0)
  })

  it('describes a party room, counting only present seats', () => {
    const game = {
      status: 'playing',
      players: { h: seat('h', 1, { avatar: 'fox' }), b: seat('b', 2), g: seat('g', 3, { online: false }) },
    }
    const s = inviteSummary(game, { nPlayer: true, maxPlayers: 8 })
    expect(s).toMatchObject({ party: true, hostName: 'H', hostAvatar: 'fox', playerCount: 2, capacity: 8, seatsLeft: 6, joinsNextRound: true, midJoin: false })
  })

  it('flags a match a visitor can join mid-way (registry midJoin) only while it is playing', () => {
    const players = { h: seat('h', 1) }
    expect(inviteSummary({ status: 'playing', players }, { nPlayer: true, midJoin: true }).midJoin).toBe(true)
    expect(inviteSummary({ status: 'waiting', players }, { nPlayer: true, midJoin: true }).midJoin).toBe(false)
    expect(inviteSummary({ status: 'finished', players }, { nPlayer: true, midJoin: true }).midJoin).toBe(false)
  })
})

describe('midJoinOffer', () => {
  const room = (over = {}) => ({ status: 'playing', players: { h: seat('h', 1), b: seat('b', 2) }, ...over })
  it('offers JOIN to a watcher of a playing midJoin game', () => {
    expect(midJoinOffer({ game: room(), myId: 'w', midJoin: true })).toBe('open')
  })
  it('does not apply outside a playing midJoin game or to a seated player', () => {
    expect(midJoinOffer({ game: room(), myId: 'w', midJoin: false })).toBe(null)
    expect(midJoinOffer({ game: room({ status: 'waiting' }), myId: 'w', midJoin: true })).toBe(null)
    expect(midJoinOffer({ game: room({ status: 'finished' }), myId: 'w', midJoin: true })).toBe(null)
    expect(midJoinOffer({ game: room(), myId: 'h', midJoin: true })).toBe(null)
    expect(midJoinOffer({ game: null, myId: 'w', midJoin: true })).toBe(null)
  })
  it('says full at the cap and locked when the host locked the room', () => {
    expect(midJoinOffer({ game: room(), myId: 'w', midJoin: true, maxPlayers: 2 })).toBe('full')
    expect(midJoinOffer({ game: room({ locked: true }), myId: 'w', midJoin: true })).toBe('locked')
  })
  it('stays out of the way of a kicked or removed visitor (they get their own notice)', () => {
    expect(midJoinOffer({ game: room({ kicked: { w: true } }), myId: 'w', midJoin: true })).toBe(null)
    expect(midJoinOffer({ game: room({ removed: { w: true } }), myId: 'w', midJoin: true })).toBe(null)
  })
})

describe('midJoinSeatTime', () => {
  it('is the server time, but always after the round in flight started', () => {
    expect(midJoinSeatTime(5000, { round: { startedAt: 1000 } })).toBe(5000)
    expect(midJoinSeatTime(900, { round: { startedAt: 1000 } })).toBe(1001)
    expect(midJoinSeatTime(900, { round: {} })).toBe(900)
    expect(midJoinSeatTime(900, null)).toBe(900)
  })
})

describe('spectatorCount', () => {
  it('counts unique uids with a live connection, minus seated players', () => {
    const spectators = { s1: { p1: { name: 'A' }, p2: { name: 'A' } }, s2: { p3: { name: 'B' } }, me: { p4: {} }, empty: {} }
    expect(spectatorCount(spectators, ['me'])).toBe(2)
    expect(spectatorCount(null)).toBe(0)
  })
})

describe('seatedIds', () => {
  it('reads playerIds from either room family', () => {
    expect(seatedIds({ X: { playerId: 'a' }, O: { playerId: 'b' } })).toEqual(['a', 'b'])
    expect(seatedIds({ u1: { playerId: 'u1' }, bogus: { online: false } })).toEqual(['u1'])
  })
})

describe('openSeat', () => {
  it('offers a free 2P seat only in the lobby', () => {
    expect(openSeat({ status: 'waiting', players: { X: {} } })).toBe('O')
    expect(openSeat({ status: 'waiting', players: { O: {} } })).toBe('X')
    expect(openSeat({ status: 'waiting', players: { X: {}, O: {} } })).toBe(null)
    expect(openSeat({ status: 'playing', players: { X: {} } })).toBe(null)
  })
})

describe('isMyTurn', () => {
  it('needs a live round and a matching turn', () => {
    expect(isMyTurn({ status: 'playing', currentTurn: 'X' }, 'X')).toBe(true)
    expect(isMyTurn({ status: 'playing', currentTurn: 'O' }, 'X')).toBe(false)
    expect(isMyTurn({ status: 'finished', currentTurn: 'X' }, 'X')).toBe(false)
    expect(isMyTurn({ status: 'playing', currentTurn: 'X' }, null)).toBe(false)
  })
})

describe('roomAnnouncement', () => {
  const players = { X: { name: 'Ann' }, O: { name: 'Bo' } }
  it('speaks the turn for players and spectators', () => {
    expect(roomAnnouncement({ status: 'playing', currentTurn: 'X', players }, { me: 'X' })).toBe("It's your move.")
    expect(roomAnnouncement({ status: 'playing', currentTurn: 'O', players }, { me: 'X' })).toBe("Waiting for your opponent's move.")
    expect(roomAnnouncement({ status: 'playing', currentTurn: 'O', players }, { me: null })).toBe('Bo to move.')
  })

  it('speaks of a partner in co-op rooms', () => {
    expect(roomAnnouncement({ status: 'playing', currentTurn: 'O', players }, { me: 'X', coop: true })).toBe("Waiting for your partner's move.")
    expect(roomAnnouncement({ status: 'finished', winner: 'draw', players }, { me: 'X', coop: true })).toBe('Your team finished the match.')
    expect(waitingForLabel(true)).toBe('WAITING FOR PARTNER')
    expect(waitingForLabel(false)).toBe('WAITING FOR OPPONENT')
  })

  it('speaks the result', () => {
    expect(roomAnnouncement({ status: 'finished', winner: 'X', players }, { me: 'X' })).toBe('You won.')
    expect(roomAnnouncement({ status: 'finished', winner: 'X', players }, { me: 'O' })).toBe('Ann won.')
    expect(roomAnnouncement({ status: 'finished', winner: 'draw', players }, { me: 'O' })).toBe("It's a draw.")
  })

  it('never repeats the on-screen status labels verbatim', () => {
    const lines = [
      roomAnnouncement({ status: 'playing', currentTurn: 'X', players }, { me: 'X' }),
      roomAnnouncement({ status: 'playing', currentTurn: 'O', players }, { me: 'X' }),
      roomAnnouncement({ status: 'finished', winner: 'X', players }, { me: 'X' }),
      roomAnnouncement({ status: 'finished', winner: 'draw', players }, { me: 'X' }),
      roomAnnouncement({ status: 'finished', winner: 'draw', players }, { me: 'X', coop: true }),
      roomAnnouncement({ status: 'playing', currentTurn: 'O', players }, { me: 'X', coop: true }),
    ].map(l => l.toUpperCase())
    for (const label of ['YOUR TURN', "OPPONENT'S TURN", 'YOU WIN!', 'DRAW!', 'GAME OVER', 'MATCH OVER', 'WAITING FOR OPPONENT', 'WAITING FOR PARTNER']) {
      for (const line of lines) expect(line.includes(label)).toBe(false)
    }
  })

  it('is silent while waiting or for turnless real-time rounds', () => {
    expect(roomAnnouncement({ status: 'waiting', players }, { me: 'X' })).toBe(null)
    expect(roomAnnouncement({ status: 'playing', players }, { me: 'X' })).toBe(null)
  })

  it('names party players by uid', () => {
    const party = { u1: { name: 'Cy' } }
    expect(roomAnnouncement({ status: 'playing', currentTurn: 'u1', players: party }, { me: 'u2', party: true })).toBe('Cy to move.')
    expect(roomAnnouncement({ status: 'finished', winner: 'u1', players: party }, { me: 'u2', party: true })).toBe('Cy won.')
    expect(roomAnnouncement({ status: 'finished', players: party }, { me: 'u2', party: true })).toBe('Round over.')
  })
})

describe('inviteSeatsLine', () => {
  it('counts 2P seats and says when the room is full', () => {
    expect(inviteSeatsLine({ party: false, seatsLeft: 1 })).toBe('1 SEAT LEFT')
    expect(inviteSeatsLine({ party: false, seatsLeft: 0 })).toBe("ROOM FULL — YOU'LL WATCH")
  })
  it('describes party rooms, including a round in progress', () => {
    expect(inviteSeatsLine({ party: true, playerCount: 3, capacity: 8, seatsLeft: 5 })).toBe('3/8 PLAYERS · 5 SEATS LEFT')
    expect(inviteSeatsLine({ party: true, playerCount: 8, capacity: 8, seatsLeft: 0 })).toBe("8/8 PLAYERS · FULL — YOU'LL WATCH")
    expect(inviteSeatsLine({ party: true, playerCount: 3, capacity: 8, seatsLeft: 5, joinsNextRound: true })).toMatch(/JOIN NEXT ROUND/)
  })
  it('invites a guesser into a match in progress (registry midJoin)', () => {
    expect(inviteSeatsLine({ party: true, playerCount: 3, capacity: 8, seatsLeft: 5, joinsNextRound: true, midJoin: true }))
      .toBe('3/8 PLAYERS · MATCH IN PROGRESS — JOIN AS A GUESSER NEXT ROUND')
    expect(inviteSeatsLine({ party: true, playerCount: 8, capacity: 8, seatsLeft: 0, joinsNextRound: true, midJoin: true }))
      .toBe("8/8 PLAYERS · FULL — YOU'LL WATCH")
  })
  it('is empty without a room summary', () => {
    expect(inviteSeatsLine(null)).toBe(null)
    expect(inviteSeatsLine({ gameId: 'ABC123' })).toBe(null)
  })
})
