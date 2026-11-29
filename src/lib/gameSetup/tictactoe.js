import { getTicTacToe4Winner } from '../tictactoe4Logic'
import { getWinner } from '../gameLogic'

export default {
  tictactoe: {
    boardSize: 9,
    getMoveIndex: (board, index) => (board[index] ? -1 : index),
    getWinner,
  },
  tictactoe4: {
    boardSize: 16,
    getMoveIndex: (board, i) => (board[i] ? -1 : i),
    getWinner: getTicTacToe4Winner,
    boardProps: () => ({ cols: 4 }),
  },
}
