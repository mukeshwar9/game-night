import { describe, it, expect } from 'vitest'
import {
  shellActive, isPartyFamily, parseShellView, toggleShellView, toggleShellMinimised,
  turnUid, shellTiles, tickerLine, DEFAULT_SHELL_VIEW, effectiveShellView, restoredShellView, liveVideoUids,
} from './partyShellLogic'

const online = { conns: { c1: true } }
const party = (extra = {}) => ({
  partyRoom: true,
  status: 'waiting',
  players: {
    a: { playerId: 'a', name: 'ANA', avatar: 'K1a', joinedAt: 1, ...online },
    b: { playerId: 'b', name: 'BO', avatar: 'K1b', joinedAt: 2, ...online },
    c: { playerId: 'c', name: 'CY', avatar: 'K1c', joinedAt: 3, online: false },
  },
  ...extra,
})

describe('shellActive', () => {
  it('is on only for party rooms', () => {
    expect(shellActive({ partyRoom: true })).toBe(true)
    expect(shellActive({ partyRoom: false })).toBe(false)
    expect(shellActive({})).toBe(false)
    expect(shellActive(null)).toBe(false)
  })
})

describe('isPartyFamily', () => {
  it('tells uid-keyed seats from X/O seats', () => {
    expect(isPartyFamily(party())).toBe(true)
    expect(isPartyFamily({ players: { X: { playerId: 'a' } } })).toBe(false)
  })
})

describe('view', () => {
  it('parses stored values and falls back to big tiles', () => {
    expect(parseShellView('strip')).toBe('strip')
    expect(parseShellView('mini')).toBe('mini')
    expect(parseShellView('weird')).toBe(DEFAULT_SHELL_VIEW)
    expect(parseShellView(null)).toBe('tiles')
  })
  it('toggles between big tiles and strip, never by itself', () => {
    expect(toggleShellView('tiles')).toBe('strip')
    expect(toggleShellView('strip')).toBe('tiles')
    expect(toggleShellView('mini')).toBe('tiles')
  })
  it('minimises from the strip and opens back to it', () => {
    expect(toggleShellMinimised('strip')).toBe('mini')
    expect(toggleShellMinimised('mini')).toBe('strip')
  })
  it('a stored fold opens as the strip; the other picks stand', () => {
    expect(restoredShellView('mini')).toBe('strip')
    expect(restoredShellView('strip')).toBe('strip')
    expect(restoredShellView('tiles')).toBe('tiles')
    expect(restoredShellView(null)).toBe(DEFAULT_SHELL_VIEW)
  })
  it('lists the seated players whose camera is live, skipping invite tiles', () => {
    const tiles = [{ uid: 'a' }, { uid: 'b' }, { uid: null, invite: true }]
    expect(liveVideoUids(tiles, { a: { video: {} }, b: { muted: true } })).toEqual(['a'])
    expect(liveVideoUids(tiles, undefined)).toEqual([])
  })
  it('leaves the viewer\'s own camera out of the cue', () => {
    const tiles = [{ uid: 'me' }, { uid: 'b' }]
    expect(liveVideoUids(tiles, { me: { video: {} } }, 'me')).toEqual([])
    expect(liveVideoUids(tiles, { me: { video: {} }, b: { video: {} } }, 'me')).toEqual(['b'])
  })
})

describe('turnUid', () => {
  it('maps a 2P symbol to the seated uid', () => {
    const g = { status: 'playing', currentTurn: 'O', players: { X: { playerId: 'a' }, O: { playerId: 'b' } } }
    expect(turnUid(g)).toBe('b')
  })
  it('reads a uid turn in party games and is null when not playing', () => {
    expect(turnUid({ status: 'playing', currentTurn: 'a', players: { a: {} } })).toBe('a')
    expect(turnUid({ status: 'playing', currentTurn: 'zz', players: { a: {} } })).toBe(null)
    expect(turnUid({ status: 'waiting', currentTurn: 'X', players: { X: { playerId: 'a' } } })).toBe(null)
    expect(turnUid({ status: 'finished', currentTurn: 'a', players: { a: {} } })).toBe(null)
  })
})

describe('shellTiles', () => {
  it('numbers seats in join order, marks the host and presence', () => {
    const tiles = shellTiles(party(), { hostUid: 'a' })
    expect(tiles.map(t => [t.seat, t.uid])).toEqual([[1, 'a'], [2, 'b'], [3, 'c']])
    expect(tiles[0].isHost).toBe(true)
    expect(tiles[1].isHost).toBe(false)
    expect(tiles.map(t => t.online)).toEqual([true, true, false])
  })
  it('adds invite tiles for empty seats in the lobby only', () => {
    expect(shellTiles(party(), { inLobby: true }).map(t => t.invite)).toEqual([false, false, false, true])
    expect(shellTiles(party(), { inLobby: false })).toHaveLength(3)
  })
  it('never shows more than four', () => {
    const g = party()
    g.players.d = { playerId: 'd', name: 'DI', joinedAt: 4 }
    g.players.e = { playerId: 'e', name: 'EV', joinedAt: 5 }
    expect(shellTiles(g, { inLobby: true })).toHaveLength(4)
  })
  // Asked for: your own face always shows in the party header.
  const six = () => {
    const g = party()
    for (const [i, uid] of ['d', 'e', 'f'].entries()) g.players[uid] = { playerId: uid, name: uid, joinedAt: 4 + i, ...online }
    return g
  }
  it.each([['e', ['a', 'b', 'c', 'e'], [1, 2, 3, 5]], ['f', ['a', 'b', 'c', 'f'], [1, 2, 3, 6]]])(
    'gives a viewer past the fourth seat (%s) the last tile, under their own number',
    (myUid, uids, seats) => {
      const tiles = shellTiles(six(), { myUid })
      expect(tiles.map(t => t.uid)).toEqual(uids)
      expect(tiles.map(t => t.seat)).toEqual(seats)
    },
  )
  // docs/PARTY-SHELL.md: the two players' faces carry their X / O and match score.
  const sixPlaying = (x, o) => {
    const everyone = six().players
    return {
      partyRoom: true, status: 'playing', currentTurn: 'X', scores: { X: 2, O: 1 },
      players: { X: everyone[x], O: everyone[o] },
      queue: Object.fromEntries(Object.entries(everyone).filter(([uid]) => uid !== x && uid !== o).map(([uid, p]) => [uid, { ...p, at: p.joinedAt }])),
    }
  }
  it.each([
    ['d', 'a', 'f', ['a', 'b', 'd', 'f']],
    ['e', 'f', 'a', ['a', 'b', 'e', 'f']],
    ['e', 'f', 'd', ['a', 'd', 'e', 'f']],
  ])('keeps both players, then the viewer %s', (myUid, x, o, uids) => {
    const tiles = shellTiles(sixPlaying(x, o), { myUid })
    expect(tiles.map(t => t.uid)).toEqual(uids)
    expect(tiles.filter(t => t.symbol).map(t => [t.uid, t.symbol, t.score]).sort()).toEqual([[x, 'X', 2], [o, 'O', 1]].sort())
  })
  it('keeps a party game turn holder past the fourth seat beside the viewer', () => {
    const g = { ...six(), status: 'playing', currentTurn: 'e' }
    expect(shellTiles(g, { myUid: 'f' }).map(t => t.uid)).toEqual(['a', 'b', 'e', 'f'])
  })
  it('keeps the artist past the fourth seat beside the viewer', () => {
    const mark = (_game, uid) => ({ role: uid === 'e' ? 'artist' : null, score: 0 })
    expect(shellTiles(six(), { myUid: 'f', mark }).map(t => t.uid)).toEqual(['a', 'b', 'e', 'f'])
  })
  it('leaves the first four in place for one of them or a spectator', () => {
    for (const myUid of ['b', 'nobody', null]) {
      expect(shellTiles(six(), { myUid }).map(t => t.uid)).toEqual(['a', 'b', 'c', 'd'])
    }
  })
  it('keeps queued players as watching in a 2P game', () => {
    const g = {
      partyRoom: true, status: 'playing', currentTurn: 'X',
      players: { X: { playerId: 'a', name: 'ANA', joinedAt: 1 }, O: { playerId: 'b', name: 'BO', joinedAt: 2 } },
      presence: { X: online, O: online },
      queue: { c: { playerId: 'c', name: 'CY', joinedAt: 3, at: 3 } },
    }
    const tiles = shellTiles(g)
    expect(tiles.map(t => t.seatState)).toEqual(['playing', 'playing', 'watching'])
    expect(tiles[0].turn).toBe(true)
  })
  it('carries what a party game marks on its players, never in the lobby', () => {
    const mark = (_game, uid) => (uid === 'c' ? null : { role: uid === 'a' ? 'artist' : null, score: 30 })
    const tiles = shellTiles(party({ status: 'playing' }), { mark })
    expect(tiles.map(t => [t.role, t.score, t.symbol])).toEqual([['artist', 30, null], [null, 30, null], [null, null, null]])
    expect(shellTiles(party(), { mark, inLobby: true }).every(t => t.score === null && t.role === null)).toBe(true)
  })
  it('carries the 2P symbol and match score on the two players only', () => {
    const g = {
      partyRoom: true, status: 'playing', currentTurn: 'O',
      players: { X: { playerId: 'a', name: 'ANA', joinedAt: 1 }, O: { playerId: 'b', name: 'BO', joinedAt: 2 } },
      presence: { X: online, O: online },
      scores: { X: 2 },
      queue: { c: { playerId: 'c', name: 'CY', joinedAt: 3, at: 3 } },
    }
    const tiles = shellTiles(g)
    expect(tiles.map(t => [t.symbol, t.score])).toEqual([['X', 2], ['O', 0], [null, null]])
  })
  it('has no symbol or score in party games and on invite tiles', () => {
    const tiles = shellTiles(party({ scores: { a: 5 } }), { inLobby: true })
    expect(tiles.every(t => t.symbol === null && t.score === null)).toBe(true)
  })
})

describe('tickerLine', () => {
  const log = {
    m1: { by: 'a', name: 'ANA', text: 'hi', ts: 1 },
    m2: { by: 'b', name: 'BO', text: 'rude', ts: 2, hidden: true },
    m3: { by: 'c', name: 'CY', text: 'blocked one', ts: 3 },
  }
  it('is null for an empty room', () => {
    expect(tickerLine(undefined)).toBe(null)
  })
  it('takes the newest line, skipping hidden and blocked senders', () => {
    expect(tickerLine(log, { muted: { c: true } })?.text).toBe('hi')
    expect(tickerLine(log)?.text).toBe('blocked one')
  })
  it('flags sticker lines', () => {
    const img = `data:image/png;base64,${'A'.repeat(20)}`
    expect(tickerLine({ s: { by: 'a', text: '', img, ts: 5 } })?.img).toBe(true)
  })
})

describe('effectiveShellView', () => {
  it('keeps the pick upright and draws the dots row on a phone turned sideways', () => {
    expect(effectiveShellView('tiles', false)).toBe('tiles')
    expect(effectiveShellView('strip', false)).toBe('strip')
    expect(effectiveShellView('tiles', true)).toBe('mini')
    expect(effectiveShellView('strip', true)).toBe('mini')
  })
})
