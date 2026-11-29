import { INITIAL_PITS, applyMancalaMove, normalizePits } from '../mancalaLogic'

export default {
  mancala: {
    boardSize: 0,
    getMoveIndex: (_, pit) => pit,
    applyMove: ({ game, index, symbol }) => {
      const pits = normalizePits(game.mancalaPits)
      const moved = applyMancalaMove(pits, index, symbol)
      if (!moved) return null
      return {
        updates: {
          mancalaPits: moved.pits,
          // `captured` feeds the board's capture banner; `at` makes the sow
          // replay key unique when the same pit/seed-count repeats.
          mancalaLast: {
            pit: index, by: symbol, seeds: pits[index],
            captured: moved.captured ?? 0, at: Date.now(),
          },
          currentTurn: moved.extraTurn ? symbol : (symbol === 'X' ? 'O' : 'X'),
          extraTurn: moved.extraTurn ? true : null,
        },
        result: moved.result
          ? { winner: moved.result.winner, scoreX: moved.result.scoreX, scoreO: moved.result.scoreO }
          : null,
      }
    },
    boardProps: (game) => ({
      pits: normalizePits(game.mancalaPits),
      last: game.mancalaLast ?? null,
      players: game.players,
    }),
    fresh: () => ({ board: null, boxes: null, round: null,
      currentTurn: 'X',
      mancalaPits: INITIAL_PITS(),
      mancalaLast: null }),
  },
}
