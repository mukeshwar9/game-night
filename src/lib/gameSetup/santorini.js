import { INITIAL_SANTORINI, ST_CELL_COUNT, applyStMove, normalizeStBoard, normalizeStWorkers } from '../santoriniLogic'

export default {
  santorini: {
    boardSize: ST_CELL_COUNT,
    getMoveIndex: (_, move) =>
      move && Number.isInteger(move.worker) && Number.isInteger(move.to) ? move.worker : -1,
    applyMove: ({ board, game, move, symbol }) => {
      const res = applyStMove(
        { board, workers: game.santoriniWorkers },
        move,
        symbol,
      )
      if (!res) return null
      return {
        updates: {
          board: res.board,
          santoriniWorkers: res.workers,
          currentTurn: res.currentTurn,
          lastMove: move.build ?? move.to,
        },
        result: res.result,
      }
    },
    boardProps: (game) => ({
      board: normalizeStBoard(game.board),
      workers: normalizeStWorkers(game.santoriniWorkers),
    }),
    fresh: () => {
      const st = INITIAL_SANTORINI()
      return { boxes: null, round: null,
        board: st.board,
        currentTurn: 'X',
        santoriniWorkers: st.workers }
    },
  },
}
