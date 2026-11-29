import { INITIAL_KAMISADO, INITIAL_KAMISADO_TOWERS, KM_CELL_COUNT, applyKamisadoMove } from '../kamisadoLogic'
import { normalizeBoard } from '../gameLogic'

export default {
  kamisado: {
    boardSize: KM_CELL_COUNT,
    // Payload { from, to }: shape check only (Mancala precedent) — ownership,
    // forward-glide legality and the forced-color rule live in applyKamisadoMove.
    getMoveIndex: (_, move) =>
      move && Number.isInteger(move.from) && Number.isInteger(move.to) ? move.from : -1,
    applyMove: ({ board, game, move, symbol }) => {
      const forced = game.kamisadoColor ?? null
      const res = applyKamisadoMove(board, move, symbol, forced, { towers: game.kamisadoTowers })
      if (!res) return null
      // extraTurn (opponent's forced tower stuck): turn STAYS on the mover
      // with the constraint lifted (kamisadoColor null — any tower).
      const nextMover = res.extraTurn ? symbol : (symbol === 'X' ? 'O' : 'X')
      return {
        updates: {
          board: res.board,
          kamisadoTowers: res.towers,
          kamisadoColor: res.forcedColor,
          currentTurn: nextMover,
          extraTurn: res.extraTurn ? true : null,
          lastMove: move.to,
        },
        result: res.result,
      }
    },
    boardProps: (game) => ({
      board: normalizeBoard(game.board, KM_CELL_COUNT),
      forcedColor: game.kamisadoColor ?? null,
      towers: game.kamisadoTowers ?? null,
    }),
    fresh: () => ({ boxes: null, round: null,
      board: INITIAL_KAMISADO(),
      currentTurn: 'X',
      kamisadoColor: null,
      kamisadoTowers: INITIAL_KAMISADO_TOWERS() }),
  },
}
