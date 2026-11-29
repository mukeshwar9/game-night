import { CR_CELL_COUNT, CR_CELL_COUNT_CLASSIC, CR_COLS, CR_COLS_CLASSIC, CR_ROWS, CR_ROWS_CLASSIC, CR_SYMBOLS_4, applyChainReactionMove } from '../chainReactionLogic'

export default {
  chainreaction: {
    boardSize: CR_CELL_COUNT,
    getMoveIndex: (_board, index) => {
      if (index < 0 || index >= CR_CELL_COUNT) return -1
      return index
    },
    applyMove: ({ board, game, index, symbol }) =>
      applyChainReactionMove({ board, game, index, symbol, cols: CR_COLS, rows: CR_ROWS }),
    boardProps: (game) => ({ crLastMove: game.crLastMove ?? null, cols: CR_COLS, rows: CR_ROWS }),
    fresh: () => ({ boxes: null, round: null,
      board: Array(CR_CELL_COUNT).fill(''), currentTurn: 'X', crMoves: 0 }),
  },
  chainreaction6: {
    boardSize: CR_CELL_COUNT_CLASSIC,
    getMoveIndex: (_board, index) => {
      if (index < 0 || index >= CR_CELL_COUNT_CLASSIC) return -1
      return index
    },
    applyMove: ({ board, game, index, symbol }) =>
      applyChainReactionMove({ board, game, index, symbol, cols: CR_COLS_CLASSIC, rows: CR_ROWS_CLASSIC }),
    boardProps: (game) => ({ crLastMove: game.crLastMove ?? null, cols: CR_COLS_CLASSIC, rows: CR_ROWS_CLASSIC }),
    fresh: () => ({ boxes: null, round: null,
      board: Array(CR_CELL_COUNT_CLASSIC).fill(''), currentTurn: 'X', crMoves: 0 }),
  },
  chainreaction4: {
    startRound: (players) => {
      // Same seat order the lobby displays (playersToSeatList): joinedAt, then
      // uid tiebreak so identical timestamps still deal deterministically.
      const seats = Object.values(players || {})
        .filter(p => p.online !== false)
        .sort((a, b) => (a.joinedAt ?? 0) - (b.joinedAt ?? 0) || String(a.playerId).localeCompare(String(b.playerId)))
        .slice(0, CR_SYMBOLS_4.length)
      const crSeatSymbols = {}
      seats.forEach((p, i) => { crSeatSymbols[p.playerId] = CR_SYMBOLS_4[i] })
      return {
        board: Array(CR_CELL_COUNT).fill(''),
        currentTurn: 'X',
        crMoves: 0, crPlaced: {}, crEliminated: {}, crLastMove: null,
        crSeatSymbols,
        scores: {},
      }
    },
  },
}
