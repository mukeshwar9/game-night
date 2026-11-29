import { CF5, CF_BOARD_SIZE, getConnectFourDrop, getConnectFourWinner } from '../connectFourLogic'
import { applyConnectFourPopMove, bottomIndex } from '../connectFourPopLogic'

export default {
  connectfour: {
    boardSize: CF_BOARD_SIZE,
    getMoveIndex: getConnectFourDrop,
    getWinner: getConnectFourWinner,
  },
  connectfour5: {
    boardSize: 63,
    getMoveIndex: (board, col) => getConnectFourDrop(board, col, CF5),
    getWinner: (board) => getConnectFourWinner(board, CF5),
    boardProps: () => ({ cols: 9, rows: 7 }),
  },
  connectfourpop: {
    boardSize: CF_BOARD_SIZE,
    getMoveIndex: (board, move) => {
      if (move?.action === 'pop') return board[bottomIndex(move.col)] ? bottomIndex(move.col) : -1
      return getConnectFourDrop(board, move?.col)
    },
    applyMove: ({ board, move, symbol }) => {
      const res = applyConnectFourPopMove(board, move, symbol)
      if (!res) return null
      return {
        updates: { board: res.board, currentTurn: symbol === 'X' ? 'O' : 'X' },
        result: res.result,
      }
    },
    boardProps: () => ({ popMode: true }),
  },
}
