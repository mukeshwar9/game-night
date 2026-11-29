import { YV_CELL_COUNT, applyYavalathMove, normalizeYvBoard } from '../yavalathLogic'

export default {
  yavalath: {
    boardSize: YV_CELL_COUNT,
    // Standard placement: payload = cell index.
    getMoveIndex: (board, i) => (!board[i] && Number.isInteger(i) ? i : -1),
    applyMove: ({ board, index, symbol }) => {
      const res = applyYavalathMove(board, index, symbol)
      if (!res) return null
      return {
        updates: {
          board: res.board,
          currentTurn: res.currentTurn,
          lastMove: index,
        },
        result: res.result,
      }
    },
    boardProps: (game) => ({
      board: normalizeYvBoard(game.board),
    }),
    fresh: () => ({ boxes: null, round: null,
      board: Array(YV_CELL_COUNT).fill(''),
      currentTurn: 'X' }),
  },
}
