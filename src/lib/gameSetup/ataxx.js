import { AX_CELL_COUNT, INITIAL_ATAXX, applyAtaxxMove, getAtaxxWinner } from '../ataxxLogic'

export default {
  ataxx: {
    boardSize: AX_CELL_COUNT,
    // Payload { from, to }: shape check only (Mancala precedent) — ownership
    // + clone/jump legality live in applyAtaxxMove.
    getMoveIndex: (_, move) =>
      move && Number.isInteger(move.from) && Number.isInteger(move.to) ? move.from : -1,
    applyMove: ({ board, game, move, symbol }) => {
      const moved = applyAtaxxMove(board, move, symbol)
      if (!moved) return null
      const moveCount = (game.ataxxMoves ?? 0) + 1
      return {
        updates: {
          board: moved.board,
          ataxxMoves: moveCount,
          // Pass note: if the opponent has no legal move they skip (Reversi
          // precedent) — surfaced by GameStatus as "OPPONENT PASSED".
          currentTurn: symbol === 'X' ? 'O' : 'X',
          passNote: null,
          lastMove: move.to,
        },
        result: getAtaxxWinner(moved.board, moveCount),
      }
    },
    fresh: () => ({ boxes: null, round: null,
      board: INITIAL_ATAXX(),
      currentTurn: 'X',
      ataxxMoves: 0 }),
  },
}
