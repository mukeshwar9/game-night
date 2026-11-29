import { INITIAL_LOA, LOA_CELL_COUNT, applyLoaMove, normalizeLoaBoard } from '../loaLogic'

export default {
  loa: {
    boardSize: LOA_CELL_COUNT,
    getMoveIndex: (_, move) =>
      move && Number.isInteger(move.from) && Number.isInteger(move.to) ? move.from : -1,
    applyMove: ({ board, move, symbol }) => {
      const res = applyLoaMove(board, move, symbol)
      if (!res) return null
      return {
        updates: {
          board: res.board,
          currentTurn: res.currentTurn,
          lastMove: move.to,
        },
        result: res.result,
      }
    },
    boardProps: (game) => ({
      board: normalizeLoaBoard(game.board),
    }),
    fresh: () => ({ boxes: null, round: null,
      board: INITIAL_LOA(),
      currentTurn: 'X' }),
  },
}
