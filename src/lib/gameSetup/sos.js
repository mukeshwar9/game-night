import { SOS_CELL_COUNT, applySosMove, getSosWinner, normalizeSosLines, sosMargin } from '../sosLogic'

const withUnit = (m, unit) => (m ? { ...m, unit } : null)

export default {
  sos: {
    boardSize: SOS_CELL_COUNT,
    getMoveIndex: (board, move) => {
      if (!move || typeof move !== 'object' || !Number.isInteger(move.index)) return -1
      return board[move.index] ? -1 : move.index
    },
    applyMove: ({ board, game, move, symbol }) => {
      const lines = normalizeSosLines(game.sosLines)
      const applied = applySosMove(board, lines, move.index, move.letter, symbol)
      if (!applied) return null
      // M-48: completing >=1 S-O-S grants an extra turn — flag it distinctly
      // (cleared/renewed on every subsequent move write) so GameStatus can
      // show a "GO AGAIN!" pulse instead of the normal turn text.
      const extraTurn = !!applied.completedCount
      return {
        updates: {
          board: applied.board,
          sosLines: applied.sosLines,
          currentTurn: extraTurn ? symbol : (symbol === 'X' ? 'O' : 'X'),
          extraTurn: extraTurn ? true : null,
        },
        result: getSosWinner(applied.board, applied.sosLines),
      }
    },
    boardProps: (game) => ({ sosLines: normalizeSosLines(game.sosLines) }),
    resultMargin: (game, sym) => withUnit(sosMargin(normalizeSosLines(game.sosLines), sym), ['S-O-S', 'S-O-S']),
    fresh: () => ({ round: null, boxes: null,
      board: Array(SOS_CELL_COUNT).fill(''), currentTurn: 'X',
      sosLines: null }),
  },
}
