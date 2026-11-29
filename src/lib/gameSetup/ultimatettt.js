import { UT_BOARD_COUNT, UT_CELL_COUNT, applyUltimateMove, getUltimateWinner, normalizeUWon } from '../ultimateTttLogic'

export default {
  ultimatettt: {
    boardSize: UT_CELL_COUNT,
    getMoveIndex: (board, move) => (board[move] ? -1 : move),
    applyMove: ({ board, game, index, symbol }) => {
      const uWon = normalizeUWon(game.uWon)
      const active = game.uActiveBoard ?? -1
      const res = applyUltimateMove(board, uWon, active, index, symbol)
      if (!res) return null
      return {
        updates: {
          board: res.board,
          uWon: res.uWon,
          uActiveBoard: res.activeBoard,
          currentTurn: symbol === 'X' ? 'O' : 'X',
        },
        result: getUltimateWinner(res.uWon),
      }
    },
    boardProps: (game) => ({
      uWon: normalizeUWon(game.uWon),
      uActiveBoard: game.uActiveBoard ?? -1,
    }),
    fresh: () => ({ boxes: null, round: null,
      board: Array(UT_CELL_COUNT).fill(''),
      uWon: Array(UT_BOARD_COUNT).fill(''),
      uActiveBoard: -1,
      currentTurn: 'X' }),
  },
}
