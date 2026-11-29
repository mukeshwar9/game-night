import { OC_CELL_COUNT, applyOrderChaosMove, getOrderChaosWinner } from '../orderChaosLogic'

export default {
  orderchaos: {
    boardSize: OC_CELL_COUNT,
    getMoveIndex: (board, move) => {
      if (!move || typeof move !== 'object' || !Number.isInteger(move.index)) return -1
      return board[move.index] ? -1 : move.index
    },
    applyMove: ({ board, move, symbol }) => {
      const applied = applyOrderChaosMove(board, move.index, move.letter)
      if (!applied) return null
      return {
        updates: { board: applied.board, currentTurn: symbol === 'X' ? 'O' : 'X' },
        result: getOrderChaosWinner(applied.board),
      }
    },
  },
}
