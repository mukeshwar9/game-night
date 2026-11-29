import { CHOMP_CELL_COUNT, applyChompMove, getChompWinner } from '../chompLogic'

export default {
  chomp: {
    boardSize: CHOMP_CELL_COUNT,
    getMoveIndex: (board, i) => (board[i] ? -1 : i),
    applyMove: ({ board, index, symbol }) => {
      const moved = applyChompMove(board, index)
      if (!moved) return null
      return {
        updates: {
          board: moved.board,
          currentTurn: symbol === 'X' ? 'O' : 'X',
        },
        // The ONLY resolving event: the mover biting the poison themselves.
        // Leaving the poison alone does NOT resolve — the opponent must eat it.
        result: getChompWinner(moved.atePoison, symbol),
      }
    },
  },
}
