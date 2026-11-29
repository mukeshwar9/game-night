import { REVERSI_SIZE, applyReversiMove, getReversiWinner, hasAnyMove, reversiInitialBoard } from '../reversiLogic'

export default {
  reversi: {
    boardSize: REVERSI_SIZE,
    getMoveIndex: (board, index) => (board[index] ? -1 : index),
    applyMove: ({ board, index, symbol }) => {
      const moved = applyReversiMove(board, index, symbol)
      if (!moved) return null
      const opp = symbol === 'X' ? 'O' : 'X'
      const oppCanMove = hasAnyMove(moved.board, opp)
      return {
        updates: {
          board: moved.board,
          currentTurn: oppCanMove ? opp : symbol,
          // Surfaced by GameStatus as "OPPONENT PASSED" — without it a pass
          // is silent and both players think a move failed to send.
          passNote: oppCanMove ? null : opp,
        },
        result: getReversiWinner(moved.board),
      }
    },
    fresh: () => ({ boxes: null, round: null,
      board: reversiInitialBoard(), currentTurn: 'X' }),
  },
}
