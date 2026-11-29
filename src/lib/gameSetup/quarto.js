import { QRT_CELL_COUNT, applyQuartoMove, dealQuarto, normalizeQuartoBoard } from '../quartoLogic'

export default {
  quarto: {
    boardSize: QRT_CELL_COUNT,
    // Payload { place, give }: `place` is the cell index; `give` the piece
    // handed over. Shape check only — shelf/pending rules in applyQuartoMove.
    getMoveIndex: (_, move) =>
      move && Number.isInteger(move.place) ? move.place : -1,
    applyMove: ({ board, game, move, symbol }) => {
      const res = applyQuartoMove(board, move, symbol, {
        unplaced: game.quartoUnplaced,
        pending: game.quartoPending,
      })
      if (!res) return null
      return {
        updates: {
          board: res.board,
          quartoUnplaced: res.unplaced,
          quartoPending: res.pending,
          currentTurn: res.currentTurn,
          lastMove: move.place,
        },
        result: res.result,
      }
    },
    boardProps: (game) => ({
      board: normalizeQuartoBoard(game.board),
      unplaced: game.quartoUnplaced ?? [],
      pending: game.quartoPending ?? null,
    }),
    fresh: () => {
      // Random piece awaits X on turn one (the imaginary first hand-over).
      const deal = dealQuarto()
      return { boxes: null, round: null,
        board: Array(QRT_CELL_COUNT).fill(''),
        currentTurn: 'X',
        quartoUnplaced: deal.unplaced,
        quartoPending: deal.pending }
    },
  },
}
