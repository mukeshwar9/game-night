import { BT_CELL_COUNT, INITIAL_BREAKTHROUGH, applyBreakthroughMove, getBreakthroughWinner } from '../breakthroughLogic'
import { normalizeBoard } from '../gameLogic'

export default {
  breakthrough: {
    boardSize: BT_CELL_COUNT,
    // Move payload { from, to }: getMoveIndex only checks payload shape (the
    // Mancala precedent) — ownership + legality live in applyBreakthroughMove.
    getMoveIndex: (_, move) =>
      move && Number.isInteger(move.from) && Number.isInteger(move.to) ? move.from : -1,
    applyMove: ({ board, move, symbol }) => {
      const moved = applyBreakthroughMove(board, move, symbol)
      if (!moved) return null
      return {
        updates: {
          board: moved.board,
          currentTurn: symbol === 'X' ? 'O' : 'X',
          lastMove: move.to,
        },
        result: getBreakthroughWinner(moved.board, symbol),
      }
    },
    boardProps: (game) => ({
      board: normalizeBoard(game.board, BT_CELL_COUNT),
    }),
    fresh: () => ({ boxes: null, round: null,
      board: INITIAL_BREAKTHROUGH(),
      currentTurn: 'X' }),
  },
}
