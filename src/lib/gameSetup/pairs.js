import { PAIRS_CELL_COUNT, PAIRS_QUICK_CELL_COUNT, applyPairsMove, generatePairsDeck, getPairsWinner, normalizePairsDeck, normalizePairsFlipped } from '../pairsLogic'

export default {
  pairs: {
    boardSize: PAIRS_CELL_COUNT,
    getMoveIndex: (board, index) => (board[index] ? -1 : index),
    applyMove: ({ board, game, index, symbol }) => {
      const deck = normalizePairsDeck(game.pairsDeck)
      const flipped = normalizePairsFlipped(game.pairsFlipped)
      const applied = applyPairsMove(board, deck, flipped, index, symbol)
      if (!applied) return null
      return {
        updates: {
          board: applied.board,
          pairsFlipped: applied.flipped,
          currentTurn: applied.turnStays ? symbol : (symbol === 'X' ? 'O' : 'X'),
          // GO AGAIN! is for a match only — a first flip also keeps the turn, but that
          // is just the middle of a turn, not a bonus one.
          extraTurn: applied.matched ? true : null,
          pairsDeadline: null, // every flip restarts the mover's idle window
        },
        result: getPairsWinner(applied.board),
      }
    },
    boardProps: (game) => ({
      deck: normalizePairsDeck(game.pairsDeck),
      flipped: normalizePairsFlipped(game.pairsFlipped),
      finished: game.status === 'finished',
      pairsDeadline: game.pairsDeadline ?? null,
    }),
    fresh: () => ({ boxes: null, round: null, currentTurn: 'X',
      board: Array(PAIRS_CELL_COUNT).fill(''),
      pairsDeck: generatePairsDeck(PAIRS_CELL_COUNT / 2),
      pairsFlipped: null }),
  },
  pairs4: {
    boardSize: PAIRS_QUICK_CELL_COUNT,
    getMoveIndex: (board, index) => (board[index] ? -1 : index),
    applyMove: ({ board, game, index, symbol }) => {
      const deck = normalizePairsDeck(game.pairsDeck)
      const flipped = normalizePairsFlipped(game.pairsFlipped)
      const applied = applyPairsMove(board, deck, flipped, index, symbol)
      if (!applied) return null
      return {
        updates: {
          board: applied.board,
          pairsFlipped: applied.flipped,
          currentTurn: applied.turnStays ? symbol : (symbol === 'X' ? 'O' : 'X'),
          // GO AGAIN! is for a match only — a first flip also keeps the turn, but that
          // is just the middle of a turn, not a bonus one.
          extraTurn: applied.matched ? true : null,
          pairsDeadline: null, // every flip restarts the mover's idle window
        },
        result: getPairsWinner(applied.board),
      }
    },
    boardProps: (game) => ({
      deck: normalizePairsDeck(game.pairsDeck),
      flipped: normalizePairsFlipped(game.pairsFlipped),
      finished: game.status === 'finished',
      pairsDeadline: game.pairsDeadline ?? null,
    }),
    fresh: () => ({ boxes: null, round: null, currentTurn: 'X',
      board: Array(PAIRS_QUICK_CELL_COUNT).fill(''),
      pairsDeck: generatePairsDeck(PAIRS_QUICK_CELL_COUNT / 2),
      pairsFlipped: null }),
  },
}
