import { describe, it, expect } from 'vitest'
import {
  dealSeats, dealtSymbols, seatOfSymbol, awayTurnOwner, isCpuSeat, pickCpuMove, skipAwayTurn,
} from './chainReaction4Logic'
import { applyChainReaction4Move, CR_CELL_COUNT } from './chainReactionLogic'

const on = (id) => ({ playerId: id, online: true })
const off = (id) => ({ playerId: id, online: false })

const room = (over = {}) => ({
  status: 'playing',
  currentTurn: 'X',
  crSeatSymbols: { ua: 'X', ub: 'O', uc: 'A', ud: 'B' },
  crEliminated: {},
  crPlaced: { X: true, O: true, A: true, B: true },
  ...over,
})

describe('dealtSymbols', () => {
  it('keeps only dealt colours, in turn order', () => {
    expect(dealtSymbols({ u2: 'O', u1: 'X' })).toEqual(['X', 'O'])
    expect(dealtSymbols({ u1: 'X', u3: 'A', u2: 'O' })).toEqual(['X', 'O', 'A'])
  })

  it('falls back to all four colours when nothing is dealt', () => {
    expect(dealtSymbols(null)).toEqual(['X', 'O', 'A', 'B'])
  })
})

describe('seatOfSymbol', () => {
  it('finds the uid holding a colour', () => {
    expect(seatOfSymbol({ ua: 'X', ub: 'O' }, 'O')).toBe('ub')
    expect(seatOfSymbol({ ua: 'X' }, 'B')).toBeNull()
  })
})

describe('2- and 3-player turn rotation (regression: undealt colours froze the game)', () => {
  it('passes the turn from O straight back to X in a 2-player match', () => {
    const board = Array(CR_CELL_COUNT).fill('')
    const game = { crMoves: 1, crPlaced: { X: true }, crEliminated: {} }
    const res = applyChainReaction4Move({ board, game, index: 9, symbol: 'O', symbols: dealtSymbols({ ua: 'X', ub: 'O' }) })
    expect(res.updates.currentTurn).toBe('X')
  })

  it('declares a winner in a 2-player match once one colour is wiped', () => {
    const board = Array(CR_CELL_COUNT).fill('')
    board[0] = 'X1' // corner, critical mass 2
    board[1] = 'O1' // O's only orb, next to the corner
    const game = { crMoves: 2, crPlaced: { X: true, O: true }, crEliminated: {} }
    const res = applyChainReaction4Move({ board, game, index: 0, symbol: 'X', symbols: dealtSymbols({ ua: 'X', ub: 'O' }) })
    expect(res.result).toEqual({ winner: 'X' })
  })
})

describe('awayTurnOwner', () => {
  it('is null while the player to move is online', () => {
    expect(awayTurnOwner(room(), { ua: on('ua') })).toBeNull()
  })

  it('treats missing presence as online', () => {
    expect(awayTurnOwner(room(), { ua: { playerId: 'ua' } })).toBeNull()
  })

  it('reports an offline or departed player to move', () => {
    expect(awayTurnOwner(room(), { ua: off('ua') })).toEqual({ symbol: 'X', uid: 'ua' })
    expect(awayTurnOwner(room(), {})).toEqual({ symbol: 'X', uid: 'ua' })
  })

  it('is null outside a live game', () => {
    expect(awayTurnOwner(room({ status: 'finished' }), { ua: off('ua') })).toBeNull()
    expect(awayTurnOwner(room({ winner: 'O' }), { ua: off('ua') })).toBeNull()
    expect(awayTurnOwner(room({ currentTurn: null }), { ua: off('ua') })).toBeNull()
  })
})

describe('skipAwayTurn', () => {
  const allOn = { ua: on('ua'), ub: on('ub'), uc: on('uc'), ud: on('ud') }

  it('does nothing while the player to move is online', () => {
    expect(skipAwayTurn(room(), allOn)).toBeNull()
  })

  it('passes an offline player\'s turn to the next online colour', () => {
    const res = skipAwayTurn(room(), { ...allOn, ua: off('ua') })
    expect(res.updates.currentTurn).toBe('O')
    expect(res.skipped).toEqual(['X'])
    expect(res.eliminated).toEqual([])
    expect(res.updates.crEliminated).toEqual({})
  })

  it('skips every consecutive offline colour at once', () => {
    const res = skipAwayTurn(room(), { ...allOn, ua: off('ua'), ub: off('ub') })
    expect(res.updates.currentTurn).toBe('A')
    expect(res.skipped).toEqual(['X', 'O'])
  })

  it('never lands on an eliminated colour', () => {
    const res = skipAwayTurn(room({ crEliminated: { O: true } }), { ...allOn, ua: off('ua') })
    expect(res.updates.currentTurn).toBe('A')
  })

  it('wraps around the dealt order', () => {
    const res = skipAwayTurn(room({ currentTurn: 'B' }), { ...allOn, ud: off('ud') })
    expect(res.updates.currentTurn).toBe('X')
  })

  it('eliminates a no-show who never placed an orb', () => {
    const game = room({ crPlaced: { O: true, A: true, B: true } })
    const res = skipAwayTurn(game, { ...allOn, ua: off('ua') })
    expect(res.eliminated).toEqual(['X'])
    expect(res.updates.crEliminated).toEqual({ X: true })
    expect(res.updates.currentTurn).toBe('O')
  })

  it('awards the win when the forfeit leaves one colour standing', () => {
    const game = room({
      crSeatSymbols: { ua: 'X', ub: 'O' },
      crPlaced: {},
    })
    const res = skipAwayTurn(game, { ua: off('ua'), ub: on('ub') })
    expect(res.updates).toMatchObject({ winner: 'O', status: 'finished', currentTurn: null })
  })

  it('only rotates within the dealt colours in a 2-player match', () => {
    const game = room({ currentTurn: 'O', crSeatSymbols: { ua: 'X', ub: 'O' }, crPlaced: { X: true, O: true } })
    const res = skipAwayTurn(game, { ua: on('ua'), ub: off('ub') })
    expect(res.updates.currentTurn).toBe('X')
  })

  it('keeps waiting when nobody online can take the turn', () => {
    expect(skipAwayTurn(room(), { ua: off('ua'), ub: off('ub'), uc: off('uc'), ud: off('ud') })).toBeNull()
  })

  it('CAS: no-op once the turn has moved on', () => {
    expect(skipAwayTurn(room(), { ...allOn, ua: off('ua') }, 'O')).toBeNull()
    expect(skipAwayTurn(room(), { ...allOn, ua: off('ua') }, 'X')).not.toBeNull()
  })
})

// Intent: CHAIN REACTION plays with 2 to 4, and CPU players fill empty seats.
describe('CPU seats', () => {
  it('deals the people first, then as many CPUs as were picked and fit', () => {
    expect(dealSeats(['ua'], 2)).toEqual({ ua: 'X', cpu1: 'O', cpu2: 'A' })
    expect(dealSeats(['ua', 'ub', 'uc'], 3)).toEqual({ ua: 'X', ub: 'O', uc: 'A', cpu1: 'B' })
    expect(dealSeats(['ua', 'ub'], null)).toEqual({ ua: 'X', ub: 'O' })
  })

  it('never reads a CPU as away, though it has no player entry', () => {
    const game = room({ currentTurn: 'O', crSeatSymbols: { ua: 'X', cpu1: 'O' } })
    expect(awayTurnOwner(game, { ua: on('ua') })).toBeNull()
  })

  it('takes the move that wins', () => {
    const board = Array(CR_CELL_COUNT).fill('')
    board[0] = 'O1'
    board[1] = 'X1'
    const game = room({ currentTurn: 'O', crMoves: 4, board, crSeatSymbols: { ua: 'X', cpu1: 'O' }, crPlaced: { X: true, O: true } })
    expect(pickCpuMove(game, 'O')).toBe(0)
  })

  it.each([
    ['one player and two CPUs', ['ua'], 2, 3],
    ['two players and two CPUs', ['ua', 'ub'], 2, 4],
    ['one player and three CPUs', ['ua'], 3, 4],
  ])('plays a whole match of %s down to one colour', (_name, uids, picked, seats) => {
    const crSeatSymbols = dealSeats(uids, picked)
    const symbols = dealtSymbols(crSeatSymbols)
    expect(symbols).toHaveLength(seats)
    let seed = 7
    const rng = () => (seed = (seed * 48271) % 2147483647) / 2147483647
    let game = { board: Array(CR_CELL_COUNT).fill(''), currentTurn: 'X', crMoves: 0, crPlaced: {}, crEliminated: {}, crSeatSymbols }
    let winner = null
    for (let turn = 0; turn < 600 && !winner; turn++) {
      const symbol = game.currentTurn
      expect(game.crEliminated[symbol]).toBeFalsy()
      // The people play any legal cell; the CPUs play for themselves.
      const legal = game.board.map((c, i) => (!c || c[0] === symbol ? i : -1)).filter(i => i >= 0)
      const index = isCpuSeat(seatOfSymbol(crSeatSymbols, symbol))
        ? pickCpuMove(game, symbol, rng)
        : legal[Math.floor(rng() * legal.length)]
      const res = applyChainReaction4Move({ board: game.board, game, index, symbol, symbols })
      expect(res).not.toBeNull()
      game = { ...game, ...res.updates }
      winner = res.result?.winner ?? null
    }
    expect(symbols).toContain(winner)
    expect(Object.keys(game.crEliminated).sort()).toEqual(symbols.filter(s => s !== winner).sort())
    expect([...new Set(game.board.filter(Boolean).map(c => c[0]))]).toEqual([winner])
  })
})

// Intent: SCR-351 audit B05-06 — chains stopped after one wave once X or O was out.
describe('a chain with X and O out of the match', () => {
  it('runs on past its first wave', () => {
    const board = Array(CR_CELL_COUNT).fill('')
    board[0] = 'A1'
    board[1] = 'A2'
    board[79] = 'B1'
    const game = { crMoves: 9, crPlaced: { X: true, O: true, A: true, B: true }, crEliminated: { X: true, O: true } }
    const { updates } = applyChainReaction4Move({ board, game, index: 0, symbol: 'A' })
    // The corner bursts, filling cell 1 to three; cell 1 bursts and feeds 0, 2 and 9.
    expect([0, 1, 2, 8, 9].map(i => updates.board[i])).toEqual(['A1', '', 'A1', 'A1', 'A1'])
  })
})
