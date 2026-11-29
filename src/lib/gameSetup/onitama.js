import { INITIAL_ONITAMA, ON_CELL_COUNT, applyOnitamaMove, dealCards, normalizeOnBoard } from '../onitamaLogic'

export default {
  onitama: {
    boardSize: ON_CELL_COUNT,
    // Payload { from, to, card }: shape check only (Mancala precedent) —
    // hand membership, card legality and captures live in applyOnitamaMove.
    getMoveIndex: (_, move) =>
      move && Number.isInteger(move.from) && Number.isInteger(move.to) ? move.from : -1,
    applyMove: ({ board, game, move, symbol }) => {
      const hands = { handX: game.onitamaHandX, handO: game.onitamaHandO, spare: game.onitamaSpare }
      const res = applyOnitamaMove(board, move, symbol, hands)
      if (!res) return null
      return {
        updates: {
          board: res.board,
          onitamaHandX: res.handX,
          onitamaHandO: res.handO,
          onitamaSpare: res.spare,
          currentTurn: res.currentTurn,
          lastMove: move.to,
        },
        result: res.result,
      }
    },
    boardProps: (game) => ({
      board: normalizeOnBoard(game.board),
      handX: game.onitamaHandX ?? [],
      handO: game.onitamaHandO ?? [],
      spare: game.onitamaSpare ?? null,
    }),
    fresh: () => {
      // Deal 2/2/1 from the 16-card deck; X moves first.
      const deal = dealCards()
      return { boxes: null, round: null,
        board: INITIAL_ONITAMA(),
        currentTurn: 'X',
        onitamaHandX: deal.handX,
        onitamaHandO: deal.handO,
        onitamaSpare: deal.spare }
    },
  },
}
