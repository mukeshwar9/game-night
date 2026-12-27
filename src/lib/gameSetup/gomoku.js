import { GOMOKU_CELL_COUNT, applyGomokuMove, getMoveIndex as getGomokuMoveIndex, getGomokuWinner } from '../gomokuLogic'

export default {
  gomoku: {
    boardSize: GOMOKU_CELL_COUNT,
    getMoveIndex: (board, i) => (board[i] ? -1 : i),
    getWinner: getGomokuWinner,
  },
  gomokuswap: {
    boardSize: GOMOKU_CELL_COUNT,
    // Swap (pie) rule: on move 2 the board may emit { action: 'swap' }.
    // `pieSwap` marks the round's one swap as spent; every placement clears
    // it (gomokuLogic.js).
    getMoveIndex: getGomokuMoveIndex,
    getWinner: getGomokuWinner,
    applyMove: ({ board, game, move, symbol }) => {
      const moved = applyGomokuMove(board, move, symbol, !!game.pieSwap)
      if (!moved) return null
      return {
        updates: {
          board: moved.board,
          currentTurn: symbol === 'X' ? 'O' : 'X',
          lastMove: moved.index,
          pieSwap: moved.swapped ? true : null,
        },
        result: moved.result,
      }
    },
    boardProps: (game) => ({ swapRule: true, pieSwap: !!game.pieSwap }),
  },
}
