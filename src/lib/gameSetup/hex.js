import { HEX_CELL_COUNT, applyHexMove, getMoveIndex as getHexMoveIndex, getHexWinner } from '../hexLogic'

export default {
  hex: {
    boardSize: HEX_CELL_COUNT,
    // Swap (pie) rule is standard: after the opening stone the second player
    // may emit { action: 'swap' } instead of a cell. `pieSwap` marks the
    // round's one swap as spent; every placement clears it (hexLogic.js).
    getMoveIndex: getHexMoveIndex,
    getWinner: getHexWinner,
    applyMove: ({ board, game, move, symbol }) => {
      const moved = applyHexMove(board, move, symbol, !!game.pieSwap)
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
